// Loader + audio gate — port of the site's AppLoader component.
// Progress shows asset progress mapped to 0..90% until the scene reports ready,
// then 100%; 0.2s after reaching 100% the progress row is replaced by the two
// "Enter" buttons (fade/slide in .4s). If GATE.answers is set, a question
// ("What's my nickname for you?") must be answered before the buttons appear.
import gsap from 'gsap';
import { GATE } from './brand.js';

const PRE_READY_CAP = 0.9; // She

/** Zue — animated wave gradient drawn behind primary buttons (blurred via CSS). */
export function attachButtonGradient(canvas) {
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) return () => {};
  const layers = [
    { amplitude: 0.25, frequency: 1.2, speed: 0.95, phase: 0, color: [155, 100, 255], opacity: 0.4, yOffset: 0.35, direction: 1 },
    { amplitude: 0.3, frequency: 0.9, speed: 0.7, phase: 1.8, color: [120, 150, 255], opacity: 0.35, yOffset: 0.5, direction: -1 },
    { amplitude: 0.2, frequency: 1.5, speed: 0.9, phase: 3.2, color: [80, 70, 180], opacity: 0.3, yOffset: 0.55, direction: 1 },
    { amplitude: 0.28, frequency: 1, speed: 0.65, phase: 4.8, color: [210, 185, 255], opacity: 0.35, yOffset: 0.4, direction: -1 },
    { amplitude: 0.22, frequency: 1.4, speed: 0.7, phase: 2.5, color: [175, 130, 255], opacity: 0.3, yOffset: 0.6, direction: 1 },
    { amplitude: 0.18, frequency: 1.7, speed: 0.9, phase: 5.5, color: [200, 160, 255], opacity: 0.25, yOffset: 0.45, direction: -1 },
  ];
  const t0 = performance.now();
  let w = 0, h = 0;

  const resize = () => {
    const parent = canvas.parentElement;
    const dpr = Math.min(devicePixelRatio, 2);
    w = parent.clientWidth;
    h = parent.clientHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  const waveY = (x, L, t) => {
    const { frequency: f, speed: s, phase: p, amplitude: a, yOffset: yo } = L;
    const x1 = Math.sin(t * s * 1.008 + p) * 3;
    const x2 = Math.cos(t * s * 0.72 + p + 1.5) * 2.5;
    const x3 = Math.sin(t * s * 1.296 + p + 3) * 2;
    const amp = a * (1 + Math.sin(t * s * 0.576 + p + 0.7) * 0.3);
    const drift = Math.sin(t * s * 0.432 + p + 2) * h * 0.08;
    return yo * h + drift
      + Math.sin(x * Math.PI * 2 * f + x1 + p) * h * amp
      + Math.sin(x * Math.PI * 2 * f * 2.1 + x2 + p + 2) * h * amp * 0.35
      + Math.cos(x * Math.PI * 2 * f * 3.3 + x3 + p + 5) * h * amp * 0.15;
  };

  const drawLayer = (L, t) => {
    const [r, g, b] = L.color, SEG = 64, dir = L.direction;
    ctx.beginPath();
    ctx.moveTo(0, waveY(0, L, t));
    for (let i = 1; i <= SEG; i++) { const x = i / SEG; ctx.lineTo(x * w, waveY(x, L, t)); }
    if (dir === 1) { ctx.lineTo(w, h + 20); ctx.lineTo(0, h + 20); } else { ctx.lineTo(w, -20); ctx.lineTo(0, -20); }
    ctx.closePath();
    let edge = dir === 1 ? Infinity : -Infinity;
    for (let i = 0; i < 8; i++) { const y = waveY(i / 7, L, t); edge = dir === 1 ? Math.min(edge, y) : Math.max(edge, y); }
    const end = dir === 1 ? edge + h * 0.6 : edge - h * 0.6;
    const grad = ctx.createLinearGradient(0, edge, 0, end);
    grad.addColorStop(0, `rgba(${r},${g},${b},${L.opacity})`);
    grad.addColorStop(0.4, `rgba(${r},${g},${b},${L.opacity * 0.6})`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = grad;
    ctx.fill();
  };

  const tick = () => {
    const t = (performance.now() - t0) / 1000;
    ctx.clearRect(0, 0, w, h);
    for (const L of layers) drawLayer(L, t);
  };

  const ro = new ResizeObserver(resize);
  ro.observe(canvas.parentElement);
  resize();
  gsap.ticker.add(tick);
  return () => { gsap.ticker.remove(tick); ro.disconnect(); };
}

export class Loader {
  /** @param {HTMLElement} root the .loader element */
  constructor(root) {
    this.root = root;
    this.fill = root.querySelector('.loader__bar-fill');
    this.bar = root.querySelector('.loader__bar');
    this.percent = root.querySelector('[data-loader-percent]');
    this.progressRow = root.querySelector('.loader__progress');
    this.actions = root.querySelector('.loader__actions');
    this.logo = root.querySelector('.loader__logo');
    this.gate = root.querySelector('.loader__gate');
    this.gateMisses = 0;
    this.assetProgress = 0;
    this.sceneReady = false;
    this.actionsShown = false;
    this._resolveEnter = null;
    this.entered = new Promise((res) => (this._resolveEnter = res));
    this._render();

    for (const c of root.querySelectorAll('.button__gradient')) attachButtonGradient(c);
    root.querySelector('[data-enter="audio"]')?.addEventListener('click', () => this._enter(true), { once: true });
    root.querySelector('[data-enter="silent"]')?.addEventListener('click', () => this._enter(false), { once: true });
  }

  /** @param {number} p asset progress 0..1 */
  setProgress(p) {
    this.assetProgress = Math.max(this.assetProgress, Math.min(1, p));
    this._render();
  }

  setReady() {
    this.sceneReady = true;
    this.root.classList.add('loader--ready');
    this._render();
  }

  get displayed() {
    // NK(_, 0,1, 0,She): map 0..1 → 0..0.9 until the scene is ready
    return this.sceneReady ? this.assetProgress : this.assetProgress * PRE_READY_CAP;
  }

  _render() {
    const v = this.displayed;
    const pct = Math.round(v * 100);
    if (this.fill) this.fill.style.transform = `scaleX(${v})`;
    if (this.bar) this.bar.setAttribute('aria-valuenow', String(pct));
    if (this.percent) this.percent.textContent = `${String(pct).padStart(3, '0')}%`;
    if (pct === 100 && this.sceneReady && !this.actionsShown) {
      this.actionsShown = true;
      gsap.delayedCall(0.2, () => this._showActions());
    }
  }

  _showActions() {
    this.logo?.classList.remove('is-loading');
    this.progressRow?.remove();
    if (this.gate && GATE.answers?.length) this._showGate();
    else this._revealActions();
  }

  _showGate() {
    const gate = this.gate;
    const input = gate.querySelector('input');
    const hint = gate.querySelector('[data-gate-hint]');
    gate.querySelector('[data-gate-question]').textContent = GATE.question;
    gate.hidden = false;
    gate.classList.add('loader-actions-enter-from');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      gate.classList.add('loader-actions-enter-active');
      gate.classList.remove('loader-actions-enter-from');
      input.focus({ preventScroll: true });
    }));

    // Ignore case, accents, spaces and punctuation: "Ri!" == "ri"
    const norm = (v) => v.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');
    const accepted = new Set(GATE.answers.map(norm));
    const pass = (text) => {
      hint.textContent = text;
      hint.classList.add('is-good');
      input.disabled = true;
      gsap.delayedCall(0.9, () => {
        gate.classList.add('loader-gate-leave-active');
        gsap.delayedCall(0.4, () => { gate.remove(); this._revealActions(); });
      });
    };
    gate.addEventListener('submit', (e) => {
      e.preventDefault();
      if (input.disabled) return;
      const v = norm(input.value);
      if (!v) { input.focus(); return; }
      if (accepted.has(v)) { pass(GATE.correctText); return; }
      this.gateMisses++;
      if (this.gateMisses >= GATE.giveUpAfter) { pass(GATE.giveUpText); return; }
      hint.textContent = GATE.wrongHints[(this.gateMisses - 1) % GATE.wrongHints.length];
      gate.classList.remove('is-wrong');
      void gate.offsetWidth; // restart the shake animation
      gate.classList.add('is-wrong');
      input.select();
    });
  }

  _revealActions() {
    if (!this.actions) return;
    this.actions.hidden = false;
    this.actions.classList.add('loader-actions-enter-from');
    requestAnimationFrame(() => requestAnimationFrame(() => {
      this.actions.classList.add('loader-actions-enter-active');
      this.actions.classList.remove('loader-actions-enter-from');
    }));
  }

  /** @param {boolean} withAudio */
  _enter(withAudio) {
    if (!this.sceneReady) return;
    document.documentElement.classList.add('loaded');
    // The component unmounts immediately on the site (v-if); we fade it so the
    // ring reveal underneath reads the same.
    gsap.to(this.root, { opacity: 0, duration: 0.4, ease: 'power1.out', onComplete: () => this.root.remove() });
    this.root.style.pointerEvents = 'none';
    this._resolveEnter({ withAudio });
  }

  /** Resolves with { withAudio } when one of the enter buttons is clicked. */
  waitForEnter() { return this.entered; }
}
