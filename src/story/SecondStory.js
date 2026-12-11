// Second story (six panes after the birthday finale):
//
//   1. appear   — the heart flies to the top right and becomes a butterfly; a young man
//                 sits in the grass on the right, watching it
//   2. approach — the butterfly comes down to him; he reaches up, trying to touch it
//   3. together — it lands on his fingertip, bursts into light and becomes a young woman
//                 sitting beside him; the camera settles behind them as they talk
//   4. night    — as she scrolls, the day turns to night: dark sky, stars, and the young
//                 woman's light is now what lights him and the grass around them
//   5. moon     — the moon appears, in the shape it had on her date; they look up at it
//   6. talk     — their words appear in the sky (SkyTalk.js); they turn back to each other
//
// The particle figure is flown around by tweening one state object (`s`); the camera
// follows a path set on the CameraRig; the two characters are posed every frame.
import gsap from 'gsap';
import * as THREE from 'three';
import { PARTICLES as K } from '../config.js';
import { butterflyTarget, geometryTarget } from '../particles/shapes.js';
import { Figure } from './figures/Figure.js';
import { AvatarFigure, AVATAR_POSES } from './figures/AvatarFigure.js';
import { LightFigure } from './figures/LightFigure.js';
import { PhotoFigure } from './figures/PhotoFigure.js';
import { Beats, speech } from './figures/Beats.js';
import { AVATARS, WOMAN_LOOK, WOMAN_PHOTO, MOON_PHASE } from '../intro/brand.js';
import { sound } from '../intro/sound.js';

export const ACT2 = {
  SCALE: 4.6, // world units per figure unit (sitting height ≈ 4.5; the grass is 1–2 tall)
  MAN: { x: 14, z: 22, yaw: 0.1 }, // seat on the foreground slope, right of the home view
  WOMAN: { right: 0.62, forward: 0.03, scale: 0.94, yaw: 0.2 }, // beside him (figure units)
  SINK: 0.03, // figure units pressed into the ground
  FAR: { size: 0.62 }, // butterfly sprite size when it appears (its scale is in LAYOUTS)
  NEAR: { scale: 0.13, size: 0.2 }, // butterfly at his fingertips
  WOMAN_SIZE: 0.3, // particle sprite size while they form her
  // Scroll positions inside this act (pane units: 3 = together, 4 = night, 5 = moon, 6 = talk).
  NIGHT: [3.1, 3.95], // the sky darkens between these
  MOON: [4.12, 4.9], // the moon rises and brightens between these
  MOON_RISE: 0.16, // how far below its place it starts (as a slope)
  HER_LIGHT_AT: 0.42, // height on her (figure units) the light on him comes from
};

/**
 * Camera + butterfly placement per aspect ratio, as [right, up, forward] in world units
 * measured from where the man sits, in the direction he faces. `cam` = one
 * [position, lookAt] pair per pane; `far` = where the butterfly first appears;
 * `moon` = the direction of the moon (it is infinitely far away).
 */
export const LAYOUTS = {
  // The couple sit in the left third of the frame; the butterfly comes in from the open
  // right side (lake and sky), and he turns right to reach for it.
  landscape: {
    far: [25, 9, 6], farScale: 0.6,
    cam: [
      [[-1, 6.5, -15], [14, 4.2, 12]], [[0, 5.4, -10], [6, 3.4, 6]], [[3, 6, -11.5], [7.5, 2.4, 6]],
      // night: pull back and tilt up to the sky; moon / talk: lower, looking up past them
      [[3.4, 5.2, -14], [8, 4.6, 8]], [[2.6, 4.5, -15], [9, 7.6, 10]], [[3, 4.7, -13.8], [8.6, 7, 10]],
    ],
    moon: [0.66, 0.3, 0.68],
  },
  portrait: {
    far: [1.6, 15, 13], farScale: 0.4,
    cam: [
      [[0.6, 8.5, -27], [1, 7, 6]], [[-0.6, 6, -17], [1.3, 4.2, 4]], [[1.45, 8, -19], [1.45, 2.6, 5]],
      [[1.45, 6.6, -22], [1.45, 5.5, 5]], [[1.45, 5.6, -25], [1.45, 10.5, 5]], [[1.45, 5.8, -24], [1.45, 10, 5]],
    ],
    moon: [0.1, 0.5, 0.86],
  },
};

/**
 * Their little unscripted actions while they sit together: every few seconds one is picked
 * at random (see figures/Beats.js), so neither of them loops the same motion.
 * dur = seconds it lasts [min, max]; weight = how often; when = only if it fits the moment
 * (c.he / c.she = who is talking, c.moon = the moon pane, c.night).
 */
