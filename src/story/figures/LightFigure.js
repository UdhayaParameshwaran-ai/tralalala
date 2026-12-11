// The young woman as an illustration made of light — no 3D model.
//
// She is drawn here, in code, as flat white shapes (like a paper cut-out seen against the
// sky): skirt, back and shoulders, two arms, a head in profile turned to him, and long
// hair streaming in the meadow's wind. Every shape is the same white, so the joins never
// show and the parts can move like a puppet: she leans, tilts her head, looks up, lifts a
// hand as she talks, tucks her hair behind her ear. The bloom pass (src/post/Glow.js)
// turns the flat white into light. She always faces the camera (it stays behind them).
//
// Units: the outlines below are in centimetres (x = to the viewer's right, y = up, the
// origin on the ground under her); the figure itself is in metres like the other figures.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createSpiritMaterials } from './spiritMaterial.js';
import { GLOW_LAYER } from '../../post/Glow.js';

const CM = 0.01;

export const LIGHT_FIGURE = {
  WAIST: [0, 43], // the torso leans about this point
  NECK: [0.3, 77.5], // the head tilts about this point
  HEAD: [-1, 86.5], // centre of the head (its outline is drawn around this)
  SHOULDER: { L: [-15.6, 65.6], R: [15.6, 65.6] },
  ARM: { upper: 26, fore: 23, w: [5.4, 4.3, 3.3] }, // lengths, and widths shoulder / elbow / wrist
  LEAN: 0.035, // resting lean towards him (radians)
  HAIR: { WAVE: 0.03, STRANDS: 26 }, // wave height at the tips (metres), loose strands
  // Arm poses: [upper-arm angle, forearm angle, forearm length factor]. Angles are from
  // hanging straight down; + swings towards the viewer's right. A factor < 1 = the forearm
  // points towards / away from the viewer (it looks shorter).
  POSES: {
    rest: { L: [-0.13, -0.2, 1], R: [0.12, 0.2, 1] },
    lap: { L: [-0.2, 0.75, 0.55], R: [0.12, 0.2, 1] }, // left hand on her lap
    talk: { L: [-0.5, -2.45, 0.95], R: [0.12, 0.2, 1] }, // left hand lifted, palm up
    tuck: { L: [-0.13, -0.2, 1], R: [2.5, -1.5, 1] }, // right hand up, running through her hair
    point: { L: [-0.2, 0.75, 0.55], R: [1.95, 2.1, 1] }, // right hand towards the sky
  },
};

/** A flat shape from an outline drawn in centimetres. */
function shape(draw, segments = 14) {
  const s = new THREE.Shape();
  draw(s);
  const g = new THREE.ShapeGeometry(s, segments);
  g.scale(CM, CM, 1);
  return g;
}

/** A tapered limb hanging down from the origin (round at both ends), in centimetres. */
function limb(len, w0, w1) {
  const pts = [], n = 10;
  for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI; pts.push(new THREE.Vector2(Math.cos(a) * w0 / 2, Math.sin(a) * w0 / 2)); }
  for (let i = 0; i <= n; i++) { const a = Math.PI + (i / n) * Math.PI; pts.push(new THREE.Vector2(Math.cos(a) * w1 / 2, -len + Math.sin(a) * w1 / 2)); }
  const g = new THREE.ShapeGeometry(new THREE.Shape(pts));
  g.scale(CM, CM, 1);
  return g;
}

// ---- the drawing ---------------------------------------------------------------------

/** Hips and skirt spread on the grass (her legs are folded to her left, towards him). */
function drawSkirt(s) {
  s.moveTo(-43, -8);
  s.bezierCurveTo(-42, 10, -26, 25, -16.5, 31);
  s.bezierCurveTo(-11.5, 35.5, -8.8, 39.5, -8.6, 45);
  s.lineTo(8.6, 45);
  s.bezierCurveTo(8.8, 39.5, 11.5, 35.5, 16, 31);
  s.bezierCurveTo(23, 25, 31, 10, 33, -8);
  s.closePath();
}

