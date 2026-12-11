// Camera rig — port of the site's camera orbit (class die) + camera composer (class _ie),
// including the scroll-driven 360° home orbit (setOrbitProgress) and the intro push-in.
//
// Note the site's mouse parallax does NOT move the camera: it rotates the whole hero
// scene about the look-at point (scene.quaternion / scene.position), while the camera
// itself gets a slow auto-yaw and roll. That's why the rig needs the scene.
import * as THREE from 'three';

export const CAMERA = {
  CAMERA_POSITION: [5.44, -1.7, 35.66],
  MOUSE_ROTATION_INTENSITY: 0.025,
  ROTATION_LERP_SPEED: 0.08,
  SCREEN_LOOKAT_OFFSETS: [[0, 0, 0], [0, 5, 5], [0, 0, 0], [0, 5, 5], [0, 0, 0]],
  MOBILE_LOOKAT_OFFSET: [0, -5, 0],
  MOBILE_ORBIT_CLOSE_FACTOR: 0.85,
  MOBILE_QUERY: '(width <= 1024px)',
  AUTO_ROTATE: { YAW_DEG: 0.8, ROLL_DEG: 0.4, YAW_PERIOD_SEC: 12, ROLL_PERIOD_SEC: 17 },
  SCENE_PULSE_STRENGTH: 0.1, // xr.SCENE_PULSE_STRENGTH (camera shake per energy burst)
};

const UP = new THREE.Vector3(0, 1, 0);
const TAU = Math.PI * 2;
const isMobile = () => window.matchMedia(CAMERA.MOBILE_QUERY).matches;

export class CameraRig {
  /**
   * @param {THREE.PerspectiveCamera} camera
   * @param {THREE.Object3D} particlesObject3D  the particle figure (its position is the mobile look-at anchor)
   * @param {THREE.Scene} [scene]               hero scene — rotated for mouse parallax (as on the site)
   */
  constructor(camera, particlesObject3D, scene = null) {
    this.camera = camera;
    this.particles = particlesObject3D;
    // The figure's resting place: the mobile look-at anchor. A copy, because the story
    // later flies the particles around and the camera must not chase them.
    this.particlesHome = particlesObject3D ? particlesObject3D.position.clone() : null;
    this.scene = scene;
    const [x, y, z] = CAMERA.CAMERA_POSITION;
    this.state = {
      orbit: { position: new THREE.Vector3(x, y, z), lookAt: new THREE.Vector3(0, 0, 0) },
      intro: { positionOffset: new THREE.Vector3(), lookAtTarget: null },
      shake: { amplitude: 0 },
      mouse: { targetX: 0, targetY: 0 },
    };
    this.introLookAtActive = false;
    this.introLookAtTarget = new THREE.Vector3();
    this.mobile = isMobile();
    this.smoothedMousePitch = 0;
    this.smoothedMouseYaw = 0;
    this._pos = new THREE.Vector3();
    this._lookAt = new THREE.Vector3();
    this._view = new THREE.Vector3();
    this._up = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._pivot = new THREE.Vector3();
    this._q = new THREE.Quaternion();
    this._qAxis = new THREE.Quaternion();

    camera.position.set(x, y, z);
    camera.lookAt(0, 0, 0);
  }

  /** State object the intro timeline tweens: { positionOffset: Vector3, lookAtTarget: Vector3|null } */
  get intro() { return this.state.intro; }

  onPointerMove(ndcX, ndcY) {
    this.state.mouse.targetX = ndcX;
    this.state.mouse.targetY = ndcY;
  }

  onResize() { this.mobile = isMobile(); }

  beginIntroLookAt() {
    this.introLookAtActive = true;
    this.state.intro.lookAtTarget = this.introLookAtTarget;
  }

  endIntroLookAt() {
    this.introLookAtActive = false;
    this.state.intro.lookAtTarget = null;
  }

  reset() {
    this.state.intro.positionOffset.set(0, 0, 0);
    this.endIntroLookAt();
    this.smoothedMousePitch = 0;
    this.smoothedMouseYaw = 0;
  }

  /** Per-pane look-at points (defaults to the site's SCREEN_LOOKAT_OFFSETS). */
  setLookAtOffsets(list) { this.lookAtOffsets = list; }

  /** Scroll story progress 0..1 (die.setProgress). 0 = home view, 1 = full 360° orbit. */
  setOrbitProgress(p) { this.orbitProgress = Math.min(1, Math.max(0, p)); }

  // die.computeOrbitPosition(): one full turn around the world origin; the camera is
  // pulled in (to 60% radius, 85% on mobile) and lowered 5 units mid-way, sin²(pπ) shaped.
  _computeOrbitPosition(p, out) {
    if (p <= 0) return out.set(...CAMERA.CAMERA_POSITION);
    const [x, y, z] = CAMERA.CAMERA_POSITION;
    const R = Math.hypot(x, z);
    const a = Math.atan2(x, z) + p * TAU;
    const o = Math.sin(p * Math.PI) ** 2;
    const close = R * (this.mobile ? CAMERA.MOBILE_ORBIT_CLOSE_FACTOR : 0.6);
    const r = R - (R - close) * o;
    const yy = y - 5 * o;
    return out.set(r * Math.sin(a), yy, r * Math.cos(a));
  }

  // die.computeLookAtTarget(): per-screen look-at offsets, linearly blended by progress.
  _computeLookAt(p, out) {
    if (this.mobile && this.particlesHome) {
      const q = this.particlesHome, [ox, oy, oz] = CAMERA.MOBILE_LOOKAT_OFFSET;
      return out.set(q.x + ox, q.y + oy, q.z + oz);
    }
    const L = this.lookAtOffsets ?? CAMERA.SCREEN_LOOKAT_OFFSETS, n = L.length - 1;
    const r = Math.min(1, Math.max(0, p)) * n;
    const i = Math.min(Math.floor(r), n - 1), f = r - i;
    const A = L[i], B = L[i + 1];
    return out.set(A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, A[2] + (B[2] - A[2]) * f);
  }

