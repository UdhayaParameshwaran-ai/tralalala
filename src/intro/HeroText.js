// DOM → WebGL text for the hero screen — port of the site's ja (HtmlMesh),
// g0 (scramble-decode paragraph), Dne (scramble atlas) and oie (text screen).
//
// The DOM headline/tagline stay in the layout (hidden with .html-mesh-hidden) and
// are rasterised word-by-word into canvases; planes sit CAMERA_DISTANCE in front
// of the camera, sized/positioned to match the DOM rects exactly.
import * as THREE from 'three';
import gsap from 'gsap';
import { WAVE_VERTEX, WAVE_FRAGMENT, DECODE_VERTEX, DECODE_FRAGMENT } from './textShaders.js';
import { sound } from './sound.js';

// un — text constants
export const TEXT = {
  CAMERA_DISTANCE: 1,
  GEOMETRY_SEGMENTS: 64,
  RIPPLE_STRENGTH: 0.32,
  RIPPLE_FREQ: 4,
  RIPPLE_SPEED: 1,
  CHROMA_STRENGTH: 0.1,
  EDGE_GLOW: 0.4,
  GLOW_COLOR: [0.7, 0.4, 1],
  DECODE_WAVE: 14,
  DECODE_ACCENT: '#b366ff',
  DECODE_SCRAMBLE_FPS: 10,
  DECODE_SCRAMBLE_END: 0.5,
  DECODE_ACCENT_END: 0.75,
  DECODE_WORD_PAUSE: 0.12,
  DECODE_FADE: 0.15,
  // playReveal() timings (Kne, Jne, Zne, eie)
  REVEAL_NOISE_DURATION: 1.5,
  REVEAL_NOISE_EASE: 'expoScale(10,2)',
  REVEAL_DECODE_DURATION: 1,
  REVEAL_DECODE_DELAY: 0.3,
};

// Text meshes live on this layer so the water-reflection camera (layer 0 only)
// never renders them — the site hides them from the reflection pass explicitly.
export const TEXT_LAYER = 1;
const HIDDEN = 'html-mesh-hidden';
const SCRAMBLE_CHARS = '[]{}!@#$%^&*_+-=|;:<>?/~0123456789';

const lineHeightPx = (lh, fs) =>
  lh === 'normal' ? fs * 1.15 : /^\d+(?:\.\d+)?$/.test(lh) ? parseFloat(lh) * fs : parseFloat(lh);

