// Target shapes for the birthday morph story. Each builder returns an RGBA float
// array (size² points): xyz = target position, w = kind (1 = body, 2 = candle flame).
// All targets are sorted by height so particle i lands at a similar height in
// every shape, which makes morphs flow upward/downward instead of scrambling.
// Kinds: 1 = body, 2 = candle flame, 3 = candle (striped wax), 4 = frosting (cream).
import * as THREE from 'three';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';
import { sampleGeometry } from './targets.js';

export const KIND_BODY = 1;
export const KIND_FLAME = 2;
export const KIND_CANDLE = 3;
export const KIND_FROST = 4;

/** Sort points by y (then x) in place so morphs stay coherent. */
export function sortByHeight(data) {
  const count = data.length / 4;
  const idx = new Uint32Array(count);
  const key = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    idx[i] = i;
    key[i] = data[i * 4 + 1] + data[i * 4] * 0.002;
  }
  idx.sort((a, b) => key[a] - key[b]);
  const out = new Float32Array(data.length);
  for (let i = 0; i < count; i++) out.set(data.subarray(idx[i] * 4, idx[i] * 4 + 4), i * 4);
  data.set(out);
  return data;
}

/** Centre the point set on its bounding box and scale its largest dimension to `fit`. */
function normalize(data, fit) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < data.length; i += 4) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], data[i + k]);
      max[k] = Math.max(max[k], data[i + k]);
    }
  }
  const c = [0, 1, 2].map((k) => (min[k] + max[k]) / 2);
  const s = fit / Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
  for (let i = 0; i < data.length; i += 4) for (let k = 0; k < 3; k++) data[i + k] = (data[i + k] - c[k]) * s;
  return data;
}

/** Loose glowing cloud: soft ball with wispy denser core. */
export function cloudTarget(size, radius = 5.5) {
  const n = size * size;
  const d = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);
    const r = radius * Math.pow(Math.random(), 0.6);
    d[i * 4] = r * Math.sin(ph) * Math.cos(th);
    d[i * 4 + 1] = r * Math.sin(ph) * Math.sin(th) * 0.85;
    d[i * 4 + 2] = r * Math.cos(ph) * 0.7;
    d[i * 4 + 3] = KIND_BODY;
  }
  return sortByHeight(d);
}

/** Puffy 3D heart: the classic parametric heart curve, extruded with a rounded bevel. */
export function heartTarget(size, fit = 10.5) {
  const s = new THREE.Shape();
  // x = 16 sin³t, y = 13 cos t − 5 cos 2t − 2 cos 3t − cos 4t  (round lobes, soft cleft, sharp tip)
  const N = 240;
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2;
    const x = 16 * Math.sin(t) ** 3;
    const y = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 3,
    curveSegments: 1,
    bevelEnabled: true,
    bevelThickness: 2.6,
    bevelSize: 1.6,
    bevelSegments: 8,
  });
  for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
  const d = sampleGeometry(geo, size, fit, 0.02, 1);
  return sortByHeight(d);
}

/**
 * Text (e.g. the age "25") rasterised with a web font, then turned into a solid:
 * front/back faces + side walls along the glyph edges.
 * Display serifs have hairline strokes that vanish as particles, so the glyphs are
 * thickened with a round stroke (`boldness`, fraction of the font size) and widened
 * (`stretch`) until their strokes are about as chunky as the "r" mark's.
 */