/** Waist, back, shoulders with little cap sleeves, and the neck. */
function drawTorso(s) {
  s.moveTo(-8.6, 40);
  s.bezierCurveTo(-8.4, 47, -11.4, 53, -13.4, 59);
  s.bezierCurveTo(-14.4, 62, -18, 62.6, -18.2, 65.6);
  s.bezierCurveTo(-18, 68.6, -13, 70.3, -9, 71.1);
  s.bezierCurveTo(-6, 71.7, -3.9, 72.6, -3.3, 75);
  s.lineTo(-3, 82);
  s.lineTo(3.6, 82);
  s.lineTo(3.6, 75);
  s.bezierCurveTo(4.1, 72.6, 6, 71.7, 9, 71.1);
  s.bezierCurveTo(13, 70.3, 18, 68.6, 18.2, 65.6);
  s.bezierCurveTo(18, 62.6, 14.4, 62, 13.4, 59);
  s.bezierCurveTo(11.4, 53, 8.4, 47, 8.6, 40);
  s.closePath();
}

/** Her head in profile, facing left (towards him): forehead, nose, lips, chin. Around (0, 0). */
function drawHead(s) {
  s.moveTo(3.6, -9);
  s.bezierCurveTo(6.5, -7.5, 8.6, -3.5, 8.6, 0.5); // back of the head
  s.bezierCurveTo(8.6, 6, 4.5, 9.6, -0.5, 9.6); // crown
  s.bezierCurveTo(-4.5, 9.6, -7.5, 7.2, -8.1, 4); // forehead
  s.bezierCurveTo(-8.4, 2.8, -8.6, 1.9, -8.3, 1); // brow
  s.bezierCurveTo(-8.7, 0.2, -10.1, -1.2, -10.8, -2.1); // down the nose
  s.bezierCurveTo(-11, -2.6, -9.8, -3.1, -9, -3.2); // under it
  s.bezierCurveTo(-9.4, -3.7, -9.9, -4.1, -9.6, -4.6); // upper lip
  s.bezierCurveTo(-9.3, -4.9, -8.8, -5, -8.9, -5.2);
  s.bezierCurveTo(-9.4, -5.6, -9.3, -6.3, -8.6, -6.6); // lower lip
  s.bezierCurveTo(-8.3, -7, -8.8, -7.7, -8.6, -8.4); // chin
  s.bezierCurveTo(-8.3, -9.4, -6.9, -10, -5.5, -9.7);
  s.bezierCurveTo(-4.1, -9.3, -3.2, -9.1, -2.6, -10.6); // jaw into the neck
  s.lineTo(-2.4, -13);
  s.lineTo(3.8, -13);
  s.closePath();
}

/**
 * Her hair: full over the crown, falling behind her shoulder and lifting to the right in
 * the wind, ending in five locks; one loose lock hangs by her cheek. Around the head's centre.
 */