const quoteFamilies = (family) =>
  family.split(',').map((f) => {
    const t = f.trim().replace(/^["']|["']$/g, '');
    if (!t) return '';
    if (/^(serif|sans-serif|monospace|system-ui|ui-|cursive|fantasy|math|emoji)/i.test(t)) return t;
    return /\s/.test(t) ? `"${t}"` : t;
  }).filter(Boolean).join(', ');

const firstTextNode = (el) => {
  const it = document.createNodeIterator(el, NodeFilter.SHOW_TEXT);
  let n;
  while ((n = it.nextNode())) if ((n.textContent ?? '').trim().length > 0) return n;
  return null;
};

let _flowTexture = null;
function flowTexture() {
  if (!_flowTexture) {
    _flowTexture = new THREE.TextureLoader().load('/noise.jpg');
    _flowTexture.wrapS = _flowTexture.wrapT = THREE.RepeatWrapping;
  }
  return _flowTexture;
}

// Shared screen-space → camera-space placement (ja.syncTransform / g0.syncTransform)
const _local = new THREE.Vector3();
const _parentQuatInv = new THREE.Quaternion();
function placePlane(mesh, camera, distance, cx, cy, w, h, userScale = 1) {
  const vw = window.innerWidth, vh = window.innerHeight;
  const d = distance > 0 ? distance : Math.abs(camera.position.z);
  const viewH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * d;
  const viewW = viewH * camera.aspect;
  _local.set(((cx / vw) * 2 - 1) * viewW / 2, (-(cy / vh) * 2 + 1) * viewH / 2, -d).applyMatrix4(camera.matrixWorld);
  if (mesh.parent) {
    mesh.parent.updateWorldMatrix(true, false);
    mesh.parent.worldToLocal(_local);
    mesh.parent.getWorldQuaternion(_parentQuatInv).invert();
    mesh.quaternion.copy(camera.quaternion).premultiply(_parentQuatInv);
  } else {
    mesh.quaternion.copy(camera.quaternion);
  }
  mesh.position.copy(_local);
  mesh.scale.set((w / vw) * viewW * userScale, (h / vh) * viewH * userScale, 1);
}

function canvasTexture(canvas, srgb = true) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.minFilter = t.magFilter = srgb ? THREE.LinearFilter : THREE.NearestFilter;
  t.generateMipmaps = false;
  return t;
}

/** createWaveMaterial(flow) — title reveal material */
export function createWaveMaterial(flow) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTexture: { value: null },
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uParentOpacity: { value: 1 },
      uResolution: { value: new THREE.Vector2() },
      uProgress: { value: 0 },
      uRippleStrength: { value: TEXT.RIPPLE_STRENGTH },
      uRippleFreq: { value: TEXT.RIPPLE_FREQ },
      uRippleSpeed: { value: TEXT.RIPPLE_SPEED },
      uChromaStrength: { value: TEXT.CHROMA_STRENGTH },
      uEdgeGlow: { value: TEXT.EDGE_GLOW },
      uGlowColor: { value: new THREE.Vector3(...TEXT.GLOW_COLOR) },
      uDissolve: { value: 0 },
      uFlow: { value: flow },
      uFlowStrength: { value: 0.08 },
    },
    vertexShader: WAVE_VERTEX,
    fragmentShader: WAVE_FRAGMENT,
  });
}