export async function textTarget(size, text, { font = '"Instrument Serif"', weight = 400, fit = 10.5, depthRatio = 0.1, boldness = 0.075, stretch = 1.22 } = {}) {
  const px = 360;
  const fontStr = `${weight} ${px}px ${font}`;
  try { await document.fonts.load(fontStr, text); } catch { /* fall back to whatever is available */ }
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.font = fontStr;
  // Draw glyph by glyph with extra tracking so the thickened characters don't fuse.
  const chars = [...text];
  const gap = px * (boldness * 1.6 + 0.04);
  const widths = chars.map((c) => ctx.measureText(c).width);
  const total = widths.reduce((a, b) => a + b, 0) + gap * (chars.length - 1);
  const pad = px * boldness + 40;
  const w = Math.ceil(total * stretch + pad * 2);
  const h = Math.ceil(px * 1.3 + pad);
  cv.width = w;
  cv.height = h;
  ctx.setTransform(stretch, 0, 0, 1, w / 2, h / 2);
  ctx.font = fontStr;
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = px * boldness;
  ctx.lineJoin = 'round';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  let cx = -total / 2;
  chars.forEach((c, i) => {
    const x = cx + widths[i] / 2;
    ctx.fillText(c, x, 0);
    ctx.strokeText(c, x, 0);
    cx += widths[i] + gap;
  });
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const img = ctx.getImageData(0, 0, w, h).data;
  const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h && img[(y * w + x) * 4 + 3] > 127;
  const fill = [];
  const edge = [];
  let minY = h, maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (!inside(x, y)) continue;
      fill.push(x, y);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      if (!inside(x + 1, y) || !inside(x - 1, y) || !inside(x, y + 1) || !inside(x, y - 1)) edge.push(x, y);
    }
  }
  const depth = (maxY - minY) * depthRatio;
  const n = size * size;
  const d = new Float32Array(n * 4);
  const nf = fill.length / 2;
  const ne = edge.length / 2;
  for (let i = 0; i < n; i++) {
    let x, y, z;
    if (Math.random() < 0.62 || ne === 0) {
      const j = Math.floor(Math.random() * nf);
      x = fill[j * 2];
      y = fill[j * 2 + 1];
      z = (Math.random() < 0.5 ? -0.5 : 0.5) * depth;
    } else {
      const j = Math.floor(Math.random() * ne);
      x = edge[j * 2];
      y = edge[j * 2 + 1];
      z = (Math.random() - 0.5) * depth;
    }
    d[i * 4] = x + Math.random() - 0.5;
    d[i * 4 + 1] = -(y + Math.random() - 0.5); // canvas is y-down
    d[i * 4 + 2] = z;
    d[i * 4 + 3] = KIND_BODY;
  }
  normalize(d, fit);
  return sortByHeight(d);
}

/** Sample `count` surface points from a geometry placed by `matrix`. */
function sampleSurface(geo, count, matrix, out, offset, kind) {
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
  const sampler = new MeshSurfaceSampler(mesh).build();
  const p = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    sampler.sample(p);
    p.applyMatrix4(matrix);
    out.set([p.x, p.y, p.z, kind], (offset + i) * 4);
  }
  geo.dispose();
  mesh.material.dispose();
  return offset + count;
}

/**
 * Two-tier birthday cake with frosting rims, candles and teardrop flames.
 * Flame points get w = KIND_FLAME so the shaders can flicker, colour and blow them out.
 * Proportions are exaggerated (big step between tiers, tall candles, small bright
 * flames) so the silhouette still reads as a cake when drawn with fat particles.
 */
