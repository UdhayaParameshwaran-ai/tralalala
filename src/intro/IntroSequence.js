// Entrance timeline — port of the site's Lre.play().
//
//   t = 0.00  ring reveal   uTransition 1→0        3.0s  expoScale(8,2,power1.inOut)
//   t = 0.00  camera push   introOffset (0,12,12)→0 3.0s  same ease (look-at pinned to the figure)
//   t = 0.30  sound "transition" (rate .5)
//   t = 0.84  title reveal  noiseProgress 0→1      1.5s  expoScale(10,2)          ("<28%" of the camera tween)
//   t = 1.59  tagline       decodeProgress 0→1     1.0s  none, typing sfx          ("<50%" of the title tween)
//   t = 2.09  UI fade-in    .ui opacity 0→1        1.5s  power1.out                ("<50%" of the decode tween)
//   t = 3.00  onComplete → composer renders the world directly, energy bursts enabled
import gsap from 'gsap';
import { ExpoScaleEase } from 'gsap/EasePack';
import { INTRO } from '../post/Pipeline.js';
import { sound } from './sound.js';

gsap.registerPlugin(ExpoScaleEase);

export class IntroSequence {
  /**
   * @param {object} o
   * @param {{value:number}} o.transitionProgress  IntroTransition uniform (1 → 0)
   * @param {import('../world/CameraRig.js').CameraRig} o.rig
   * @param {{noiseProgress:{value:number}, decodeProgress:{value:number}}} o.heroText
   * @param {string} [o.uiSelector]
   * @param {() => void} [o.onComplete]
   */
  constructor(o) {
    this.opts = o;
    this.timeline = null;
  }

  play() {
    const { transitionProgress, rig, heroText, uiSelector = '.ui', onComplete } = this.opts;
    const { EASE, DURATION, CAMERA_PUSH } = INTRO;
    const tl = gsap.timeline();
    this.timeline = tl;

    gsap.delayedCall(0.3, () => sound.play('transition'));
    rig.beginIntroLookAt();

    tl.to(transitionProgress, { value: 0, duration: DURATION, ease: EASE, onComplete: () => onComplete?.() }, 0);

    const offset = rig.intro.positionOffset;
    offset.set(0, CAMERA_PUSH, CAMERA_PUSH);
    tl.to(offset, { x: 0, y: 0, z: 0, duration: DURATION, ease: EASE, onComplete: () => rig.endIntroLookAt() }, '<');

    tl.to(heroText.noiseProgress, { value: 1, duration: 1.5, ease: 'expoScale(10,2)' }, '<28%');

    tl.to(heroText.decodeProgress, {
      value: 1,
      duration: 1,
      ease: 'none',
      onStart: () => sound.play('typing'),
      onComplete: () => sound.stop('typing'),
      onInterrupt: () => sound.stop('typing'),
    }, '<50%');

    const ui = uiSelector ? document.querySelector(uiSelector) : null;
    if (ui) tl.to(ui, { opacity: 1, duration: 1.5, ease: 'power1.out' }, '<50%');

    return tl;
  }

  destroy() {
    this.timeline?.kill();
    this.timeline = null;
  }
}
