// Little lights for the wish moment, drawn on top of the scene with additive glow:
//
//   motes — small glowing specks that fly along a path (meadow specks gathering round the
//           cake while she holds; the candle flames rising to the sky; the dandelion seed
//           that floats away and becomes the star)
//   star  — her wish, waiting in the sky: a soft halo with a gentle twinkle and four fine
//           rays. In the second story it drifts down and the butterfly comes out of it.
//
// Everything lives in world space; positions are updated on the CPU (only a few dozen).
import * as THREE from 'three';

const MAX = 96; // motes (+1 star)

const vertexShader = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
attribute vec3 aColor;
attribute float aStar;
uniform float uViewH;
varying float vAlpha;
varying vec3 vColor;
varying float vStar;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  // world-size sprites
  gl_PointSize = aSize * projectionMatrix[1][1] * uViewH * 0.5 / max(-mv.z, 0.1);
  vAlpha = aAlpha;
  vColor = aColor;
  vStar = aStar;
}`;

const fragmentShader = /* glsl */ `
uniform float uTime;
varying float vAlpha;
varying vec3 vColor;
varying float vStar;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float core = exp(-r * r * 22.0);
  float halo = exp(-r * r * 4.5) * 0.45;
  float a = core + halo;
  if (vStar > 0.5) {
    // four fine rays, slowly turning, and a twinkle
    float ang = 0.35 * sin(uTime * 0.3);
    vec2 q = mat2(cos(ang), -sin(ang), sin(ang), cos(ang)) * p;
    float rays = exp(-abs(q.x) * 38.0) * (1.0 - smoothstep(0.0, 1.0, abs(q.y)))
               + exp(-abs(q.y) * 38.0) * (1.0 - smoothstep(0.0, 1.0, abs(q.x)));
    float tw = 0.82 + 0.18 * sin(uTime * 2.3) * sin(uTime * 3.7 + 1.0);
    a = (core * 1.3 + halo * 0.8 + rays * 0.55) * tw;
  }
  gl_FragColor = vec4(vColor * a * vAlpha, 1.0);
}`;

const ease = (t) => t * t * (3 - 2 * t);
const _v = new THREE.Vector3();

export class WishLights {
  /** @param {THREE.WebGLRenderer} renderer used for the sprite scale (drawing-buffer height) */
  constructor(renderer) {
    this.renderer = renderer;
    const n = MAX + 1;
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.color = new Float32Array(n * 3);
    const star = new Float32Array(n);
    star[MAX] = 1;
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.color, 3));
    g.setAttribute('aStar', new THREE.BufferAttribute(star, 1));
    this.uniforms = { uViewH: { value: 800 }, uTime: { value: 0 } };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader, fragmentShader,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
    this.motes = []; // active motes: {i, from, to, ctrl, t, dur, size, color, sway, onDone, fadeIn, fadeOut}
    this.free = [...Array(MAX).keys()];
    // The star: s.visible 0..1 (fades), s.pop extra size for the flash, s.pos world position.
    this.star = { pos: new THREE.Vector3(), visible: 0, pop: 0, size: 2.2, tween: null };
    this.color.set([1, 0.93, 1], MAX * 3);
  }

  get object() {
    return this.points;
  }

  /**
   * Fly a mote from `from` to `to` along a curve.
   * @param {object} o
   * @param {THREE.Vector3} o.from
   * @param {THREE.Vector3|(()=>THREE.Vector3)} o.to target (a function follows a moving target)
   * @param {number} [o.dur] seconds
   * @param {number} [o.size] world size of the glow
   * @param {number[]} [o.color] linear rgb
   * @param {number} [o.arc] how high the curve bows up (world units)
   * @param {number} [o.swirl] sideways spiral amount (world units)
   * @param {number} [o.sway] gentle floating wobble (world units), e.g. a drifting seed
   * @param {boolean} [o.fadeOut] fade away on arrival (else arrives at full brightness)
   * @param {()=>void} [o.onDone]
   */
  mote({ from, to, dur = 2, size = 0.5, color = [1, 0.85, 0.55], arc = 0, swirl = 0, sway = 0, fadeOut = false, onDone } = {}) {
    const i = this.free.pop();
    if (i == null) return null;
    const m = { i, from: from.clone(), to, dur, t: 0, size, color, arc, swirl, sway, fadeOut, onDone, phase: Math.random() * 6.28, dead: false };
    this.color.set(color, i * 3);
    this.motes.push(m);
    return m;
  }

  /** Fade every mote out quickly (e.g. she let go before the wish was made). */
  releaseAll(seconds = 0.6) {
    for (const m of this.motes) {
      m.releasing = m.releasing ?? seconds;
      m.onDone = null;
    }
  }

  /** Show the star at `pos` (flash = a bright pop as it is born). */
  showStar(pos, { flash = false, fade = 0.6 } = {}) {
    const s = this.star;
    s.tween?.kill?.();
    s.pos.copy(pos);
    s.fadeTo = 1;
    s.fadeRate = 1 / Math.max(0.01, fade);
    if (flash) s.pop = 1;
  }

  /** Fade the star away (and pop it first if burst). */
  hideStar({ burst = false, fade = 0.6 } = {}) {
    const s = this.star;
    if (burst) s.pop = 1.4;
    s.fadeTo = 0;
    s.fadeRate = 1 / Math.max(0.01, fade);
  }

  get starVisible() {
    return (this.star.fadeTo ?? 0) > 0.5;
  }

  /**
   * Glide the star to `pos` over `dur` seconds (a soft arc), then call onDone.
   */
  moveStar(pos, dur, onDone) {
    const s = this.star;
    s.move = { from: s.pos.clone(), to: pos.clone(), t: 0, dur, onDone };
  }

  update(dt, time) {
    this.uniforms.uTime.value = time;
    this.uniforms.uViewH.value = this.renderer.getDrawingBufferSize(_v2).y;

    for (const m of this.motes) {
      m.t += dt;
      const k = Math.min(1, m.t / m.dur), e = ease(k);
      const to = typeof m.to === 'function' ? m.to() : m.to;
      _v.lerpVectors(m.from, to, e);
      _v.y += Math.sin(Math.PI * k) * m.arc;
      if (m.swirl) {
        const a = m.phase + k * Math.PI * 3;
        _v.x += Math.cos(a) * m.swirl * (1 - k);
        _v.z += Math.sin(a) * m.swirl * (1 - k);
      }
      if (m.sway) {
        _v.x += Math.sin(time * 1.3 + m.phase) * m.sway * (1 - k * 0.7);
        _v.y += Math.sin(time * 2.1 + m.phase * 1.7) * m.sway * 0.5 * (1 - k * 0.7);
      }
      this.pos.set([_v.x, _v.y, _v.z], m.i * 3);
      let a = Math.min(1, m.t / 0.35);
      if (m.fadeOut) a *= 1 - Math.max(0, (k - 0.75) / 0.25);
      if (m.releasing != null) {
        m.releasing -= dt;
        a *= Math.max(0, m.releasing / 0.6);
        if (m.releasing <= 0) m.dead = true;
      }
      this.alpha[m.i] = a * (0.85 + 0.15 * Math.sin(time * 9 + m.phase));
      this.size[m.i] = m.size;
      if (k >= 1 && !m.dead) {
        m.dead = true;
        m.onDone?.();
      }
    }
    for (const m of this.motes) if (m.dead) { this.alpha[m.i] = 0; this.free.push(m.i); }
    this.motes = this.motes.filter((m) => !m.dead);

    // Star.
    const s = this.star;
    if (s.move) {
      const mv = s.move;
      mv.t += dt;
      const k = Math.min(1, mv.t / mv.dur), e = ease(k);
      s.pos.lerpVectors(mv.from, mv.to, e);
      s.pos.y += Math.sin(Math.PI * k) * 1.2;
      if (k >= 1) { s.move = null; mv.onDone?.(); }
    }
    const target = s.fadeTo ?? 0;
    s.visible += Math.sign(target - s.visible) * Math.min(Math.abs(target - s.visible), dt * (s.fadeRate ?? 2));
    s.pop = Math.max(0, s.pop - dt * 1.6);
    this.pos.set([s.pos.x, s.pos.y, s.pos.z], MAX * 3);
    this.alpha[MAX] = s.visible * (1 + s.pop * 1.5);
    this.size[MAX] = s.size * (1 + s.pop * 1.8);

    const g = this.points.geometry.attributes;
    g.position.needsUpdate = g.aSize.needsUpdate = g.aAlpha.needsUpdate = g.aColor.needsUpdate = true;
  }
}

const _v2 = new THREE.Vector2();
