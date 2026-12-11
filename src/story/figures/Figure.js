// Stylised seated characters for the second story (a young man, a young woman), built
// from simple solids and cel-shaded in the scene's palette. They sit on the ground
// facing local −z, so a camera at +z sees them from behind.
//
// Units: "figure units" ≈ metres (sitting height ≈ 0.97); the root is scaled to world size.
// Animated parts: spine (lean / twist / sway), head (yaw / pitch / tilt) and both arms
// (two-bone IK towards hand targets given in root-local figure units).
import * as THREE from 'three';
import { GLOW_LAYER } from '../../post/Glow.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createFigureMaterial, createOutlineMaterial } from './figureMaterial.js';
import { createSpiritMaterials } from './spiritMaterial.js';
import { createHairWisps, blowWisps } from './HairWisps.js';

export const FIGURE_COLORS = {
  skin: '#f3c6d3',
  man: { hair: '#2a1647', top: '#efe4ff', bottom: '#4a2585', shoe: '#241040' },
  woman: { hair: '#3d1558', top: '#eaa4ff', skirt: '#d98af8' },
};

const DOWN = new THREE.Vector3(0, -1, 0);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _d = new THREE.Vector3(), _e = new THREE.Vector3(), _v = new THREE.Vector3();
const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4();

function paint(geo, hex) {
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  geo.setAttribute('aColor', new THREE.BufferAttribute(arr, 3));
  return geo;
}

const ball = (r, sx = 1, sy = 1, sz = 1, seg = 20) => new THREE.SphereGeometry(r, seg, Math.round(seg * 0.7)).scale(sx, sy, sz);

/** Tapered tube hanging from the origin down −y (r0 at the top, r1 at the bottom). */
const tube = (len, r0, r1, radial = 14) => new THREE.CylinderGeometry(r0, r1, len, radial, 1).translate(0, -len / 2, 0);

const lathe = (profile, zScale, seg = 22) =>
  new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg).scale(1, 1, zScale);

/**
 * Two-bone IK. `target` is the wrist position relative to the shoulder, in the shoulder's
 * parent space; `pole` is the direction the elbow should point. Both bones hang along −y
 * at rest; the elbow bends about the shoulder's local x axis.
 */
export function aimTwoBone(arm, target, pole) {
  const { L1, L2 } = arm;
  const d = THREE.MathUtils.clamp(target.length(), Math.abs(L1 - L2) + 1e-3, L1 + L2 - 1e-3);
  const dir = _a.copy(target).normalize();
  const a = Math.acos(THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
  const b = Math.acos(THREE.MathUtils.clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1));
  const n = _b.crossVectors(dir, pole);
  if (n.lengthSq() < 1e-8) n.set(1, 0, 0);
  n.normalize();
  const upper = _c.copy(dir).applyAxisAngle(n, a); // swing the upper arm towards the pole
  const yAxis = _d.copy(upper).negate();
  const zAxis = _e.crossVectors(n, yAxis);
  arm.shoulder.quaternion.setFromRotationMatrix(_m.makeBasis(n, yAxis, zAxis));
  arm.elbow.rotation.set(-(Math.PI - b), 0, 0);
}

export class Figure {
  /**
   * @param {'man'|'woman'} kind
   * @param {{look?: 'toon'|'spirit'}} [opts] 'spirit' = a translucent figure of light
   */
  constructor(kind = 'man', { look = 'toon' } = {}) {
    this.kind = kind;
    this.look = look;
    if (look === 'spirit') {
      this.spirit = createSpiritMaterials();
      this.material = this.spirit.body;
    } else {
      this.material = createFigureMaterial();
      this.outline = createOutlineMaterial(this.material);
    }
    this.root = new THREE.Group();
    this.meshes = [];
    this.arms = {};
    this.phase = kind === 'man' ? 0 : 1.7;
    // Targets (set these); `cur` eases towards them in update().
    this.pose = { lean: 0, twist: 0, sway: 0, headYaw: 0, headPitch: 0, headTilt: 0, point: 0 };
    this.cur = { ...this.pose };
    this.handTarget = { L: new THREE.Vector3(), R: new THREE.Vector3() };
    this.handCur = { L: new THREE.Vector3(), R: new THREE.Vector3() };
    this.pole = { L: new THREE.Vector3(-0.7, -0.35, 0.6), R: new THREE.Vector3(0.7, -0.35, 0.6) };
    this.ease = 7; // 1/s
    if (kind === 'man') this._buildMan();
    else this._buildWoman();
    this.snap();
  }

  // ---- construction ---------------------------------------------------------------

