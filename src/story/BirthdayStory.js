// The birthday particle story, played after "Open your gift".
//
//   entrance: loose glowing cloud ─▶ "r"
//   scroll:   5 panes, camera orbits the world 360° (port of the site's home orbit)
//             r ─▶ age ─▶ heart ─▶ cake ──blow / tap──▶ heart (keeps beating)
//             then 3 more panes on a camera path (SecondStory.js):
//             butterfly appears ─▶ he reaches for it ─▶ it becomes her, beside him
//             then 3 night panes: the sky darkens ─▶ the moon of her date ─▶ their talk in the sky
//
// In the first five panes, scroll progress (0..1) drives, like the original's setOrbitProgress():
//   · the camera orbit + look-at   (CameraRig.setOrbitProgress)
//   · which shape is shown          (SHAPE_BREAKPOINTS, same values as the site)
//   · the figure's yaw, so each shape faces the camera when its pane settles
import gsap from 'gsap';
import * as THREE from 'three';
import { PARTICLES as K } from '../config.js';
import { BIRTHDAY, WISH, WISH_MODE } from '../intro/brand.js';
import { sound } from '../intro/sound.js';
import { cloudTarget, heartTarget, textTarget, cakeTarget, dandelionTarget, dandelionBlownTarget, KIND_FLAME, KIND_DARK, KIND_FROST } from '../particles/shapes.js';
import { WishLights } from './WishLights.js';
import { StoryScroll } from './StoryScroll.js';
import { SecondStory } from './SecondStory.js';
import { SkyTalk } from './SkyTalk.js';

