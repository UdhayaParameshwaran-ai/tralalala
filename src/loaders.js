// Asset loading — mirrors the site's AssetManager (class mte):
// GLTFLoader + Draco + KTX2 (basis transcoder at /basis/), cached by URL.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';

let _renderer = null;
let _ktx2 = null;
let _draco = null;
const _cache = new Map();
const _textureLoader = new THREE.TextureLoader();

/** Must be called once with the WebGLRenderer before any KTX2 load. */
export function setLoaderRenderer(renderer) {
  _renderer = renderer;
}

function ktx2() {
  if (!_ktx2) {
    if (!_renderer) throw new Error('setLoaderRenderer() must be called before loading KTX2');
    _ktx2 = new KTX2Loader().setTranscoderPath('/basis/').detectSupport(_renderer);
  }
  return _ktx2;
}

function draco() {
  if (!_draco) {
    _draco = new DRACOLoader();
    _draco.setDecoderPath('/draco/');
  }
  return _draco;
}

function cached(key, make) {
  if (!_cache.has(key)) {
    const p = make();
    _cache.set(key, p);
    p.catch(() => _cache.delete(key));
  }
  return _cache.get(key);
}

/** Loads a GLB and resolves to its scene (cached). */
export function loadGLB(url) {
  return cached('glb:' + url, () => new Promise((resolve, reject) => {
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco());
    loader.setKTX2Loader(ktx2());
    loader.load(url, (gltf) => resolve(gltf.scene), undefined, reject);
  }));
}

export function loadKTX2(url) {
  return cached('ktx2:' + url, () => ktx2().loadAsync(url));
}

/**
 * Site defaults (gte): minFilter LinearMipmapLinear, magFilter Linear.
 * "repeating-texture" entries add RepeatWrapping on both axes.
 */
export function loadTexture(url, { repeat = false } = {}) {
  return cached(`tex:${url}:${repeat}`, async () => {
    const tex = url.endsWith('.ktx2') ? await ktx2().loadAsync(url) : await _textureLoader.loadAsync(url);
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    if (repeat) {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
    }
    return tex;
  });
}
