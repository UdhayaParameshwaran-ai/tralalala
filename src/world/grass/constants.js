// Grass field / terrain / water constants — values copied 1:1 from the site bundle
// (minified names in brackets so they can be traced back).

export const FLOOR_Y = -20.5; // [fk]
export const HEIGHT_SCALE = 35; // [Ct.HEIGHT_SCALE]

// grassGroup.position.z in the site's scene (Sie.generateGrassField) [dk]
export const GRASS_GROUP_Z = -35.66 + 4;

// "high" quality preset [jJ.high]
export const QUALITY = {
  grassDensity: 1.5,
  grassGridRadius: 3.5,
  grassLodMedDensity: 0.3,
  grassBakeResolution: 1024,
};

// Tile config [ww]
export const TILE_DEFAULTS = {
  tileSize: 70,
  terrainSegments: 12,
  baseY: FLOOR_Y,
  grassDensity: QUALITY.grassDensity,
  billboardWidth: 1.8,
  billboardHeight: 1.6,
  tipColor: '#9134B7',
  baseColor: '#3B1A60',
  groundColor: '#6F368D',
  grassTexColor: '#3B1A60',
  flowerDensity: 0.12,
};

// Height bake config [Nte]
export const BAKE_DEFAULTS = {
  resolution: QUALITY.grassBakeResolution,
  blurRadius: 15,
  heightmapWeight: 0.1,
  fbmLargeWeight: 0.59,
  fbmLargeFreq: 0.008,
  fbmSmallWeight: 0.15,
  fbmSmallFreq: 0.026,
};

// Streamer config [kte]
export const STREAMER_DEFAULTS = {
  gridRadius: QUALITY.grassGridRadius,
  lodHighDist: 120,
  lodMedDist: 250,
  lodMedDensity: QUALITY.grassLodMedDensity,
};

// Extra distance beyond lodHighDist where flowers are still packed [Ute]
export const FLOWER_PACK_EXTRA = 100;

// Layout overlaps [Uc]
export const LAYOUT = {
  grassOverlap: 8,
  terrainOverlap: 14,
  waterGridSegments: 32,
  waterMargin: 40,
};

// Floats per grass/flower instance in aData: (x, z, windScale, texIndex) [Kr]
export const DATA_STRIDE = 4;

// Billboard outlines (u, v) [bP] grass, [TP] flower
export const GRASS_OUTLINE = [[0, 0], [1, 0], [1, 0.88], [0, 0.88]];
export const FLOWER_OUTLINE = [[0, 0], [1, 0], [1, 1], [0, 1]];

// Flower variant config [Rd]
export const FLOWER = {
  tipColor: TILE_DEFAULTS.tipColor,
  baseColor: TILE_DEFAULTS.baseColor,
  scale: 1,
};

// Water [Mr]
export const WATER = {
  WATER_LEVEL: 0.22,
  SHORE_SIZE: 1.5,
  DEEP_COLOR: 1706544, // #1a0a30
  SHALLOW_COLOR: 7028640, // #6b3ea0
  SKY_REFLECT_COLOR: 12101864, // #b8a8e8
  NORMAL_MAP_0: '/water/Water_1_M_Normal.jpg',
  NORMAL_MAP_1: '/water/Water_2_M_Normal.jpg',
  REFLECTION_RESOLUTION: 384,
  SCALE: 0.1,
  FLOW_SPEED: 0.1,
  REFLECTIVITY: 0.4,
};

// Night palettes [Nc] grass/terrain, [Rx] water — only used by setNightMix()
export const NIGHT_GRASS = {
  tipColor: '#5a3878',
  baseColor: '#160e35',
  groundColor: '#22183d',
  grassTexColor: '#160e35',
  flowerTipColor: '#5a3878',
  flowerBaseColor: '#160e35',
};
export const NIGHT_WATER = {
  DEEP_COLOR: 2626930,
  SHALLOW_COLOR: 4465296,
  SKY_REFLECT_COLOR: 3810677,
};

// Office-building footprint [Ts]. The building itself isn't part of this port, but the
// site's terrain is raised into a flat pad here and grass is cut out of the footprint.
// It sits behind the hero camera (around x≈100, z≈92 in grass-local space). Kept for
// fidelity; pass `officePad: false` in the GrassField config to flatten it away.
const _scale = 3; // [Ff]
const _padRaise = 15; // [pk]
const _pos = [100, FLOOR_Y + _padRaise, 70]; // [m0]
const _min = [-16.13, -0.15, -18.68]; // [I_]
const _max = [16.15, 10.15, 12.55]; // [qm]
const _halfX = ((_max[0] - _min[0]) / 2) * _scale;
const _halfZ = ((_max[2] - _min[2]) / 2) * _scale;
const _cx = _pos[0] + ((_max[0] + _min[0]) / 2) * _scale;
const _cz = _pos[2] + ((_max[2] + _min[2]) / 2) * _scale;
export const OFFICE = {
  FOOTPRINT_CENTER_GRASS: [_cx, _cz - GRASS_GROUP_Z],
  FOOTPRINT_HALF: [_halfX, _halfZ],
  PAD_HEIGHT: _padRaise - 0.4,
  PAD_HALF: [_halfX + 4, _halfZ + 4],
  PAD_FEATHER: 22,
};