/** ja — rasterises a DOM text element into a camera-facing plane. */
export class HtmlMesh {
  constructor(element, { camera, cameraDistance = 0, material, autoHide = true, segments = 1 }) {
    this.element = element;
    this.camera = camera;
    this.cameraDistance = cameraDistance;
    this.autoHide = autoHide;
    this.dpr = Math.max(window.devicePixelRatio, 2);
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.texture = canvasTexture(this.canvas);
    this.material = material;
    material.uniforms.uTexture = { value: this.texture };
    material.uniforms.uResolution ??= { value: new THREE.Vector2() };
    material.uniforms.uTime ??= { value: 0 };
    this._pad = null;
    this._padTop = 0;
    this._padBottom = 0;
    this._userScale = 1;
    this._frozenRect = null;
    this.rasterize();
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, segments, segments), material);
    this.mesh.renderOrder = 999;
    this.mesh.layers.set(TEXT_LAYER);
    this.syncTransform();
    if (autoHide) element.classList.add(HIDDEN);
  }

  addTo(parent) { parent.add(this.mesh); }

  update(time) {
    this.syncTransform();
    if (time !== undefined) this.material.uniforms.uTime.value = time;
  }

  computeOverflowPadding() {
    let pad = 0;
    const walk = (node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        const p = node.parentElement;
        if (!p) return;
        const cs = getComputedStyle(p);
        const fs = parseFloat(cs.fontSize);
        const lh = parseFloat(cs.lineHeight) || fs * 1.2;
        pad = Math.max(pad, Math.max(0, (fs - lh) / 2));
        return;
      }
      for (const c of node.childNodes) if (c.nodeType === Node.TEXT_NODE || c.nodeType === Node.ELEMENT_NODE) walk(c);
    };
    walk(this.element);
    return { top: pad, bottom: pad };
  }

  rasterize() {
    const wasHidden = this.element.classList.contains(HIDDEN);
    if (wasHidden) this.element.classList.remove(HIDDEN);
    try {
      const rect = this.element.getBoundingClientRect();
      this._pad ??= this.computeOverflowPadding();
      this._padTop = this._pad.top;
      this._padBottom = this._pad.bottom;
      const w = Math.ceil(rect.width * this.dpr);
      const h = Math.ceil((rect.height + this._padTop + this._padBottom) * this.dpr);
      if (w === 0 || h === 0) return;
      const resized = this.canvas.width !== w || this.canvas.height !== h;
      this.canvas.width = w;
      this.canvas.height = h;
      const ctx = this.ctx;
      ctx.clearRect(0, 0, w, h);
      ctx.save();
      ctx.scale(this.dpr, this.dpr);
      ctx.translate(0, this._padTop);
      this.renderNode(this.element, rect);
      ctx.restore();
      if (resized) {
        this.texture.dispose();
        this.texture = canvasTexture(this.canvas);
        this.material.uniforms.uTexture.value = this.texture;
      } else {
        this.texture.needsUpdate = true;
      }
      this.material.uniforms.uResolution.value.set(w, h);
    } finally {
      if (wasHidden) this.element.classList.add(HIDDEN);
    }
  }

  renderNode(node, rootRect) {
    if (node.nodeType === Node.TEXT_NODE) {
      const parent = node.parentElement;
      if (!parent || !node.textContent?.trim()) return;
      const cs = getComputedStyle(parent);
      this.ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      if (cs.letterSpacing && cs.letterSpacing !== 'normal') this.ctx.letterSpacing = cs.letterSpacing;
      else this.ctx.letterSpacing = '0px';
      this.ctx.fillStyle = cs.color;
      this.ctx.textBaseline = 'alphabetic';
      this.renderWords(node, rootRect, cs);
      return;
    }
    if (node.tagName?.toLowerCase() === 'svg') return;
    for (const c of node.childNodes) if (c.nodeType === Node.TEXT_NODE || c.nodeType === Node.ELEMENT_NODE) this.renderNode(c, rootRect);
  }

  // renderWordsWithRange — places each word at its DOM range rect, squashing to the DOM width
  renderWords(textNode, rootRect, cs) {
    const ctx = this.ctx;
    const text = textNode.textContent || '';
    const upper = cs.textTransform === 'uppercase';
    const ascent = ctx.measureText('Hg').fontBoundingBoxAscent;
    const range = document.createRange();
    const re = /\S+/g;
    let m;
    while ((m = re.exec(text)) !== null) {
      range.setStart(textNode, m.index);
      range.setEnd(textNode, m.index + m[0].length);
      const r = range.getBoundingClientRect();
      const x = r.left - rootRect.left;
      const y = r.top - rootRect.top + ascent;
      const word = upper ? m[0].toUpperCase() : m[0];
      const measured = ctx.measureText(word).width;
      if (measured > 0 && Math.abs(measured - r.width) > 0.5) {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(r.width / measured, 1);
        ctx.fillText(word, 0, 0);
        ctx.restore();
      } else {
        ctx.fillText(word, x, y);
      }
    }
  }

  resize() {
    this.dpr = Math.max(window.devicePixelRatio, 2);
    this._pad = null;
    this.rasterize();
    this.syncTransform();
  }

  syncTransform() {
    const r = this._frozenRect ?? this.element.getBoundingClientRect();
    const h = r.height + this._padTop + this._padBottom;
    placePlane(this.mesh, this.camera, this.cameraDistance, r.left + r.width / 2, r.top - this._padTop + h / 2, r.width, h, this._userScale);
  }

  dispose() {
    this.element.classList.remove(HIDDEN);
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
  }
}