export const BEATS = {
  man: {
    nod: { dur: [1.1, 1.7], weight: 1.4, when: (c) => c.she }, // nods as he listens
    lake: { dur: [2.5, 4.5], weight: 1.2, when: (c) => !c.moon }, // looks out over the lake
    shy: { dur: [1.8, 3] }, // looks down, smiling to himself
    laugh: { dur: [1.4, 2.2] }, // head back, shoulders shake
    hand: { dur: [1.8, 3.2], weight: 1.6, when: (c) => c.he }, // talks with his hand
    // (no hand-to-the-neck or hand-to-the-chest: with this rig the arm folds through his head)
    sky: { dur: [3, 5], weight: 0.8 }, // leans back and looks up
    closer: { dur: [2.5, 4] }, // leans in towards her
  },
  woman: {
    hair: { dur: [2.2, 3.4], weight: 1.2 }, // runs a hand through her hair
    hand: { dur: [1.8, 3], weight: 1.6, when: (c) => c.she }, // talks with her hand
    lap: { dur: [3, 5], weight: 0.8 }, // hand in her lap
    shy: { dur: [1.8, 3] }, // looks down
    laugh: { dur: [1.4, 2.2], when: (c) => c.he },
    nod: { dur: [1.1, 1.7], when: (c) => c.he },
    closer: { dur: [2.5, 4] }, // leans in towards him
    sky: { dur: [2.5, 4], weight: 0.7, when: (c) => c.night && !c.moon }, // looks up at the stars
    point: { dur: [2.5, 3.5], weight: 2.5, when: (c) => c.moon }, // points at the moon
  },
};

// His reaching pose (figure units, root-local) and where the butterfly sits on his hand.
// The butterfly comes in from his right: he turns that way, leans into it and stretches
// his right arm out towards it. twist/sway < 0 = towards his right.
const REACH = {
  hand: new THREE.Vector3(0.31, 0.9, -0.27), // stylised figure's wrist at full reach
  dir: new THREE.Vector3(0.82, 0.48, -0.32), // avatar: arm direction from the shoulder (right, up, forward)
  extend: 0.96, // fraction of the arm's length (≈ straight arm)
  lean: -0.04, twist: -0.5, sway: -0.08,
};
// Where the butterfly hovers before the touch, relative to the landing spot (figure units).
const HOVER_OFFSET = new THREE.Vector3(0.14, 0.12, -0.06);
const TOUCH_OFFSET = new THREE.Vector3(0.015, 0.075, -0.035);

const clamp = THREE.MathUtils.clamp;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

if (typeof window !== 'undefined') window.__LAYOUTS = LAYOUTS; // live tuning from the console

export class SecondStory {
  /**
   * @param {import('../world/World.js').World} world
   * @param {import('./WishLights.js').WishLights} [lights] her wish star (the butterfly comes out of it)
   * @param {()=>THREE.Vector3} [starHome] where the star waits in the sky
   */
  constructor(world, lights, starHome) {
    this.world = world;
    this.lights = lights;
    this.starHome = starHome;
    this.p = world.particles;
    this.active = false; // true while this act owns the particle figure's transform
    this.home = new THREE.Vector3(...K.POSITION);
    this.s = {
      px: this.home.x, py: this.home.y, pz: this.home.z, scale: 1, rx: 0, ry: 0, rz: 0,
      flap: 0, size: 1, bob: 0, particles: 1,
      man: 0, reach: 0, lookB: 0, lookW: 0, lookM: 0, pointM: 0, talk: 0, woman: 0, glow: 0, awe: 0,
    };
    this.manBeats = new Beats(BEATS.man, { gap: [1.2, 3.5] });
    this.womanBeats = new Beats(BEATS.woman, { gap: [1.5, 4] });
    /** 'he' | 'she' | null: who said the newest line in the sky (set by the talk pane). */
    this.speaker = null;
    this._turn = 1;
    this._turnV = 1;
    this._turnT = 3;
    this.t = 0; // scroll position inside this act (pane units)
    this.moonDir = new THREE.Vector3(0.5, 0.35, -0.8).normalize();
    this._moonNow = new THREE.Vector3();
    this._moonAt = new THREE.Vector3();
    this._v4 = new THREE.Vector3();
    this._v5 = new THREE.Vector3();
    this._herPos = new THREE.Vector3();
    this.man = new Figure('man');
    // 'light' = the illustration drawn in code; otherwise the built-in 3D figure (which a
    // model in AVATARS.woman replaces, see _loadAvatar).
    this.woman = WOMAN_LOOK === 'light' || WOMAN_LOOK === 'photo' ? new LightFigure() : new Figure('woman', { look: WOMAN_LOOK });
    world.scene.add(this.man.root, this.woman.root);
    this.man.setPresence(0);
    this.woman.setPresence(0);
    this._v1 = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._v3 = new THREE.Vector3();
  }