export function cakeTarget(size, { candles = 3, fit = 11, tilt = 0.24 } = {}) {
  const n = size * size;
  const d = new Float32Array(n * 4);
  const M = (x, y, z, rx = 0) => new THREE.Matrix4().makeRotationX(rx).setPosition(x, y, z);

  const flameShare = 0.075;
  const candleShare = 0.07;
  const flameN = Math.floor((n * flameShare) / candles);
  const candleN = Math.floor((n * candleShare) / candles);
  const bodyN = n - flameN * candles - candleN * candles;
  const B = 3.3; // bottom tier height
  const T = 2.7; // top tier height
  const flat = -Math.PI / 2; // lay ring/circle geometry flat (facing up)
  const parts = [
    // [geometry, share of body points, matrix, kind]  — sponge sides in the palette,
    // frosting (tops, rims, piping) in cream so the tiers read clearly.
    [new THREE.CylinderGeometry(4.6, 4.6, 0.2, 96), 0.04, M(0, 0.1, 0), KIND_FROST], // board
    [new THREE.CylinderGeometry(4.2, 4.2, B, 96, 1, true), 0.34, M(0, 0.2 + B / 2, 0), KIND_BODY], // bottom tier side
    [new THREE.RingGeometry(2.7, 4.2, 96, 2), 0.08, M(0, 0.2 + B, 0, flat), KIND_FROST], // bottom tier top
    [new THREE.TorusGeometry(4.2, 0.42, 14, 120), 0.09, M(0, 0.2 + B, 0, Math.PI / 2), KIND_FROST], // frosting rim
    [new THREE.TorusGeometry(4.25, 0.3, 12, 120), 0.05, M(0, 0.55, 0, Math.PI / 2), KIND_FROST], // base piping
    [new THREE.CylinderGeometry(2.7, 2.7, T, 80, 1, true), 0.24, M(0, 0.2 + B + T / 2, 0), KIND_BODY], // top tier side
    [new THREE.CircleGeometry(2.7, 80), 0.07, M(0, 0.2 + B + T, 0, flat), KIND_FROST], // top tier top
    [new THREE.TorusGeometry(2.7, 0.38, 12, 100), 0.06, M(0, 0.2 + B + T, 0, Math.PI / 2), KIND_FROST], // top frosting rim
    [new THREE.TorusGeometry(2.75, 0.26, 10, 100), 0.03, M(0, 0.2 + B + 0.3, 0, Math.PI / 2), KIND_FROST], // top piping
  ];
  let off = 0;
  let used = 0;
  parts.forEach(([geo, share, mat, kind], i) => {
    const c = i === parts.length - 1 ? bodyN - used : Math.floor(bodyN * share);
    used += c;
    off = sampleSurface(geo, c, mat, d, off, kind);
  });

  // Candles in a straight row facing the camera (reads far better than a ring with
  // fat particles); flames sit on top of each. Features must be bigger than a sprite.
  const top = 0.2 + B + T;
  const CH = 2.4; // candle height
  const spacing = Math.min(2.0, 4.4 / Math.max(1, candles - 1));
  for (let k = 0; k < candles; k++) {
    const cx = (k - (candles - 1) / 2) * spacing;
    const cz = 0.4;
    off = sampleSurface(new THREE.CylinderGeometry(0.42, 0.42, CH, 20), candleN, M(cx, top + CH / 2, cz), d, off, KIND_CANDLE);
    // Teardrop flame: dense core, narrowing tip.
    for (let i = 0; i < flameN; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const r = Math.cbrt(Math.random());
      let x = r * Math.sin(ph) * Math.cos(th);
      let y = r * Math.cos(ph);
      let z = r * Math.sin(ph) * Math.sin(th);
      if (y > 0) {
        const narrow = 1 - y * 0.75;
        x *= narrow;
        z *= narrow;
        y *= 1.9;
      } else y *= 0.6;
      d.set([cx + x * 0.5, top + CH + 0.7 + y * 0.8, cz + z * 0.5, KIND_FLAME], (off + i) * 4);
    }
    off += flameN;
  }

  // Tilt the top toward the camera so the candles read, then centre + fit.
  const rot = new THREE.Matrix4().makeRotationX(tilt);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.set(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]).applyMatrix4(rot);
    d[i * 4] = v.x;
    d[i * 4 + 1] = v.y;
    d[i * 4 + 2] = v.z;
  }
  normalize(d, fit);
  return sortByHeight(d);
}

export const KIND_DARK = 5;

/**
 * Dandelion clock: a slim, gently curved deep-violet stem, a dark seed head centre and
 * ~120 seeds, each a thin filament ending in a fluffy umbrella tuft (cream). The seeds
 * use KIND_FROST so the story can make them lean in a gust (uGust).
 * @returns {Float32Array} sorted by height, like every target
 */
