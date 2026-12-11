// Progressive story scroll, like the site's hero storytelling: there the story is a tall
// section (≈ 20 viewport heights for 5 screens) inside a Lenis smooth-scroll wrapper, and
// the scroll position drives the camera continuously — a small scroll moves it a little,
// it stops where you stop, nothing snaps. Text and shapes change as you pass between
// screens.
//
// Here the page itself doesn't scroll (the canvas is fixed), so the scroll is virtual: wheel
// / trackpad / touch move a target position, and the story position eases towards it every
// frame (Lenis-style smoothing). Arrow / Page keys glide one whole screen.
//
//   const nav = new StoryScroll({ count: 8, onProgress: p => ..., onScreen: (i, from) => ... });
//   nav.enable(); nav.goTo(2);
import gsap from 'gsap';

export const SCROLL = {
  PANE_VH: 1.5, // scroll distance between two screens, in viewport heights (the site: ≈ 4.7)
  SMOOTH: 6, // how quickly the story catches up with the scroll (1/s; Lenis' lerp 0.1 ≈ 6)
  TOUCH: 2.2, // finger travel → scroll distance
  TOUCH_INERTIA: 0.25, // s of momentum after a swipe
  MAX_STEP: 0.6, // one wheel event moves at most this many screens (tames huge mouse deltas)
  TRANSITION_DURATION: 2.5, // scripted moves (keys, story) glide this long
  BLOCK_RESIST: 0.12, // how far past a gated screen you can pull before it springs back
};

const smoothstep = (t) => t * t * (3 - 2 * t);

export class StoryScroll {
  /**
   * @param {object} o
   * @param {number} o.count number of panes
   * @param {(c:number)=>void} o.onProgress continuous pane coordinate (0 = first pane, 1.5 = half-way from the 2nd to the 3rd, …)
   * @param {(index:number, from:number)=>void} [o.onScreen] fired as the story passes into a pane
   * @param {(index:number)=>boolean} [o.canLeave] return false to block moving forward from a pane
   * @param {(index:number)=>void} [o.onBlocked] called when a forward move was blocked
   */
  constructor({ count, onProgress, onScreen, canLeave, onBlocked }) {
    this.count = count;
    this.onProgress = onProgress;
    this.onScreen = onScreen;
    this.canLeave = canLeave;
    this.onBlocked = onBlocked;
    this.index = 0; // the pane the story is in (nearest to the position)
    this.state = { p: 0 }; // eased position, in panes
    this.target = 0; // where the scroll wants to be, in panes
    this.enabled = false;
    this.scripted = false; // a goTo() glide owns the position
    this._lastP = -1;
    this._blockedAt = 0;
    this._tick = () => this._update(gsap.ticker.deltaRatio(60) / 60);
  }

  get paneSize() {
    return Math.max(300, window.innerHeight * SCROLL.PANE_VH);
  }

  /** The furthest the scroll may go right now (a gate keeps it on its pane). */
  _limit() {
    if (this.canLeave) {
      for (let i = 0; i < this.count - 1; i++) if (!this.canLeave(i) && i >= Math.floor(this.state.p + 0.001)) return i;
    }
    return this.count - 1;
  }

  _scrollBy(panes) {
    if (this.scripted) return;
    const limit = this._limit();
    const before = this.target;
    this.target = Math.max(0, Math.min(this.count - 1, this.target + panes));
    if (this.target > limit) {
      // Let it give a little, then spring back; tell the story once in a while.
      this.target = Math.min(this.target, limit + SCROLL.BLOCK_RESIST);
      clearTimeout(this._springT);
      this._springT = setTimeout(() => { this.target = Math.min(this.target, limit); }, 160);
      const now = performance.now();
      if (panes > 0 && before >= limit - 0.02 && now - this._blockedAt > 1200) {
        this._blockedAt = now;
        this.onBlocked?.(limit);
      }
    }
  }