  /**
   * Her as a real person turned into light (WOMAN_LOOK 'photo'): a photo / video from
   * WOMAN_PHOTO. Until that is set (or if it fails to load) she stays the drawn figure.
   */
  async _loadPhoto() {
    // Try a picture from the address bar: ?photo=/her/x.mp4&photoKey=dark&photoThreshold=0.5
    // &photoCrop=0.2,0,0.8,1&photoHeight=0.95&photoMirror=1
    const q = new URLSearchParams(location.search), src = q.get('photo');
    if (WOMAN_LOOK !== 'photo' && !src) return;
    const num = (k) => (q.has(k) ? Number(q.get(k)) : undefined);
    const over = Object.fromEntries(Object.entries({
      SRC: src || undefined, KEY: q.get('photoKey') || undefined, THRESHOLD: num('photoThreshold'), SOFT: num('photoSoft'), GLOW: num('photoGlow'),
      CROP: q.get('photoCrop')?.split(',').map(Number), HEIGHT: num('photoHeight'),
      ANCHOR: q.get('photoAnchor')?.split(',').map(Number), SEAT: num('photoSeat'), RIM: num('photoRim'),
      // &photoClip=15,29 (seconds); another file starts with the whole of it
      CLIP: q.has('photoClip') ? q.get('photoClip').split(',').map(Number) : src ? null : undefined,
      MIRROR: q.has('photoMirror') ? q.get('photoMirror') === '1' : undefined,
    }).filter(([, v]) => v !== undefined));
    const cfg = { ...WOMAN_PHOTO, ...over };
    if (!cfg.SRC) return;
    try {
      const photo = await PhotoFigure.load(cfg);
      this.world.scene.remove(this.woman.root);
      this.woman = photo;
      this.world.scene.add(photo.root);
      photo.setPresence(0);
    } catch (err) {
      console.warn('[story] her photo failed to load, using the drawn figure', err);
    }
  }

  /** Swap a built-in figure for a realistic avatar (AVATARS in brand.js), if one is set. */
  async _loadAvatar(role) {
    // ?woman=/models/x.glb previews another model for her without changing brand.js.
    const query = new URLSearchParams(location.search).get(role);
    if (role === 'woman' && (WOMAN_LOOK === 'light' || WOMAN_LOOK === 'photo') && !query) return; // not a 3D model
    const url = query || AVATARS?.[role];
    if (!url) return;
    try {
      const opts = role === 'woman' ? { pose: AVATAR_POSES.woman, look: WOMAN_LOOK === 'spirit' ? 'spirit' : 'real' } : { pose: AVATAR_POSES.man };
      const avatar = await AvatarFigure.load(url, opts);
      avatar.isAvatar = true;
      avatar.setWind(this.world.wind);
      this.world.scene.remove(this[role].root);
      this[role] = avatar;
      this.world.scene.add(avatar.root);
      avatar.setPresence(0);
      // The model's credit line (CC BY) shows only while that model is on screen.
      if (role === 'woman' && url === AVATARS.woman) document.querySelector('.credits')?.removeAttribute('hidden');
    } catch (err) {
      console.warn(`[story] avatar for ${role} failed to load, using the built-in figure`, err);
    }
  }