export function dandelionTarget(size, { fit = 12, seeds = 120 } = {}) {
  const n = size * size;
  const d = new Float32Array(n * 4);
  let o = 0;
  const put = (x, y, z, kind) => { if (o < n) d.set([x, y, z, kind], 4 * o++); };
  const H = [0.35, 10.2, 0]; // head centre
  const R0 = 0.55, R1 = 2.35, TUFT = 0.62; // receptacle radius, filament end, tuft length

  const stemN = Math.floor(n * 0.06), coreN = Math.floor(n * 0.06);
  // Stem: a slim soft S-curve from the ground into the head.
  for (let i = 0; i < stemN; i++) {
    const t = Math.random(), a = Math.random() * Math.PI * 2, r = 0.1 * (1 - 0.3 * t) * Math.sqrt(Math.random());
    put(H[0] * t * t + 0.25 * Math.sin(t * Math.PI) + Math.cos(a) * r, t * (H[1] - R0), Math.sin(a) * r, KIND_DARK);
  }
  // Seed-head centre.
  for (let i = 0; i < coreN; i++) {
    const th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1), r = R0 * Math.cbrt(Math.random());
    put(H[0] + r * Math.sin(ph) * Math.cos(th), H[1] + r * Math.cos(ph), H[2] + r * Math.sin(ph) * Math.sin(th), KIND_DARK);
  }
  // Seeds on a Fibonacci sphere (thinner underneath, where the stem joins).
  const dirs = [];
  for (let i = 0; i < seeds * 1.15 && dirs.length < seeds; i++) {
    const y = 1 - (2 * (i + 0.5)) / (seeds * 1.15), r = Math.sqrt(1 - y * y), th = i * 2.399963;
    if (y < -0.82) continue;
    dirs.push(new THREE.Vector3(Math.cos(th) * r, y, Math.sin(th) * r));
  }
  const left = n - o, perSeed = Math.floor(left / dirs.length);
  const tmp = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
  dirs.forEach((dir) => {
    // A frame around the seed's direction for its umbrella.
    u.set(0, 1, 0).cross(dir);
    if (u.lengthSq() < 1e-4) u.set(1, 0, 0);
    u.normalize();
    v.crossVectors(dir, u);
    const filN = Math.floor(perSeed * 0.22);
    for (let i = 0; i < perSeed; i++) {
      if (i < filN) { // filament
        const r = R0 + (R1 - R0) * Math.random();
        tmp.copy(dir).multiplyScalar(r);
      } else { // umbrella: fine bristles fanning out from the filament's end
        const k = Math.floor(Math.random() * 14), a = (k / 14) * Math.PI * 2 + Math.random() * 0.12;
        const t = Math.pow(Math.random(), 0.8) * TUFT, spread = 0.95;
        tmp.copy(dir).multiplyScalar(R1 + t * Math.cos(spread))
          .addScaledVector(u, Math.cos(a) * t * Math.sin(spread))
          .addScaledVector(v, Math.sin(a) * t * Math.sin(spread));
      }
      put(H[0] + tmp.x, H[1] + tmp.y, H[2] + tmp.z, KIND_FROST);
    }
  });
  while (o < n) { // any remainder: more fluff on random seeds
    const dir = dirs[Math.floor(Math.random() * dirs.length)];
    tmp.copy(dir).multiplyScalar(R1 + Math.random() * TUFT * 0.6);
    put(H[0] + tmp.x, H[1] + tmp.y, H[2] + tmp.z, KIND_FROST);
  }
  normalize(d, fit);
  return sortByHeight(d);
}

/**
 * The same dandelion with its seeds blown away on the wind (dir = +1 → towards +x).
 * Point order is kept, so morphing to it flies every seed off; each seed moves as one
 * piece (its points share a displacement), so they keep their little umbrella shapes.
 */