/** Dne — glyph atlas of scramble characters in the accent colour. */
class ScrambleAtlas {
  constructor({ fontFamily, fontWeight, fontStyle, fontSizePx, lineHeightPx: lh, color, dpr }) {
    const size = fontSizePx * dpr;
    const font = `${fontStyle} ${fontWeight} ${size}px ${quoteFamilies(fontFamily)}`;
    const probe = document.createElement('canvas').getContext('2d');
    probe.font = font;
    const cellW = Math.ceil(probe.measureText('M').width);
    const ascent = probe.measureText('Hg').fontBoundingBoxAscent;
    this.scrambleCount = SCRAMBLE_CHARS.length;
    this.canvas = document.createElement('canvas');
    this.canvas.width = cellW * this.scrambleCount;
    this.canvas.height = Math.ceil(lh * dpr);
    const ctx = this.canvas.getContext('2d');
    ctx.font = font;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = color;
    for (let i = 0; i < SCRAMBLE_CHARS.length; i++) ctx.fillText(SCRAMBLE_CHARS[i], i * cellW, ascent);
    this.texture = canvasTexture(this.canvas);
  }
  dispose() { this.texture.dispose(); }
}

export function createScrambleAtlas(sampleEl) {
  const cs = sampleEl ? getComputedStyle(sampleEl) : null;
  const fs = cs ? parseFloat(cs.fontSize) : 12;
  return new ScrambleAtlas({
    fontFamily: cs?.fontFamily ?? 'monospace',
    fontWeight: cs?.fontWeight ?? '500',
    fontStyle: cs?.fontStyle ?? 'normal',
    fontSizePx: fs,
    lineHeightPx: cs ? lineHeightPx(cs.lineHeight, fs) : fs * 1.15,
    color: TEXT.DECODE_ACCENT,
    dpr: Math.max(window.devicePixelRatio, 2),
  });
}