  /** Seat the characters on the terrain and build the particle shapes. */
  async prepare() {
    await Promise.all([this._loadAvatar('man'), this._loadAvatar('woman'), this._loadPhoto()]);
    const { renderer, grassField } = this.world;
    const { man, woman } = this;
    woman.setWind?.(this.world.wind);
    const S = ACT2.SCALE, M = ACT2.MAN, Wc = ACT2.WOMAN;
    const ground = (x, z) => grassField.getHeightAt(renderer, x, z);

    man.root.scale.setScalar(S);
    man.root.rotation.y = M.yaw;
    man.root.position.set(M.x, ground(M.x, M.z) - ACT2.SINK * S, M.z);
    man.setGround(man.root.position.y);

    const w = man.toParent(new THREE.Vector3(woman.cfg?.RIGHT ?? Wc.right, 0, -Wc.forward)); // a photo may set its own distance
    woman.root.scale.setScalar(S * (woman.isAvatar || woman.isLight || woman.isPhoto ? 1 : Wc.scale)); // an avatar / the drawing has her real size
    woman.root.rotation.y = M.yaw + Wc.yaw; // angled a little towards him
    woman.root.position.set(w.x, ground(w.x, w.z) - ACT2.SINK * S, w.z);
    woman.setGround(woman.root.position.y);
    // Her pose once she is there: turned to him. The particles form exactly this.
    Object.assign(woman.pose, { headYaw: 1.05, sway: 0.07, twist: 0.14 });
    woman.base = { ...woman.pose };
    woman.snap();

    const n = K.TEXTURE_SIZE;
    this.p.addShape('butterfly', butterflyTarget(n));
    this.p.addShape('woman', geometryTarget(n, woman.surfaceGeometry()));

    // Where his fingertips end up at full reach = where the butterfly lands.
    Object.assign(man.pose, { lean: REACH.lean, twist: REACH.twist, sway: REACH.sway, point: 1 });
    man.snap();
    if (man.reachHand) {
      // Avatar: a nearly straight arm out to his right, from wherever the turned shoulder is.
      const shoulder = man.shoulderLocal('R');
      man.reachHand.copy(shoulder).addScaledVector(REACH.dir.clone().normalize(), man.armReach('R') * REACH.extend);
    }
    man.handTarget.R.copy(man.reachHand ?? REACH.hand);
    man.snap();
    const tip = man.touchLocal ? man.touchLocal() : man.handLocal('R').add(TOUCH_OFFSET);
    this.touchFromWrist = tip.clone().sub(man.handTarget.R); // wrist → landing spot
    this.touch = man.toParent(tip);
    this.hover = man.toParent(tip.clone().add(HOVER_OFFSET)); // just out of reach, further right
    Object.assign(man.pose, { lean: man.rest.lean, twist: 0, sway: 0, point: 0 });
    man.handTarget.R.copy(man.rest.handR);
    man.snap();
  }

  /** Camera path + far butterfly spot for the current aspect ratio. */
  attach(rig) {
    this.rig = rig;
    this.layout();
  }

  layout() {
    if (!this.rig) return;
    const S = ACT2.SCALE, man = this.man;
    // A point in his frame, in world units: right, up, forward (the way he faces).
    const at = (right, up, forward) => man.toParent(new THREE.Vector3(right / S, up / S, -forward / S));
    const L = LAYOUTS[window.innerWidth / window.innerHeight < 0.9 ? 'portrait' : 'landscape'];
    this.far = at(...L.far);
    this.farScale = L.farScale;
    this.rig.setPath([this.rig.homeState(), ...L.cam.map(([p, l]) => ({ position: at(...p), lookAt: at(...l) }))]);
    // The moon's direction, from his frame (right, up, forward) to the world.
    const [mr, mu, mf] = L.moon;
    this.moonDir.set(mr, mu, -mf).normalize().applyQuaternion(man.root.quaternion);
    this.setProgress(this.t);
  }

  /**
   * Scroll position inside this act, in panes (0 = the finale heart, 3 = together,
   * 4 = night, 5 = moon, 6 = talk). The night and the moon follow the scroll itself.
   */
  setProgress(t) {
    this.t = t;
    const night = smooth(ACT2.NIGHT[0], ACT2.NIGHT[1], t);
    const moon = smooth(ACT2.MOON[0], ACT2.MOON[1], t);
    this.world.setNight(night);
    // It rises into place as it brightens.
    const dir = this._moonNow.copy(this.moonDir);
    dir.y -= ACT2.MOON_RISE * (1 - moon) ** 2;
    this.world.setMoon(dir.normalize(), MOON_PHASE, moon);
  }

