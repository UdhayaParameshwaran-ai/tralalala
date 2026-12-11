// Ports of class `lee` (energy burst sparks shot out of the figure every 2 s)
// and class `ree` (the expanding ring ripple on the floor that accompanies it).
import * as THREE from 'three';
import { SCENE, PARTICLES as K } from '../config.js';
import { burstVertex, burstFragment, rippleVertex, rippleFragment } from './energyShaders.js';

export const ENERGY = {
  PARTICLE_COUNT: 3000, // jJ.high.energyParticleCount
  BURST_SPEED: 0.5,
  LIFETIME: 2.3,
  SPEED_MIN: 3,
  SPEED_MAX: 12,
  SIZE: 0.7,
  COLOR: K.BURST_COLOR,
  GLOW_COLOR: K.BURST_GLOW,
  SPAWN_BATCH: 1600,
  SCENE_PULSE_STRENGTH: 0.1,
};

export const RIPPLE = {
  PLANE_SIZE: 200,
  WAVE_DURATION: 1.2,
  WAVE_RADIUS: 50,
  WAVE_COLOR: K.RIPPLE_COLOR,
  GLOW_COLOR: 16777215,
  WAVE_COUNT: 4,
  Y_OFFSET: 8.1,
};

export class EnergyBurst {
  constructor() {
    const n = ENERGY.PARTICLE_COUNT;
    this.spawnTimes = new Float32Array(n).fill(-1);
    this.lifetimes = new Float32Array(n);
    this.velocities = new Float32Array(n * 3);
    this.spawnPositions = new Float32Array(n * 3);
    this.phases = new Float32Array(n);
    for (let i = 0; i < n; i++) this.phases[i] = Math.random();
    this.nextIndex = 0;
    this.prevBurstTriggered = false;
    this.pulseIntensity = 0;
    this.sourcePositions = null;
    this.mesh = null;
  }

  init() {
    const n = ENERGY.PARTICLE_COUNT;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSpawnTime', new THREE.BufferAttribute(this.spawnTimes, 1));
    g.setAttribute('aLifetime', new THREE.BufferAttribute(this.lifetimes, 1));
    g.setAttribute('aVelocity', new THREE.BufferAttribute(this.velocities, 3));
    g.setAttribute('aSpawnPos', new THREE.BufferAttribute(this.spawnPositions, 3));
    g.setAttribute('aPhase', new THREE.BufferAttribute(this.phases, 1));
    const m = new THREE.ShaderMaterial({
      uniforms: {
        time: { value: 0 },
        size: { value: ENERGY.SIZE },
        pixelRatio: { value: 1 },
        color: { value: new THREE.Color(ENERGY.COLOR) },
        glowColor: { value: new THREE.Color(ENERGY.GLOW_COLOR) },
      },
      vertexShader: burstVertex,
      fragmentShader: burstFragment,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    });
    this.mesh = new THREE.Points(g, m);
    this.mesh.frustumCulled = false;
    return this.mesh;
  }

  /** RGBA float target data of the particle figure (spawn points). */
  setSourcePositions(data) {
    this.sourcePositions = data;
  }

  spawnBatch(time) {
    if (!this.sourcePositions) return;
    const src = this.sourcePositions;
    const count = src.length / 4;
    for (let k = 0; k < ENERGY.SPAWN_BATCH; k++) {
      const i = this.nextIndex;
      const j = Math.floor(Math.random() * count);
      const x = src[j * 4], y = src[j * 4 + 1], z = src[j * 4 + 2];
      this.spawnPositions.set([x, y, z], i * 3);
      const len = Math.sqrt(x * x + y * y + z * z) + 0.001;
      const speed = ENERGY.SPEED_MIN + Math.random() * (ENERGY.SPEED_MAX - ENERGY.SPEED_MIN);
      this.velocities[i * 3] = (x / len + (Math.random() - 0.5) * 0.6) * speed;
      this.velocities[i * 3 + 1] = (y / len + (Math.random() - 0.5) * 0.6) * speed;
      this.velocities[i * 3 + 2] = (z / len + (Math.random() - 0.5) * 0.6) * speed;
      this.spawnTimes[i] = time;
      this.lifetimes[i] = ENERGY.LIFETIME * (0.6 + Math.random() * 0.8);
      this.phases[i] = Math.random();
      this.nextIndex = (i + 1) % ENERGY.PARTICLE_COUNT;
    }
    const g = this.mesh.geometry;
    for (const a of ['aSpawnTime', 'aLifetime', 'aVelocity', 'aSpawnPos', 'aPhase']) g.getAttribute(a).needsUpdate = true;
  }

  /**
   * Fires once per cycle (time*BURST_SPEED in 0.8–0.9), unless suppressed.
   * @returns [pulseIntensity, firedThisFrame]
   */
  update(time, dt, pixelRatio, suppressed, interacting = false) {
    if (!this.mesh) return [0, false];
    const u = this.mesh.material.uniforms;
    u.time.value = time;
    u.pixelRatio.value = pixelRatio;
    const phase = (time * ENERGY.BURST_SPEED) % 1;
    const inWindow = phase > 0.8 && phase < 0.9;
    let fired = false;
    if (inWindow && !this.prevBurstTriggered && !suppressed) {
      this.spawnBatch(time);
      this.pulseIntensity = 1;
      fired = true;
    }
    this.prevBurstTriggered = inWindow;
    if (interacting) this.pulseIntensity = 0;
    else this.pulseIntensity *= Math.pow(0.05, dt);
    return [this.pulseIntensity, fired];
  }
}

export class FloorRipple {
  constructor() {
    this.waveStartTimes = new Array(RIPPLE.WAVE_COUNT).fill(-1.2);
    this.waveIndex = 0;
    this.mesh = null;
  }

  init() {
    const geo = new THREE.PlaneGeometry(RIPPLE.PLANE_SIZE, RIPPLE.PLANE_SIZE, 1, 1);
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        time: { value: 0 },
        waveDuration: { value: RIPPLE.WAVE_DURATION },
        waveStartTimes: { value: [...this.waveStartTimes] },
        waveRadius: { value: RIPPLE.WAVE_RADIUS },
        planeSize: { value: RIPPLE.PLANE_SIZE },
        color: { value: new THREE.Color(RIPPLE.WAVE_COLOR) },
        glowColor: { value: new THREE.Color(RIPPLE.GLOW_COLOR) },
      },
      vertexShader: rippleVertex,
      fragmentShader: rippleFragment,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = SCENE.FLOOR_Y + RIPPLE.Y_OFFSET;
    this.mesh.visible = false;
    return this.mesh;
  }

  triggerWave(time) {
    this.waveStartTimes[this.waveIndex] = time;
    this.waveIndex = (this.waveIndex + 1) % RIPPLE.WAVE_COUNT;
  }

  update(time) {
    if (!this.mesh) return;
    let active = false;
    for (const s of this.waveStartTimes) {
      const p = (time - s) / RIPPLE.WAVE_DURATION;
      if (p > 0 && p < 1) { active = true; break; }
    }
    this.mesh.visible = active;
    if (!active) return;
    const u = this.mesh.material.uniforms;
    u.time.value = time;
    u.waveStartTimes.value = this.waveStartTimes;
  }
}

