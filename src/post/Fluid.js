// Cursor fluid distortion — port of the site's vZ()/fZ()/dZ()/AZ (FluidEffect).
// A small stable-fluids sim runs at low res; its dye texture drives a
// postprocessing Effect that distorts, chroma-shifts and ASCII-dithers the frame.
import * as THREE from 'three';
import gsap from 'gsap';
import { Effect, BlendFunction } from 'postprocessing';
import {
  FLUID_VERTEX, FLUID_CLEAR, FLUID_CURL, FLUID_DIVERGENCE, FLUID_GRADIENT_SUBTRACT,
  FLUID_PRESSURE, FLUID_SPLAT, FLUID_ADVECTION, FLUID_VORTICITY, FLUID_EFFECT,
} from './shaders.js';

const isTouch = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(hover: none) and (pointer: coarse)').matches === true;

// Dh — defaults (high quality: dye 256 / sim 96; touch devices 128 / 64)
export const FLUID_DEFAULTS = {
  blend: 5,
  intensity: 2,
  force: 1.1,
  distortion: 0.4,
  curl: 1.9,
  radius: 0.4,
  swirl: 2,
  pressure: 0.8,
  densityDissipation: 0.96,
  velocityDissipation: 1,
  fluidColor: '#9047FF',
  backgroundColor: '#2A1647',
  showBackground: false,
  rainbow: false,
  chromaticAberration: 0.04,
  asciiIntensity: 0.1,
  dyeRes: isTouch() ? 128 : 256,
  simRes: isTouch() ? 64 : 96,
  blendFunction: BlendFunction.SET,
};

const FPS = 60; // vw
const hexToVec3 = (hex) => {
  const c = new THREE.Color(hex);
  return new THREE.Vector3(c.r, c.g, c.b);
};
const dissipate = (n, dt) => Math.pow(n, dt * FPS); // Tx

function makeTarget(w, h, opts = {}) {
  const rt = new THREE.WebGLRenderTarget(w, h, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: THREE.HalfFloatType,
    depthBuffer: false,
    stencilBuffer: false,
    ...opts,
  });
  rt.texture.generateMipmaps = false;
  return rt;
}

function makeDoubleTarget(w, h, opts) {
  const a = makeTarget(w, h, opts);
  const b = makeTarget(w, h, opts);
  let read = a, write = b;
  return {
    get read() { return read; },
    get write() { return write; },
    swap() { const t = read; read = write; write = t; },
    dispose() { a.dispose(); b.dispose(); },
  };
}

function makeMaterials(size, cfg) {
  const base = { vertexShader: FLUID_VERTEX, depthTest: false, depthWrite: false };
  const tex = () => ({ value: new THREE.Texture() });
  const m = {
    advection: new THREE.ShaderMaterial({ ...base, name: 'Fluid/Advection', fragmentShader: FLUID_ADVECTION, defines: { USE_V_UV: '' },
      uniforms: { uVelocity: tex(), uSource: tex(), dt: { value: 1 / FPS }, uDissipation: { value: 1 }, texelSize: { value: new THREE.Vector2() } } }),
    clear: new THREE.ShaderMaterial({ ...base, name: 'Fluid/Clear', fragmentShader: FLUID_CLEAR, defines: { USE_V_UV: '' },
      uniforms: { uTexture: tex(), uClearValue: { value: cfg.pressure }, texelSize: { value: new THREE.Vector2() } } }),
    curl: new THREE.ShaderMaterial({ ...base, name: 'Fluid/Curl', fragmentShader: FLUID_CURL, defines: { USE_OFFSETS: '' },
      uniforms: { uVelocity: tex(), texelSize: { value: new THREE.Vector2() } } }),
    divergence: new THREE.ShaderMaterial({ ...base, name: 'Fluid/Divergence', fragmentShader: FLUID_DIVERGENCE, defines: { USE_V_UV: '', USE_OFFSETS: '' },
      uniforms: { uVelocity: tex(), texelSize: { value: new THREE.Vector2() } } }),
    gradientSubstract: new THREE.ShaderMaterial({ ...base, name: 'Fluid/GradientSubtract', fragmentShader: FLUID_GRADIENT_SUBTRACT, defines: { USE_V_UV: '', USE_OFFSETS: '' },
      uniforms: { uPressure: tex(), uVelocity: tex(), texelSize: { value: new THREE.Vector2() } } }),
    pressure: new THREE.ShaderMaterial({ ...base, name: 'Fluid/Pressure', fragmentShader: FLUID_PRESSURE, defines: { USE_V_UV: '', USE_OFFSETS: '' },
      uniforms: { uPressure: tex(), uDivergence: tex(), texelSize: { value: new THREE.Vector2() } } }),
    splat: new THREE.ShaderMaterial({ ...base, name: 'Fluid/Splat', fragmentShader: FLUID_SPLAT, defines: { USE_V_UV: '' },
      uniforms: { uTarget: tex(), aspectRatio: { value: size.width / size.height }, uColor: { value: new THREE.Vector3() },
        uPointer: { value: new THREE.Vector2() }, uRadius: { value: cfg.radius / 100 }, texelSize: { value: new THREE.Vector2() } } }),
    vorticity: new THREE.ShaderMaterial({ ...base, name: 'Fluid/Vorticity', fragmentShader: FLUID_VORTICITY, defines: { USE_V_UV: '', USE_OFFSETS: '' },
      uniforms: { uVelocity: tex(), uCurl: tex(), uCurlValue: { value: cfg.curl }, dt: { value: 1 / FPS }, texelSize: { value: new THREE.Vector2() } } }),
  };
  // Note: the site uses width / (height + 400) here (not a typo on our side).
  const aspect = size.width / (size.height + 400);
  for (const mat of Object.values(m)) mat.uniforms.texelSize.value.set(1 / (cfg.simRes * aspect), 1 / cfg.simRes);
  return m;
}

