// Camera-following grass/terrain/water streamer — port of the site's class Yte
// plus its helpers: tile pool entry [Pte], height baker [Qte], crossed-billboard
// geometry [CP] and water material [Fte].
import * as THREE from 'three';
import {
  STREAMER_DEFAULTS, FLOWER_PACK_EXTRA, LAYOUT, DATA_STRIDE,
  GRASS_OUTLINE, FLOWER_OUTLINE, FLOWER, WATER, NIGHT_GRASS, NIGHT_WATER, OFFICE,
} from './constants.js';
import {
  TERRAIN_VERTEX, TERRAIN_FRAGMENT, GRASS_VERTEX, GRASS_FRAGMENT,
  WATER_VERTEX, WATER_FRAGMENT, BAKE_VERTEX, BAKE_FRAGMENT,
} from './shaders.js';

const fogUniforms = () => ({ ...THREE.UniformsLib.fog }); // site spreads Ye.fog (shared refs)

/** One streamed tile slot [Pte]. */
class Tile {
  key = '';
  active = false;
  lodLevel = 0;
  worldX = 0;
  worldZ = 0;
  needsWorkerData = false;
  pendingWorker = false;
  forceDispatch = false;
  flowersEligible = true;
  grassData = null;
  grassCount = 0;
  flowerData = null;
  flowerCount = 0;

  activate(worldX, worldZ, lod) {
    this.worldX = worldX;
    this.worldZ = worldZ;
    this.lodLevel = lod;
    this.key = `${worldX}_${worldZ}`;
    this.active = true;
    this.needsWorkerData = true;
    this.forceDispatch = false;
    this.grassCount = 0;
    this.flowerCount = 0;
    this.grassData = null;
    this.flowerData = null;
  }

  /** Returns true when merged buffers need a rebuild. */
  applyWorkerResult(r) {
    if (r.worldX !== this.worldX || r.worldZ !== this.worldZ || r.lod !== this.lodLevel) return false;
    this.needsWorkerData = false;
    this.pendingWorker = false;
    if (r.lod > 1) return true;
    if (r.grassCount > 0) {
      const d = r.grassData;
      for (let i = 0; i < r.grassCount; i++) {
        const o = i * DATA_STRIDE;
        d[o] += this.worldX;
        d[o + 1] += this.worldZ;
      }
      this.grassData = d;
    }
    this.grassCount = r.grassCount;
    if (r.flowerCount > 0) {
      const d = r.flowerData;
      for (let i = 0; i < r.flowerCount; i++) {
        const o = i * DATA_STRIDE;
        d[o] += this.worldX;
        d[o + 1] += this.worldZ;
      }
      this.flowerData = d;
    }
    this.flowerCount = r.flowerCount;
    return true;
  }

  recycle() {
    this.active = false;
    this.key = '';
    this.grassCount = 0;
    this.flowerCount = 0;
    this.grassData = null;
    this.flowerData = null;
    this.pendingWorker = false;
    this.needsWorkerData = false;
    this.forceDispatch = false;
  }
}

