// A single betta fish swimming in the lake.
//
// The water surface is a transparent plane that doesn't write depth, so the fish is drawn
// *after* it and made to look submerged instead: its colour sinks towards the lake colour
// with depth, soft caustics play over it, and it never breaks the surface. It wanders on
// its own: cruising, hovering with its fins rippling, the odd quick dart, and now and then
// rising to sip air, leaving a small ring on the water.
//
// The mesh is built here: a laterally flattened body, a big fan tail, long dorsal and anal
// fins and two trailing pelvic fins. A vertex shader swims it (a travelling body wave)
// and makes the fins flow.
import * as THREE from 'three';
import { WATER } from '../config.js';

export const BETTA = {
  CENTER: [5, -22], // world x, z of its home: the middle of the lake
  RADIUS: 12,
  // Now and then it swims over to the shore by the couple, lingers there facing them,
  // then heads back out. Spots are beside them (right in front would be hidden behind
  // them from the final camera).
  SHORE: {
    SPOTS: [[26, -6], [30, -7], [-6, -1], [-12, -2]],
    EVERY: [16, 30], // seconds between visits
    FIRST: [6, 12], // the first visit comes sooner
    STAY: [4, 8], // seconds it lingers
    MIN_DEPTH: 0.8,
    WATCH: [14, 22], // what it turns to face while there (where the man sits)
  },
  MIN_DEPTH: 1.1, // only goes where the water is at least this deep
  SIZE: 1.6, // world units per fish unit (head to tail tip ≈ 1.8 fish units)
  SWIM_DEPTH: [0.35, 1.0], // how far below the surface it usually swims
  CRUISE: 0.9, // world units / s
  // Colours (linear): a violet-blue body that blushes to magenta and lilac in the fins.
  BODY: [0.16, 0.12, 0.62], BODY_SHEEN: [0.35, 0.55, 1.0],
  FIN: [0.62, 0.12, 0.6], FIN_EDGE: [0.95, 0.72, 1.0],
};

// ---- geometry (fish space: head towards +x, y up, z to its right; length ≈ 1.8) ------

/** Push a quad grid (u, v ∈ [0,1]) through `fn(u, v) → [x, y, z, edge]`. */
function grid(nu, nv, fn, part, out) {
  const base = out.pos.length / 3;
  for (let j = 0; j <= nv; j++) {
    for (let i = 0; i <= nu; i++) {
      const [x, y, z, edge] = fn(i / nu, j / nv);
      out.pos.push(x, y, z);
      out.part.push(part);
      out.edge.push(edge);
      out.ray.push(i / nu);
    }
  }
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      out.idx.push(a, c, b, b, c, d);
    }
  }
}