// dZ — pointer → splat stack
function trackPointer(target, force = 1) {
  const splatStack = [];
  const last = new THREE.Vector2();
  let seeded = false;
  function onMove(e) {
    const rect = target instanceof Window ? { width: window.innerWidth, height: window.innerHeight } : target.getBoundingClientRect();
    const x = e.clientX, y = e.clientY;
    const dx = x - last.x, dy = y - last.y;
    if (!seeded) { seeded = true; last.set(x, y); return; }
    last.set(x, y);
    if (Math.abs(dx) < 1.5 && Math.abs(dy) < 1.5) return;
    splatStack.push({ mouseX: x / rect.width, mouseY: 1 - y / rect.height, velocityX: dx * force, velocityY: -dy * force });
  }
  window.addEventListener('pointermove', onMove);
  return { splatStack, dispose() { window.removeEventListener('pointermove', onMove); } };
}

// AZ — the composite effect
export class FluidEffect extends Effect {
  constructor(o) {
    super('FluidEffect', FLUID_EFFECT, {
      blendFunction: o.blendFunction,
      uniforms: new Map(Object.entries({
        tFluid: new THREE.Uniform(o.tFluid),
        uDistort: new THREE.Uniform(o.distortion),
        uRainbow: new THREE.Uniform(o.rainbow ? 1 : 0),
        uIntensity: new THREE.Uniform(o.intensity),
        uBlend: new THREE.Uniform(o.blend),
        uShowBackground: new THREE.Uniform(o.showBackground ? 1 : 0),
        uColor: new THREE.Uniform(hexToVec3(o.fluidColor)),
        uBackgroundColor: new THREE.Uniform(hexToVec3(o.backgroundColor)),
        uChromaticAberration: new THREE.Uniform(o.chromaticAberration),
        uAsciiIntensity: new THREE.Uniform(o.asciiIntensity),
        uFluidActive: new THREE.Uniform(1),
        uResolution: new THREE.Uniform(new THREE.Vector2(window.innerWidth, window.innerHeight)),
        uTopFadeBand: new THREE.Uniform(0),
        uTopFadeAmount: new THREE.Uniform(0),
      })),
    });
    this._res = new THREE.Vector2(window.innerWidth, window.innerHeight);
    this._band = { value: 0 };
    this._amount = { value: 0 };
    this._bandTarget = 0;
    this._amountTarget = 0;
  }
  updateFluidTexture(t) { this.uniforms.get('tFluid').value = t; }
  setActive(on) { this.uniforms.get('uFluidActive').value = on ? 1 : 0; }
  setTopFade(v) {
    const band = this.uniforms.get('uTopFadeBand'), amount = this.uniforms.get('uTopFadeAmount');
    if (v !== this._bandTarget) {
      this._bandTarget = v;
      gsap.to(this._band, { value: v, duration: 0.5, ease: 'power2.out', overwrite: 'auto', onUpdate: () => (band.value = this._band.value) });
    }
    const a = v > 0 ? 1 : 0;
    if (a !== this._amountTarget) {
      this._amountTarget = a;
      gsap.to(this._amount, { value: a, duration: 0.3, ease: 'power2.out', overwrite: 'auto', onUpdate: () => (amount.value = this._amount.value) });
    }
  }
  setSize(w, h) {
    this._res.set(w, h);
    this.uniforms.get('uResolution').value = this._res;
  }
  dispose() {
    gsap.killTweensOf(this._band);
    gsap.killTweensOf(this._amount);
    super.dispose();
  }
}

/**
 * vZ(renderer, element, overrides) — returns { effect, update(timeSeconds), resize(), destroy() }.
 * The site calls it with { showBackground:false, fluidColor:"#352d3d", distortion:.2, blend:1.5, asciiIntensity:.1 }.
 */