/** g0 — paragraph that decodes left→right per line through scrambled glyphs. */
export class DecodeParagraph {
  constructor(element, { camera, cameraDistance, scrambleAtlas, colorSettled, colorAccent, config }) {
    this.element = element;
    this.camera = camera;
    this.opts = { cameraDistance, scrambleAtlas, colorSettled, colorAccent, config };
    this.dpr = Math.max(window.devicePixelRatio, 2);
    this.finalCanvas = document.createElement('canvas');
    this.accentCanvas = document.createElement('canvas');
    this.idMap1Canvas = document.createElement('canvas');
    this.idMap2Canvas = document.createElement('canvas');
    this.finalTex = canvasTexture(this.finalCanvas);
    this.accentTex = canvasTexture(this.accentCanvas);
    this.idMap1Tex = canvasTexture(this.idMap1Canvas, false);
    this.idMap2Tex = canvasTexture(this.idMap2Canvas, false);
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uFinalTex: { value: this.finalTex },
        uAccentTex: { value: this.accentTex },
        uIdMap1: { value: this.idMap1Tex },
        uIdMap2: { value: this.idMap2Tex },
        uScrambleAtlas: { value: scrambleAtlas.texture },
        uScrambleCount: { value: scrambleAtlas.scrambleCount },
        uProgress: { value: 0 },
        uTime: { value: 0 },
        uScrambleFps: { value: config.scrambleFps },
        uScrambleEnd: { value: config.scrambleEnd },
        uAccentEnd: { value: config.accentEnd },
        uFadeFrames: { value: config.fadeFrames },
        uWave: { value: config.wave },
        uMaxLineSpan: { value: 1 },
        uMaxEffIdx: { value: 1 },
        uColorAccent: { value: new THREE.Color(colorAccent) },
        uOpacity: { value: 1 },
        uParentOpacity: { value: 1 },
      },
      vertexShader: DECODE_VERTEX,
      fragmentShader: DECODE_FRAGMENT,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.material);
    this.mesh.renderOrder = 999;
    this.mesh.layers.set(TEXT_LAYER);
    this._layout = { cx: 0, cy: 0, w: 0, h: 0 };
    this._last = { w: 0, h: 0 };
    this.build();
    this.syncTransform();
    element.classList.add(HIDDEN);
    this._observer = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r && (Math.abs(r.width - this._last.w) > 0.5 || Math.abs(r.height - this._last.h) > 0.5)) this.build();
    });
    this._observer.observe(element);
  }

  addTo(parent) { parent.add(this.mesh); }
  setProgress(v) { this.material.uniforms.uProgress.value = v; }
  setOpacity(v) { this.material.uniforms.uOpacity.value = v; }
  setVisible(v) { this.mesh.visible = v; }
  update(time) { this.syncTransform(); this.material.uniforms.uTime.value = time; }
  resize() { this.dpr = Math.max(window.devicePixelRatio, 2); this.build(); this.syncTransform(); }

  build() {
    const rect = this.element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this._last.w = rect.width;
    this._last.h = rect.height;
    const cs = getComputedStyle(this.element);
    const node = firstTextNode(this.element);
    if (!node) return;
    const fs = parseFloat(cs.fontSize);
    const upper = cs.textTransform === 'uppercase';
    const font = `${cs.fontStyle} ${cs.fontWeight} ${fs}px ${quoteFamilies(cs.fontFamily)}`;
    const { chars, lines } = this.layoutChars(node, rect, upper);
    if (chars.length === 0) return;
    const maxSpan = Math.max(...lines.map((l) => l.lineSpan), 1);
    const maxEff = Math.max(...chars.map((c) => c.effIdxInLine), 1);
    this.rasterise(rect, node, font, upper, this.opts.colorSettled, this.finalCanvas);
    this.rasterise(rect, node, font, upper, this.opts.colorAccent, this.accentCanvas);
    this.buildIdMap(rect, chars, lines, maxEff, maxSpan);
    this.finalTex = this.swap(this.finalCanvas, this.finalTex, 'uFinalTex', true);
    this.accentTex = this.swap(this.accentCanvas, this.accentTex, 'uAccentTex', true);
    this.idMap1Tex = this.swap(this.idMap1Canvas, this.idMap1Tex, 'uIdMap1', false);
    this.idMap2Tex = this.swap(this.idMap2Canvas, this.idMap2Tex, 'uIdMap2', false);
    this.material.uniforms.uMaxEffIdx.value = maxEff;
    this.material.uniforms.uMaxLineSpan.value = maxSpan;
  }

  layoutChars(node, rect, upper) {
    const cfg = this.opts.config;
    const raw = node.textContent || '';
    const text = upper ? raw.toUpperCase() : raw;
    const chars = [], lines = [];
    let lineIdx = -1, lineChars = 0, lineTop = null, lineH = 0, firstX = null, words = 0, pauseAcc = 0;
    let newWord = true, lastBottom = -Infinity, charIdx = 0;
    const range = document.createRange();
    const pushLine = () => {
      if (lineIdx >= 0 && firstX !== null && lineTop !== null) {
        lines.push({ charCount: lineChars, wordCount: words, lineSpan: lineChars + Math.max(0, words - 1) * cfg.wordPause + cfg.wave, firstCharX: firstX, y: lineTop - rect.top, height: lineH });
      }
    };
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (ch === ' ' || ch === '\n' || ch === '\t') { newWord = true; continue; }
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const b = range.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      if (lineTop === null || b.top >= lastBottom - b.height * 0.3) {
        pushLine();
        lineIdx++;
        lineChars = 0;
        firstX = b.left - rect.left;
        lineTop = b.top;
        lineH = b.height;
        words = 1;
        pauseAcc = 0;
      } else if (newWord) {
        words++;
        pauseAcc += cfg.wordPause;
      }
      newWord = false;
      chars.push({ charIdx: charIdx++, x: b.left - rect.left, y: b.top - rect.top, w: b.width, h: b.height, lineIdx, effIdxInLine: lineChars + pauseAcc });
      lineChars++;
      lastBottom = b.top + b.height;
    }
    pushLine();
    return { chars, lines };
  }

  rasterise(rect, node, font, upper, color, canvas) {
    const w = Math.ceil(rect.width * this.dpr), h = Math.ceil(rect.height * this.dpr);
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.font = font;
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = color;
    const ascent = ctx.measureText('Hg').fontBoundingBoxAscent;
    const text = node.textContent || '';
    const range = document.createRange();
    const re = /\S+/g;
    let m;
    while ((m = re.exec(text)) !== null) {
      range.setStart(node, m.index);
      range.setEnd(node, m.index + m[0].length);
      const r = range.getBoundingClientRect();
      const x = r.left - rect.left, y = r.top - rect.top + ascent;
      const word = upper ? m[0].toUpperCase() : m[0];
      const mw = ctx.measureText(word).width;
      if (mw > 0 && Math.abs(mw - r.width) > 0.5) {
        ctx.save(); ctx.translate(x, y); ctx.scale(r.width / mw, 1); ctx.fillText(word, 0, 0); ctx.restore();
      } else ctx.fillText(word, x, y);
    }
    ctx.restore();
  }

  // Per-pixel char metadata: map1 = (charIdx, effIdx/maxEff, lineSpan/maxSpan, 255); map2 = (localU, localV)
  buildIdMap(rect, chars, lines, maxEff, maxSpan) {
    const w = Math.ceil(rect.width * this.dpr), h = Math.ceil(rect.height * this.dpr);
    for (const c of [this.idMap1Canvas, this.idMap2Canvas]) { c.width = w; c.height = h; }
    const c1 = this.idMap1Canvas.getContext('2d'), c2 = this.idMap2Canvas.getContext('2d');
    const img1 = c1.createImageData(w, h), img2 = c2.createImageData(w, h);
    const p1 = new Uint32Array(img1.data.buffer), p2 = new Uint32Array(img2.data.buffer);
    for (const ch of chars) {
      if (ch.charIdx > 255) continue;
      const line = lines[ch.lineIdx];
      if (!line) continue;
      const x0 = Math.max(0, Math.floor(ch.x * this.dpr)), y0 = Math.max(0, Math.floor(ch.y * this.dpr));
      const x1 = Math.min(w, Math.ceil((ch.x + ch.w) * this.dpr)), y1 = Math.min(h, Math.ceil((ch.y + ch.h) * this.dpr));
      const cw = Math.max(1, x1 - x0), chh = Math.max(1, y1 - y0);
      const eff = Math.min(255, Math.max(0, Math.round((ch.effIdxInLine / maxEff) * 255)));
      const span = Math.min(255, Math.max(0, Math.round((line.lineSpan / maxSpan) * 255)));
      const packed = ((255 << 24) | (span << 16) | (eff << 8) | ch.charIdx) >>> 0;
      const us = new Uint8Array(cw);
      for (let i = 0; i < cw; i++) us[i] = Math.min(255, Math.round((i / cw) * 255));
      for (let y = y0; y < y1; y++) {
        const v = Math.min(255, Math.round(((y - y0) / chh) * 255));
        const row = y * w + x0;
        p1.fill(packed, row, row + cw);
        const base = ((255 << 24) | (v << 8)) >>> 0;
        for (let i = 0; i < cw; i++) p2[row + i] = (base | us[i]) >>> 0;
      }
    }
    c1.putImageData(img1, 0, 0);
    c2.putImageData(img2, 0, 0);
  }

  swap(canvas, old, uniform, srgb) {
    old.dispose();
    const t = canvasTexture(canvas, srgb);
    this.material.uniforms[uniform].value = t;
    return t;
  }

  syncTransform() {
    const r = this.element.getBoundingClientRect();
    this._layout = { cx: r.left + r.width / 2, cy: r.top + r.height / 2, w: r.width, h: r.height };
    placePlane(this.mesh, this.camera, this.opts.cameraDistance, this._layout.cx, this._layout.cy, this._layout.w, this._layout.h);
  }

  dispose() {
    this._observer?.disconnect();
    this.element.classList.remove(HIDDEN);
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
    for (const t of [this.finalTex, this.accentTex, this.idMap1Tex, this.idMap2Tex]) t.dispose();
  }
}