function buildFishGeometry() {
  const out = { pos: [], part: [], edge: [], ray: [], idx: [] };
  const L0 = 0.55, L1 = -0.5; // body from the snout (x = L0) to the tail base (x = L1)
  // Body cross-section radius along its length (t: 0 snout → 1 tail base).
  const rad = (t) => 0.2 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.94)), 0.75) * (1 - 0.55 * t) + 0.025;
  grid(36, 18, (u, v) => {
    const t = u, x = L0 + (L1 - L0) * t, a = v * Math.PI * 2;
    const r = rad(t);
    return [x, Math.cos(a) * r * 1.05 + 0.01 * (1 - t), Math.sin(a) * r * 0.55, 0];
  }, 0, out);

  // Eyes: two small dark discs (part 2) a little proud of the head.
  for (const side of [1, -1]) {
    grid(10, 2, (u, v) => {
      const a = u * Math.PI * 2, r = 0.042 * v;
      return [0.42 + Math.cos(a) * r, 0.05 + Math.sin(a) * r, side * (0.093 + 0.004 * (1 - v))];
    }, 2, out);
  }

  // Caudal fin: a big ruffled fan from the tail base.
  grid(28, 10, (u, v) => {
    const a = (u - 0.5) * 2.3; // spread angle
    const reach = 0.85 * (1 + 0.1 * Math.cos(u * Math.PI * 9)) * (0.85 + 0.15 * Math.cos((u - 0.5) * 2.4));
    const r = 0.04 + v * reach;
    return [L1 + 0.02 - Math.cos(a) * r, Math.sin(a) * r * 0.95, 0, v];
  }, 1, out);

  // Dorsal fin: rises along the back and streams out over the tail.
  grid(20, 8, (u, v) => {
    const x = 0.08 + (L1 - 0.45 - 0.08) * u;
    const tb = Math.min(1, (L0 - x) / (L0 - L1));
    const y0 = rad(tb) * 1.05 - 0.02;
    const h = (0.12 + 0.42 * u) * Math.sin(Math.PI * (0.08 + 0.92 * Math.min(1, u * 1.15)) * 0.5 + 0.0001);
    return [x - v * 0.18 * u, y0 + v * h, 0, v];
  }, 1, out);

  // Anal fin: long and flowing beneath, trailing back past the tail base.
  grid(22, 8, (u, v) => {
    const x = 0.22 + (L1 - 0.4 - 0.22) * u;
    const tb = Math.min(1, (L0 - x) / (L0 - L1));
    const y0 = -rad(tb) * 1.05 + 0.02;
    const h = (0.16 + 0.38 * u) * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, u * 1.1)) ** 0.5);
    return [x - v * 0.22 * (0.3 + u), y0 - v * h, 0, v];
  }, 1, out);

  // Pelvic fins: two long, thin streamers under the chest.
  for (const side of [1, -1]) {
    grid(2, 8, (u, v) => {
      const w = 0.035 * (1 - v * 0.7);
      return [0.28 - v * 0.2 + (u - 0.5) * w, -0.15 - v * 0.36, side * (0.04 + v * 0.05), v];
    }, 1, out);
  }

  // Pectoral fins: small clear fans behind the gills.
  for (const side of [1, -1]) {
    grid(6, 3, (u, v) => {
      const a = (u - 0.5) * 1.4, r = v * 0.13;
      return [0.3 - Math.cos(a) * r, -0.02 + Math.sin(a) * r, side * (0.1 + r * 0.6), v];
    }, 1, out);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(out.part, 1));
  g.setAttribute('aEdge', new THREE.Float32BufferAttribute(out.edge, 1));
  g.setAttribute('aRay', new THREE.Float32BufferAttribute(out.ray, 1));
  g.setIndex(out.idx);
  g.computeVertexNormals();
  return g;
}

const vertexShader = /* glsl */ `
uniform float uTime, uPhase, uAmp, uTurn, uFlutter;
attribute float aPart, aEdge, aRay;
varying float vPart, vEdge, vAlong, vRay;
varying vec3 vNormalW, vWorld, vViewDir;
#include <fog_pars_vertex>

void main() {
  vec3 p = position;
  // 0 at the snout → 1 at the tail base → ~2 at the tail tip.
  float s = clamp((0.55 - p.x) / 1.05, 0.0, 2.2);
  vAlong = s;
  // Travelling body wave, stronger towards the tail, plus a bend into turns.
  float wave = sin(uPhase - s * 3.2) * uAmp * (0.05 + 0.22 * s * s) + uTurn * s * s * 0.18;
  p.z += wave;
  // Fins ripple on their own and trail behind the motion.
  float fin = step(0.5, aPart) * step(aPart, 1.5);
  float e = aEdge * fin;
  p.z += e * (sin(uTime * 3.1 + p.x * 7.0 + p.y * 5.0) * 0.07 + sin(uTime * 1.7 + p.y * 9.0) * 0.04) * uFlutter;
  p.y += e * sin(uTime * 2.3 + p.x * 6.0) * 0.025 * uFlutter;
  p.x += e * (0.03 - 0.03 * cos(uTime * 2.0 + p.y * 4.0)) * uFlutter;

  vPart = aPart;
  vEdge = aEdge;
  vRay = aRay;
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  vViewDir = cameraPosition - world.xyz;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const fragmentShader = /* glsl */ `
uniform float uTime, uWaterY, uPresence;
uniform float uDim;
uniform vec3 uBody, uSheen, uFin, uFinEdge, uWater;
varying float vPart, vEdge, vAlong, vRay;
varying vec3 vNormalW, vWorld, vViewDir;
#include <fog_pars_fragment>

float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y);
}