  // die.writeState()
  _writeState(burstIntensity) {
    const s = this.state;
    s.shake.amplitude = burstIntensity > 0.01 ? burstIntensity : 0;
    this._computeOrbitPosition(this.orbitProgress ?? 0, s.orbit.position);
    this._computeLookAt(this.orbitProgress ?? 0, s.orbit.lookAt);
    // Second act: leave the orbit and follow a camera path (like the site's about-page path).
    if (this.pathT > 0 && this._pathPos) {
      const u = Math.min(1, this.pathT / (this._pathCount - 1));
      this._pathPos.getPoint(u, s.orbit.position);
      this._pathLook.getPoint(u, s.orbit.lookAt);
    }
  }

  /** Camera position / look-at at the end of the orbit (where a path must start). */
  homeState() {
    const position = this._computeOrbitPosition(1, new THREE.Vector3());
    const lookAt = this._computeLookAt(1, new THREE.Vector3());
    return { position, lookAt };
  }

  /**
   * Waypoints for the camera path that follows the orbit: one per pane, the first being
   * homeState(). Smooth centripetal Catmull-Rom curves through positions and look-ats.
   * @param {{position: THREE.Vector3, lookAt: THREE.Vector3}[]} waypoints
   */
  setPath(waypoints) {
    this._pathCount = waypoints.length;
    this._pathPos = new THREE.CatmullRomCurve3(waypoints.map((w) => w.position), false, 'centripetal');
    this._pathLook = new THREE.CatmullRomCurve3(waypoints.map((w) => w.lookAt), false, 'centripetal');
  }

  /** Path progress in waypoint units: 0 = home, 1 = second waypoint, … */
  setPathProgress(t) { this.pathT = Math.max(0, t); }

  // Sie.updateIntroLookAt()
  _updateIntroLookAt() {
    if (!this.introLookAtActive) return;
    if (this.mobile && this.particles) {
      const p = this.particles.position, [ox, oy, oz] = CAMERA.MOBILE_LOOKAT_OFFSET;
      this.introLookAtTarget.set(p.x + ox, p.y + oy, p.z + oz);
      return;
    }
    this.introLookAtTarget.set(0, 0, 0);
  }

  /**
   * _ie.apply(camera, time, dt)
   * @param {number} dt seconds
   * @param {number} time seconds (scene clock)
   * @param {number} burstIntensity energy-burst pulse (0 when idle)
   */
  update(dt, time, burstIntensity = 0) {
    this._writeState(burstIntensity);
    this._updateIntroLookAt();

    const s = this.state, cam = this.camera;
    this._pos.copy(s.orbit.position);
    if (s.intro.lookAtTarget) this._lookAt.copy(s.intro.lookAtTarget);
    else this._lookAt.copy(s.orbit.lookAt);

    this._pos.add(s.intro.positionOffset);

    if (s.shake.amplitude > 0) {
      const a = s.shake.amplitude * CAMERA.SCENE_PULSE_STRENGTH, y = time * 40;
      this._pos.x += Math.sin(y) * a;
      this._pos.y += Math.cos(y * 1.3) * a * 0.7;
    }

    const weight = 1; // max(1 - min(1, outroWeight*2), landmarkWeight) with no outro/landmark
    const AR = CAMERA.AUTO_ROTATE;

    // Auto yaw: swing the view direction about world-up.
    const yaw = Math.sin(time * (TAU / AR.YAW_PERIOD_SEC)) * THREE.MathUtils.degToRad(AR.YAW_DEG) * weight;
    this._view.subVectors(this._lookAt, this._pos).applyAxisAngle(UP, yaw);
    this._lookAt.addVectors(this._pos, this._view);

    // Mouse parallax (frame-rate independent lerp).
    const k = 1 - Math.pow(1 - CAMERA.ROTATION_LERP_SPEED, dt * 60);
    const targetPitch = -s.mouse.targetY * CAMERA.MOUSE_ROTATION_INTENSITY;
    const targetYaw = s.mouse.targetX * CAMERA.MOUSE_ROTATION_INTENSITY;
    this.smoothedMousePitch += (targetPitch - this.smoothedMousePitch) * k;
    this.smoothedMouseYaw += (targetYaw - this.smoothedMouseYaw) * k;
    const pitch = this.smoothedMousePitch * weight, myaw = this.smoothedMouseYaw * weight;

    this._view.subVectors(this._lookAt, this._pos).normalize();
    this._right.crossVectors(this._view, UP).normalize();
    this._q.setFromAxisAngle(UP, myaw);
    this._q.multiply(this._qAxis.setFromAxisAngle(this._view, -myaw));
    this._q.multiply(this._qAxis.setFromAxisAngle(this._right, pitch * 0.1));
    if (this.scene) {
      this.scene.quaternion.copy(this._q);
      this._pivot.copy(this._lookAt).applyQuaternion(this._q);
      this.scene.position.subVectors(this._lookAt, this._pivot);
    }

    // Auto roll: tilt camera-up about the view axis.
    const roll = Math.sin(time * (TAU / AR.ROLL_PERIOD_SEC)) * THREE.MathUtils.degToRad(AR.ROLL_DEG) * weight;
    this._view.subVectors(this._lookAt, this._pos).normalize();
    this._up.copy(UP).applyAxisAngle(this._view, roll);
    cam.up.copy(this._up);
    cam.position.copy(this._pos);
    cam.lookAt(this._lookAt);
    cam.updateMatrixWorld();
  }
}