  /**
   * Move to a pane of this act: k = 0 appear, 1 approach, 2 together, 3 night, 4 moon,
   * 5 talk; k < 0 hands the particle figure back to the first act (the finale heart).
   * @param {number} k pane within this act
   * @param {number} fromK the pane we are coming from (may be < 0)
   */
  enter(k, fromK) {
    const s = this.s, P = this.p;
    this.tl?.kill();
    gsap.killTweensOf(s);
    const tl = (this.tl = gsap.timeline());
    const to = (vars, at) => tl.to(s, vars, at);
    const { home, far, hover, touch } = this;

    if (k < 0) {
      if (!this.active) return;
      tl.call(() => P.setShape('heart'), null, 0);
      to({ px: home.x, py: home.y, pz: home.z, scale: 1, size: 1, rx: 0, ry: 0, rz: 0, duration: 2.3, ease: 'power2.inOut' }, 0);
      to({ flap: 0, bob: 0, duration: 0.7 }, 0);
      to({ man: 0, woman: 0, glow: 0, reach: 0, lookB: 0, lookW: 0, lookM: 0, pointM: 0, talk: 0, duration: 0.9 }, 0);
      to({ particles: 1, duration: 0.4 }, 0);
      // Her wish is back in the sky, waiting.
      tl.call(() => { if (this.lights && this.starHome) this.lights.showStar(this.starHome(), { fade: 0.9 }); }, null, 0.6);
      tl.call(() => { this.active = false; }, null, 2.35);
      return;
    }

    if (!this.active) {
      // Take over the figure from where the first act leaves it (home, upright).
      this.active = true;
      Object.assign(s, { px: home.x, py: home.y, pz: home.z, scale: 1, rx: 0, ry: 0, rz: 0, size: 1, particles: 1 });
    }
    const back = fromK > k;
    to({ awe: 0, duration: 0.6 }, 0);
    if (k < 3) to({ lookM: 0, pointM: 0, duration: 1, ease: 'power2.inOut' }, 0);

    if (k === 0) {
      const fromStar = !back && this.lights?.starVisible;
      if (fromStar) {
        // The heart melts into light; her wish star drifts down to where the butterfly
        // will be, and with a soft flash the butterfly comes out of it.
        const L = this.lights;
        to({ particles: 0, duration: 0.8, ease: 'power1.in' }, 0);
        tl.call(() => L.moveStar(far, 2.1), null, 0.3);
        tl.call(() => { L.hideStar({ burst: true, fade: 0.9 }); P.setShape('butterfly', { kick: 0.2 }); sound.sfx('ting'); }, null, 2.4);
        to({ particles: 1, duration: 0.7, ease: 'power1.out' }, 2.4);
        to({ flap: 1, bob: 1, duration: 1.0, ease: 'power1.inOut' }, 2.5);
        to({ woman: 0, glow: 0, duration: 0.5 }, 0);
      } else {
        tl.call(() => { if (P.currentShape !== 'butterfly') { P.setShape('butterfly'); sound.sfx('ting'); } }, null, back ? 0 : 0.3);
        to({ flap: 1, bob: 1, duration: 1.2, ease: 'power1.inOut' }, back ? 0 : 1);
        to({ particles: 1, woman: 0, glow: 0, duration: 0.5 }, 0);
      }
      to({ px: far.x, py: far.y, pz: far.z, duration: fromStar ? 2.3 : 2.6, ease: 'power2.inOut' }, 0);
      to({ scale: this.farScale, size: ACT2.FAR.size, rx: -0.4, ry: 0.15, rz: 0.1, duration: 2.2, ease: 'power2.inOut' }, 0);
      to({ man: 1, duration: 1.8, ease: 'power1.inOut' }, 0.4);
      to({ reach: 0, talk: 0, lookW: 0, duration: 1, ease: 'power2.inOut' }, 0);
      to({ lookB: 1, duration: 1.4, ease: 'power2.inOut' }, 1.2);
    } else if (k === 1) {
      const t0 = back ? 0.35 : 0;
      if (back) {
        to({ woman: 0, glow: 0, duration: 0.7 }, 0);
        to({ particles: 1, duration: 0.4 }, 0.15);
        tl.call(() => P.setShape('butterfly'), null, 0.3);
      } else {
        tl.call(() => { if (P.currentShape !== 'butterfly') P.setShape('butterfly', { kick: 0 }); }, null, 0);
        to({ particles: 1, woman: 0, duration: 0.4 }, 0);
      }
      to({ px: hover.x, py: hover.y, pz: hover.z, duration: 2.8, ease: 'power2.inOut' }, t0);
      to({ scale: ACT2.NEAR.scale, size: ACT2.NEAR.size, rx: -0.45, ry: -0.2, rz: 0.12, duration: 2.6, ease: 'power2.inOut' }, t0);
      to({ flap: 1, duration: 0.6 }, t0);
      to({ bob: 0.5, duration: 2 }, t0 + 0.4);
      to({ man: 1, duration: 0.8 }, 0);
      to({ reach: 1, duration: 1.7, ease: 'power2.out' }, t0 + 0.9);
      to({ lookB: 1, lookW: 0, talk: 0, duration: 1, ease: 'power2.inOut' }, 0);
    } else {
      const W = this.woman.root.position, wyaw = this.woman.root.rotation.y;
      if (k > 2 || fromK > 2) {
        // The night panes (and coming back from them): they are already together. Make
        // sure of it (the touch may have been scrolled past half-way), then set the mood:
        // on the moon pane they both look up at it; otherwise they talk to each other.
        const moon = k === 4;
        tl.call(() => { if (P.currentShape !== 'woman') P.setShape('woman', { kick: 0 }); }, null, 0);
        to({ px: W.x, py: W.y, pz: W.z, scale: 1, rx: 0, ry: wyaw, rz: 0, flap: 0, bob: 0, size: ACT2.WOMAN_SIZE, duration: 0.6, ease: 'power2.out' }, 0);
        to({ particles: 0, glow: 0, duration: 0.6 }, 0);
        to({ man: 1, woman: 1, reach: 0, lookB: 0, duration: 0.9 }, 0);
        to({ lookW: 1, duration: 1.2, ease: 'power2.inOut' }, 0);
        to({ lookM: moon ? 1 : 0, duration: 1.8, ease: 'power2.inOut' }, moon ? 0.5 : 0);
        // On the moon pane he points it out to her (and keeps pointing while it is spoken of).
        if (moon) to({ pointM: 1, duration: 1.4, ease: 'power2.inOut' }, 1.1);
        else to({ pointM: 0, duration: 1.1, ease: 'power2.inOut' }, 0);
        to({ talk: moon ? 0.25 : 1, duration: 1.5 }, 0.2);
      } else if (fromK === k - 1) {
        // The touch: it settles on his fingertip, flashes, and the light becomes her.
        to({ px: touch.x, py: touch.y, pz: touch.z, bob: 0, duration: 0.45, ease: 'power2.out' }, 0);
        tl.call(() => { this.world.fireBurst(1); sound.sfx('magic'); P.setShape('woman'); }, null, 0.45);
        to({ flap: 0, duration: 0.35 }, 0.45);
        to({ px: W.x, py: W.y, pz: W.z, duration: 1.3, ease: 'power2.inOut' }, 0.5);
        to({ scale: 1, duration: 1.5, ease: 'power2.inOut' }, 0.5);
        to({ rx: 0, ry: wyaw, rz: 0, duration: 0.9, ease: 'power2.inOut' }, 0.5);
        to({ size: ACT2.WOMAN_SIZE, duration: 1 }, 0.5);
        tl.set(s, { glow: 1 }, 1.5);
        to({ woman: 1, duration: 1.5, ease: 'power1.inOut' }, 1.6);
        to({ glow: 0, duration: 1.8, ease: 'power2.out' }, 2.6);
        to({ particles: 0, duration: 1.4, ease: 'power1.in' }, 2.5);
        to({ man: 1, duration: 0.3 }, 0);
        to({ reach: 0, duration: 1.4, ease: 'power2.inOut' }, 0.7);
        to({ lookB: 0, duration: 0.9 }, 0.9);
        to({ lookW: 1, duration: 1.3, ease: 'power2.inOut' }, 1.6);
        to({ talk: 1, duration: 1.5 }, 3.4);
        // Awe: as the light becomes her he draws back, hand to his chest, then eases.
        tl.fromTo(s, { awe: 0 }, { awe: 1, duration: 0.45, ease: 'power2.out', overwrite: 'auto' }, 0.55);
        tl.to(s, { awe: 0, duration: 1.8, ease: 'power2.inOut', overwrite: 'auto' }, 2.6);
      } else {
        // Arriving any other way (e.g. a preview link): just be there.
        tl.call(() => P.setShape('woman', { kick: 0 }), null, 0);
        tl.set(s, { px: W.x, py: W.y, pz: W.z, scale: 1, rx: 0, ry: wyaw, rz: 0, flap: 0, bob: 0, size: ACT2.WOMAN_SIZE, particles: 0, glow: 0 }, 0);
        to({ man: 1, woman: 1, lookW: 1, talk: 1, lookB: 0, reach: 0, duration: 1.2 }, 0.2);
      }
    }
  }