/**
 * oie / lie — the hero-1 text screen: title (wave reveal) + tagline (decode).
 * The intro timeline drives `noiseProgress` and `decodeProgress` directly.
 */
export class HeroText {
  /**
   * @param {THREE.PerspectiveCamera} camera
   * @param {THREE.Scene} scene
   * @param {HTMLElement} screenEl element containing [data-text-mesh="title"] and [data-text-mesh="text"]
   */
  constructor(camera, scene, screenEl) {
    this.camera = camera;
    this.noiseProgress = { value: 0 };
    this.decodeProgress = { value: 0 };
    this.group = new THREE.Group();
    scene.add(this.group);
    camera.layers.enable(TEXT_LAYER);

    const q = (k) => (screenEl.getAttribute('data-text-mesh') === k ? screenEl : screenEl.querySelector(`[data-text-mesh="${k}"]`));
    const titleEl = q('title');
    const textEl = q('text');
    this.scrambleAtlas = createScrambleAtlas(textEl);

    this.title = null;
    if (titleEl) {
      const mat = createWaveMaterial(flowTexture());
      mat.uniforms.uProgress = this.noiseProgress; // shared object, tweened by the intro
      mat.uniforms.uOpacity.value = 1;
      mat.uniforms.uDissolve.value = 0;
      this.title = new HtmlMesh(titleEl, { camera, cameraDistance: TEXT.CAMERA_DISTANCE, material: mat, autoHide: true, segments: TEXT.GEOMETRY_SEGMENTS });
      this.title.addTo(this.group);
    }

    this.paragraph = null;
    if (textEl) {
      this.paragraph = new DecodeParagraph(textEl, {
        camera,
        cameraDistance: TEXT.CAMERA_DISTANCE,
        scrambleAtlas: this.scrambleAtlas,
        colorSettled: getComputedStyle(textEl).color,
        colorAccent: TEXT.DECODE_ACCENT,
        config: {
          wave: TEXT.DECODE_WAVE,
          scrambleFps: TEXT.DECODE_SCRAMBLE_FPS,
          scrambleEnd: TEXT.DECODE_SCRAMBLE_END,
          accentEnd: TEXT.DECODE_ACCENT_END,
          wordPause: TEXT.DECODE_WORD_PAUSE,
          fadeFrames: TEXT.DECODE_FADE,
        },
      });
      this.paragraph.setVisible(false);
      this.paragraph.addTo(this.group);
    }
  }