export function createFluid(renderer, element, overrides = {}) {
  const cfg = { ...FLUID_DEFAULTS, ...overrides };
  const size = { width: element.clientWidth || window.innerWidth, height: element.clientHeight || window.innerHeight };
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mats = makeMaterials(size, cfg);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mats.advection);
  quad.frustumCulled = false;
  scene.add(quad);

  const type = THREE.HalfFloatType;
  const dye = makeDoubleTarget(cfg.dyeRes, cfg.dyeRes, { type, minFilter: THREE.LinearFilter });
  const velocity = makeDoubleTarget(cfg.simRes, cfg.simRes, { type, minFilter: THREE.LinearFilter });
  const pressure = makeDoubleTarget(cfg.simRes, cfg.simRes, { type, minFilter: THREE.NearestFilter });
  const divergence = makeTarget(cfg.simRes, cfg.simRes, { type, minFilter: THREE.NearestFilter });
  const curl = makeTarget(cfg.simRes, cfg.simRes, { type, minFilter: THREE.NearestFilter });
  const pointer = trackPointer(element, cfg.force);

  const effect = new FluidEffect({
    blend: cfg.blend, intensity: cfg.intensity, distortion: cfg.distortion, rainbow: cfg.rainbow,
    fluidColor: cfg.fluidColor, backgroundColor: cfg.backgroundColor, showBackground: cfg.showBackground,
    blendFunction: cfg.blendFunction, chromaticAberration: cfg.chromaticAberration,
    asciiIntensity: cfg.asciiIntensity, tFluid: dye.read.texture,
  });

  const pointerVec = new THREE.Vector2();
  const colorVec = new THREE.Vector3();
  let idleFrames = 0;
  const IDLE_LIMIT = 120, STEP = 1 / 60, EPS = 0.001, MAX_SPLATS = 8;
  let acc = 0, lastT = -1;

  const use = (k) => { quad.material = mats[k]; };
  const set = (k, u, v) => { const m = mats[k]; if (m?.uniforms?.[u]) m.uniforms[u].value = v; };
  const draw = (target) => {
    if (target && 'write' in target) {
      renderer.setRenderTarget(target.write); renderer.clear(); renderer.render(scene, camera); target.swap();
    } else {
      renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, camera);
    }
  };

  function update(time) {
    if (lastT >= 0) acc += time - lastT;
    lastT = time;
    if (acc < STEP - EPS) return;
    acc = Math.min(acc - STEP, STEP);

    const prevTarget = renderer.getRenderTarget();
    const stack = pointer.splatStack;
    if (stack.length > 0) { idleFrames = 0; effect.setActive(true); }
    else if (++idleFrames > IDLE_LIMIT) { effect.setActive(false); return; }
    if (stack.length > MAX_SPLATS) stack.splice(0, stack.length - MAX_SPLATS);
    if (stack.length > 0) { use('splat'); set('splat', 'uRadius', cfg.radius / 100); }
    for (let i = stack.length - 1; i >= 0; i--) {
      const s = stack[i];
      set('splat', 'uTarget', velocity.read.texture);
      set('splat', 'uPointer', pointerVec.set(s.mouseX, s.mouseY));
      set('splat', 'uColor', colorVec.set(s.velocityX, s.velocityY, 10));
      draw(velocity);
      set('splat', 'uTarget', dye.read.texture);
      draw(dye);
      stack.pop();
    }
    use('curl'); set('curl', 'uVelocity', velocity.read.texture); draw(curl);
    use('vorticity'); set('vorticity', 'uVelocity', velocity.read.texture); set('vorticity', 'uCurl', curl.texture);
    set('vorticity', 'uCurlValue', cfg.curl); draw(velocity);
    use('divergence'); set('divergence', 'uVelocity', velocity.read.texture); draw(divergence);
    use('clear'); set('clear', 'uTexture', pressure.read.texture); set('clear', 'uClearValue', dissipate(cfg.pressure, 1 / 60)); draw(pressure);
    use('pressure'); set('pressure', 'uDivergence', divergence.texture);
    for (let i = 0; i < cfg.swirl; i++) { set('pressure', 'uPressure', pressure.read.texture); draw(pressure); }
    use('gradientSubstract'); set('gradientSubstract', 'uPressure', pressure.read.texture);
    set('gradientSubstract', 'uVelocity', velocity.read.texture); draw(velocity);
    use('advection'); set('advection', 'uVelocity', velocity.read.texture); set('advection', 'uSource', velocity.read.texture);
    set('advection', 'uDissipation', dissipate(cfg.velocityDissipation, 1 / 60)); draw(velocity);
    set('advection', 'uSource', dye.read.texture); set('advection', 'uDissipation', dissipate(cfg.densityDissipation, 1 / 60)); draw(dye);
    effect.updateFluidTexture(dye.read.texture);
    renderer.setRenderTarget(prevTarget);
  }

  function resize() {
    const w = element.clientWidth || window.innerWidth, h = element.clientHeight || window.innerHeight;
    const aspect = w / h, n = cfg.simRes;
    for (const m of Object.values(mats)) {
      if (m.uniforms?.texelSize) m.uniforms.texelSize.value.set(1 / (n * aspect), 1 / n);
      if (m.uniforms?.aspectRatio) m.uniforms.aspectRatio.value = aspect;
    }
    effect.setSize(w, h);
  }

  function destroy() {
    pointer.dispose(); dye.dispose(); velocity.dispose(); pressure.dispose(); divergence.dispose(); curl.dispose();
    for (const m of Object.values(mats)) m.dispose();
    quad.geometry.dispose();
  }

  return { effect, update, resize, destroy, getVelocityTexture: () => velocity.read.texture };
}
