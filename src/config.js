// Values recovered verbatim from the site's bundle (constants Ct, Kn, Us, Mr, Hc, jJ.high, Cd, _h, ea).

export const QUALITY = {
  maxPixelRatio: 2,
  composerMultisampling: 4,
  waterReflectionRes: 384,
  reflectionEveryNthFrame: 1,
  particleTextureSize: 280, // 280² = 78,400 particles
  fireflyCount: 150,
  leafCount: 500,
};

export const SCENE = {
  FLOOR_Y: -20.5,
  HEIGHT_SCALE: 35,
  CAMERA_POSITION: [5.44, -1.7, 35.66],
  CAMERA_FOV: 50,
  CAMERA_NEAR: 0.1,
  CAMERA_FAR: 3000,
  FOG_COLOR: 0xe2b2fc,
  FOG_DENSITY: 0.0015,
  DIRECTIONAL_COLOR: 0xd390f0,
  DIRECTIONAL_INTENSITY: 0.5,
  DIRECTIONAL_POSITION: [5, 15, 22],
  AMBIENT_COLOR: 0xffffff,
  AMBIENT_INTENSITY: 0.3,
  GRASS_GROUP_Z: -35.66 + 4,
  MOUSE_ROTATION_INTENSITY: 0.025,
  ROTATION_LERP_SPEED: 0.08,
  AUTO_ROTATE: { YAW_DEG: 0.8, ROLL_DEG: 0.4, YAW_PERIOD_SEC: 12, ROLL_PERIOD_SEC: 17 },
};

// ---- Particle figure (the brand mark) -------------------------------------
export const MARK = {
  // The site samples /models/e.glb (an extruded "ə"). We build our own glyph.
  letter: 'r',
  // three.js typeface font used to build the glyph mesh (see src/particles/glyph.js)
  font: '/fonts/mark.typeface.json',
  // Extrusion depth relative to glyph height. e.glb is 1.91 tall × 0.18 deep ≈ 0.095.
  depthRatio: 0.095,
  bevelRatio: 0.012,
  // xte("/models/e.glb", size, SHAPE_SCALE*2.2) → largest dimension = 11 world units
  fitSize: 5 * 2.2,
  // shapes[0] = {name:"Logo", scaleZ:1.5}
  scaleZ: 1.5,
};

/**
 * Particle figure colour presets. Pick one with ACTIVE_PALETTE.
 *  - lilac:    the original site's purple
 *  - goldPink: warm birthday gold + rose (default for Rithu)
 * Each preset also colours the energy burst sparks and the lake ripple.
 */
export const PALETTES = {
  lilac: {
    PARTICLE_COLORS: { PRIMARY: '#9047ff', SECONDARY: '#8844ee', TERTIARY: '#cc66ff', DEEP: '#6622cc', WHITE: '#E7F5F5' },
    CENTER_GLOW_COLOR: 0xd5b9ff,
    RIM_COLOR_COOL: 0x66d9ff,
    RIM_COLOR_WARM: 0xf280ff,
    SPEC_COLOR: 0xbf99ff,
    GLOW_COLOR: 0xa659ff,
    TINT_COLOR: 0xf2d9ff,
    ENERGY_COLOR: 0x400d59,
    BURST_COLOR: 11091455,
    BURST_GLOW: 13803005,
    RIPPLE_COLOR: 11158783,
  },
  goldPink: {
    // Kept mid-dark on purpose: the sprite lighting + additive glow brighten everything,
    // so bright pastels clip to white and the shape loses its form.
    // The particle shader outputs linear values directly, so colours show up darker and
    // more saturated than their hex: these soft-looking values read as gold and rose on screen.
    PARTICLE_COLORS: { PRIMARY: "#d1b06e", SECONDARY: "#cf96ad", TERTIARY: "#e0c48a", DEEP: "#b06f88", WHITE: "#fff6ea" },
    CENTER_GLOW_COLOR: 0x9a6a58,
    RIM_COLOR_COOL: 0xffcf8a,
    RIM_COLOR_WARM: 0xff6fa6,
    SPEC_COLOR: 0xffd7a0,
    GLOW_COLOR: 0xc87a3a,
    TINT_COLOR: 0xf0e2d6,
    ENERGY_COLOR: 0x4a1426,
    BURST_COLOR: 0xffb25e,
    BURST_GLOW: 0xffdcae,
    RIPPLE_COLOR: 0xff9cc0,
  },
};
export const ACTIVE_PALETTE = 'lilac';
const PAL = PALETTES[ACTIVE_PALETTE];