export function dandelionBlownTarget(dandelion, dir = 1) {
  const d = new Float32Array(dandelion);
  // Head centre = mean of the dark core points.
  const c = [0, 0, 0];
  let m = 0;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] === KIND_DARK) { c[0] += d[i]; c[1] += d[i + 1]; c[2] += d[i + 2]; m++; }
  c.forEach((_, k) => (c[k] /= Math.max(1, m)));
  const hash = (x) => { const s = Math.sin(x * 127.1) * 43758.5453; return s - Math.floor(s); };
  // Seed id from each point's (quantised) direction out of the head, so all of a seed's
  // points travel together; first find each seed's centre.
  const ids = new Int32Array(d.length / 4).fill(-1), centre = new Map();
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] !== KIND_FROST) continue;
    const dx = d[i] - c[0], dy = d[i + 1] - c[1], dz = d[i + 2] - c[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const id = Math.round((dx / len) * 9) * 361 + Math.round((dy / len) * 9) * 19 + Math.round((dz / len) * 9);
    ids[i / 4] = id;
    const m = centre.get(id) ?? [0, 0, 0, 0];
    m[0] += d[i]; m[1] += d[i + 1]; m[2] += d[i + 2]; m[3]++;
    centre.set(id, m);
  }
  for (let i = 0; i < d.length; i += 4) {
    const id = ids[i / 4];
    if (id < 0) continue;
    const m = centre.get(id), cx = m[0] / m[3], cy = m[1] / m[3], cz = m[2] / m[3];
    const a = hash(id), b = hash(id + 0.37), e = hash(id + 0.71);
    // Each seed shrinks to a small tuft and drifts off across the sky, spread out so
    // they read as separate seeds (not a cloud), and away from the camera, not towards it.
    const tx = cx + dir * (4 + a * 30), ty = cy + 0.5 + b * 12, tz = cz + (e - 0.5) * 8;
    d[i] = tx + (d[i] - cx) * 0.38;
    d[i + 1] = ty + (d[i + 1] - cy) * 0.38;
    d[i + 2] = tz + (d[i + 2] - cz) * 0.38;
  }
  return d;
}

/**
 * Butterfly, seen from above: two forewings, two hindwings, body, head and antennae,
 * in the XY plane with the body along y (head up) so the wings can hinge about x = 0.
 * Drawn on a canvas in three colour-coded layers that become particle kinds:
 * wing membrane (palette colours), dark body/borders/veins, cream spots.
 */