// Ct.SHAPE_BREAKPOINTS: shape i+1 takes over once progress passes breakpoint i.
const SHAPE_BREAKPOINTS = [0.2, 0.4, 0.7, 0.9];
// Per-pane camera look-at (site values, except the heart pane: the orbit is closest and
// lowest there, so look up at the figure to frame it in the sky instead of cropping it).
const LOOKAT = [[0, 0, 0], [0, 5, 5], [0, 6, -7], [0, 5, 5], [0, 0, 0]];
const CAKE = 3; // the wish pane (cake or dandelion)
const FINALE = 4;
const TAU = Math.PI * 2;
const WISH_HOLD_S = 2.6; // seconds of holding to make the wish
// Where the wish star waits, relative to the figure's home (world units): up and right.
const STAR_OFFSET = new THREE.Vector3(16, 6, -8);
const _pv = new THREE.Vector3();
const cubicInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export class BirthdayStory {
  /**
   * @param {import('../world/World.js').World} world
   * @param {HTMLElement} uiRoot element the captions are added to (the .ui overlay)
   */
  constructor(world, uiRoot) {
    this.world = world;
    this.p = world.particles;
    this.screens = BIRTHDAY.screens;
    this.screen = 0;
    this.shapeIndex = -1;
    // How she makes her wish: WISH_MODE, or ?wish=hold / ?wish=dandelion to compare.
    const q = new URLSearchParams(location.search).get('wish');
    this.mode = WISH[q] ? q : WISH_MODE;
    this.wished = false;
    this.holding = false;
    this.lights = new WishLights(world.renderer);
    world.scene.add(this.lights.object);
    this.act2 = new SecondStory(world, this.lights, () => this.starSky());
    this._buildCaption(uiRoot);
    this.talk = new SkyTalk(uiRoot);
    this.talkIndex = this.screens.findIndex((sc) => sc.id === 'talk');
    this._buildWishUI(uiRoot);
    this._buildScrollHint(uiRoot);
  }

  /** Build every morph target and start as the loose cloud. Call after fonts are ready. */
  async prepare() {
    const n = K.TEXTURE_SIZE;
    this.p.addShape('cloud', cloudTarget(n), { crisp: 0 });
    this.p.addShape('heart', heartTarget(n));
    this.p.addShape('age', await textTarget(n, String(BIRTHDAY.age)));
    if (this.mode === 'hold') {
      const cake = cakeTarget(n, { candles: BIRTHDAY.candles });
      this.p.addShape('wish', cake);
      this.flameLocal = clusterCentres(cake, KIND_FLAME, BIRTHDAY.candles);
      let bottom = Infinity, top = -Infinity, right = -Infinity;
      for (let i = 0; i < cake.length; i += 4) {
        bottom = Math.min(bottom, cake[i + 1]);
        top = Math.max(top, cake[i + 1]);
        right = Math.max(right, cake[i]);
      }
      this.cakeBottom = new THREE.Vector3(0, bottom, 0);
      this.cakeMid = new THREE.Vector3(0, (bottom + top) / 2, 0);
      this.cakeRight = new THREE.Vector3(right, (bottom + top) / 2, 0);
      const fl = this.flameLocal;
      this.p.flameRow.set(fl.length > 1 ? (fl[fl.length - 1].x - fl[0].x) / (fl.length - 1) : 100, fl[0].z);
    } else {
      const flower = dandelionTarget(n);
      this.p.addShape('wish', flower, { crisp: 0.6 });
      this.p.addShape('wishBlownR', dandelionBlownTarget(flower, 1), { crisp: 0 });
      this.p.addShape('wishBlownL', dandelionBlownTarget(flower, -1), { crisp: 0 });
      // The glowing seed leaves from the top of the clock.
      const head = clusterCentres(flower, KIND_DARK, 1)[0];
      let top = -Infinity;
      for (let i = 0; i < flower.length; i += 4) if (flower[i + 3] === KIND_FROST) top = Math.max(top, flower[i + 1]);
      this.seedLocal = new THREE.Vector3(head.x, top, head.z);
    }
    await this.act2.prepare();
    this.p.setShape('cloud', { kick: 0 });
  }

  /**
   * Start after the Enter click.
   * @param {object} o
   * @param {import('../world/CameraRig.js').CameraRig} o.rig
   * @param {{noiseProgress:{value:number}}} [o.heroText] WebGL headline of pane 1
   */
  play({ rig, heroText }) {
    this.rig = rig;
    this.heroText = heroText;
    rig.setLookAtOffsets(LOOKAT);
    this.act2.attach(rig);
    this.nav = new StoryScroll({
      count: this.screens.length,
      onProgress: (c) => this._onProgress(c),
      onScreen: (i, from) => this._onScreen(i, from),
      canLeave: (i) => i !== CAKE || this.wished,
      onBlocked: () => this._nudge(WISH[this.mode].first),
    });

    // Entrance: the cloud gathers into the "r" while the ring reveal plays.
    const tl = gsap.timeline();
    this.timeline = tl;
    tl.call(() => {
      this.p.setShape('r');
      this.shapeIndex = 0;
      sound.sfx('ting');
      this.caption(this.screens[0].caption, this.screens[0].sub);
    }, null, 2.4);
    tl.call(() => {
      this.nav.enable();
      this._showScrollHint(true);
      // Preview a pane directly: ?step=age | heart | wish (or cake / dandelion) | finale | butterfly | reach | together | night | moon | talk
      const step = new URLSearchParams(location.search).get('step');
      const idx = step === 'finale' ? FINALE : ['cake', 'wish', 'dandelion'].includes(step) ? CAKE
        : this.screens.findIndex((s) => s.shape === step || s.id === step);
      if (idx > 0) this.nav.jumpTo(idx);
    }, null, 3.4);
  }

  // ---- scroll-driven state ----------------------------------------------------

  /** @param {number} c continuous pane coordinate (0 … screens.length − 1) */
  _onProgress(c) {
    const p = Math.min(c, FINALE) / FINALE; // first act: orbit progress 0..1
    this.rig?.setOrbitProgress(p);
    this.rig?.setPathProgress(Math.max(0, c - FINALE)); // second act: camera path
    this.act2.setProgress(c - FINALE); // night and moon follow the scroll
    this.talk.setProgress(this.talkIndex > 0 ? c - (this.talkIndex - 1) : 0); // their words, line by line
    this.act2.speaker = this.talk.who; // whoever said the newest line is the one talking
    this.capEl.classList.toggle('is-quiet', this.talk.shown > 0); // the caption makes way for their words
    this.capEl.classList.toggle('is-night', this.world.night > 0.5);

    // Shape for this progress (site's getShapeForProgress); once the candles are out the
    // cake pane already belongs to the heart.
    let idx = 0;
    for (let i = SHAPE_BREAKPOINTS.length - 1; i >= 0; i--) if (p > SHAPE_BREAKPOINTS[i]) { idx = i + 1; break; }
    if (idx === CAKE && this.wished) idx = FINALE;
    if (idx !== this.shapeIndex && this.shapeIndex !== -1) {
      this.shapeIndex = idx;
      const name = this.screens[idx].shape;
      if (name !== this.p.currentShape) {
        this.p.setShape(name);
        sound.sfx('ting');
        this.world.floorRipple.triggerWave(this.world.time + 0.5);
      }
    }

    // Turn the figure with the orbit so it faces the camera when a pane settles; the
    // cubic ease lets it lag mid-glide, so you see each shape in 3D as you pass.
    // (The second act flies the figure around itself.)
    if (this.act2.active) return;
    const n = FINALE;
    const r = p * n, k = Math.min(Math.floor(r), n - 1), f = r - k;
    const yaw = (TAU / n) * (k + cubicInOut(f)) * (n / 4); // 4 segments = one full turn
    this.p.points.rotation.y = yaw;
    this.world.energyBurst.mesh.rotation.y = yaw;
  }

  _onScreen(i, from) {
    this.screen = i;
    this._showScrollHint(false);

    // Pane-1 WebGL headline leaves with the first scroll and returns on the way back.
    if (this.heroText && i !== from) {
      const { noiseProgress: title, decodeProgress: tagline } = this.heroText;
      gsap.killTweensOf([title, tagline]);
      if (i === 0) {
        gsap.to(title, { value: 1, duration: 1.5, delay: 0.6, ease: 'expoScale(10,2)' });
        gsap.to(tagline, { value: 1, duration: 1, delay: 1.2, ease: 'none' });
      } else if (from === 0) {
        gsap.to([title, tagline], { value: 0, duration: 0.8, ease: 'power2.in' });
      }
    }

    if (i > FINALE || from > FINALE) this.act2.enter(i - FINALE - 1, from - FINALE - 1);

    if (from === CAKE && i !== CAKE) this._disarmWish();
    // Arriving past the wish without making it (a preview link): the star is already there.
    if (i >= FINALE && !this.wished) {
      this.wished = true;
      this.lights.showStar(this.starSky(), { fade: 0.01 });
    }
    if (from === FINALE && i !== FINALE) this.world.setEnergyEnabled(false);

    const s = this.screens[i];
    if (i === CAKE) {
      if (from === FINALE || this.wished) this._rewish();
      gsap.delayedCall(0.9, () => { if (this.screen === CAKE && !this.wished) this._armWish(); });
      this.caption(null);
    } else if (i === FINALE) {
      gsap.delayedCall(1.4, () => {
        if (this.screen !== FINALE) return;
        this.caption(s.caption, s.sub);
        this.world.setEnergyEnabled(true); // the heart keeps pulsing every 2 s
      });
      this.caption(null);
    } else {
      gsap.delayedCall(s.captionDelay ?? 1.2, () => { if (this.screen === i) this.caption(s.caption, s.sub); });
      this.caption(null);
    }
  }

  /** Per frame (characters, butterfly flight). */
  update(dt, time) {
    this._updateHold(dt);
    this._placeWishUI();
    this.lights.update(dt, time);
    this.act2.update(dt, time);
  }

  onResize() {
    this.act2.layout();
  }

  // ---- the wish (pane 4) ----------------------------------------------------------
  //
  // 'hold': press and hold → the flames grow, specks of light gather, the three flames
  //         rise and become a star.
  // 'dandelion': swipe across → the seeds scatter on the wind, one glowing seed floats up
  //         and becomes the star.
  // Either way the star stays in the sky; the second story brings the butterfly out of it.

  /** Where her wish waits in the sky (world space), up and to the right of the figure. */
  starSky(out = new THREE.Vector3()) {
    return out.set(...K.POSITION).add(STAR_OFFSET);
  }

  _armWish() {
    if (this._armed || this.wished) return;
    this._armed = true;
    const W = WISH[this.mode];
    this.caption(W.caption, W.sub);
    this._wishUI(this.mode === 'hold' ? 'hold' : 'swipe');
    const onUI = (e) => e.target.closest?.('a, button:not(.wish-ui__hint), input');
    this._wishOff = [];
    const on = (type, fn, opts) => { window.addEventListener(type, fn, opts); this._wishOff.push(() => window.removeEventListener(type, fn, opts)); };
    on('contextmenu', (e) => e.preventDefault()); // long-press menus on phones

    if (this.mode === 'hold') {
      this.holdP = 0;
      on('pointerdown', (e) => { if (!onUI(e) && e.button === 0) this.holding = true; });
      on('pointerup', () => (this.holding = false));
      on('pointercancel', () => (this.holding = false));
      on('blur', () => (this.holding = false));
      on('keydown', (e) => {
        if (e.key !== ' ' || onUI(e)) return;
        e.preventDefault();
        if (!e.repeat) this.holding = true;
      });
      on('keyup', (e) => { if (e.key === ' ') this.holding = false; });
      return;
    }

    // Dandelion: a sideways swipe (finger or mouse drag), a sideways two-finger trackpad
    // swipe, or Space / Enter. While dragging, the seeds lean with it.
    const need = () => Math.max(80, window.innerWidth * 0.16);
    let start = null, wheel = 0, wheelT = 0;
    const lean = (dx) => (this.p.fx.gust = Math.max(-1, Math.min(1, dx / need())) * 0.9);
    const move = (x, y) => {
      if (!start) return;
      const dx = x - start.x, dy = y - start.y;
      lean(dx);
      if (Math.abs(dx) >= need() && Math.abs(dx) > Math.abs(dy) * 1.3) { start = null; this.makeWish(Math.sign(dx)); }
    };
    const end = () => { start = null; if (!this.wished) gsap.to(this.p.fx, { gust: 0, duration: 0.6 }); };
    on('pointerdown', (e) => { if (!onUI(e) && e.pointerType !== 'touch') start = { x: e.clientX, y: e.clientY }; });
    on('pointermove', (e) => { if (e.pointerType !== 'touch') move(e.clientX, e.clientY); });
    on('pointerup', end);
    on('touchstart', (e) => { const t = e.touches[0]; if (t && !onUI(e)) start = { x: t.clientX, y: t.clientY }; }, { passive: true });
    on('touchmove', (e) => { const t = e.touches[0]; if (t) move(t.clientX, t.clientY); }, { passive: true });
    on('touchend', end, { passive: true });
    on('wheel', (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      const now = performance.now();
      if (now - wheelT > 250) wheel = 0;
      wheelT = now;
      wheel += e.deltaX;
      lean(-wheel * 0.6);
      if (Math.abs(wheel) > 140) { wheel = 0; this.makeWish(-Math.sign(e.deltaX)); }
      else { clearTimeout(this._gustT); this._gustT = setTimeout(end, 300); }
    }, { passive: true });
    on('keydown', (e) => {
      if ((e.key !== ' ' && e.key !== 'Enter') || onUI(e)) return;
      e.preventDefault();
      this.makeWish(1);
    });
  }

  _disarmWish() {
    this._armed = false;
    this._wishOff?.forEach((off) => off());
    this._wishOff = [];
    this.holding = false;
    this._wishUI('off');
    if (!this.wished) {
      gsap.to(this.p.fx, { wish: 0, gust: 0, duration: 0.5 });
      this.lights.releaseAll();
    }
  }

  /** Per frame while the hold-to-wish cake waits: fill / drain, flames, gathering light. */
  _updateHold(dt) {
    if (this.mode !== 'hold' || !this._armed || this.wished) return;
    const was = this.holdP;
    this.holdP = Math.max(0, Math.min(1, this.holdP + (this.holding ? dt / WISH_HOLD_S : -dt / 0.9)));
    const e = this.holdP * this.holdP * (3 - 2 * this.holdP);
    this.p.fx.wish = e;
    this._ring?.style.setProperty('--p', this.holdP.toFixed(3));
    this._orbStars?.forEach((star, i) => star.classList.toggle('on', this.holdP * 12 >= i + 0.999));
    this.wishEl?.classList.toggle('is-holding', this.holding);
    if (this.holding) {
      // A stream of light flows from the orb into the candle flames — her press feeds them.
      if (this.orbWorld) {
        this._streamT = (this._streamT ?? 0) + dt * (14 + 26 * e);
        while (this._streamT > 1) {
          this._streamT -= 1;
          const flame = this.flameLocal[Math.floor(Math.random() * this.flameLocal.length)];
          const to = this.p.points.localToWorld(flame.clone()).add(new THREE.Vector3(0, 0.4, 0));
          const from = this.orbWorld.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 0.6, 0));
          const warm = Math.random() < 0.55;
          this.lights.mote({ from, to, dur: 0.9 + Math.random() * 0.5, size: 0.3 + Math.random() * 0.22, color: warm ? [1, 0.84, 0.6] : [0.95, 0.85, 1], arc: 1.2 + Math.random() * 1.6, swirl: 0.25, fadeOut: true });
        }
      }
      // A few specks also drift in from all around and gather into the cake.
      this._speckT = (this._speckT ?? 0) + dt * (3 + 8 * e);
      const c = this.p.points.position;
      while (this._speckT > 1) {
        this._speckT -= 1;
        const a = Math.random() * Math.PI * 2, r = 9 + Math.random() * 9;
        const from = new THREE.Vector3(c.x + Math.cos(a) * r, c.y - 6 + Math.random() * 11, c.z + Math.sin(a) * r * 0.6);
        const to = new THREE.Vector3(c.x + (Math.random() - 0.5) * 3, c.y + (Math.random() - 0.3) * 4, c.z + (Math.random() - 0.5) * 2);
        const warm = Math.random() < 0.4;
        this.lights.mote({ from, to, dur: 1.5 + Math.random() * 0.9, size: 0.28 + Math.random() * 0.22, color: warm ? [1, 0.82, 0.55] : [0.92, 0.82, 1], swirl: 1.4, fadeOut: true });
      }
    } else if (was > 0 && this.holdP === 0) this.lights.releaseAll();
    if (this.holdP >= 1) this.makeWish();
  }

  /** The wish is made: it becomes a star, then the heart. @param {number} [dir] dandelion wind direction */
  makeWish(dir = 1) {
    if (this.wished || this.screen !== CAKE) return;
    this.wished = true;
    this.wishEl?.classList.add('is-done'); // the orb flashes and floats up as it fades
    this._disarmWish();
    sound.sfx('blowout');
    this.caption(null);
    const fx = this.p.fx, star = this.starSky();
    const shine = () => this.lights.showStar(star, { flash: true });
    gsap.killTweensOf(fx);
    const tl = gsap.timeline();
    this._wishTl = tl;

    if (this.mode === 'hold') {
      // The three flames lift off as lights, spiral up and become one star.
      this.lights.releaseAll(0.4);
      this.flameLocal.forEach((local, i) => {
        const from = this.p.points.localToWorld(local.clone());
        const last = i === this.flameLocal.length - 1;
        this.lights.mote({ from, to: star, dur: 2.3 + i * 0.18, size: 0.95, color: [1, 0.86, 0.6], arc: 2.5, swirl: 1.3, onDone: last ? shine : null });
      });
      tl.to(fx, { wish: 0, duration: 0.4 }, 0)
        .to(fx, { flameLift: 1, duration: 1.1, ease: 'power2.in' }, 0) // each flame gathers and rises away as light
        .to(fx, { smoke: 1, duration: 0.8, ease: 'power2.in' }, 2.9) // the cake melts into light…
        .call(() => this.world.fireBurst(2), null, 3.2)
        .call(() => this.nav.goTo(FINALE), null, 3.3)
        .call(() => { this.shapeIndex = FINALE; this.p.setShape('heart', { kick: 0.4 }); }, null, 3.7)
        .set(fx, { flameLift: 0 }, 3.7)
        .to(fx, { smoke: 0, duration: 1.4, ease: 'power2.out' }, 3.7); // …and gathers into the heart
      return;
    }

    // Dandelion: the seeds fly off on the wind (and the meadow gusts with them).
    this.p.setShape(dir > 0 ? 'wishBlownR' : 'wishBlownL', { kick: 0.5 });
    const wind = this.world.wind?.uniforms.uWindStrength;
    if (wind) {
      const base = this._windBase ?? (this._windBase = wind.value);
      gsap.timeline().to(wind, { value: base * 2.8, duration: 0.5, ease: 'power2.out' }).to(wind, { value: base, duration: 3.5, ease: 'power2.inOut' });
    }
    const from = this.p.points.localToWorld(this.seedLocal.clone());
    const drift = from.clone().add(new THREE.Vector3(dir * 5, 2.5, 0));
    // One glowing seed lingers, drifts with the wind, then rises and becomes the star.
    this.lights.mote({
      from, to: drift, dur: 1.6, size: 0.6, color: [1, 0.96, 1], sway: 0.6,
      onDone: () => this.lights.mote({ from: drift, to: star, dur: 2.6, size: 0.75, color: [1, 0.96, 1], sway: 0.9, arc: 1.5, onDone: shine }),
    });
    tl.to(fx, { gust: dir, duration: 0.25, ease: 'power2.out' }, 0)
      .to(fx, { gust: 0, duration: 1.4, ease: 'power2.inOut' }, 0.3)
      .call(() => this.nav.goTo(FINALE), null, 2.6)
      .call(() => { this.shapeIndex = FINALE; this.p.setShape('heart', { kick: 0.5 }); }, null, 3.4); // the seeds gather into the heart
  }

  /** Back on the wish pane after wishing: reset so it can be made again. */
  _rewish() {
    this.wished = false;
    this._wishTl?.kill();
    gsap.killTweensOf(this.p.fx);
    Object.assign(this.p.fx, { flameOut: 0, flameLift: 0, smoke: 0, wish: 0, gust: 0 });
    this.lights.releaseAll();
    this.lights.hideStar({ fade: 0.8 });
    if (this._windBase != null) this.world.wind.uniforms.uWindStrength.value = this._windBase;
  }

  // ---- captions + scroll hint ------------------------------------------------------

  /** The wish control under the figure: a fill ring (hold) or a swipe hint (dandelion). */
  _buildWishUI(root) {
    const el = document.createElement('div');
    el.className = `wish-ui wish-ui--${this.mode}`;
    const W = WISH[this.mode];
    // Hold: a glowing "wish orb" — ripples invite a touch; while held, twelve little stars
    // light up around it one by one; when full it flashes and floats up into the sky.
    const stars = Array.from({ length: 12 }, (_, i) => `<i style="--i:${i}"></i>`).join('');
    el.innerHTML = this.mode === 'hold'
      ? `<div class="wish-orb" style="--p:0" role="button" aria-label="${W.action}">
           <span class="wish-orb__ripple"></span><span class="wish-orb__ripple wish-orb__ripple--late"></span>
           <span class="wish-orb__halo"></span>
           <span class="wish-orb__stars">${stars}</span>
           <span class="wish-orb__core"><span class="wish-orb__glyph">✦</span></span>
         </div>
         <span class="wish-ui__label">${W.action}</span>`
      : `<button class="wish-ui__hint" type="button"><span class="wish-ui__arrow">⟵</span> ${W.action} <span class="wish-ui__arrow">⟶</span></button>`;
    (root ?? document.body).append(el);
    this.wishEl = el;
    this._ring = el.querySelector('.wish-orb');
    this._orbStars = [...el.querySelectorAll('.wish-orb__stars i')];
    el.querySelector('.wish-ui__hint')?.addEventListener('click', () => this.makeWish(1));
  }

  /** 'off' | 'hold' | 'swipe' */
  _wishUI(state) {
    const el = this.wishEl;
    if (!el) return;
    if (state !== 'off') {
      el.classList.remove('is-done');
      this._ring?.style.setProperty('--p', '0');
      this._orbStars?.forEach((s) => s.classList.remove('on'));
    }
    el.classList.toggle('is-visible', state !== 'off');
  }

  /**
   * Place the hold control, following the cake wherever the camera puts it:
   *  · wide screens: in the open sky to the right, level with the middle of the cake
   *  · phones held upright: just below the cake (easy to reach with a thumb)
   * Also remembers where the orb is in 3D, so the light stream can start from it.
   */
  _placeWishUI() {
    const el = this.wishEl;
    if (!el || this.mode !== 'hold' || !this.cakeBottom || !el.classList.contains('is-visible')) return;
    const cam = this.world.camera, P = this.p.points;
    const w = window.innerWidth, h = window.innerHeight;
    const toPx = (local) => { const v = P.localToWorld(_pv.copy(local)).project(cam); return [(v.x * 0.5 + 0.5) * w, (-v.y * 0.5 + 0.5) * h, v.z]; };
    const ORB = 80; // px, the orb's size (5rem)
    let x, y, z;
    if (w / h >= 0.9) {
      const [mx, my, mz] = toPx(this.cakeMid), [rx] = toPx(this.cakeRight);
      x = Math.max(rx + w * 0.16, w * 0.64);
      x = Math.min(x, w - 110);
      y = Math.max(h * 0.28, Math.min(h - 170, my - ORB / 2));
      z = mz;
    } else {
      const [bx, by, bz] = toPx(this.cakeBottom);
      x = Math.max(70, Math.min(w - 70, bx));
      y = Math.max(h * 0.35, Math.min(h - 150, by + 22));
      z = bz;
    }
    el.style.left = `${x.toFixed(1)}px`;
    el.style.top = `${y.toFixed(1)}px`;
    // The orb's centre in 3D, at the cake's depth (where the light stream starts).
    this.orbWorld = (this.orbWorld ?? new THREE.Vector3()).set((x / w) * 2 - 1, -((y + ORB / 2) / h) * 2 + 1, z).unproject(cam);
  }

  _buildCaption(root) {
    const el = document.createElement('div');
    el.className = 'story-caption';
    el.setAttribute('aria-live', 'polite');
    el.innerHTML = `
      <p class="story-caption__title"></p>
      <p class="story-caption__sub"></p>`;
    (root ?? document.body).append(el);
    this.capEl = el;
    this.capTitle = el.querySelector('.story-caption__title');
    this.capSub = el.querySelector('.story-caption__sub');
  }

  /** Cross-fade the caption. title=null hides it. */
  caption(title, sub = '') {
    const el = this.capEl;
    gsap.killTweensOf(el);
    const show = () => {
      this.capTitle.textContent = title ?? '';
      this.capSub.textContent = sub ?? '';
      if (title) gsap.fromTo(el, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out' });
    };
    if (Number(getComputedStyle(el).opacity) > 0.01) {
      gsap.to(el, { opacity: 0, y: -8, duration: 0.4, ease: 'power1.in', onComplete: show });
    } else show();
  }

  /** Brief shake of the sub line with a message (e.g. trying to scroll past the cake). */
  _nudge(text) {
    this.capSub.textContent = text;
    gsap.fromTo(this.capEl, { x: -8 }, { x: 0, duration: 0.5, ease: 'elastic.out(1, 0.3)' });
  }

  _buildScrollHint(root) {
    const el = document.createElement('div');
    el.className = 'story-scroll-hint';
    el.innerHTML = `<span>${BIRTHDAY.scrollHint}</span><i aria-hidden="true"></i>`;
    (root ?? document.body).append(el);
    this.hintEl = el;
  }

  _showScrollHint(on) {
    gsap.to(this.hintEl, { opacity: on ? 1 : 0, duration: on ? 1 : 0.4, ease: 'power1.out', overwrite: true });
  }
}

/** Centres of `count` clusters of points of one kind, split along x (e.g. candle flames). */
function clusterCentres(data, kind, count) {
  const pts = [];
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] === kind) pts.push([data[i], data[i + 1], data[i + 2]]);
  pts.sort((p, q) => p[0] - q[0]);
  const out = [];
  for (let c = 0; c < count; c++) {
    const part = pts.slice(Math.floor((c * pts.length) / count), Math.floor(((c + 1) * pts.length) / count));
    const v = new THREE.Vector3();
    part.forEach((p) => v.add(new THREE.Vector3(...p)));
    out.push(v.divideScalar(Math.max(1, part.length)));
  }
  return out;
}