export const PARTICLES = {
  TEXTURE_SIZE: QUALITY.particleTextureSize,
  SHAPE_SCALE: 5,
  PULSE_AMPLITUDE: 0.3,
  PARTICLE_SIZE: 0.6,
  INITIAL_SPHERE_RADIUS: 4,
  DELTA_CAP: 1 / 120,
  CENTER_GLOW_SIZE: 7,
  CENTER_GLOW_OPACITY: 1,
  CENTER_GLOW_COLOR: PAL.CENTER_GLOW_COLOR,
  PARTICLE_COLORS: PAL.PARTICLE_COLORS,
  RIM_COLOR_COOL: PAL.RIM_COLOR_COOL,
  RIM_COLOR_WARM: PAL.RIM_COLOR_WARM,
  SPEC_COLOR: PAL.SPEC_COLOR,
  GLOW_COLOR: PAL.GLOW_COLOR,
  TINT_COLOR: PAL.TINT_COLOR,
  ENERGY_COLOR: PAL.ENERGY_COLOR,
  BURST_COLOR: PAL.BURST_COLOR,
  BURST_GLOW: PAL.BURST_GLOW,
  RIPPLE_COLOR: PAL.RIPPLE_COLOR,
  // world placement: translateY(4.5), translateZ(-7)
  POSITION: [0, 4.5, -7],
  LIGHT_DIR: [0.5, 0.8, 0.6],
  INTERIOR_FRACTION: 0.02, // yte(..., i = .02): 2% of points fill the interior in 8 layers
  INTERACTION_ACTIVE_DURATION: 3,
};

export const PHYSICS = {
  SPRING_STIFFNESS: 0.6,
  VISCOSITY: 0.15,
  VELOCITY_DAMPING: 0.93,
  FLOW_STRENGTH: 0.0025,
  FLOW_SCALE: 0.9,
  FLOW_SPEED: 0.5,
  REPULSION_STRENGTH: 0.005,
  REPULSION_RADIUS: 8e-4,
  SCATTER_DURATION: 0.35,
  RETURN_SHARPNESS: 4,
};

export const WATER = {
  WATER_LEVEL: 0.22,
  SHORE_SIZE: 1.5,
  DEEP_COLOR: 1706544,
  SHALLOW_COLOR: 7028640,
  SKY_REFLECT_COLOR: 12101864,
  NORMAL_MAP_0: '/water/Water_1_M_Normal.jpg',
  NORMAL_MAP_1: '/water/Water_2_M_Normal.jpg',
  REFLECTION_RESOLUTION: QUALITY.waterReflectionRes,
  SCALE: 0.1,
  FLOW_SPEED: 0.1,
  REFLECTIVITY: 0.4,
};

export const WIND = {
  DEFAULT_SPEED: 1,
  DEFAULT_STRENGTH: 1,
  BASE_DIRECTION_X: 0.7,
  BASE_DIRECTION_Y: 0.3,
  CYCLE: Math.PI * 200,
  DIRECTION_VARIATION_SPEED: 0.1,
  DIRECTION_VARIATION_AMOUNT: 0.3,
};

export const SKY = {
  skyColor: '#B8A8E8',
  cloudColor: '#d5a3e4',
  cloudShadow: '#e0d4f0',
  cloudDensity: 0.1,
  cloudSpeed: 2,
  cloudScale: 8,
  sphereRadius: 2500,
  sphereWidthSegments: 12,
  sphereHeightSegments: 8,
  CLOUD_RT_WIDTH: 1024,
  CLOUD_RT_HEIGHT: 512,
};

/**
 * Night (the last panes of the story): what the day values above blend towards as the
 * sky darkens. The grass and lake have their own night colours (world/grass/constants.js).
 */
export const NIGHT = {
  skyColor: '#0b0a24', // deep indigo, still on the lilac side
  cloudColor: '#3b3168',
  cloudShadow: '#1a1640',
  cloudDensity: 0.02, // fewer clouds, so the stars and the moon show
  fogColor: 0x110e2c,
  directionalColor: 0x7f8cff,
  directionalIntensity: 0.14,
  ambientIntensity: 0.07,
  vignette: 0.62, // darker corners (day = 0.5)
};

/** The moon in the night sky. Its phase comes from a date (BIRTH in intro/brand.js). */
export const MOON = {
  SIZE: 0.07, // radius on the sky, radians (the real one is 0.0045: this is a storybook moon)
  TILT: 0.5, // how far the lit edge leans towards the horizon, radians
  TINT: '#d9cfff', // the lilac its light leans to (our palette)
};

export const MOUNTAINS = {
  MODEL_PATH: '/models/mountain.glb',
  PARAMS: { visible: true, x: 0, y: -15, z: 0, rotX: 0, rotY: 0, rotZ: 0, scale: 0.095 },
};

export const ATMOSPHERE = {
  FIREFLY_COUNT: QUALITY.fireflyCount,
  LEAF_COUNT: QUALITY.leafCount,
  SPREAD: 200,
  HEIGHT_MIN: 0,
  HEIGHT_MAX: 10,
  FIREFLY_COLOR: '#c89dff',
  FIREFLY_CORE_COLOR: '#fff0ff',
  LEAF_COLOR: '#5a3a6e',
  LEAF_COLOR_2: '#8b5e9f',
};
