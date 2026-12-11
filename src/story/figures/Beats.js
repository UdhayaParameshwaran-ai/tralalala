// Little unscripted actions ("beats") so a figure never loops the same motion: every few
// seconds one is picked at random from a library (never the same twice running, and only
// those that fit the moment), held for a random time, then let go. Each beat has a level
// that eases 0 → 1 → 0; the story adds each level into the pose.
export class Beats {
  /**
   * @param {Record<string, {weight?: number, dur: [number, number], when?: (ctx: object) => boolean}>} library
   * @param {{gap?: [number, number], ease?: number}} [opts] gap = seconds of rest between
   *   beats; ease = how quickly a level follows (1/s)
   */
  constructor(library, { gap = [1.5, 4], ease = 4.5 } = {}) {
    this.library = library;
    this.gap = gap;
    this.ease = ease;
    this.levels = Object.fromEntries(Object.keys(library).map((k) => [k, 0]));
    this.name = null; // the beat being played, if any
    this.u = 0; // its progress 0..1
    this.t = 0; // seconds into it
    this._len = 0;
    this._wait = gap[0] * (0.4 + Math.random());
    this._last = null;
  }

  /** Stop the current beat and start this one now (e.g. a reaction to something). */
  play(name, seconds) {
    const b = this.library[name];
    if (!b) return;
    this.name = name;
    this.t = 0;
    this.u = 0;
    this._len = seconds ?? b.dur[0] + Math.random() * (b.dur[1] - b.dur[0]);
  }

  /** Let the current beat go (its level eases back to 0). */
  stop() {
    if (!this.name) return;
    this._last = this.name;
    this.name = null;
    this._wait = this.gap[0] + Math.random() * (this.gap[1] - this.gap[0]);
  }

  /**
   * @param {number} dt seconds
   * @param {object} ctx what is going on (passed to each beat's `when`)
   * @param {number} [active] 0..1: below 0.5 nothing new starts and everything eases out
   */
  update(dt, ctx = {}, active = 1) {
    if (this.name) {
      this.t += dt;
      this.u = Math.min(1, this.t / this._len);
      const b = this.library[this.name];
      if (this.u >= 1 || active < 0.5 || (b.when && !b.when(ctx))) this.stop();
    } else if (active >= 0.5) {
      this._wait -= dt;
      if (this._wait <= 0) this._pick(ctx);
    }
    const k = 1 - Math.exp(-dt * this.ease);
    for (const key in this.levels) this.levels[key] += ((key === this.name ? 1 : 0) - this.levels[key]) * k;
  }

  _pick(ctx) {
    const options = Object.entries(this.library).filter(([k, b]) => k !== this._last && (b.weight ?? 1) > 0 && (!b.when || b.when(ctx)));
    if (!options.length) { this._wait = 1; return; }
    let r = Math.random() * options.reduce((sum, [, b]) => sum + (b.weight ?? 1), 0);
    for (const [k, b] of options) {
      r -= b.weight ?? 1;
      if (r <= 0) { this.play(k); return; }
    }
    this.play(options[0][0]);
  }
}

/** Speech-like rhythm 0..1 (bursts of syllables with pauses), never quite repeating. */
export function speech(time, seed = 0) {
  const a = Math.sin(time * 6.1 + seed) + Math.sin(time * 9.7 + seed * 2.3) * 0.7 + Math.sin(time * 14.9 + seed * 0.7) * 0.4;
  const phrase = Math.max(0, Math.sin(time * 0.83 + seed * 1.9) + 0.55 * Math.sin(time * 1.37 + seed)) / 1.2; // words come in phrases
  return Math.min(1, Math.max(0, a * 0.5 + 0.45) * Math.min(1, phrase * 2.2));
}
