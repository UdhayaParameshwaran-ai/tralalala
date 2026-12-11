// Ports of yte/vte (surface + interior sampling into an RGBA float texture)
// and the particle worker's colour palette function.
import * as THREE from 'three';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';

// vte: push a sampled surface point inward along -normal into one of `layers` shells
function interiorPoint(p, n, layer, layers, maxDepth) {
  const r = (layer + Math.random() * 0.5) / layers;
  const out = p.clone().addScaledVector(n, -r * maxDepth);
  const jitter = 0.03 * (1 - r * 0.5);
  const th = Math.random() * Math.PI * 2;
  const ph = Math.acos(2 * Math.random() - 1);
  const u = Math.random() * jitter;
  out.x += u * Math.sin(ph) * Math.cos(th);
  out.y += u * Math.sin(ph) * Math.sin(th);
  out.z += u * Math.cos(ph);
  return out;
}

/**
 * yte(geometry, size, fit, interiorFraction=.02, zScale=1)
 * Centres the geometry, scales its largest dimension to `fit`, then samples
 * size² points: (1 - interiorFraction) on the surface, the rest in 8 inner shells.
 */
export function sampleGeometry(geometry, size, fit, interiorFraction = 0.02, zScale = 1) {
  const count = size * size;
  const data = new Float32Array(count * 4);

  geometry.computeBoundingBox();
  const center = new THREE.Vector3();
  geometry.boundingBox.getCenter(center);
  const dims = new THREE.Vector3();
  geometry.boundingBox.getSize(dims);
  const s = fit / Math.max(dims.x, dims.y, dims.z);
  geometry.translate(-center.x, -center.y, -center.z);
  geometry.scale(s, s, s * zScale);
  geometry.computeVertexNormals();

  const mat = new THREE.MeshBasicMaterial();
  const mesh = new THREE.Mesh(geometry, mat);
  const sampler = new MeshSurfaceSampler(mesh).build();
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();

  geometry.computeBoundingBox();
  const sz = new THREE.Vector3();
  geometry.boundingBox.getSize(sz);
  const maxDepth = Math.min(sz.x, sz.y, sz.z) * 0.4;

  const interior = Math.floor(count * interiorFraction);
  const surface = count - interior;
  for (let i = 0; i < surface; i++) {
    sampler.sample(p, n);
    const j = 2e-4;
    data[i * 4] = p.x + (Math.random() - 0.5) * j;
    data[i * 4 + 1] = p.y + (Math.random() - 0.5) * j;
    data[i * 4 + 2] = p.z + (Math.random() - 0.5) * j;
    data[i * 4 + 3] = 1;
  }
  const layers = 8;
  const perLayer = Math.ceil(interior / layers);
  for (let i = surface; i < count; i++) {
    sampler.sample(p, n);
    const layer = Math.floor((i - surface) / perLayer);
    const q = interiorPoint(p, n, layer, layers, maxDepth);
    data[i * 4] = q.x;
    data[i * 4 + 1] = q.y;
    data[i * 4 + 2] = q.z;
    data[i * 4 + 3] = 1;
  }
  geometry.dispose();
  mat.dispose();
  return data;
}

const srgbToLinear = (c) => (c < 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const hexToLinear = (hex) => {
  const v = parseInt(hex.slice(1), 16);
  return [srgbToLinear(((v >> 16) & 255) / 255), srgbToLinear(((v >> 8) & 255) / 255), srgbToLinear((v & 255) / 255)];
};

/** Worker `colors` job: 11% near-white sparkles, the rest banded purple mixes. */
export function generateColors(size, palette) {
  const count = size * size;
  const out = new Float32Array(count * 3);
  const P = hexToLinear(palette.PRIMARY);
  const S = hexToLinear(palette.SECONDARY);
  const T = hexToLinear(palette.TERTIARY);
  const D = hexToLinear(palette.DEEP);
  const W = hexToLinear(palette.WHITE);
  const mix = (a, b, m) => [a[0] * (1 - m) + b[0] * m, a[1] * (1 - m) + b[1] * m, a[2] * (1 - m) + b[2] * m];
  for (let i = 0; i < count; i++) {
    let c;
    if (Math.random() < 0.11) {
      c = mix(W, P, Math.random() * 0.4);
    } else {
      const t = i / count;
      const g = Math.random();
      if (g < 0.3) c = mix(P, T, Math.sin(t * Math.PI * 4) * 0.3 + 0.5);
      else if (g < 0.6) c = mix(P, S, Math.sin(t * Math.PI * 3) * 0.4 + 0.5);
      else c = mix(S, D, Math.sin(t * Math.PI * 5) * 0.3 + 0.4);
    }
    for (let k = 0; k < 3; k++) out[i * 3 + k] = Math.max(0, Math.min(1, c[k] + (Math.random() - 0.5) * 0.05));
  }
  return out;
}