export function butterflyTarget(size, { fit = 10 } = {}) {
  const N = 640, C = N / 2, U = 280; // unit coords (x right, y up) → pixels
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const X = (x) => C + x * U;
  const Y = (y) => C - y * U;
  const MEMBRANE = '#ff0000', DARK = '#0000ff', SPOT = '#00ff00';

  const wing = (sx, pts) => {
    g.beginPath();
    g.moveTo(X(sx * pts[0][0]), Y(pts[0][1]));
    for (let i = 1; i < pts.length; i++) {
      const [a, b, c, d, e, f] = pts[i];
      g.bezierCurveTo(X(sx * a), Y(b), X(sx * c), Y(d), X(sx * e), Y(f));
    }
    g.closePath();
  };
  const FORE = [[0.04, 0.1], [0.18, 0.5, 0.55, 0.92, 0.9, 0.84], [1.04, 0.8, 1.0, 0.42, 0.74, 0.14], [0.55, 0.02, 0.25, 0.02, 0.04, 0.03]];
  const HIND = [[0.04, 0.03], [0.3, 0.04, 0.62, 0.0, 0.7, -0.24], [0.76, -0.52, 0.52, -0.78, 0.34, -0.74], [0.2, -0.7, 0.08, -0.4, 0.04, -0.12]];
  const dot = (x, y, r, color) => { g.fillStyle = color; g.beginPath(); g.arc(X(x), Y(y), r * U, 0, Math.PI * 2); g.fill(); };
  const line = (pts, w) => {
    g.strokeStyle = DARK; g.lineWidth = w * U; g.lineCap = 'round';
    g.beginPath(); g.moveTo(X(pts[0]), Y(pts[1]));
    g.quadraticCurveTo(X(pts[2]), Y(pts[3]), X(pts[4]), Y(pts[5]));
    g.stroke();
  };

  for (const sx of [1, -1]) {
    for (const W of [HIND, FORE]) {
      wing(sx, W);
      g.fillStyle = MEMBRANE;
      g.fill();
      g.strokeStyle = DARK;
      g.lineWidth = 0.05 * U;
      g.lineJoin = 'round';
      g.stroke();
    }
    // veins
    line([sx * 0.05, 0.08, sx * 0.4, 0.5, sx * 0.84, 0.74], 0.018);
    line([sx * 0.05, 0.06, sx * 0.5, 0.2, sx * 0.86, 0.4], 0.018);
    line([sx * 0.05, 0.0, sx * 0.35, -0.2, sx * 0.56, -0.56], 0.018);
    // wing "eye" and edge spots
    dot(sx * 0.5, 0.5, 0.12, SPOT);
    dot(sx * 0.5, 0.5, 0.055, DARK);
    dot(sx * 0.82, 0.68, 0.05, SPOT);
    dot(sx * 0.86, 0.5, 0.042, SPOT);
    dot(sx * 0.78, 0.32, 0.036, SPOT);
    dot(sx * 0.44, -0.4, 0.075, SPOT);
    dot(sx * 0.58, -0.22, 0.036, SPOT);
    // antennae
    line([sx * 0.02, 0.4, sx * 0.06, 0.62, sx * 0.24, 0.76], 0.022);
    dot(sx * 0.24, 0.76, 0.03, DARK);
  }
  // body + head
  g.fillStyle = DARK;
  g.beginPath(); g.ellipse(X(0), Y(-0.06), 0.055 * U, 0.38 * U, 0, 0, Math.PI * 2); g.fill();
  dot(0, 0.37, 0.07, DARK);

  const img = g.getImageData(0, 0, N, N).data;
  const px = [];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4;
      if (img[i + 3] < 128) continue;
      const r = img[i], gr = img[i + 1], b = img[i + 2];
      px.push(x, y, b >= r && b >= gr ? KIND_DARK : gr > r ? KIND_FROST : KIND_BODY);
    }
  }
  const n = size * size;
  const d = new Float32Array(n * 4);
  const count = px.length / 3;
  for (let i = 0; i < n; i++) {
    const j = Math.floor(Math.random() * count) * 3;
    const ux = (px[j] + Math.random() - 0.5 - C) / U;
    const uy = -(px[j + 1] + Math.random() - 0.5 - C) / U;
    const body = Math.abs(ux) < 0.06;
    d[i * 4] = ux;
    d[i * 4 + 1] = uy;
    d[i * 4 + 2] = (Math.random() - 0.5) * (body ? 0.09 : 0.02);
    d[i * 4 + 3] = px[j + 2];
  }
  // Scale so the wingspan is `fit`, keeping x = 0 on the body axis (the wing hinge).
  const s = fit / 2;
  for (let i = 0; i < n * 4; i += 4) { d[i] *= s; d[i + 1] *= s; d[i + 2] *= s; }
  return sortByHeight(d);
}

/**
 * Particles on the surface of an arbitrary geometry, in the geometry's own coordinates
 * (no centring or refitting), e.g. a posed character so particles can "become" it.
 */
export function geometryTarget(size, geometry, kind = KIND_BODY) {
  const n = size * size;
  const d = new Float32Array(n * 4);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial());
  const sampler = new MeshSurfaceSampler(mesh).build();
  const p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    sampler.sample(p);
    d.set([p.x, p.y, p.z, kind], i * 4);
  }
  mesh.material.dispose();
  return sortByHeight(d);
}
