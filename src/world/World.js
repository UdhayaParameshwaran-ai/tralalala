// Assembly of the hero world — port of the outdoor half of class `Sie`
// (init order, lights, fog, per-frame update and water reflection pass).
// The camera is driven externally by CameraRig.
import * as THREE from 'three';
import { SCENE, WATER, QUALITY, NIGHT, PARTICLES as K } from '../config.js';
import { FigureGlow } from '../post/Glow.js';
import { setLoaderRenderer } from '../loaders.js';
import { Wind } from './Wind.js';
import { Sky } from './Sky.js';
import { Moon } from './Moon.js';
import { Mountains } from './Mountains.js';
import { Atmosphere } from './Atmosphere.js';
import { WaterReflection } from './WaterReflection.js';
import { GrassField } from './grass/GrassField.js';
import { Particles } from '../particles/Particles.js';
import { EnergyBurst, FloorRipple } from './EnergyBurst.js';

export class World {
  constructor(renderer) {
    this.renderer = renderer;
    setLoaderRenderer(renderer);
    this.time = 0;
    this.mouse = new THREE.Vector2();
    this.burstIntensity = 0;
    this.reflectionInterval = QUALITY.reflectionEveryNthFrame / 60;
    this.reflectionAccum = this.reflectionInterval;
    this._savedGrassCounts = [];
    this._reflectionHide = null;
  }

  /** onProgress(0..1) is called as each stage completes. */
  async init(onProgress = () => {}) {
    const steps = 6;
    let done = 0;
    const tick = () => onProgress(++done / steps);

    this.scene = new THREE.Scene();
    this.setupCamera();
    this.wind = new Wind();

    this.sky = new Sky();
    this.scene.add(this.sky.init(this.renderer));
    this.moon = new Moon(); // a round disc facing the camera; the sky draws only its glow
    this.scene.add(this.moon.mesh);
    this.initLight();
    tick();

    this.mountains = new Mountains();
    this.scene.add(await this.mountains.init());
    tick();

    const waterY = SCENE.FLOOR_Y + WATER.WATER_LEVEL * SCENE.HEIGHT_SCALE;
    this.waterReflection = new WaterReflection(waterY, WATER.REFLECTION_RESOLUTION, window.innerWidth / window.innerHeight);

    this.grassField = new GrassField({
      tile: { baseY: SCENE.FLOOR_Y },
      heightMap: { src: '/water_map.png', worldSize: 256, heightScale: SCENE.HEIGHT_SCALE },
      grassTexture: '/grass_text/grassbushcc008.ktx2',
      flowerTextures: ['/grass_text/grassbushcc005.ktx2', '/grass_text/grassbushcc006.ktx2'],
    });
    this.grassGroup = await this.grassField.init(this.wind, this.waterReflection, this.renderer);
    this.grassGroup.position.z = SCENE.GRASS_GROUP_Z;
    this.scene.add(this.grassGroup);
    tick();

    this.atmosphere = new Atmosphere(this.wind);
    this.scene.add(this.atmosphere.init());
    tick();

    this.particles = new Particles(this.renderer, this.mouse);
    this.scene.add(await this.particles.init());

    // Floor ripple + energy burst (enabled by the intro when it completes)
    this.floorRipple = new FloorRipple();
    this.scene.add(this.floorRipple.init());
    this.energyBurst = new EnergyBurst();
    const burstMesh = this.energyBurst.init();
    burstMesh.position.copy(this.particles.points.position);
    this.scene.add(burstMesh);
    this.energyBurst.setSourcePositions(this.particles.getTargetData());
    tick();

    this.scene.fog = new THREE.FogExp2(SCENE.FOG_COLOR, SCENE.FOG_DENSITY);
    // Bloom for the figure made of light (her parts are on GLOW_LAYER).
    this.glow = new FigureGlow(this.renderer, this.scene, this.camera);
    this._dayFog = this.scene.fog.color.clone();
    this._nightFog = new THREE.Color(NIGHT.fogColor);
    this._dayKey = this.directionalLight.color.clone();
    this._nightKey = new THREE.Color(NIGHT.directionalColor);
    this.night = 0;
    // Compile every material up front so the entrance doesn't hitch.
    this.renderer.compile(this.scene, this.camera);
    tick();
  }

  setupCamera() {
    this.camera = new THREE.PerspectiveCamera(SCENE.CAMERA_FOV, window.innerWidth / window.innerHeight, SCENE.CAMERA_NEAR, SCENE.CAMERA_FAR);
    this.camera.rotation.y = Math.PI;
    this.camera.position.set(...SCENE.CAMERA_POSITION);
    this.camera.lookAt(0, 0, 0);
  }

  initLight() {
    this.directionalLight = new THREE.DirectionalLight(SCENE.DIRECTIONAL_COLOR, SCENE.DIRECTIONAL_INTENSITY);
    this.directionalLight.position.set(...SCENE.DIRECTIONAL_POSITION);
    this.scene.add(this.directionalLight);
    this.ambientLight = new THREE.AmbientLight(SCENE.AMBIENT_COLOR, SCENE.AMBIENT_INTENSITY);
    this.scene.add(this.ambientLight);
  }