/** Bakes terrain height + normal into a half-float RGBA texture once [Qte]. */
class HeightBaker {
  constructor(resolution, bakeWorldSize, uniforms) {
    this.bakeWorldSize = bakeWorldSize;
    this.renderTarget = new THREE.WebGLRenderTarget(resolution, resolution, {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
      generateMipmaps: false,
    });
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.material = new THREE.ShaderMaterial({
      vertexShader: BAKE_VERTEX,
      fragmentShader: BAKE_FRAGMENT,
      uniforms: { ...uniforms, uBakeWorldSize: { value: bakeWorldSize } },
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.scene.add(this.mesh);
  }

  bake(renderer) {
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.renderTarget);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(prev);
  }

  get texture() {
    return this.renderTarget.texture;
  }

  dispose() {
    this.renderTarget.dispose();
    this.material.dispose();
    this.mesh.geometry.dispose();
  }
}

/**
 * Two crossed vertical planes built from a (u, v) outline [CP].
 * Plane 0 lies in XY, plane 1 in ZY; each is triangle-fanned.
 */
function createBillboardGeometry(width, height, outline) {
  const n = outline.length;
  const positions = new Float32Array(n * 2 * 3);
  const uvs = new Float32Array(n * 2 * 2);
  const index = [];
  for (let plane = 0; plane < 2; plane++) {
    for (let c = 0; c < n; c++) {
      const [u, v] = outline[c];
      const x = (u - 0.5) * width;
      const y = v * height;
      const p = plane * n + c;
      positions[p * 3] = plane === 0 ? x : 0;
      positions[p * 3 + 1] = y;
      positions[p * 3 + 2] = plane === 0 ? 0 : x;
      uvs[p * 2] = u;
      uvs[p * 2 + 1] = v;
    }
    for (let c = 1; c < n - 1; c++) index.push(plane * n, plane * n + c, plane * n + c + 1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(index);
  return geo;
}

/** Water surface material [Fte]. */
function createWaterMaterial(waterReflection, terrainUniforms, normalMap0, normalMap1) {
  return new THREE.ShaderMaterial({
    vertexShader: WATER_VERTEX,
    fragmentShader: WATER_FRAGMENT,
    uniforms: {
      ...fogUniforms(),
      ...terrainUniforms,
      uTime: { value: 0 },
      uDeepColor: { value: new THREE.Color(WATER.DEEP_COLOR) },
      uShallowColor: { value: new THREE.Color(WATER.SHALLOW_COLOR) },
      uSkyColor: { value: new THREE.Color(WATER.SKY_REFLECT_COLOR) },
      uScale: { value: WATER.SCALE },
      uFlowSpeed: { value: WATER.FLOW_SPEED },
      uReflectivity: { value: WATER.REFLECTIVITY },
      uNightGlint: { value: 0 },
      uMoonDir: { value: new THREE.Vector3(0.6, 0.22, 0.45).normalize() }, // towards the moon (World.setMoon)
      uMoonGlint: { value: 1 }, // how bright its path on the water is (phase × how much has risen)
      uNormalMap0: { value: normalMap0 },
      uNormalMap1: { value: normalMap1 },
      uTileOrigin: { value: new THREE.Vector2() },
      uReflectionMap: { value: waterReflection.reflectionTexture },
      uTextureMatrix: { value: waterReflection.textureMatrix },
    },
    fog: true,
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
  });
}

export class GrassStreamer {
  group = new THREE.Group();
  terrainUniforms;
  heightBaker;
  tiles = [];
  activeTiles = new Map();
  lastTileX = Infinity;
  lastTileZ = Infinity;
  lodReferenceX = 0;
  lodReferenceZ = 0;
  lodReferenceDirty = false;
  allowDemotion = true;
  frustum = new THREE.Frustum();
  projScreenMatrix = new THREE.Matrix4();
  tileSphere = new THREE.Sphere();
  _neededKeys = new Set();
  _packOrder = [];
  mergedDirty = false;
  workerIdCounter = 0;
  pendingTiles = new Map();
  _nightMixed = [];

  /**
   * @param tileConfig    merged TILE_DEFAULTS + config.tile [ww]
   * @param streamerConfig overrides for STREAMER_DEFAULTS [kte]
   * @param bakeConfig    merged BAKE_DEFAULTS + config.bake [Nte]
   * @param wind          Wind instance (shared uniforms)
   * @param heightMap     HeightMap ({texture, worldSize, heightScale})
   * @param grassTexture  KTX2 grass billboard texture
   * @param flowerTextures KTX2 flower billboard textures
   * @param waterReflection WaterReflection (reflectionTexture, textureMatrix)
   * @param waterNormals  [normalMap0, normalMap1] repeating textures
   * @param officePad     keep the office terrain pad / grass cut-out (site default true)
   */
  constructor(tileConfig, streamerConfig, bakeConfig, wind, heightMap, grassTexture, flowerTextures,
    waterReflection, waterNormals, officePad = true) {
    this.tileConfig = tileConfig;
    this.streamerConfig = { ...STREAMER_DEFAULTS, ...streamerConfig };
    this.flowerPackDist = this.streamerConfig.lodHighDist + FLOWER_PACK_EXTRA;
    this.flowerTextureCount = flowerTextures.length;

    this.worker = new Worker(new URL('./tileWorker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e) => {
      const r = e.data;
      const tile = this.pendingTiles.get(r.id);
      this.pendingTiles.delete(r.id);
      if (tile?.active && tile.applyWorkerResult(r)) this.mergedDirty = true;
    };

    const { gridRadius } = this.streamerConfig;
    const tilesInGrid = (2 * gridRadius + 1) ** 2;
    const poolSize = tilesInGrid + 8;
    for (let i = 0; i < poolSize; i++) this.tiles.push(new Tile());

    // Disabling the pad: a negative half-extent pushes the SDF far outside everywhere.
    const padHalf = officePad ? OFFICE.PAD_HALF : [-1e4, -1e4];
    const officeHalf = officePad ? OFFICE.FOOTPRINT_HALF : [-1e4, -1e4];

    const heightUniforms = {
      uHeightMap: { value: heightMap.texture },
      uWorldSize: { value: heightMap.worldSize },
      uHeightScale: { value: heightMap.heightScale },
      uBlurRadius: { value: bakeConfig.blurRadius },
      uHeightmapWeight: { value: bakeConfig.heightmapWeight },
      uFbmLargeWeight: { value: bakeConfig.fbmLargeWeight },
      uFbmLargeFreq: { value: bakeConfig.fbmLargeFreq },
      uFbmSmallWeight: { value: bakeConfig.fbmSmallWeight },
      uFbmSmallFreq: { value: bakeConfig.fbmSmallFreq },
      uPadCenter: { value: new THREE.Vector2(...OFFICE.FOOTPRINT_CENTER_GRASS) },
      uPadHalf: { value: new THREE.Vector2(...padHalf) },
      uPadFeather: { value: OFFICE.PAD_FEATHER },
      uPadHeight: { value: OFFICE.PAD_HEIGHT },
    };
    const bakeWorldSize = (2 * this.streamerConfig.gridRadius + 1) * tileConfig.tileSize + 64;
    this.heightBaker = new HeightBaker(bakeConfig.resolution, bakeWorldSize, heightUniforms);

    const bakedUniforms = {
      uBakedHeight: { value: this.heightBaker.texture },
      uBakeWorldSize: { value: bakeWorldSize },
      uWaterLevelWorld: { value: WATER.WATER_LEVEL * heightMap.heightScale },
      uShoreSize: { value: WATER.SHORE_SIZE },
    };
    this.terrainUniforms = { ...heightUniforms, ...bakedUniforms };

    const officeUniforms = {
      uOfficeCenter: { value: new THREE.Vector2(...OFFICE.FOOTPRINT_CENTER_GRASS) },
      uOfficeHalf: { value: new THREE.Vector2(...officeHalf) },
    };

    // --- Instanced grass + flower billboards -----------------------------------------
    const tileArea = (tileConfig.tileSize + LAYOUT.grassOverlap) * (tileConfig.tileSize + LAYOUT.grassOverlap);
    const grassPerTile = Math.ceil(tileArea * tileConfig.grassDensity);
    const flowersPerTile = Math.ceil(tileArea * tileConfig.flowerDensity);
    const maxGrass = tilesInGrid * grassPerTile;
    const maxFlowers = tilesInGrid * flowersPerTile;

    const makeInstanced = (base, maxInstances) => {
      const geo = new THREE.InstancedBufferGeometry();
      geo.index = base.index;
      geo.setAttribute('position', base.getAttribute('position'));
      geo.setAttribute('uv', base.getAttribute('uv'));
      geo.instanceCount = 0;
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(maxInstances * DATA_STRIDE), DATA_STRIDE);
      attr.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aData', attr);
      return [geo, attr];
    };

    [this.grassGeometry, this.grassAttr] = makeInstanced(
      createBillboardGeometry(tileConfig.billboardWidth, tileConfig.billboardHeight, GRASS_OUTLINE), maxGrass);
    [this.flowerGeometry, this.flowerAttr] = makeInstanced(
      createBillboardGeometry(tileConfig.billboardWidth * FLOWER.scale, tileConfig.billboardHeight * FLOWER.scale, FLOWER_OUTLINE),
      maxFlowers);

    this.grassMaterial = new THREE.ShaderMaterial({
      vertexShader: GRASS_VERTEX,
      fragmentShader: GRASS_FRAGMENT,
      fog: true,
      defines: { PLANE_VERTS: String(GRASS_OUTLINE.length) },
      uniforms: {
        ...fogUniforms(),
        ...wind.uniforms,
        ...bakedUniforms,
        ...officeUniforms,
        uTileOrigin: { value: new THREE.Vector2(0, 0) },
        uBillboardHeight: { value: tileConfig.billboardHeight },
        uGrassTexture: { value: grassTexture },
        uTipColor: { value: new THREE.Color(tileConfig.tipColor) },
        uBaseColor: { value: new THREE.Color(tileConfig.baseColor) },
        uFadeDist: { value: this.streamerConfig.lodMedDist },
      },
      side: THREE.FrontSide,
      depthWrite: true,
    });
    this.grassMesh = new THREE.Mesh(this.grassGeometry, this.grassMaterial);
    this.grassMesh.frustumCulled = false;
    this.grassMesh.position.y = tileConfig.baseY;
    this.grassMesh.renderOrder = -3;
    this.group.add(this.grassMesh);

    this.flowerMaterial = new THREE.ShaderMaterial({
      vertexShader: GRASS_VERTEX,
      fragmentShader: GRASS_FRAGMENT,
      fog: true,
      defines: { USE_FLOWER_VARIANTS: '', PLANE_VERTS: String(FLOWER_OUTLINE.length) },
      uniforms: {
        ...fogUniforms(),
        ...wind.uniforms,
        ...bakedUniforms,
        ...officeUniforms,
        uTileOrigin: { value: new THREE.Vector2(0, 0) },
        uBillboardHeight: { value: tileConfig.billboardHeight * FLOWER.scale },
        uGrassTexture: { value: flowerTextures[0] ?? grassTexture },
        uGrassTexture1: { value: flowerTextures[1] ?? flowerTextures[0] ?? grassTexture },
        uGrassTexture2: { value: flowerTextures[2] ?? flowerTextures[0] ?? grassTexture },
        uTipColor: { value: new THREE.Color(FLOWER.tipColor) },
        uBaseColor: { value: new THREE.Color(FLOWER.baseColor) },
        uFadeDist: { value: this.streamerConfig.lodHighDist },
      },
      side: THREE.FrontSide,
      depthWrite: true,
    });
    this.flowerMesh = new THREE.Mesh(this.flowerGeometry, this.flowerMaterial);
    this.flowerMesh.frustumCulled = false;
    this.flowerMesh.position.y = tileConfig.baseY;
    this.flowerMesh.renderOrder = -3;
    this.group.add(this.flowerMesh);

    // --- Terrain ---------------------------------------------------------------------
    const terrainSize = (2 * gridRadius + 1) * tileConfig.tileSize + LAYOUT.terrainOverlap * 2;
    const segPerUnit = tileConfig.terrainSegments / tileConfig.tileSize;
    const terrainSegs = Math.round(terrainSize * segPerUnit);
    this.terrainGeometry = new THREE.PlaneGeometry(terrainSize, terrainSize, terrainSegs, terrainSegs);
    this.terrainGeometry.rotateX(-Math.PI / 2);
    this.terrainMaterial = new THREE.ShaderMaterial({
      vertexShader: TERRAIN_VERTEX,
      fragmentShader: TERRAIN_FRAGMENT,
      uniforms: {
        ...fogUniforms(),
        ...bakedUniforms,
        uTileOrigin: { value: new THREE.Vector2() },
        uGroundColor: { value: new THREE.Color(tileConfig.groundColor) },
        uGrassTexColor: { value: new THREE.Color(tileConfig.grassTexColor) },
        uTipColor: { value: new THREE.Color(tileConfig.tipColor) },
        uNight: { value: 0 },
      },
      fog: true,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
    this.terrainMesh = new THREE.Mesh(this.terrainGeometry, this.terrainMaterial);
    this.terrainMesh.position.y = tileConfig.baseY;
    this.terrainMesh.frustumCulled = false;
    this.terrainMesh.renderOrder = -2;
    this.group.add(this.terrainMesh);

    // --- Water -----------------------------------------------------------------------
    const waterSize = (2 * gridRadius + 1) * tileConfig.tileSize + LAYOUT.waterMargin;
    this.waterGeometry = new THREE.PlaneGeometry(waterSize, waterSize, LAYOUT.waterGridSegments, LAYOUT.waterGridSegments);
    this.waterGeometry.rotateX(-Math.PI / 2);
    this.waterMaterial = createWaterMaterial(waterReflection, bakedUniforms, waterNormals[0], waterNormals[1]);
    this.waterMesh = new THREE.Mesh(this.waterGeometry, this.waterMaterial);
    this.waterMesh.position.y = tileConfig.baseY + WATER.WATER_LEVEL * heightMap.heightScale;
    this.waterMesh.frustumCulled = false;
    this.group.add(this.waterMesh);

    this.registerNightPalettes();
  }

  registerNightPalettes() {
    const g = this.grassMaterial.uniforms;
    const f = this.flowerMaterial.uniforms;
    const t = this.terrainMaterial.uniforms;
    const w = this.waterMaterial.uniforms;
    this.pinNight(g.uTipColor.value, NIGHT_GRASS.tipColor);
    this.pinNight(g.uBaseColor.value, NIGHT_GRASS.baseColor);
    this.pinNight(f.uTipColor.value, NIGHT_GRASS.flowerTipColor);
    this.pinNight(f.uBaseColor.value, NIGHT_GRASS.flowerBaseColor);
    this.pinNight(t.uGroundColor.value, NIGHT_GRASS.groundColor);
    this.pinNight(t.uGrassTexColor.value, NIGHT_GRASS.grassTexColor);
    this.pinNight(t.uTipColor.value, NIGHT_GRASS.tipColor);
    this.pinNight(w.uDeepColor.value, NIGHT_WATER.DEEP_COLOR);
    this.pinNight(w.uShallowColor.value, NIGHT_WATER.SHALLOW_COLOR);
    this.pinNight(w.uSkyColor.value, NIGHT_WATER.SKY_REFLECT_COLOR);
  }

  pinNight(color, night) {
    this._nightMixed.push({ u: color, day: color.clone(), night: new THREE.Color(night) });
  }

  /** 0 = day (hero default), 1 = night. */
  setNightMix(v) {
    for (const m of this._nightMixed) m.u.lerpColors(m.day, m.night, v);
    this.waterMaterial.uniforms.uNightGlint.value = v;
    this.terrainMaterial.uniforms.uNight.value = v;
  }

  /** Where the moon is and how brightly it glitters on the lake. */
  setMoon(dir, glint) {
    this.waterMaterial.uniforms.uMoonDir.value.copy(dir);
    this.waterMaterial.uniforms.uMoonGlint.value = glint;
  }

  getTileFromPool() {
    for (const t of this.tiles) if (!t.active) return t;
    return null;
  }

  dispatchToWorker(tile, lod) {
    tile.pendingWorker = true;
    const id = this.workerIdCounter++;
    this.pendingTiles.set(id, tile);
    this.worker.postMessage({
      id,
      worldX: tile.worldX,
      worldZ: tile.worldZ,
      lod,
      tileSize: this.tileConfig.tileSize,
      grassDensity: this.tileConfig.grassDensity,
      flowerDensity: this.tileConfig.flowerDensity,
      grassOverlap: LAYOUT.grassOverlap,
      flowerTextureCount: this.flowerTextureCount,
      lodMedDensity: this.streamerConfig.lodMedDensity,
    });
  }

  /** Per frame. NOTE argument order: (camera, time) — matches the site's Yte.update. */
  update(camera, time) {
    if (time !== undefined) this.waterMaterial.uniforms.uTime.value = time;
    const { tileSize } = this.tileConfig;
    const { gridRadius } = this.streamerConfig;
    const camX = camera.position.x;
    const camZ = camera.position.z;
    const tileX = Math.floor(camX / tileSize);
    const tileZ = Math.floor(camZ / tileSize);

    // Terrain + water planes follow the camera; shaders sample by world XZ for stability.
    this.terrainMesh.position.x = camX;
    this.terrainMesh.position.z = camZ;
    this.terrainMaterial.uniforms.uTileOrigin.value.set(camX, camZ);
    this.waterMesh.position.x = camX;
    this.waterMesh.position.z = camZ;
    this.waterMaterial.uniforms.uTileOrigin.value.set(camX, camZ);

    camera.updateMatrixWorld();
    this.projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreenMatrix);

    if (tileX !== this.lastTileX || tileZ !== this.lastTileZ) {
      this.lastTileX = tileX;
      this.lastTileZ = tileZ;
      this._neededKeys.clear();
      for (let dx = -gridRadius; dx <= gridRadius; dx++) {
        for (let dz = -gridRadius; dz <= gridRadius; dz++) {
          this._neededKeys.add(`${(tileX + dx + 0.5) * tileSize}_${(tileZ + dz + 0.5) * tileSize}`);
        }
      }
      for (const [key, tile] of this.activeTiles) {
        if (!this._neededKeys.has(key)) {
          tile.recycle();
          this.activeTiles.delete(key);
          this.mergedDirty = true;
        }
      }
      const half = tileSize / 2;
      for (let dx = -gridRadius; dx <= gridRadius; dx++) {
        for (let dz = -gridRadius; dz <= gridRadius; dz++) {
          const wx = (tileX + dx + 0.5) * tileSize;
          const wz = (tileZ + dz + 0.5) * tileSize;
          const key = `${wx}_${wz}`;
          if (this.activeTiles.has(key)) continue;
          const tile = this.getTileFromPool();
          if (!tile) continue;
          const rx = wx - this.lodReferenceX;
          const rz = wz - this.lodReferenceZ;
          const dist = Math.sqrt(rx * rx + rz * rz);
          const lod = this.getLod(dist);
          tile.activate(wx, wz, lod);
          tile.flowersEligible = dist <= this.flowerPackDist;
          this.activeTiles.set(key, tile);
          this.tileSphere.center.set(wx, this.tileConfig.baseY + 20, wz);
          this.tileSphere.radius = half * 2.5;
          if (this.frustum.intersectsSphere(this.tileSphere)) this.dispatchToWorker(tile, lod);
        }
      }
    }
    this.updateLod(camera);
    if (this.mergedDirty) this.rebuildMergedBuffers();
  }

  getLod(dist) {
    const { lodHighDist, lodMedDist } = this.streamerConfig;
    return dist < lodHighDist ? 0 : dist < lodMedDist ? 1 : 2;
  }

  updateLod() {
    const half = this.tileConfig.tileSize / 2;
    if (this.lodReferenceDirty) {
      let stillPending = false;
      for (const tile of this.activeTiles.values()) {
        const rx = tile.worldX - this.lodReferenceX;
        const rz = tile.worldZ - this.lodReferenceZ;
        const dist = Math.sqrt(rx * rx + rz * rz);
        const eligible = dist <= this.flowerPackDist;
        if (eligible !== tile.flowersEligible) {
          tile.flowersEligible = eligible;
          this.mergedDirty = true;
        }
        if (tile.pendingWorker) {
          stillPending = true;
          continue;
        }
        const lod = this.getLod(dist);
        if (lod === tile.lodLevel) continue;
        const demote = lod > tile.lodLevel;
        if (demote && !this.allowDemotion) continue;
        tile.lodLevel = lod;
        tile.needsWorkerData = true;
        if (demote && lod <= 1) tile.forceDispatch = true;
        if (lod > 1) {
          tile.grassCount = 0;
          tile.flowerCount = 0;
          tile.grassData = null;
          tile.flowerData = null;
          this.mergedDirty = true;
        }
      }
      this.lodReferenceDirty = stillPending;
    }
    for (const tile of this.activeTiles.values()) {
      if (!tile.needsWorkerData || tile.pendingWorker) continue;
      this.tileSphere.center.set(tile.worldX, this.tileConfig.baseY + 20, tile.worldZ);
      this.tileSphere.radius = half * 2.5;
      if (tile.forceDispatch || this.frustum.intersectsSphere(this.tileSphere)) {
        tile.forceDispatch = false;
        this.dispatchToWorker(tile, tile.lodLevel);
      }
    }
  }

  setLodReference(x, z) {
    if (x === this.lodReferenceX && z === this.lodReferenceZ) return;
    this.lodReferenceX = x;
    this.lodReferenceZ = z;
    this.lodReferenceDirty = true;
  }

  setAllowDemotion(allow) {
    if (this.allowDemotion === allow) return;
    this.allowDemotion = allow;
    if (allow) this.lodReferenceDirty = true;
  }

  /** Packs all active tiles (nearest first) into the shared instanced buffers. */
  rebuildMergedBuffers() {
    const grassArr = this.grassAttr.array;
    const flowerArr = this.flowerAttr.array;
    let grassN = 0;
    let flowerN = 0;
    this._packOrder.length = 0;
    for (const t of this.activeTiles.values()) this._packOrder.push(t);
    const rx = this.lodReferenceX;
    const rz = this.lodReferenceZ;
    this._packOrder.sort((a, b) =>
      (a.worldX - rx) ** 2 + (a.worldZ - rz) ** 2 - ((b.worldX - rx) ** 2 + (b.worldZ - rz) ** 2));
    for (const t of this._packOrder) {
      // windScale (slot 2): 1 for high-LOD tiles (animated, two planes), 0 for medium LOD.
      const windScale = t.lodLevel === 0 ? 1 : 0;
      if (t.grassCount > 0 && t.grassData) {
        const off = grassN * DATA_STRIDE;
        grassArr.set(t.grassData.subarray(0, t.grassCount * DATA_STRIDE), off);
        for (let i = 0; i < t.grassCount; i++) grassArr[off + i * DATA_STRIDE + 2] = windScale;
        grassN += t.grassCount;
      }
      if (t.flowersEligible && t.flowerCount > 0 && t.flowerData) {
        const off = flowerN * DATA_STRIDE;
        flowerArr.set(t.flowerData.subarray(0, t.flowerCount * DATA_STRIDE), off);
        for (let i = 0; i < t.flowerCount; i++) flowerArr[off + i * DATA_STRIDE + 2] = windScale;
        flowerN += t.flowerCount;
      }
    }
    this.grassGeometry.instanceCount = grassN;
    if (grassN > 0) {
      this.grassAttr.addUpdateRange(0, grassN * DATA_STRIDE);
      this.grassAttr.needsUpdate = true;
    }
    this.flowerGeometry.instanceCount = flowerN;
    if (flowerN > 0) {
      this.flowerAttr.addUpdateRange(0, flowerN * DATA_STRIDE);
      this.flowerAttr.needsUpdate = true;
    }
    this.mergedDirty = false;
  }

  getGrassMeshes() {
    return [this.grassMesh, this.flowerMesh];
  }

  getWaterMesh() {
    return this.waterMesh;
  }

  bake(renderer) {
    this.heightBaker.bake(renderer);
  }

  dispose() {
    this.worker.terminate();
    this.pendingTiles.clear();
    this.tiles.length = 0;
    this.activeTiles.clear();
    this.heightBaker.dispose();
    this.terrainGeometry.dispose();
    this.terrainMaterial.dispose();
    this.waterGeometry.dispose();
    this.waterMaterial.dispose();
    this.grassMesh.geometry.dispose();
    this.grassMaterial.dispose();
    this.flowerMesh.geometry.dispose();
    this.flowerMaterial.dispose();
    this.group.removeFromParent();
  }
}