  get meshes() {
    return [this.title?.mesh, this.paragraph?.mesh].filter(Boolean);
  }

  /** Standalone reveal (oie.playReveal) — the intro uses its own timeline instead. */
  playReveal(delay = 0) {
    this.revealTimeline?.kill();
    this.noiseProgress.value = 0;
    this.decodeProgress.value = 0;
    const tl = gsap.timeline();
    tl.to(this.noiseProgress, { value: 1, duration: TEXT.REVEAL_NOISE_DURATION, ease: TEXT.REVEAL_NOISE_EASE }, delay);
    if (this.paragraph) {
      tl.to(this.decodeProgress, {
        value: 1, duration: TEXT.REVEAL_DECODE_DURATION, ease: 'none',
        onStart: () => sound.play('typing'), onComplete: () => sound.stop('typing'), onInterrupt: () => sound.stop('typing'),
      }, delay + TEXT.REVEAL_DECODE_DELAY);
    }
    this.revealTimeline = tl;
    return tl;
  }

  /** @param {number} time seconds */
  update(time) {
    if (this.hidden) {
      for (const m of this.meshes) m.visible = false;
      return;
    }
    this.title?.update(time);
    const p = this.paragraph;
    if (p) {
      const v = this.decodeProgress.value;
      if (v <= 0) p.setVisible(false);
      else {
        p.setVisible(true);
        p.setProgress(v);
        p.update(time);
      }
    }
  }

  resize() {
    this.title?.resize();
    this.paragraph?.resize();
  }

  dispose() {
    this.revealTimeline?.kill();
    this.title?.dispose();
    this.paragraph?.dispose();
    this.scrambleAtlas.dispose();
    this.group.removeFromParent();
  }
}