function drawHair(s) {
  s.moveTo(-7.7, 3.2);
  s.bezierCurveTo(-9.3, 8.6, -4, 12.7, 1.5, 12.3); // over the forehead, with volume
  s.bezierCurveTo(7.5, 11.9, 11.3, 7, 11.1, 1.5); // crown → back of the head
  s.bezierCurveTo(11, -3, 12.5, -8, 16, -12.5); // behind the shoulder
  s.bezierCurveTo(21, -18.5, 30, -20, 38, -19.5); // upper edge, blown out
  s.bezierCurveTo(41, -19.3, 44.5, -19.8, 47.5, -21.5); // lock 1
  s.bezierCurveTo(43.5, -22.2, 40.5, -23.5, 38.5, -25.5);
  s.bezierCurveTo(41, -26.3, 43.5, -28, 45, -30.5); // lock 2
  s.bezierCurveTo(40.5, -30, 36.5, -31, 33.5, -33);
  s.bezierCurveTo(36, -34.5, 38, -37, 38.5, -40); // lock 3
  s.bezierCurveTo(34.5, -38.5, 30.5, -38.5, 27, -39.5);
  s.bezierCurveTo(28.5, -42.5, 29, -46, 28, -49.5); // lock 4
  s.bezierCurveTo(25.5, -46, 22, -43.5, 18.5, -42.5);
  s.bezierCurveTo(18.5, -46, 17.5, -50, 15, -53.5); // lock 5, down her back
  s.bezierCurveTo(13.5, -48, 10, -40, 6.5, -31); // inner edge, back up
  s.bezierCurveTo(4, -24.5, 1.5, -17, -0.5, -11.5); // to the nape
  s.bezierCurveTo(-1.8, -8.5, -3.6, -6.5, -4.6, -8.5); // round the ear
  s.bezierCurveTo(-5.4, -11, -5.2, -14.5, -6.2, -17.5); // the loose lock by her cheek
  s.bezierCurveTo(-6.3, -13, -6.7, -8, -6.4, -4.5);
  s.bezierCurveTo(-6.2, -1.5, -6.9, 1.2, -7.7, 3.2);
  s.closePath();
}

/** A hand: a soft mitten shape hanging down from the wrist. */
function drawHand(s) {
  s.moveTo(-1.7, 0.5);
  s.bezierCurveTo(-2.6, -2, -2.6, -5.5, -1.6, -8);
  s.bezierCurveTo(-0.9, -9.6, 1.1, -9.6, 1.7, -8);
  s.bezierCurveTo(2.5, -5.5, 2.4, -2, 1.7, 0.5);
  s.closePath();
}

const HAIR_ROOT = [6, 0]; // where the hair is "held" (relative to the head centre, cm)
const HAIR_REACH = 44; // distance from there to the tips (cm)

/** Give a hair geometry (centred on the head) the attributes its wave needs. */
function flowAttributes(g, phase = null) {
  const p = g.attributes.position, n = p.count;
  const flow = new Float32Array(n), ph = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const dx = p.getX(i) / CM - HAIR_ROOT[0], dy = p.getY(i) / CM - HAIR_ROOT[1];
    flow[i] = Math.min(1.25, Math.max(0, (Math.hypot(dx, dy) - 9) / HAIR_REACH));
    ph[i] = phase ?? p.getY(i) * 26; // locks at different heights wave out of step
  }
  g.setAttribute('aFlow', new THREE.BufferAttribute(flow, 1));
  g.setAttribute('aPhase', new THREE.BufferAttribute(ph, 1));
  return g;
}