  enable() {
    if (this.enabled) return;
    this.enabled = true;
    this._onWheel = (e) => {
      e.preventDefault();
      let d = e.deltaY;
      if (e.deltaMode === 1) d *= 16; // lines
      else if (e.deltaMode === 2) d *= window.innerHeight; // pages
      const panes = d / this.paneSize;
      this._scrollBy(Math.max(-SCROLL.MAX_STEP, Math.min(SCROLL.MAX_STEP, panes)));
    };
    this._onTouchStart = (e) => {
      const t = e.touches[0];
      if (!t) return;
      this._touch = { y: t.clientY, t: performance.now(), v: 0 };
    };
    this._onTouchMove = (e) => {
      const t = e.touches[0], T = this._touch;
      if (!t || !T) return;
      const now = performance.now();
      const dy = (T.y - t.clientY) * SCROLL.TOUCH;
      T.v = dy / Math.max(1, now - T.t); // px per ms
      T.y = t.clientY;
      T.t = now;
      this._scrollBy(dy / this.paneSize);
    };
    this._onTouchEnd = () => {
      const T = this._touch;
      this._touch = null;
      if (T && performance.now() - T.t < 80) this._scrollBy((T.v * SCROLL.TOUCH_INERTIA * 1000) / this.paneSize);
    };
    this._onKey = (e) => {
      if (e.target.closest?.('input, textarea')) return;
      let dir = 0;
      if (['ArrowDown', 'PageDown'].includes(e.key)) dir = 1;
      else if (['ArrowUp', 'PageUp'].includes(e.key)) dir = -1;
      if (!dir) return;
      e.preventDefault();
      this.step(dir);
    };
    window.addEventListener('wheel', this._onWheel, { passive: false });
    window.addEventListener('touchstart', this._onTouchStart, { passive: true });
    window.addEventListener('touchmove', this._onTouchMove, { passive: true });
    window.addEventListener('touchend', this._onTouchEnd, { passive: true });
    window.addEventListener('keydown', this._onKey);
    gsap.ticker.add(this._tick);
  }

  disable() {
    this.enabled = false;
    window.removeEventListener('wheel', this._onWheel);
    window.removeEventListener('touchstart', this._onTouchStart);
    window.removeEventListener('touchmove', this._onTouchMove);
    window.removeEventListener('touchend', this._onTouchEnd);
    window.removeEventListener('keydown', this._onKey);
    gsap.ticker.remove(this._tick);
  }

  /** Per frame: ease the story towards the scroll, report it, fire pane changes. */
  _update(dt) {
    if (!this.scripted) {
      const k = 1 - Math.exp(-dt * SCROLL.SMOOTH);
      const s = this.state;
      s.p += (this.target - s.p) * k;
      if (Math.abs(this.target - s.p) < 1e-4) s.p = this.target;
    }
    this._report();
  }

  _report() {
    const p = this.state.p;
    if (p !== this._lastP) {
      this._lastP = p;
      this.onProgress(p);
    }
    // Passing the half-way point between two panes moves into the next one (one at a time,
    // so each pane's own entrance still plays in order).
    const want = Math.max(0, Math.min(this.count - 1, Math.round(p)));
    while (this.index !== want) {
      const from = this.index;
      this.index += Math.sign(want - from);
      this.onScreen?.(this.index, from);
    }
  }

  /** Glide one whole pane forward (+1) or back (−1), respecting any gate. */
  step(dir) {
    if (!dir || this.scripted) return;
    const next = Math.max(0, Math.min(this.count - 1, Math.round(this.target) + dir));
    if (dir > 0 && next > this._limit()) {
      this.onBlocked?.(this.index);
      return;
    }
    this.goTo(next);
  }

  /** Glide to a pane (ignores the gate; use for scripted moves). */
  goTo(index, { duration = SCROLL.TRANSITION_DURATION } = {}) {
    this.target = index;
    this.scripted = true;
    gsap.killTweensOf(this.state);
    gsap.to(this.state, {
      p: index,
      duration: duration * Math.min(1, 0.4 + Math.abs(index - this.state.p) * 0.6),
      ease: smoothstep,
      onComplete: () => { this.scripted = false; },
    });
  }

  /** Jump without animation (used for ?step= previews). */
  jumpTo(index) {
    gsap.killTweensOf(this.state);
    this.scripted = false;
    this.target = index;
    this.state.p = index;
    const from = this.index;
    this.index = index;
    this.onScreen?.(index, from);
    this._lastP = -1;
    this._report();
  }
}