  _add(geo, color, parent, pos, quat) {
    const mesh = new THREE.Mesh(paint(geo, color), this.material);
    if (pos) mesh.position.set(...pos);
    if (quat) mesh.quaternion.copy(quat);
    parent.add(mesh);
    this.meshes.push(mesh);
    if (this.spirit) {
      // front-most depth first, then the glowing body, then the halo shell
      const depth = new THREE.Mesh(mesh.geometry, this.spirit.depth);
      const halo = new THREE.Mesh(mesh.geometry, this.spirit.halo);
      depth.renderOrder = 20;
      mesh.renderOrder = 21;
      halo.renderOrder = 22;
      mesh.add(depth, halo);
      mesh.layers.enable(GLOW_LAYER); // the bloom pass (src/post/Glow.js) blurs these into her light
      depth.layers.enable(GLOW_LAYER);
    } else mesh.add(new THREE.Mesh(mesh.geometry, this.outline)); // ink line (inverted hull)
    return mesh;
  }

  /** Tapered limb between two points given in the parent's space. */
  _segment(parent, a, b, r0, r1, color) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const dir = B.clone().sub(A);
    const len = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(DOWN, dir.normalize());
    return this._add(tube(len, r0, r1), color, parent, a, q);
  }

  _leg(parent, hip, knee, ankle, colors) {
    this._segment(parent, hip, knee, 0.08, 0.06, colors.bottom);
    this._add(ball(0.061), colors.bottom, parent, knee);
    this._segment(parent, knee, ankle, 0.055, 0.04, colors.bottom);
    this._add(ball(1, 0.05, 0.045, 0.115), colors.shoe, parent, [ankle[0], ankle[1] - 0.025, ankle[2] - 0.07]);
  }

  _arm(parent, pos, { L1, L2, r, sleeve = null, sleeveFrac = 0.55, skin }) {
    const [r0, r1, r2, r3] = r;
    const shoulder = new THREE.Group();
    shoulder.position.set(...pos);
    parent.add(shoulder);
    this._add(ball(r0 * 1.14), sleeve ?? skin, shoulder);
    this._add(tube(L1, r0, r1), skin, shoulder);
    if (sleeve) this._add(tube(L1 * sleeveFrac, r0 * 1.16, (r0 + (r1 - r0) * sleeveFrac) * 1.2), sleeve, shoulder);
    const elbow = new THREE.Group();
    elbow.position.set(0, -L1, 0);
    shoulder.add(elbow);
    this._add(ball(r1 * 1.03), skin, elbow);
    this._add(tube(L2, r2, r3), skin, elbow);
    this._add(ball(r3 * 1.55, 1, 1.3, 0.7), skin, elbow, [0, -L2 - r3 * 1.2, 0]);
    return { shoulder, elbow, L1, L2 };
  }

  _head(spine, pivotY, { r, hairR, hairTheta, hairTilt, hair, ears }) {
    const skin = FIGURE_COLORS.skin;
    const head = (this.head = new THREE.Group());
    head.position.set(0, pivotY, -0.005);
    head.rotation.order = 'YXZ';
    spine.add(head);
    this.headPivotY = pivotY;
    const cy = r * 1.19;
    this._add(ball(r, 0.94, 1.1, 1.0, 24), skin, head, [0, cy, -0.012]);
    if (!this.spirit) { // (a spirit's hair is made of light strands instead)
      const cap = new THREE.SphereGeometry(hairR, 24, 14, 0, Math.PI * 2, 0, Math.PI * hairTheta).scale(0.97, 1.1, 1.03).rotateX(hairTilt);
      this._add(cap, hair, head, [0, cy + 0.004, -0.004]);
    }
    if (ears) for (const sx of [1, -1]) this._add(ball(0.024, 0.45, 1, 0.75, 10), skin, head, [sx * r * 0.94, cy - 0.008, 0.004]);
    this._add(new THREE.ConeGeometry(0.017, 0.045, 8).rotateX(-Math.PI / 2), skin, head, [0, cy - 0.018, -r - 0.012]);
    return head;
  }

  _buildMan() {
    const skin = FIGURE_COLORS.skin, c = FIGURE_COLORS.man;
    const root = this.root;
    // pelvis + legs (knees drawn up, feet planted; the left leg a little more relaxed)
    this._add(ball(1, 0.175, 0.115, 0.15), c.bottom, root, [0, 0.115, 0.02]);
    this._leg(root, [0.09, 0.13, -0.04], [0.125, 0.45, -0.36], [0.135, 0.065, -0.56], c);
    this._leg(root, [-0.09, 0.13, -0.04], [-0.175, 0.4, -0.36], [-0.215, 0.065, -0.6], c);

    const spine = (this.spine = new THREE.Group());
    spine.position.set(0, 0.14, 0.03);
    root.add(spine);
    const torso = lathe([[0.001, 0], [0.135, 0], [0.152, 0.06], [0.148, 0.18], [0.166, 0.3], [0.196, 0.4], [0.2, 0.445], [0.172, 0.487], [0.095, 0.517], [0.05, 0.538], [0.001, 0.545]], 0.62);
    this._add(torso, c.top, spine);
    this._add(tube(0.1, 0.047, 0.052, 12), skin, spine, [0, 0.605, -0.004]);
    this._head(spine, 0.585, { r: 0.105, hairR: 0.113, hairTheta: 0.58, hairTilt: 0.5, hair: c.hair, ears: true });
    // a soft fringe over the forehead
    this._add(ball(1, 0.088, 0.036, 0.05, 14), c.hair, this.head, [0.012, 0.105 * 1.19 + 0.078, -0.072]);

    const arm = { L1: 0.27, L2: 0.25, r: [0.047, 0.04, 0.037, 0.031], sleeve: c.top, sleeveFrac: 0.55, skin };
    this.arms.L = this._arm(spine, [-0.186, 0.455, 0], arm);
    this.arms.R = this._arm(spine, [0.186, 0.455, 0], arm);

    // Default pose: leaning back on the left hand, right forearm resting on the knee.
    this.pose.lean = 0.17;
    this.handTarget.L.set(-0.3, 0.09, 0.2);
    this.handTarget.R.set(0.15, 0.5, -0.3);
    this.rest = { handL: this.handTarget.L.clone(), handR: this.handTarget.R.clone(), lean: this.pose.lean };
  }

  _buildWoman() {
    const skin = FIGURE_COLORS.skin, c = FIGURE_COLORS.woman;
    const root = this.root;
    // Dress spread over tucked-up knees.
    this._add(new THREE.SphereGeometry(1, 26, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.31, 0.19, 0.34), c.skirt, root, [0.03, 0, -0.11]);
    this._add(ball(1, 0.17, 0.2, 0.18), c.skirt, root, [0.03, 0.17, -0.32]);

    const spine = (this.spine = new THREE.Group());
    spine.position.set(0, 0.13, 0.02);
    root.add(spine);
    const torso = lathe([[0.001, 0], [0.118, 0], [0.126, 0.05], [0.108, 0.17], [0.124, 0.29], [0.158, 0.39], [0.164, 0.43], [0.14, 0.468], [0.075, 0.498], [0.043, 0.518], [0.001, 0.524]], 0.62);
    this._add(torso, c.top, spine);
    this._add(tube(0.1, 0.039, 0.043, 12), skin, spine, [0, 0.585, -0.004]);
    this._head(spine, 0.565, { r: 0.1, hairR: 0.108, hairTheta: 0.6, hairTilt: 0.62, hair: c.hair, ears: !this.spirit });
    // Long loose hair down her back: widest at the shoulders, tapering to the waist.
    // It follows the head only partly when she turns.
    const hairBack = (this.hairBack = new THREE.Group());
    hairBack.position.set(0, 0.565, 0);
    spine.add(hairBack);
    if (this.spirit) {
      // Hair of light instead: a high ponytail and loose glowing strands.
      this.wisps = createHairWisps(new THREE.Vector3(0, 0.1 * 1.19, -0.012), 0.105);
      this.wisps.layers.enable(GLOW_LAYER);
      this.head.add(this.wisps);
    } else {
      const hairGeo = lathe([[0.001, -0.4], [0.06, -0.37], [0.108, -0.24], [0.122, -0.08], [0.112, 0.05], [0.085, 0.12], [0.001, 0.15]], 0.5, 20);
      this._add(hairGeo, c.hair, hairBack, [0, 0, 0.118]);
    }

    const arm = { L1: 0.25, L2: 0.235, r: [0.037, 0.031, 0.029, 0.023], sleeve: c.top, sleeveFrac: 0.22, skin };
    this.arms.L = this._arm(spine, [-0.156, 0.43, 0], arm);
    this.arms.R = this._arm(spine, [0.156, 0.43, 0], arm);

    // Default pose: leaning lightly on her right hand, left hand on her knees.
    this.pose.lean = 0.08;
    this.handTarget.R.set(0.27, 0.085, 0.16);
    this.handTarget.L.set(-0.06, 0.38, -0.3);
    this.rest = { handL: this.handTarget.L.clone(), handR: this.handTarget.R.clone(), lean: this.pose.lean };
  }

  // ---- posing ---------------------------------------------------------------------

  _apply(time = 0) {
    const c = this.cur;
    const breath = Math.sin(time * 1.5 + this.phase) * 0.01;
    this.spine.rotation.set(c.lean + breath, c.twist, c.sway);
    this.head.rotation.set(c.headPitch, c.headYaw - c.twist, c.headTilt);
    if (this.hairBack) this.hairBack.rotation.y = (c.headYaw - c.twist) * 0.35;
    this.spine.updateMatrix();
    _inv.copy(this.spine.matrix).invert(); // aimTwoBone() reuses _m, so keep this separate
    for (const side of ['L', 'R']) {
      const arm = this.arms[side];
      _v.copy(this.handCur[side]).applyMatrix4(_inv).sub(arm.shoulder.position);
      aimTwoBone(arm, _v, this.pole[side]);
    }
  }

  /** Ease towards the pose / hand targets. */
  update(dt, time) {
    const k = 1 - Math.exp(-dt * this.ease);
    for (const key in this.pose) this.cur[key] += (this.pose[key] - this.cur[key]) * k;
    this.handCur.L.lerp(this.handTarget.L, k);
    this.handCur.R.lerp(this.handTarget.R, k);
    this._apply(time);
    if (this.spirit) {
      this.spirit.uniforms.uTime.value = time;
      if (this.wisps) {
        blowWisps(this.wisps, this.wind, time, this.root.scale.x);
        this.wisps.material.uniforms.uGlow.value = this.material.uniforms.uGlow.value;
      }
    }
  }

  /** Let the hair blow with the scene's wind (a Wind instance). */
  setWind(wind) {
    this.wind = wind;
  }

  /** Jump straight to the target pose. */
  snap() {
    Object.assign(this.cur, this.pose);
    this.handCur.L.copy(this.handTarget.L);
    this.handCur.R.copy(this.handTarget.R);
    this._apply(0);
  }

  /** Tell the shader where the ground is (world y) so the lower body takes the grass tint. */
  setGround(y) {
    this.material.uniforms.uGroundY.value = y;
    this.material.uniforms.uHeight.value = this.root.scale.y;
  }

  setPresence(v) {
    this.material.uniforms.uPresence.value = v;
    if (this.wisps) this.wisps.material.uniforms.uPresence.value = v;
    this.root.visible = v > 0.003;
  }

  /** Root-local figure units → the root's parent space (scene space). */
  toParent(v, out = new THREE.Vector3()) {
    return out.copy(v).multiply(this.root.scale).applyQuaternion(this.root.quaternion).add(this.root.position);
  }

  /** Parent (scene) space → root-local figure units. */
  fromParent(v, out = new THREE.Vector3()) {
    return out.copy(v).sub(this.root.position).applyQuaternion(_q.copy(this.root.quaternion).invert()).divide(this.root.scale);
  }

  /** Root-local position of the head pivot (base of the skull). */
  headLocal(out = new THREE.Vector3()) {
    return out.set(0, this.headPivotY, -0.005).applyEuler(this.spine.rotation).add(this.spine.position);
  }

  /** Head yaw / pitch (relative to the root) that looks at a root-local point. */
  lookAngles(pointLocal) {
    const h = this.headLocal(_a);
    const v = _b.copy(pointLocal).sub(h);
    v.y -= 0.12; // eyes sit above the pivot
    return { yaw: Math.atan2(-v.x, -v.z), pitch: Math.atan2(v.y, Math.hypot(v.x, v.z)) };
  }

  /** Root-local centre of a hand (just past the wrist the IK aims at). */
  handLocal(side, out = new THREE.Vector3()) {
    const arm = this.arms[side];
    out.set(0, -arm.L2 - 0.035, 0);
    arm.elbow.updateMatrix();
    arm.shoulder.updateMatrix();
    this.spine.updateMatrix();
    return out.applyMatrix4(arm.elbow.matrix).applyMatrix4(arm.shoulder.matrix).applyMatrix4(this.spine.matrix);
  }

  /**
   * All surfaces merged into one geometry, in a space where a particle object placed at
   * the root's position/rotation with scale 1 lines up with the figure exactly.
   */
  surfaceGeometry() {
    this.root.updateMatrixWorld(true);
    const scale = new THREE.Matrix4().makeScale(this.root.scale.x, this.root.scale.y, this.root.scale.z);
    const parts = this.meshes.map((mesh) => {
      const m = mesh.matrix.clone();
      for (let p = mesh.parent; p && p !== this.root; p = p.parent) m.premultiply(p.matrix);
      m.premultiply(scale);
      let g = mesh.geometry.clone().applyMatrix4(m);
      if (g.index) g = g.toNonIndexed();
      for (const name of Object.keys(g.attributes)) if (name !== 'position') g.deleteAttribute(name);
      return g;
    });
    return mergeGeometries(parts);
  }
}

const _q = new THREE.Quaternion();

// Shared posing API with AvatarFigure (the story uses these, not the internals).
Object.assign(Figure.prototype, {
  /** Root-local shoulder joint of an arm (where its IK chain starts). */
  shoulderLocal(side, out = new THREE.Vector3()) {
    this.spine.updateMatrix();
    return out.copy(this.arms[side].shoulder.position).applyMatrix4(this.spine.matrix);
  },
  armReach(side) {
    const arm = this.arms[side];
    return arm.L1 + arm.L2;
  },
});