void main() {
  vec3 N = normalize(vNormalW);
  vec3 V = normalize(vViewDir);
  if (!gl_FrontFacing) N = -N;
  float facing = abs(dot(N, V));
  float light = 0.55 + 0.45 * clamp(N.y * 0.5 + 0.5, 0.0, 1.0);

  vec3 col; float alpha;
  if (vPart < 0.5) {
    // Body: violet-blue scales with an iridescent sheen at grazing angles.
    float scales = 0.85 + 0.15 * n2(vec2(vAlong * 38.0, vWorld.y * 40.0));
    float sheen = pow(1.0 - facing, 2.0);
    // Darker back, paler belly, blushing towards the tail.
    float belly = smoothstep(0.15, -0.9, N.y);
    col = mix(uBody, uFin, smoothstep(0.55, 1.0, vAlong) * 0.7) * scales * light;
    col = mix(col, uSheen * 0.7, belly * 0.25);
    col += uSheen * sheen * 0.55;
    alpha = 0.95;
  } else if (vPart < 1.5) {
    // Fins: blush from the body colour to pale lilac edges, with fine rays.
    // Fine rays fanning out from the fin base, fading towards the soft edge.
    float rays = 1.0 - 0.13 * smoothstep(0.3, 1.0, sin(vRay * 150.0)) * (1.0 - vEdge * 0.6);
    col = mix(mix(uBody, uFin, 0.75), uFin, smoothstep(0.0, 0.4, vEdge));
    col = mix(col, uFinEdge, smoothstep(0.55, 1.0, vEdge)) * rays * (0.7 + 0.3 * light);
    alpha = mix(0.82, 0.38, vEdge * vEdge);
  } else {
    col = vec3(0.02, 0.01, 0.04); // eye
    alpha = 1.0;
  }

  // Under water: caustics, then sink towards the lake colour with depth.
  float d = max(uWaterY - vWorld.y, 0.0);
  float c = n2(vWorld.xz * 2.2 + vec2(uTime * 0.6, uTime * 0.4)) * n2(vWorld.xz * 3.1 - vec2(uTime * 0.5, -uTime * 0.3));
  col += vec3(0.9, 0.8, 1.0) * smoothstep(0.25, 0.6, c) * 0.35 * exp(-d * 0.8);
  float sink = clamp(0.2 + d * 0.22, 0.0, 0.8);
  col = mix(col, uWater, sink);
  alpha *= (1.0 - sink * 0.45) * uPresence;
  col *= uDim; // night: it is only a dim shape in the dark water

  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

// A ring on the water where it sips air.
const ringVertex = /* glsl */ `
varying vec2 vUv;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const ringFragment = /* glsl */ `
uniform float uLife;
varying vec2 vUv;
#include <fog_pars_fragment>
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float band = smoothstep(0.08, 0.0, abs(r - uLife)) + 0.6 * smoothstep(0.06, 0.0, abs(r - uLife * 0.6));
  float a = band * (1.0 - uLife) * 0.55;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vec3(0.93, 0.86, 1.0), a);
  #include <fog_fragment>
}`;

export class Betta {
  /**
   * @param {object} o
   * @param {(x:number, z:number)=>number} o.height terrain height lookup (world y)
   * @param {number} o.waterY world y of the water surface
   */
  constructor({ height, waterY }) {
    this.height = height;
    this.waterY = waterY;
    const C = BETTA;
    this.uniforms = {
      ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uTime: { value: 0 }, uPhase: { value: 0 }, uAmp: { value: 1 }, uTurn: { value: 0 }, uFlutter: { value: 1 },
      uWaterY: { value: waterY }, uPresence: { value: 1 }, uDim: { value: 1 },
      uBody: { value: new THREE.Color(...C.BODY) }, uSheen: { value: new THREE.Color(...C.BODY_SHEEN) },
      uFin: { value: new THREE.Color(...C.FIN) }, uFinEdge: { value: new THREE.Color(...C.FIN_EDGE) },
      uWater: { value: new THREE.Color(WATER.SHALLOW_COLOR) },
    };
    this.mesh = new THREE.Mesh(buildFishGeometry(), new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader, fragmentShader,
      transparent: true, depthWrite: true, side: THREE.DoubleSide, fog: true,
    }));
    this.mesh.renderOrder = 5; // after the water
    this.mesh.frustumCulled = false;
    this.mesh.scale.setScalar(C.SIZE);

    this.ring = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), uLife: { value: 1 } },
      vertexShader: ringVertex, fragmentShader: ringFragment, transparent: true, depthWrite: false, fog: true,
    }));
    this.ring.renderOrder = 6;
    this.ring.visible = false;

    this.group = new THREE.Group();
    this.group.add(this.mesh, this.ring);

    // Wandering state.
    this.pos = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.yaw = Math.random() * Math.PI * 2;
    this.pitch = 0;
    this.speed = 0;
    this.mode = 'cruise';
    this.modeTime = 0;
    this.phase = 0;
    this.turn = 0;
    this.ringLife = 1;
    this.clock = 0;
    this.nextShore = BETTA.SHORE.FIRST[0] + Math.random() * (BETTA.SHORE.FIRST[1] - BETTA.SHORE.FIRST[0]);
    const start = this._pickPoint();
    this.pos.copy(start);
    this._newTarget();
  }

  depthAt(x, z) {
    return this.waterY - this.height(x, z);
  }

  /** A random point in the wander area with deep enough water (falls back to the centre). */
  _pickPoint(out = new THREE.Vector3()) {
    const [cx, cz] = BETTA.CENTER;
    for (let i = 0; i < 40; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * BETTA.RADIUS;
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      const d = this.depthAt(x, z);
      if (d > BETTA.MIN_DEPTH) {
        const [d0, d1] = BETTA.SWIM_DEPTH;
        return out.set(x, this.waterY - Math.min(d - 0.4, d0 + Math.random() * (d1 - d0)), z);
      }
    }
    return out.set(cx, this.waterY - BETTA.SWIM_DEPTH[0], cz);
  }

  /** Head for a spot by the shore near the couple (false if none is reachable). */
  _goToShore() {
    const S = BETTA.SHORE;
    const [sx, sz] = S.SPOTS[Math.floor(Math.random() * S.SPOTS.length)];
    for (let i = 0; i < 30; i++) {
      const x = sx + (Math.random() - 0.5) * 5, z = sz + (Math.random() - 0.5) * 5;
      const d = this.depthAt(x, z);
      if (d > S.MIN_DEPTH) {
        this.target.set(x, this.waterY - Math.min(d - 0.3, 0.4), z);
        this.mode = 'toShore';
        this.modeTime = 0;
        return true;
      }
    }
    return false;
  }

  _scheduleShore() {
    const [a, b] = BETTA.SHORE.EVERY;
    this.nextShore = this.clock + a + Math.random() * (b - a);
  }

  _newTarget() {
    if (this.clock > this.nextShore && this.mode !== 'shore' && this._goToShore()) return;
    this._pickPoint(this.target);
    const r = Math.random();
    if (r < 0.14 && this.depthAt(this.pos.x, this.pos.z) > BETTA.MIN_DEPTH) {
      this.mode = 'breathe'; // rise to the surface for a sip of air, just ahead of where it is
      const fx = Math.cos(this.yaw), fz = -Math.sin(this.yaw);
      this.target.set(this.pos.x + fx * 1.5, this.waterY - 0.12, this.pos.z + fz * 1.5);
    } else if (r < 0.24) this.mode = 'dart';
    else this.mode = 'cruise';
    this.modeTime = 0;
  }

  _hover() {
    this.mode = 'hover';
    this.modeTime = 0;
    this.hoverFor = 1.5 + Math.random() * 3;
  }

  /** 0 = day, 1 = night: the fish dims with the lake. */
  setNight(v) {
    this.uniforms.uDim.value = 1 - 0.72 * v;
  }

  update(dt, time) {
    dt = Math.min(dt, 0.05);
    const C = BETTA;
    this.modeTime += dt;
    this.clock += dt;
    const near = this.mode === 'toShore' || this.mode === 'shore';

    const to = this.target.clone().sub(this.pos);
    const flat = Math.hypot(to.x, to.z);
    let want = C.CRUISE * (0.75 + 0.25 * Math.sin(time * 0.37));
    if (this.mode === 'hover') want = 0.06;
    if (this.mode === 'toShore') want = flat < 2.5 ? C.CRUISE * 0.6 : C.CRUISE * 1.6;
    if (this.mode === 'shore') want = 0.05;
    if (this.mode === 'dart') want = this.modeTime < 0.7 ? C.CRUISE * 3.2 : C.CRUISE;
    if (this.mode === 'breathe' && flat < 0.6) want = 0.15;
    this.speed += (want - this.speed) * (1 - Math.exp(-dt * (this.mode === 'dart' ? 6 : 1.6)));

    // Steer: turn towards the target, with a limited turn rate.
    const [wx, wz] = C.SHORE.WATCH;
    const wantYaw = this.mode === 'shore'
      ? Math.atan2(-(wz - this.pos.z), wx - this.pos.x) // turn to face them
      : Math.atan2(-to.z, to.x);
    let dy = wantYaw - this.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    const maxTurn = (this.mode === 'dart' ? 2.6 : 1.1) * dt;
    const turn = THREE.MathUtils.clamp(dy, -maxTurn, maxTurn);
    this.yaw += this.mode === 'hover' ? turn * 0.3 : this.mode === 'shore' ? turn * 0.6 : turn;
    this.turn += (turn / Math.max(dt, 1e-3) * 0.6 - this.turn) * (1 - Math.exp(-dt * 4));

    // Move forward; ease towards the target depth.
    const fx = Math.cos(this.yaw), fz = -Math.sin(this.yaw);
    const nx = this.pos.x + fx * this.speed * dt, nz = this.pos.z + fz * this.speed * dt;
    const minAhead = near ? C.SHORE.MIN_DEPTH * 0.7 : C.MIN_DEPTH * 0.6;
    if (this.depthAt(nx + fx * 0.8, nz + fz * 0.8) > minAhead) {
      this.pos.x = nx;
      this.pos.z = nz;
    } else if (this.clock > (this.blockedUntil ?? 0)) {
      // Shallows ahead: pick somewhere else (once; it turns away while it waits).
      this.blockedUntil = this.clock + 1.2;
      this.speed *= 0.5;
      if (near) {
        this._scheduleShore(); // can't get closer: give up this visit and head back out
        this.mode = 'cruise';
      }
      this._newTarget();
    } else this.speed *= 0.9;
    const prevY = this.pos.y;
    const floor = this.height(this.pos.x, this.pos.z) + 0.3;
    this.pos.y += (Math.max(this.target.y, floor) - this.pos.y) * (1 - Math.exp(-dt * 0.9));
    this.pos.y = Math.min(this.pos.y, this.waterY - 0.1);
    const vy = (this.pos.y - prevY) / Math.max(dt, 1e-3);
    this.pitch += (THREE.MathUtils.clamp(vy / Math.max(this.speed, 0.3), -0.6, 0.6) - this.pitch) * (1 - Math.exp(-dt * 3));

    // Arrived / done with this mode?
    if (this.mode === 'toShore' && flat < 1.2) {
      const [a, b] = C.SHORE.STAY;
      this.mode = 'shore';
      this.modeTime = 0;
      this.stayFor = a + Math.random() * (b - a);
    } else if (this.mode === 'shore') {
      if (this.modeTime > this.stayFor) {
        this._scheduleShore();
        this.mode = 'dart'; // a flick of the tail and it's off back to the middle
        this._pickPoint(this.target);
        this.modeTime = 0;
      }
    } else if (this.mode === 'hover' && this.modeTime > this.hoverFor) this._newTarget();
    else if (this.mode === 'breathe' && this.waterY - this.pos.y < 0.18 && this.ringLife >= 1 && this.modeTime > 0.5) {
      this.ring.position.set(this.pos.x + fx * 0.45 * C.SIZE, this.waterY + 0.03, this.pos.z + fz * 0.45 * C.SIZE);
      this.ringLife = 0;
      this._hover();
      this.target.y = this.waterY - C.SWIM_DEPTH[1];
    } else if (!near && this.mode !== 'hover' && this.mode !== 'breathe' && flat < 0.9) {
      if (Math.random() < 0.45) this._hover(); else this._newTarget();
    } else if (this.modeTime > (this.mode === 'toShore' ? 45 : 14)) this._newTarget();

    // Pose + shader.
    this.mesh.position.copy(this.pos);
    this.mesh.rotation.set(0, this.yaw, this.pitch, 'YXZ'); // nose up when rising
    const u = this.uniforms;
    this.phase += dt * (2.2 + this.speed * 5.0);
    u.uTime.value = time;
    u.uPhase.value = this.phase;
    u.uAmp.value = 0.35 + Math.min(this.speed, 3) * 0.45;
    u.uTurn.value = THREE.MathUtils.clamp(this.turn, -1.5, 1.5); // tail swings out of the turn
    u.uFlutter.value = this.mode === 'hover' || this.mode === 'shore' ? 1.3 : 1;

    if (this.ringLife < 1) {
      this.ringLife = Math.min(1, this.ringLife + dt / 1.8);
      this.ring.visible = true;
      this.ring.scale.setScalar(0.4 + this.ringLife * 2.2 * C.SIZE);
      this.ring.material.uniforms.uLife.value = this.ringLife;
    } else this.ring.visible = false;
  }
}