  /** Per frame. */
  update(dt, time) {
    const s = this.s;
    if (!this.active && s.man < 0.003 && s.woman < 0.003) {
      this.world.glow.strength = 0;
      return;
    }
    const P = this.p, pts = P.points, { man, woman } = this;

    if (this.active) {
      const A = 1.3 * s.scale * s.bob; // flutter, proportional to the wingspan
      pts.position.set(
        s.px + Math.sin(time * 1.31) * A,
        s.py + Math.sin(time * 2.07 + 1) * A * 0.8,
        s.pz + Math.cos(time * 0.93) * A * 0.6,
      );
      pts.rotation.set(
        s.rx + Math.sin(time * 1.7) * 0.1 * s.bob,
        s.ry + Math.sin(time * 0.83) * 0.28 * s.bob,
        s.rz + Math.sin(time * 1.31 + 1.57) * 0.16 * s.bob,
      );
      pts.scale.setScalar(s.scale);
      P.fx.flap = s.flap;
      P.fx.size = s.size;
      P.setPresence(s.particles);
      // While the sparkles fade into her, they mustn't hide her (they'd write depth over her).
      P.points.material.depthWrite = s.woman < 0.01;
      const burst = this.world.energyBurst.mesh;
      burst.position.copy(pts.position);
      burst.quaternion.copy(pts.quaternion);
      burst.scale.copy(pts.scale);
    }

    // Who is talking: on the last pane, whoever said the newest line in the sky; otherwise
    // turns of a random length, so the rhythm never repeats. 1 = he talks, 0 = she talks.
    this._turnT -= dt;
    if (this.speaker) {
      this._turn = this.speaker === 'he' ? 1 : 0;
      this._turnT = 2 + Math.random() * 3;
    } else if (this._turnT <= 0) {
      this._turn = 1 - this._turn;
      this._turnT = 2.5 + Math.random() * 4.5;
    }
    this._turnV += (this._turn - this._turnV) * (1 - Math.exp(-dt * 3));
    const he = s.talk * this._turnV, she = s.talk * (1 - this._turnV);

    // Their little unscripted actions (see BEATS at the top).
    const ctx = { he: this._turn === 1, she: this._turn === 0, moon: s.lookM > 0.5, night: this.world.night > 0.5 };
    const together = s.talk > 0.2 && s.woman > 0.9 ? 1 : 0;
    this.manBeats.update(dt, ctx, together);
    this.womanBeats.update(dt, ctx, together);
    const mb = this.manBeats.levels, wb = this.womanBeats.levels;

    // The moon, as each of them sees it (a far point in the sky).
    const moonAt = this._moonAt.copy(this._moonNow).multiplyScalar(4000).add(man.root.position);
    const gazeM = s.lookM;

    // Her light: the bloom around her, and the light it throws on him.
    this.world.glow.strength = s.woman * (1 + 0.5 * s.glow) * (woman.glowScale ?? 1);
    man.setNight?.(this.world.night);
    woman.faceCamera?.(this.world.camera);
    // her shading follows the scene's light: the sun by day, the moon by night
    woman.setLight?.(this.world.night > 0.5 ? this._v1.copy(moonAt).sub(woman.root.position) : this.world.directionalLight.position);
    if (man.setHerLight) {
      woman.root.updateWorldMatrix(true, false);
      man.setHerLight(woman.root.localToWorld(this._herPos.set(0, ACT2.HER_LIGHT_AT, 0)), s.woman);
    }

    man.setPresence(s.man);
    if (s.man > 0.003) {
      const up = man.lookAngles(man.fromParent(moonAt, this._v1)); // the moon in his frame
      const yawM = clamp(up.yaw, -1.1, 1.1), pitchM = clamp(up.pitch, -0.2, 0.6);
      const b = man.fromParent(pts.position, this._v1); // the butterfly in his frame
      const look = man.lookAngles(b);
      const yawB = clamp(look.yaw, -1.2, 1.2), pitchB = clamp(look.pitch, -0.3, 0.8);
      const words = speech(time, 0) * he; // his head moves with his words, not to a beat
      const nod = mb.nod * Math.sin(this.manBeats.u * Math.PI * 4);
      // How far his eyes leave her: out over the lake, down (shy), up at the sky.
      const away = clamp(mb.lake * 0.8 + mb.shy * 0.45 + mb.sky * 0.6, 0, 0.9);
      man.pose.headYaw = yawB * s.lookB + (-1.05 + 0.05 * Math.sin(time * 0.7)) * s.lookW * (1 - gazeM) * (1 - away) + yawM * gazeM;
      man.pose.headPitch = pitchB * s.lookB + pitchM * gazeM + words * 0.04 + she * 0.025 * Math.sin(time * 1.9)
        - 0.09 * nod - 0.2 * mb.shy + 0.2 * mb.sky + 0.12 * mb.laugh + 0.08 * s.awe;
      man.pose.headTilt = -0.06 * s.lookW + 0.05 * mb.shy - 0.07 * mb.closer + words * 0.02 * Math.sin(time * 2.3);
      man.pose.lean = THREE.MathUtils.lerp(man.rest.lean, REACH.lean, s.reach) - 0.05 * s.lookW
        + 0.07 * mb.sky + 0.035 * mb.lake - 0.04 * mb.closer + mb.laugh * 0.012 * Math.sin(time * 13) + 0.1 * s.awe;
      man.pose.twist = REACH.twist * s.reach - 0.2 * s.lookW * (1 - 0.6 * gazeM) - 0.1 * mb.closer + 0.08 * mb.lake; // turn right towards it / towards her
      man.pose.sway = REACH.sway * s.reach - 0.04 * mb.closer;
      man.pose.point = Math.max(s.reach, s.pointM);

      // Right hand: from his knee towards the butterfly, never further than his arm.
      const shoulder = man.shoulderLocal('R', this._v2);
      const want = this._v3.copy(b).sub(this.touchFromWrist).sub(shoulder).clampLength(0, man.armReach('R') - 0.006).add(shoulder);
      const e = smooth(0, 1, s.reach);
      const R = man.handTarget.R;
      R.lerpVectors(man.rest.handR, want, e);
      R.y += Math.sin(Math.PI * e) * 0.05;
      // Talking with his hand: it lifts and moves with his words.
      const hg = mb.hand, wob = speech(time, 3);
      // (small: the hand leaves his knee a little, the elbow stays down)
      R.x += hg * (0.02 + 0.015 * Math.sin(time * 2.1));
      R.y += hg * (0.05 + 0.025 * wob);
      R.z -= hg * 0.025;
      // Never let the hand come up past his chest or in towards his body.
      R.y = Math.min(R.y, shoulder.y - 0.12 + e); // (no limit while he reaches for the butterfly)
      // Pointing at the moon: his arm out straight along the line to it, well away from his
      // head (the arm never folds), with a small settle as he holds it.
      const pm = smooth(0, 1, s.pointM);
      if (pm > 0.001) {
        const toMoon = this._v4.copy(man.fromParent(moonAt, this._v5)).sub(shoulder).normalize();
        toMoon.y += 0.45; toMoon.normalize(); // a little higher than the line to it: clearly up into the sky, above her head
        const aim = toMoon.multiplyScalar(man.armReach('R') * 0.9).add(shoulder);
        aim.y += 0.006 * Math.sin(time * 1.6);
        R.lerp(aim, pm);
      }
      man.update(dt, time);
    }

    woman.setPresence(s.woman);
    woman.material.uniforms.uGlow.value = s.glow;
    if (s.woman > 0.003 && woman.isPhoto) {
      // A real person in a photo: she breathes; she leans in to him, shifts as she talks,
      // laughs, and sits up to look at the moon.
      woman.pose.lean = 0.045 * wb.closer + 0.02 * wb.hand + 0.03 * wb.nod * Math.sin(this.womanBeats.u * Math.PI * 4)
        + wb.laugh * 0.012 * Math.sin(time * 14) - 0.015 * wb.sky;
      woman.pose.lift = 0.02 * (wb.sky + wb.point) + 0.03 * gazeM + 0.01 * wb.laugh;
      woman.pose.lean -= 0.03 * gazeM; // away from him, towards the moon
      woman.pose.look = gazeM; // her head turns up towards the moon
      woman.update(dt, time);
    } else if (s.woman > 0.003 && woman.isLight) {
      // The drawn figure: she looks up at the moon, laughs, tilts her head, and her arms
      // take a pose for each beat.
      const words = speech(time, 5) * she;
      const nod = wb.nod * Math.sin(this.womanBeats.u * Math.PI * 4);
      woman.pose.lookUp = gazeM * 0.85 + wb.laugh * 0.4 + wb.sky * 0.6;
      woman.pose.headTilt = 0.04 * s.talk + words * 0.035 + wb.shy * 0.16 + 0.05 * nod + he * 0.02 * Math.sin(time * 1.3);
      woman.pose.lean = woman.rest.lean + 0.05 * wb.closer - 0.02 * wb.sky + wb.laugh * 0.012 * Math.sin(time * 14);
      woman.setArms({ hair: 'tuck', hand: 'talk', point: 'point', lap: 'lap' }[this.womanBeats.name] ?? 'rest');
      woman.update(dt, time);
    } else if (s.woman > 0.003) {
      const base = woman.base;
      const up = woman.lookAngles(woman.fromParent(moonAt, this._v1)); // the moon in her frame
      const yawM = clamp(up.yaw, -1.1, 1.1), pitchM = clamp(up.pitch, -0.2, 0.6);
      woman.pose.headYaw = (base.headYaw + 0.05 * Math.sin(time * 0.6 + 1) * s.talk) * (1 - gazeM) + yawM * gazeM;
      woman.pose.headPitch = pitchM * gazeM + speech(time, 5) * she * 0.04 + he * 0.03 * Math.sin(time * 2.1) + 0.12 * wb.laugh - 0.15 * wb.shy;
      woman.pose.headTilt = 0.07 * s.talk + he * 0.04 * Math.sin(time * 1.3);
      woman.pose.lean = woman.rest.lean + wb.laugh * 0.012 * Math.sin(time * 14);
      woman.pose.sway = base.sway + 0.02 * s.talk;
      woman.handTarget.L.copy(woman.rest.handL);
      woman.handTarget.L.x -= wb.hand * 0.05;
      woman.handTarget.L.y += wb.hand * (0.09 + 0.04 * speech(time, 8));
      woman.update(dt, time);
    }
  }
}