/** Loose strands lifting off the hair: thin tapered ribbons, each with its own rhythm. */
function strands(count) {
  const out = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < count; k++) {
    const t = rnd();
    // roots spread along the hair's outer edge: from the crown down to the tips
    const root = t < 0.3
      ? [8 + rnd() * 3, 6 - t * 30]
      : [14 + (t - 0.3) * 38, -11 - (t - 0.3) * 34 + (rnd() - 0.5) * 16];
    const len = 9 + rnd() * 17, w = 0.35 + rnd() * 0.75;
    const ang = -0.15 - rnd() * 0.75 + (t < 0.3 ? 0.35 : 0), bend = (rnd() - 0.5) * 0.9;
    const segs = 9, pos = [], idx = [];
    for (let i = 0; i <= segs; i++) {
      const u = i / segs, a = ang + bend * u;
      const x = root[0] + Math.cos(a) * len * u, y = root[1] + Math.sin(a) * len * u;
      const hw = (w / 2) * (1 - u) ** 0.8, nx = -Math.sin(a), ny = Math.cos(a);
      pos.push((x + nx * hw) * CM, (y + ny * hw) * CM, 0, (x - nx * hw) * CM, (y - ny * hw) * CM, 0);
      if (i < segs) { const b = i * 2; idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.setIndex(idx);
    out.push(flowAttributes(g, rnd() * 40));
  }
  return mergeGeometries(out);
}

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const lerp = THREE.MathUtils.lerp;

export class LightFigure {
  constructor() {
    this.isLight = true;
    const F = LIGHT_FIGURE;
    this.root = new THREE.Group();
    this.spirit = createSpiritMaterials();
    this.material = this.spirit.body; // the story sets uGlow on this
    this.hairFlow = new THREE.Vector2(F.HAIR.WAVE, 0.5); // wave height (m), gust 0..1
    this.hairMaterial = this.spirit.make(0, { side: THREE.DoubleSide, depthFunc: THREE.LessEqualDepth }, { FLOW: '' }, { uFlow: { value: this.hairFlow } });
    this.meshes = [];
    const add = (geo, parent, x = 0, y = 0, material = this.material) => {
      const mesh = new THREE.Mesh(geo, material);
      mesh.position.set(x * CM, y * CM, 0);
      mesh.renderOrder = 21;
      mesh.frustumCulled = false;
      mesh.layers.enable(GLOW_LAYER); // the bloom pass blurs her into light
      parent.add(mesh);
      this.meshes.push(mesh);
      return mesh;
    };

    add(shape(drawSkirt), this.root);
    // The torso leans about the waist; the head (with the hair) tilts about the neck.
    this.torso = new THREE.Group();
    this.torso.position.set(F.WAIST[0] * CM, F.WAIST[1] * CM, 0);
    this.root.add(this.torso);
    add(shape(drawTorso), this.torso, -F.WAIST[0], -F.WAIST[1]);
    this.head = new THREE.Group();
    this.head.position.set((F.NECK[0] - F.WAIST[0]) * CM, (F.NECK[1] - F.WAIST[1]) * CM, 0);
    this.torso.add(this.head);
    const hx = F.HEAD[0] - F.NECK[0], hy = F.HEAD[1] - F.NECK[1];
    add(shape(drawHead, 20), this.head, hx, hy);
    add(flowAttributes(shape(drawHair, 16)), this.head, hx, hy, this.hairMaterial);
    add(strands(F.HAIR.STRANDS), this.head, hx, hy, this.hairMaterial);

    // Arms: upper arm from the shoulder, forearm from the elbow, hand from the wrist.
    this.arms = {};
    for (const side of ['L', 'R']) {
      const A = F.ARM;
      const shoulder = new THREE.Group();
      shoulder.position.set((F.SHOULDER[side][0] - F.WAIST[0]) * CM, (F.SHOULDER[side][1] - F.WAIST[1]) * CM, 0);
      this.torso.add(shoulder);
      add(limb(A.upper, A.w[0], A.w[1]), shoulder);
      const elbow = new THREE.Group();
      elbow.position.set(0, -A.upper * CM, 0);
      shoulder.add(elbow);
      add(limb(A.fore, A.w[1], A.w[2]), elbow);
      const wrist = new THREE.Group();
      wrist.position.set(0, -A.fore * CM, 0);
      elbow.add(wrist);
      add(shape(drawHand), wrist);
      this.arms[side] = { shoulder, elbow, wrist };
    }

    // What the story sets (targets); `cur` eases towards them.
    this.pose = { lean: F.LEAN, headTilt: 0, lookUp: 0 };
    this.cur = { ...this.pose };
    this.rest = { lean: F.LEAN };
    this.armPose = 'rest';
    this._arm = { L: [...F.POSES.rest.L], R: [...F.POSES.rest.R] };
    this.handTarget = { L: new THREE.Vector3(), R: new THREE.Vector3() }; // unused (same shape as the other figures)
    this.ease = 5;
    this.phase = 1.7;
    this.snap();
  }

  // ---- posing ----------------------------------------------------------------------

  /** Which arm pose to ease into: a name from LIGHT_FIGURE.POSES. */
  setArms(name) {
    if (LIGHT_FIGURE.POSES[name]) this.armPose = name;
  }

  _apply(time = 0) {
    const c = this.cur;
    const breath = Math.sin(time * 1.4 + this.phase);
    this.torso.rotation.z = c.lean + breath * 0.006;
    this.torso.scale.y = 1 + breath * 0.004;
    // Looking up = the face (which points left) lifts: the head turns clockwise.
    this.head.rotation.z = c.headTilt - c.lookUp * 0.42 - c.lean * 0.6;
    for (const side of ['L', 'R']) {
      const [up, fore, len] = this._arm[side], arm = this.arms[side];
      arm.shoulder.rotation.z = up - c.lean; // arms hang from gravity, not from the lean
      arm.elbow.rotation.z = fore - up;
      arm.elbow.scale.y = len;
    }
  }

  /** Ease towards the pose. */
  update(dt, time) {
    const k = 1 - Math.exp(-dt * this.ease), ka = 1 - Math.exp(-dt * 3.2);
    for (const key in this.cur) this.cur[key] += ((this.pose[key] ?? 0) - this.cur[key]) * k;
    const P = LIGHT_FIGURE.POSES[this.armPose];
    for (const side of ['L', 'R']) for (let i = 0; i < 3; i++) this._arm[side][i] += (P[side][i] - this._arm[side][i]) * ka;
    this.spirit.uniforms.uTime.value = time;
    // Her hair moves with the meadow's own gusts.
    const w = this.wind?.uniforms;
    if (w) {
      const gust = 0.5 + 0.5 * Math.sin(time * 0.6 * (w.uWindSpeed?.value ?? 1) + this.root.position.x * 0.05);
      this.hairFlow.y = lerp(0.35, 1, gust) * (w.uWindStrength?.value ?? 1);
    }
    this._apply(time);
  }

  snap() {
    Object.assign(this.cur, { lean: this.pose.lean, headTilt: this.pose.headTilt, lookUp: this.pose.lookUp });
    const P = LIGHT_FIGURE.POSES[this.armPose];
    this._arm = { L: [...P.L], R: [...P.R] };
    this._apply(0);
  }

  /** Turn to face the camera (about the vertical axis only). */
  faceCamera(camera) {
    const cam = _v.setFromMatrixPosition(camera.matrixWorld);
    this.root.parent?.worldToLocal(cam);
    this.root.rotation.y = Math.atan2(cam.x - this.root.position.x, cam.z - this.root.position.z);
  }

  // ---- story API (same as the other figures) ----------------------------------------

  setWind(wind) {
    this.wind = wind;
  }

  setGround(y) {
    this.spirit.uniforms.uGroundY.value = y;
    this.spirit.uniforms.uHeight.value = this.root.scale.y;
  }

  setPresence(v) {
    this.spirit.uniforms.uPresence.value = v;
    this.root.visible = v > 0.003;
  }

  toParent(v, out = new THREE.Vector3()) {
    return out.copy(v).multiply(this.root.scale).applyQuaternion(this.root.quaternion).add(this.root.position);
  }

  fromParent(v, out = new THREE.Vector3()) {
    return out.copy(v).sub(this.root.position).applyQuaternion(_q.copy(this.root.quaternion).invert()).divide(this.root.scale);
  }

  /**
   * All her shapes merged, in a space where an object at the root's position / rotation
   * with scale 1 lines up with her (the particles gather into this before she appears).
   */
  surfaceGeometry() {
    this.root.updateMatrixWorld(true);
    const toRoot = new THREE.Matrix4().compose(this.root.position, this.root.quaternion, new THREE.Vector3(1, 1, 1)).invert();
    if (this.root.parent) toRoot.multiply(_m.copy(this.root.parent.matrixWorld).invert());
    const parts = this.meshes.map((mesh) => {
      const g = mesh.geometry.clone();
      g.deleteAttribute('aFlow');
      g.deleteAttribute('aPhase');
      return g.applyMatrix4(_m.multiplyMatrices(toRoot, mesh.matrixWorld));
    });
    return mergeGeometries(parts);
  }
}
