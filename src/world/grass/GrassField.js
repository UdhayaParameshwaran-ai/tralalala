// Grass field entry point — port of the site's class Zte (+ heightmap class Jte).
//
// Usage (mirrors Sie.generateGrassField):
//   const grassField = new GrassField({
//     tile: { baseY: -20.5 },
//     heightMap: { src: '/water_map.png', worldSize: 256, heightScale: 35 },
//     grassTexture: '/grass_text/grassbushcc008.ktx2',
//     flowerTextures: ['/grass_text/grassbushcc005.ktx2', '/grass_text/grassbushcc006.ktx2'],
//   });
//   const group = await grassField.init(wind, waterReflection, renderer); // bakes heights
//   scene.add(group);                                 // group.position.z is preset to -31.66
//   // per frame: grassField.update(time, camera);
import { loadTexture } from '../../loaders.js';
import { GrassStreamer } from './GrassStreamer.js';
import { TILE_DEFAULTS, BAKE_DEFAULTS, WATER, GRASS_GROUP_Z } from './constants.js';
import * as THREE from 'three';

/** Heightmap source texture [Jte]; loaded with RepeatWrapping like the site [Kte/jte]. */
class HeightMap {
  texture = null;

  constructor(config) {
    this.config = config;
    this.worldSize = config.worldSize;
    this.heightScale = config.heightScale;
  }

  async load() {
    this.texture = await loadTexture(this.config.src, { repeat: true });
  }
}

export class GrassField {
  group = new THREE.Group();
  wind = null;
  heightMap = null;
  streamer = null;

  /**
   * @param config same shape as the site's Zte config, plus optional extras:
   *   - streamer: overrides for {gridRadius, lodHighDist, lodMedDist, lodMedDensity}
   *   - bake: overrides for the height-bake params
   *   - officePad (default true): keep the site's raised building pad + grass cut-out
   *   - groupZ (default -31.66): z offset the site applies to the grass group
   */
  constructor(config) {
    this.config = config;
  }

  /**
   * @param wind            Wind instance (src/world/Wind.js)
   * @param waterReflection WaterReflection instance (src/world/WaterReflection.js)
   * @param renderer        WebGLRenderer — used once to bake the terrain height texture
   * @returns {Promise<THREE.Group>}
   */
  async init(wind, waterReflection, renderer) {
    const tile = { ...TILE_DEFAULTS, ...this.config.tile };
    const bake = { ...BAKE_DEFAULTS, ...this.config.bake };
    this.wind = wind;

    this.heightMap = new HeightMap(this.config.heightMap);
    await this.heightMap.load();

    // Site loads these sequentially through its AssetManager; parallel here, same result.
    const [grassTexture, flowerTextures, normal0, normal1] = await Promise.all([
      loadTexture(this.config.grassTexture),
      Promise.all((this.config.flowerTextures ?? []).map((u) => loadTexture(u))),
      loadTexture(WATER.NORMAL_MAP_0, { repeat: true }),
      loadTexture(WATER.NORMAL_MAP_1, { repeat: true }),
    ]);

    this.streamer = new GrassStreamer(
      tile,
      this.config.streamer ?? {},
      bake,
      wind,
      this.heightMap,
      grassTexture,
      flowerTextures,
      waterReflection,
      [normal0, normal1],
      this.config.officePad ?? true,
    );
    if (renderer) this.streamer.bake(renderer);

    this.group.add(this.streamer.group);
    this.group.position.z = this.config.groupZ ?? GRASS_GROUP_Z;
    return this.group;
  }

  /** Per frame: grassField.update(time, camera). */
  update(time, camera) {
    this.streamer.update(camera, time);
  }

  setLodReference(x, z) {
    this.streamer.setLodReference(x, z);
  }

  setAllowDemotion(allow) {
    this.streamer.setAllowDemotion(allow);
  }

  setMoon(dir, glint) {
    this.streamer.setMoon(dir, glint);
  }

  setNightMix(v) {
    this.streamer.setNightMix(v);
  }

  getWaterMesh() {
    return this.streamer.getWaterMesh();
  }

  /** [grassMesh, flowerMesh] */
  getGrassMeshes() {
    return this.streamer.getGrassMeshes();
  }

  get terrainUniforms() {
    return this.streamer.terrainUniforms;
  }

  bake(renderer) {
    this.streamer.bake(renderer);
  }

  /**
   * Ground height (world y) at a world x/z, read back from the baked height texture.
   * Used to seat things on the terrain. Reads 2×2 texels and blends them.
   */
  getHeightAt(renderer, worldX, worldZ) {
    const baker = this.streamer.heightBaker;
    const rt = baker.renderTarget;
    const res = rt.width;
    // Terrain shaders sample at (group-local xz) / bakeWorldSize + 0.5
    const u = (worldX - this.group.position.x) / baker.bakeWorldSize + 0.5;
    const v = (worldZ - this.group.position.z) / baker.bakeWorldSize + 0.5;
    const fx = ((u % 1) + 1) % 1 * res - 0.5;
    const fy = ((v % 1) + 1) % 1 * res - 0.5;
    const x0 = Math.max(0, Math.min(res - 2, Math.floor(fx)));
    const y0 = Math.max(0, Math.min(res - 2, Math.floor(fy)));
    const tx = Math.min(1, Math.max(0, fx - x0));
    const ty = Math.min(1, Math.max(0, fy - y0));
    const buf = new Uint16Array(2 * 2 * 4);
    renderer.readRenderTargetPixels(rt, x0, y0, 2, 2, buf);
    const h = (i) => THREE.DataUtils.fromHalfFloat(buf[i * 4]);
    const top = h(0) * (1 - tx) + h(1) * tx;
    const bot = h(2) * (1 - tx) + h(3) * tx;
    const tileBaseY = this.streamer.tileConfig.baseY;
    return tileBaseY + top * (1 - ty) + bot * ty;
  }

  /**
   * Read the whole height bake back once and return a fast (worldX, worldZ) → world y
   * lookup (bilinear). Use this instead of getHeightAt() for many queries.
   */
  heightSampler(renderer) {
    const baker = this.streamer.heightBaker;
    const rt = baker.renderTarget;
    const res = rt.width;
    const buf = new Uint16Array(res * res * 4);
    renderer.readRenderTargetPixels(rt, 0, 0, res, res, buf);
    const h = new Float32Array(res * res);
    for (let i = 0; i < h.length; i++) h[i] = THREE.DataUtils.fromHalfFloat(buf[i * 4]);
    const ox = this.group.position.x, oz = this.group.position.z, size = baker.bakeWorldSize;
    const baseY = this.streamer.tileConfig.baseY;
    return (worldX, worldZ) => {
      const u = (worldX - ox) / size + 0.5, v = (worldZ - oz) / size + 0.5;
      const fx = (((u % 1) + 1) % 1) * res - 0.5, fy = (((v % 1) + 1) % 1) * res - 0.5;
      const x0 = Math.max(0, Math.min(res - 2, Math.floor(fx))), y0 = Math.max(0, Math.min(res - 2, Math.floor(fy)));
      const tx = Math.min(1, Math.max(0, fx - x0)), ty = Math.min(1, Math.max(0, fy - y0));
      const i = y0 * res + x0;
      const top = h[i] * (1 - tx) + h[i + 1] * tx, bot = h[i + res] * (1 - tx) + h[i + res + 1] * tx;
      return baseY + top * (1 - ty) + bot * ty;
    };
  }

  onResize() {}

  destroy() {
    this.streamer.dispose();
    this.group.removeFromParent();
  }
}