  /**
   * 0 = day (the hero's lilac twilight), 1 = night: dark starry sky, night meadow and lake,
   * dim cool light. Cheap enough to call while scrolling.
   */
  setNight(v) {
    v = Math.min(1, Math.max(0, v));
    if (v === this.night) return;
    this.night = v;
    const lerp = THREE.MathUtils.lerp;
    this.sky.setNight(v);
    this.grassField.setNightMix(v);
    this.scene.fog.color.lerpColors(this._dayFog, this._nightFog, v);
    this.directionalLight.color.lerpColors(this._dayKey, this._nightKey, v);
    this.directionalLight.intensity = lerp(SCENE.DIRECTIONAL_INTENSITY, NIGHT.directionalIntensity, v);
    this.ambientLight.intensity = lerp(SCENE.AMBIENT_INTENSITY, NIGHT.ambientIntensity, v);
    this.glow.setNight(v);
    this.onNight?.(v);
  }

  /**
   * The moon: where it is, its phase and how much of it has appeared (also its path of
   * light on the lake).
   * @param {THREE.Vector3} dir towards it (unit vector)
   * @param {number} phase radians: 0 new, PI full, 2PI new again
   * @param {number} show 0..1
   */
  setMoon(dir, phase, show) {
    this.sky.setMoon(dir, phase, show);
    this.moon.set(dir, phase, show);
    this.moon.setSky(this.sky.material.uniforms.uSkyColor.value);
    const lit = 0.5 - 0.5 * Math.cos(phase);
    this.grassField.setMoon(dir, show * (0.15 + 0.85 * lit));
  }

  /** The site turns the 2 s energy pulse on once the entrance completes. */
  setEnergyEnabled(on) {
    this.energyEnabled = on;
  }

  /**
   * Fire one energy burst + lake ripple right now.
   * @param {number} [waves] how many ripple rings (staggered 0.18 s apart)
   */
  fireBurst(waves = 1) {
    this.energyBurst.spawnBatch(this.time);
    this.energyBurst.pulseIntensity = 1;
    for (let i = 0; i < waves; i++) this.floorRipple.triggerWave(this.time + i * 0.18);
  }

  /** World position of the particle figure (camera rig looks at / orbits this). */
  get particlesPosition() {
    return this.particles.points.position;
  }

  onPointerMove(event) {
    this.mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    this.mouse.y = -(event.clientY / window.innerHeight) * 2 + 1;
    this.particles?.onPointerMove(event);
  }

  onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.waterReflection.resize(this.camera.aspect);
    this.particles.onResize();
    this.atmosphere.onResize();
    this.grassField.onResize?.();
    this.glow.resize();
  }

  /** Extra objects (e.g. WebGL hero text) that must be hidden from the water reflection. */
  addReflectionHidden(obj) {
    this._extraHidden = this._extraHidden ?? [];
    this._extraHidden.push(obj);
    this._reflectionHide = null;
  }

  reflectionHideList() {
    if (!this._reflectionHide) {
      const grass = this.grassField.getGrassMeshes();
      this._reflectionHide = [this.grassField.getWaterMesh(), grass[1], this.particles.points, ...(this._extraHidden ?? [])].filter(Boolean);
    }
    return this._reflectionHide;
  }

  /** Per-frame: reflection pass (with decimated grass) then simulation updates. Camera must already be placed. */
  animate(dt) {
    this.reflectionAccum = Math.min(this.reflectionAccum + dt, this.reflectionInterval);
    if (this.reflectionAccum >= this.reflectionInterval - 0.001) {
      this.reflectionAccum = 0;
      const grass = this.grassField.getGrassMeshes();
      for (let i = 0; i < grass.length; i++) {
        const g = grass[i].geometry;
        this._savedGrassCounts[i] = g.instanceCount;
        g.instanceCount = Math.ceil(g.instanceCount / 12);
      }
      this.waterReflection.render(this.renderer, this.scene, this.camera, this.reflectionHideList());
      for (let i = 0; i < grass.length; i++) grass[i].geometry.instanceCount = this._savedGrassCounts[i];
    }
    this.update(dt);
  }

  update(dt) {
    this.time += dt;
    this.wind.update(this.time);
    this.grassField.update(this.time, this.camera);
    this.atmosphere.update(this.camera);

    // The periodic 2 s pulse only fires when energy is enabled, but the sparks and
    // ripple always animate so manual bursts (fireBurst) work at any time.
    const interacting = this.particles.isInteractingWithShape;
    const [burst, fired] = this.energyBurst.update(this.time, dt, this.renderer.getPixelRatio(), interacting || !this.energyEnabled, interacting);
    if (fired) {
      this.floorRipple.triggerWave(this.time);
      this.onBurst?.();
    }
    this.floorRipple.update(this.time);
    this.burstIntensity = burst;

    const pulse = 1 + this.burstIntensity * K.PULSE_AMPLITUDE;
    this.particles.update(dt, pulse, this.burstIntensity, this.camera);
    this.sky.update(this.time, this.camera);
    this.moon.update(this.camera, 2200, this.time); // just inside the sky dome (radius 2500)
  }
}
