// Their talk under the moon, written in the night sky. The lines appear one by one as she
// scrolls into the last pane (and go again when she scrolls back). His lines sit on the
// left in soft lilac; hers on the right in white light, like the figure she is. Only the
// last few lines stay: older ones drift up and fade, so the sky never fills with text.
import { NIGHT_TALK } from '../intro/brand.js';

export const TALK = {
  START: 0.5, // how far into the pane's scroll the first line appears (0..1) — after the moon caption has gone
  END: 0.94, // … and the last one
  VISIBLE: 4, // how many lines stay on screen (99 = all of them)
  GAP: 0.55, // space between lines, in line heights
  FADE: [1, 0.72, 0.52, 0.38], // brightness: newest line first, then older ones
};

export class SkyTalk {
  /** @param {HTMLElement} root element the lines are added to (the .ui overlay) */
  constructor(root, lines = NIGHT_TALK) {
    const el = document.createElement('div');
    el.className = 'sky-talk';
    el.setAttribute('aria-live', 'polite');
    this.whos = lines.map(({ who }) => (who === 'she' ? 'she' : 'he'));
    this.lines = lines.map(({ who, text }) => {
      const p = document.createElement('p');
      p.className = `sky-talk__line sky-talk__line--${who === 'she' ? 'she' : 'he'}`;
      p.textContent = text;
      el.append(p);
      return p;
    });
    (root ?? document.body).append(el);
    this.el = el;
    this.shown = -1;
    window.addEventListener('resize', () => this._layout());
  }

  /** Who said the newest line showing: 'he' | 'she', or null when none is. */
  get who() {
    return this.shown > 0 ? this.whos[this.shown - 1] : null;
  }

  /** @param {number} f 0..1 scroll progress from the previous pane to the talk pane */
  setProgress(f) {
    const n = this.lines.length;
    const t = (f - TALK.START) / (TALK.END - TALK.START);
    const count = f <= 0 ? 0 : Math.max(0, Math.min(n, Math.floor(t * (n - 1) + 1.0001)));
    if (count === this.shown) return;
    this.shown = count;
    this._layout();
  }

  /** Stack the lines that are showing; older ones leave upwards, later ones wait below. */
  _layout() {
    const count = Math.max(0, this.shown);
    const first = Math.max(0, count - TALK.VISIBLE);
    let y = 0;
    this.lines.forEach((p, i) => {
      const on = i >= first && i < count;
      p.classList.toggle('is-on', on);
      p.classList.toggle('is-latest', i === count - 1);
      p.classList.toggle('is-gone', i < first);
      p.style.setProperty('--y', `${y.toFixed(1)}px`);
      p.style.setProperty('--o', String(TALK.FADE[Math.min(TALK.FADE.length - 1, count - 1 - i)] ?? 1));
      if (on) y += p.offsetHeight + TALK.GAP * parseFloat(getComputedStyle(p).lineHeight || '28');
    });
  }
}
