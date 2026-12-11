// Port of class `Rte` — the GPGPU particle figure.
// Position/velocity live in two float MRT render targets (ping-pong). Each
// step springs particles toward a target texture sampled from the mark mesh,
// adds bitangent-noise flow, neighbour repulsion/viscosity and a mouse "fluid"
// push, then renders them as lit sphere sprites.
import * as THREE from 'three';
import { PARTICLES as K, PHYSICS as U, MARK } from '../config.js';
import { quadVertex, initFragment, simFragment, renderVertex, renderFragment } from './shaders.js';
import { buildMarkGeometry } from './glyph.js';
import { sampleGeometry, generateColors } from './targets.js';
import { sortByHeight } from './shapes.js';

const LIGHT_DIR = new THREE.Vector3(...K.LIGHT_DIR).normalize(); // Mte
const VIEW_Z = new THREE.Vector3(0, 0, 1); // Ite
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export class Particles {
  constructor(renderer, mouse) {
    this.renderer = renderer;
    this.mouse = mouse; // shared THREE.Vector2 in NDC
    this.points = null;
    this.mouseStillTimer = 0;
    this._smoothMouseNDC = new THREE.Vector2();
    this._smoothMouseVel = new THREE.Vector2();
    this._smoothMouseSeeded = false;
    this._aspect = 1;
    this._raycaster = new THREE.Raycaster();
    this._figureSphere = new THREE.Sphere(new THREE.Vector3(), K.SHAPE_SCALE);
    this._hit = new THREE.Vector3();
    this._figurePos = new THREE.Vector3();
    this._forceMagnitude = 0;
    this._modelMat = new THREE.Matrix4();
    this._modelMatInverse = new THREE.Matrix4();
    this.time = 0;
    this._physicsAccumulator = 0;
    this._interactionCooldown = 0;
    this._isDirectlyInteracting = false;
    // Story effects (tweened from outside, copied to uniforms each frame):
    //   stir: swirl kick during a morph · smoke: whole figure dissolves upward
    //   flameOut: candle flames → rising smoke · wish: flames grow tall/bright while she wishes
    //   gust: −1..1 breeze through the dandelion's seeds
    //   flap: butterfly wing beat · size: sprite size multiplier for small shapes
    //   flameLift: flames rise off their candles as light (flameRow: candle spacing, flame z)
    this.fx = { stir: 0, smoke: 0, flameOut: 0, flameLift: 0, wish: 0, gust: 0, crisp: 0, flap: 0, size: 1 };
    this.flameRow = new THREE.Vector2(2, 0);
    this._crispTarget = 0;
    this.shapeCrisp = {};
    this.shapes = {};
    this.currentShape = null;
  }

  /** Register a target (RGBA float array from shapes.js) under a name. */
  addShape(name, data, { crisp = 1 } = {}) {
    this.shapes[name] = data;
    this.shapeCrisp[name] = crisp;
  }

  /**
   * Morph to a registered shape: particles spring to the new targets with a swirl kick.
   * @param {string} name
   * @param {{kick?: number}} [o] 0 = silent swap, 1 = normal swirl
   */
  setShape(name, { kick = 1 } = {}) {
    const data = this.shapes[name];
    if (!data) { console.warn(`[particles] unknown shape "${name}"`); return; }
    this.targetTexture.image.data.set(data);
    this.targetTexture.needsUpdate = true;
    this.currentShape = name;
    this._crispTarget = this.shapeCrisp[name] ?? 0;
    this.fx.stir = Math.max(this.fx.stir, kick);
  }

  async init() {
    this.initCompute();
    const geo = await buildMarkGeometry({ svgUrl: MARK.svgUrl ?? null, depthRatio: MARK.depthRatio, bevelRatio: MARK.bevelRatio });
    const target = sampleGeometry(geo, K.TEXTURE_SIZE, MARK.fitSize, K.INTERIOR_FRACTION, 1);
    // shapes[0] = {name:"Logo", scaleZ:1.5}
    for (let i = 2; i < target.length; i += 4) target[i] *= MARK.scaleZ;
    this.shapes = { r: sortByHeight(target) };
    this.currentShape = 'r';
    this.targetTexture.image.data.set(target);
    this.targetTexture.needsUpdate = true;

    this.createParticles(generateColors(K.TEXTURE_SIZE, K.PARTICLE_COLORS));
    this.onResize();
    this.warmUp(120);
    return this.points;
  }

  initCompute() {
    const n = K.TEXTURE_SIZE;
    const pos = new Float32Array(n * n * 4);
    const vel = new Float32Array(n * n * 4);
    for (let i = 0; i < n * n; i++) {
      const k = i * 4;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const r = K.INITIAL_SPHERE_RADIUS * Math.cbrt(Math.random());
      pos[k] = r * Math.sin(ph) * Math.cos(th);
      pos[k + 1] = r * Math.sin(ph) * Math.sin(th);
      pos[k + 2] = r * Math.cos(ph);
      pos[k + 3] = 0;
      vel[k + 3] = 1;
    }

    this.targetTexture = new THREE.DataTexture(new Float32Array(n * n * 4), n, n, THREE.RGBAFormat, THREE.FloatType);
    this.targetTexture.needsUpdate = true;

    const rtOpts = {
      count: 2,
      type: THREE.FloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
    };
    this._rtA = new THREE.WebGLRenderTarget(n, n, rtOpts);
    this._rtB = new THREE.WebGLRenderTarget(n, n, rtOpts);
    this._readRT = this._rtA;
    this._writeRT = this._rtB;

    this._computeScene = new THREE.Scene();
    this._computeCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this._computeMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this._computeScene.add(this._computeMesh);

    // Seed both targets with the initial sphere
    const initPos = new THREE.DataTexture(pos, n, n, THREE.RGBAFormat, THREE.FloatType);
    const initVel = new THREE.DataTexture(vel, n, n, THREE.RGBAFormat, THREE.FloatType);
    initPos.needsUpdate = initVel.needsUpdate = true;
    const initMat = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: quadVertex,
      fragmentShader: initFragment,
      uniforms: { initPos: { value: initPos }, initVel: { value: initVel } },
    });
    this._computeMesh.material = initMat;
    const prev = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this._rtA);
    this.renderer.render(this._computeScene, this._computeCamera);
    this.renderer.setRenderTarget(this._rtB);
    this.renderer.render(this._computeScene, this._computeCamera);
    this.renderer.setRenderTarget(prev);
    initMat.dispose();
    initPos.dispose();
    initVel.dispose();

    this._u = {
      resolution: { value: new THREE.Vector2(n, n) },
      time: { value: 0 },
      delta: { value: 0.016 },
      springStiffness: { value: U.SPRING_STIFFNESS },
      damping: { value: U.VELOCITY_DAMPING },
      viscosity: { value: U.VISCOSITY },
      flowStrength: { value: U.FLOW_STRENGTH },
      flowScale: { value: U.FLOW_SCALE },
      flowSpeed: { value: U.FLOW_SPEED },
      repulsionStrength: { value: U.REPULSION_STRENGTH },
      repulsionRadius: { value: U.REPULSION_RADIUS },
      scatterDuration: { value: U.SCATTER_DURATION },
      returnSharpness: { value: U.RETURN_SHARPNESS },
      pulseAmplitude: { value: K.PULSE_AMPLITUDE },
      burstIntensity: { value: 0 },
      uMouseUV: { value: new THREE.Vector2(0.5, 0.5) },
      uMouseVel: { value: new THREE.Vector2() },
      uAspect: { value: 1 },
      uImpulseScale: { value: 1 },
      uMVP: { value: new THREE.Matrix4() },
      uCamRight: { value: new THREE.Vector3() },
      uCamUp: { value: new THREE.Vector3() },
      uInteractForce: { value: 0 },
      uStir: { value: 0 },
      uSmoke: { value: 0 },
      uFlameOut: { value: 0 },
      uWish: { value: 0 },
      uGust: { value: 0 },
      uFlameLift: { value: 0 },
      uFlameRow: { value: new THREE.Vector2(2, 0) },
      uCrisp: { value: 0 },
      textureTarget: { value: this.targetTexture },
      texturePosition: { value: null },
      textureVelocity: { value: null },
    };
    this._computeMaterial = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: quadVertex,
      fragmentShader: simFragment,
      uniforms: this._u,
    });
    this._computeMesh.material = this._computeMaterial;
  }

  createParticles(colors) {
    const n = K.TEXTURE_SIZE;
    const count = n * n;
    const geo = new THREE.BufferGeometry();
    const uv = new Float32Array(count * 2);
    const hash = new Float32Array(count);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const i = y * n + x;
        uv[i * 2] = (x + 0.5) / n;
        uv[i * 2 + 1] = (y + 0.5) / n;
        const h = (uv[i * 2] * 127.1 + uv[i * 2 + 1] * 311.7) * 43758.5453;
        hash[i] = h - Math.floor(h);
      }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geo.setAttribute('texCoord', new THREE.BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aHash', new THREE.BufferAttribute(hash, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        positionTexture: { value: null },
        velocityTexture: { value: null },
        targetTexture: { value: this.targetTexture },
        uFlameOut: { value: 0 },
        uWish: { value: 0 },
        uFlameLift: { value: 0 },
        uFlap: { value: 0 },
        uSizeScale: { value: 1 },
        extrapolateTau: { value: 0 },
        size: { value: K.PARTICLE_SIZE },
        pixelRatio: { value: this.renderer.getPixelRatio() },
        lightDirView: { value: new THREE.Vector3() },
        halfDirView: { value: new THREE.Vector3() },
        centerGlowSize: { value: K.CENTER_GLOW_SIZE },
        centerGlowPulse: { value: 1 },
        centerGlowColor: { value: new THREE.Color(K.CENTER_GLOW_COLOR) },
        centerGlowOpacity: { value: K.CENTER_GLOW_OPACITY },
        burstIntensity: { value: 0 },
        uTime: { value: 0 },
        uPresence: { value: 1 },
        rimColorCool: { value: new THREE.Color(K.RIM_COLOR_COOL) },
        rimColorWarm: { value: new THREE.Color(K.RIM_COLOR_WARM) },
        specColor: { value: new THREE.Color(K.SPEC_COLOR) },
        glowColor: { value: new THREE.Color(K.GLOW_COLOR) },
        tintColor: { value: new THREE.Color(K.TINT_COLOR) },
        energyColor: { value: new THREE.Color(K.ENERGY_COLOR) },
      },
      vertexShader: renderVertex,
      fragmentShader: renderFragment,
      transparent: true,
      depthWrite: true,
      depthTest: true,
      blending: THREE.NormalBlending,
    });

    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.onBeforeRender = (_r, _s, camera) => {
      const u = mat.uniforms;
      u.lightDirView.value.copy(LIGHT_DIR).transformDirection(camera.matrixWorldInverse);
      u.halfDirView.value.copy(u.lightDirView.value).add(VIEW_Z).normalize();
    };
    this.points.position.set(...K.POSITION);
  }

  _step() {
    this._u.texturePosition.value = this._readRT.textures[0];
    this._u.textureVelocity.value = this._readRT.textures[1];
    const prev = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this._writeRT);
    this.renderer.render(this._computeScene, this._computeCamera);
    this.renderer.setRenderTarget(prev);
    [this._readRT, this._writeRT] = [this._writeRT, this._readRT];
  }

  /** Pre-simulate so the figure has already formed when first shown. */
  warmUp(steps) {
    const dt = K.DELTA_CAP;
    this._u.delta.value = dt;
    this._u.burstIntensity.value = 0;
    this._u.uInteractForce.value = 0;
    let t = 0;
    for (let i = 0; i < steps; i++) {
      this._u.time.value = t;
      this._step();
      t += dt;
    }
  }

  onPointerMove() {
    this.mouseStillTimer = 0;
  }

  onResize() {
    this.points.material.uniforms.pixelRatio.value = this.renderer.getPixelRatio();
    this._aspect = window.innerWidth / window.innerHeight;
  }

  get isInteractingWithShape() {
    return this._interactionCooldown > 0;
  }
  get isDirectlyInteracting() {
    return this._isDirectlyInteracting;
  }
  get forceMagnitude() {
    return this._forceMagnitude;
  }

  /**
   * @param dt frame delta (s)
   * @param glowPulse centre glow pulse (site passes 1 + burst*PULSE_AMPLITUDE)
   * @param burst energy burst intensity (0 in the hero)
   * @param camera active camera
   */
  update(dt, glowPulse, burst, camera) {
    this.time += dt;
    this.mouseStillTimer += dt;
    const active = K.INTERACTION_ACTIVE_DURATION;
    const interactForce = this.mouseStillTimer < active ? 1 : Math.max(0, 1 - (this.mouseStillTimer - active));

    this.points.updateMatrixWorld();
    this._figurePos.setFromMatrixPosition(this.points.matrixWorld);
    const e = this._modelMat.elements;
    const scale = Math.sqrt(e[0] * e[0] + e[1] * e[1] + e[2] * e[2]);
    this._figureSphere.center.copy(this._figurePos);
    this._figureSphere.radius = K.SHAPE_SCALE * 1.3 * scale;
    this._raycaster.setFromCamera(this.mouse, camera);
    const hit = this._raycaster.ray.intersectSphere(this._figureSphere, this._hit) !== null;
    this._isDirectlyInteracting = hit;

    // Frame-rate independent mouse smoothing
    const f = clamp(dt * 60, 0, 2);
    if (!this._smoothMouseSeeded) {
      this._smoothMouseNDC.copy(this.mouse);
      this._smoothMouseVel.set(0, 0);
      this._smoothMouseSeeded = true;
    } else {
      const a = 1 - Math.pow(1 - 0.2, f);
      this._smoothMouseNDC.x += (this.mouse.x - this._smoothMouseNDC.x) * a;
      this._smoothMouseNDC.y += (this.mouse.y - this._smoothMouseNDC.y) * a;
      this._smoothMouseVel.x += (this.mouse.x - this._smoothMouseNDC.x) * 0.5;
      this._smoothMouseVel.y += (this.mouse.y - this._smoothMouseNDC.y) * 0.5;
      const d = Math.pow(0.6, f);
      this._smoothMouseVel.multiplyScalar(d);
    }
    if (this._smoothMouseVel.lengthSq() > 1e-8) this.mouseStillTimer = 0;
    if (hit) {
      this._interactionCooldown = 1.5;
      this._forceMagnitude = Math.max(this._forceMagnitude, Math.min(this._smoothMouseVel.length() * 20, 1));
    }
    this._forceMagnitude = Math.max(0, this._forceMagnitude - dt * 1.5);
    this._interactionCooldown = Math.max(0, this._interactionCooldown - dt);

    this._modelMat.copy(this.points.matrixWorld);
    this._modelMatInverse.copy(this._modelMat).invert();

    const u = this._u;
    const impulse = (43.5 / Math.max(1, this._figurePos.distanceTo(camera.position))) * scale;
    u.uMouseUV.value.set((this.mouse.x + 1) * 0.5, (this.mouse.y + 1) * 0.5);
    u.uMouseVel.value.copy(this._smoothMouseVel);
    u.uAspect.value = this._aspect;
    u.uImpulseScale.value = impulse;
    u.uMVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this._modelMat);
    const v = camera.matrixWorldInverse.elements;
    u.uCamRight.value.set(v[0], v[4], v[8]).transformDirection(this._modelMatInverse);
    u.uCamUp.value.set(v[1], v[5], v[9]).transformDirection(this._modelMatInverse);
    u.delta.value = K.DELTA_CAP;
    u.time.value = this.time;
    u.uInteractForce.value = interactForce;
    u.burstIntensity.value = burst;

    // Morph swirl decays on its own (~1.2 s); the rest are driven by the story.
    this.fx.stir = Math.max(0, this.fx.stir - dt / 1.2);
    u.uStir.value = this.fx.stir;
    u.uSmoke.value = this.fx.smoke;
    u.uFlameOut.value = this.fx.flameOut;
    u.uWish.value = this.fx.wish;
    u.uGust.value = this.fx.gust;
    u.uFlameLift.value = this.fx.flameLift;
    u.uFlameRow.value.copy(this.flameRow);
    this.fx.crisp += (this._crispTarget - this.fx.crisp) * Math.min(1, dt * 1.5);
    u.uCrisp.value = this.fx.crisp;
    this.points.material.uniforms.uFlameOut.value = this.fx.flameOut;
    this.points.material.uniforms.uWish.value = this.fx.wish;
    this.points.material.uniforms.uFlameLift.value = this.fx.flameLift;
    this.points.material.uniforms.uFlap.value = this.fx.flap;
    this.points.material.uniforms.uSizeScale.value = this.fx.size;

    // Fixed 60 Hz physics, each step integrating DELTA_CAP (1/120) like the site
    const step = 1 / 60;
    this._physicsAccumulator += clamp(dt, 0, 1 / 30);
    while (this._physicsAccumulator >= step) {
      this._step();
      this._physicsAccumulator -= step;
    }

    const m = this.points.material.uniforms;
    m.positionTexture.value = this._readRT.textures[0];
    m.velocityTexture.value = this._readRT.textures[1];
    m.extrapolateTau.value = this._physicsAccumulator;
    m.centerGlowPulse.value = glowPulse || 1;
    m.burstIntensity.value = burst;
    m.uTime.value = this.time;
  }

  setPresence(v) {
    if (!this.points) return;
    this.points.material.uniforms.uPresence.value = v;
    // Fully faded points would still write depth (and cut holes in whatever is drawn after).
    this.points.visible = v > 0.002;
  }

  getTargetData() {
    return this.targetTexture?.image.data ?? null;
  }

  dispose() {
    this._rtA?.dispose();
    this._rtB?.dispose();
    this._computeMaterial?.dispose();
    this._computeMesh?.geometry.dispose();
    this.targetTexture?.dispose();
    this.points?.geometry.dispose();
    this.points?.material.dispose();
  }
}
