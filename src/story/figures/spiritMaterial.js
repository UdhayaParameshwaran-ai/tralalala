// "Made of light" look for a figure: a solid, blown-out white silhouette, like a person
// over-exposed in a photo. Passes per part, drawn after the rest of the scene:
//   depth (renderOrder 20) — writes only depth, so just the front-most surface shows
//   body  (21)            — the white body: solid, with only a whisper of form left
//   halo  (22)            — optional inflated shells (the built-in figure only)
// The light that spreads around her is a real bloom pass (src/post/Glow.js): every part
// is also on GLOW_LAYER, which that pass renders and blurs.
// The noise dissolve (uPresence) and the materialising flash (uGlow) match the cel look.
import * as THREE from 'three';
import { NOISE } from './figureMaterial.js';

export const SPIRIT = {
  CORE: '#f4f1ff', // the body's inner shade (a breath of lilac in the white)
  EDGE: '#ffffff', // towards the outline
  FILL: 1, // how solid the body is (0 = clear glass, 1 = solid white)
  RIM: 1, // brightness of the outline
  SHADE: 0.03, // soft cloth-like light / shade drifting over the body (0 = flat)
  LINES: 0, // thin flowing lines of light inside (0 = none)
  LINE_DENSITY: 6.5,
  // Extra halo shells [width in metres, strength] on a real avatar. Empty: the bloom pass
  // (src/post/Glow.js) does the glowing. The built-in figure keeps one (HALO_WIDTH).
  HALOS: [],
  LIGHT: 0.07, // a soft key light giving her body form (0 = flat white)
  KEY_DIR: [-0.62, 0.62, 0.48],
  DETAIL: 0.22, // how much of her real texture's detail shows in the white (real avatars)
  HALO: 0.6,
  HALO_WIDTH: 0.03,
  SEAT: 0.2, // fraction of her height that fades into the grass
};

// Works on plain meshes and skinned ones (the skinning chunks are no-ops without a skeleton).
const vertexShader = /* glsl */ `
#include <common>
#include <skinning_pars_vertex>
uniform float uInflate;
varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec3 vWorldPos;
#ifdef USE_TEX
varying vec2 vUv;
#endif
#ifdef FLOW
// Hair that streams in the wind (the drawn figure): a wave runs out along it, growing
// towards the tips.
attribute float aFlow;  // 0 where the hair is held → 1 at the tips
attribute float aPhase; // so each lock keeps its own rhythm
uniform float uTime;
uniform vec2 uFlow;     // x = wave height at the tips, y = gust (0..1)
#endif
void main() {
  #ifdef USE_TEX
  vUv = uv;
  #endif
  #include <skinbase_vertex>
  #include <beginnormal_vertex>
  #include <skinnormal_vertex>
  vec3 transformed = vec3(position);
  #include <skinning_vertex>
  transformed += normalize(objectNormal) * uInflate;
  #ifdef FLOW
  {
    float f = aFlow * aFlow;
    float w = sin(aPhase + position.x * 13.0 - uTime * 3.0) * 0.6 + sin(aPhase * 1.7 + position.x * 6.0 - uTime * 1.6) * 0.4;
    transformed.y += (w * (0.55 + 0.45 * uFlow.y) + 0.9 * uFlow.y) * f * uFlow.x; // waves, and lifting in a gust
    transformed.x += (0.5 + 0.5 * w) * f * uFlow.x * 0.6 * uFlow.y;
  }
  #endif
  vec4 wp = modelMatrix * vec4(transformed, 1.0);
  vWorldPos = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vViewPos = mv.xyz;
  vNormalV = normalize(normalMatrix * objectNormal);
  gl_Position = projectionMatrix * mv;
}`;

const fragmentShader = /* glsl */ `
uniform float uPresence;
uniform float uGlow;
uniform float uTime;
uniform float uGroundY;
uniform float uHeight;
uniform vec3 uCore;
uniform vec3 uEdge;
uniform float uFill;
uniform float uRim;
uniform float uShade;
uniform float uLines;
uniform float uDensity;
uniform float uHalo;
uniform float uSeat;
uniform vec3 uKeyDir;    // world space, towards the soft key light
uniform float uLight;    // how much that light shapes her (0 = flat)
varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec3 vWorldPos;
#ifdef USE_TEX
uniform sampler2D uMap;  // the model's own colour texture
uniform float uDetail;   // how strongly its detail (features, strands, folds) shows
varying vec2 vUv;
#endif
${NOISE}

void main() {
  float n = vnoise(vWorldPos * 1.6) * 0.65 + vnoise(vWorldPos * 5.0) * 0.35;
  float edge = uPresence * 1.2 - 0.1 - n;
  if (edge < 0.0) discard;
#ifdef DEPTH_ONLY
  gl_FragColor = vec4(0.0);
#else
  vec3 N = normalize(vNormalV);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(-vViewPos);
  float nv = clamp(abs(dot(N, V)), 0.0, 1.0);
  float gy = clamp((vWorldPos.y - uGroundY) / uHeight, 0.0, 1.0);
  float seat = smoothstep(0.0, uSeat, gy); // melts into the grass
  float flash = clamp(uGlow + (1.0 - smoothstep(0.0, 0.1, edge)) * step(uPresence, 0.995), 0.0, 1.0);

#ifdef HALO
  // Brightest against the body, fading out to the shell's edge.
  float h = smoothstep(0.0, 0.95, nv);
  gl_FragColor = vec4(uEdge, h * h * uHalo * seat * min(1.0, uPresence * 1.5));
#else
  float rim = pow(1.0 - nv, 1.8);
  vec3 q = vec3(vWorldPos.x, vWorldPos.y - uGroundY, vWorldPos.z) / uHeight;
  // Soft light and shade drifting over her, like light through thin cloth.
  float s = vnoise(q * vec3(3.0, 2.2, 3.0) + vec3(0.0, -uTime * 0.05, uTime * 0.02));
  vec3 col = mix(uCore, uEdge, clamp(rim * 1.6 + nv * 0.25, 0.0, 1.0)) * (1.0 - uShade + uShade * 2.0 * s);
  // A soft key light so the body has form, not a flat cut-out.
  vec3 Lv = normalize((viewMatrix * vec4(uKeyDir, 0.0)).xyz);
  col *= 1.0 - uLight + uLight * smoothstep(-0.5, 0.9, dot(N, Lv));
#ifdef USE_TEX
  // Like an over-exposed photo: her real texture's fine detail (face, strands of hair,
  // folds of cloth) stays as faint grey in the white. High-pass = texel − blurred texel.
  float lum = dot(texture2D(uMap, vUv).rgb, vec3(0.2126, 0.7152, 0.0722));
  float blur = dot(texture2D(uMap, vUv, 3.5).rgb, vec3(0.2126, 0.7152, 0.0722));
  float detail = clamp((lum - blur) * 3.0, -0.6, 0.4);
  float base = mix(1.0 - 0.22 * uDetail, 1.0, smoothstep(0.0, 0.45, sqrt(blur))); // darker parts (hair) a touch greyer
  col *= (base + detail * uDetail) * (1.0 - rim) + rim;
#endif
  float a = uFill + (1.0 - uFill) * uRim * rim;
  if (uLines > 0.0) {
    float k = (vnoise(q * vec3(4.0, 2.6, 4.0) + vec3(0.0, -uTime * 0.07, uTime * 0.025)) * 0.75 + vnoise(q * 9.0 + vec3(uTime * 0.04)) * 0.25) * uDensity;
    float d = abs(fract(k) - 0.5) / max(fwidth(k), 1e-4);
    float line = 1.0 - smoothstep(0.5, 1.6, d);
    col = mix(col, uEdge, line * uLines);
    a = max(a, line * uLines);
  }
  a = clamp(a * seat + flash, 0.0, 1.0);
  gl_FragColor = vec4(mix(col, vec3(1.0), flash), a);
#endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
#endif
}`;

/**
 * The materials for a spirit figure, sharing one set of uniforms.
 * @param {object} [shared] uniform objects to reuse (e.g. the figure's own uPresence)
 */
export function createSpiritMaterials(shared = {}) {
  const c = SPIRIT;
  const uniforms = {
    uPresence: { value: 1 },
    uGlow: { value: 0 },
    uTime: { value: 0 },
    uGroundY: { value: 0 },
    uHeight: { value: 4.5 },
    ...shared,
    uCore: { value: new THREE.Color(c.CORE) },
    uEdge: { value: new THREE.Color(c.EDGE) },
    uFill: { value: c.FILL },
    uRim: { value: c.RIM },
    uShade: { value: c.SHADE },
    uLines: { value: c.LINES },
    uDensity: { value: c.LINE_DENSITY },
    uHalo: { value: c.HALO },
    uSeat: { value: c.SEAT },
    uKeyDir: { value: new THREE.Vector3(...c.KEY_DIR).normalize() },
    uLight: { value: c.LIGHT },
    uDetail: { value: c.DETAIL },
  };
  const make = (inflate, opts, defines = {}, extra = {}) =>
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uInflate: { value: inflate }, ...extra },
      defines,
      vertexShader,
      fragmentShader,
      transparent: true, // drawn after the opaque scene (meadow, the man)
      depthWrite: false,
      ...opts,
    });
  return {
    uniforms,
    make,
    // pushed back a hair so the body pass never z-fights with it
    depth: make(0, { colorWrite: false, depthWrite: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }, { DEPTH_ONLY: '' }),
    body: make(0, { side: THREE.DoubleSide, depthFunc: THREE.LessEqualDepth }),
    halo: make(c.HALO_WIDTH, { side: THREE.BackSide, blending: THREE.AdditiveBlending }, { HALO: '' }),
  };
}

/** The body material using a model's own colour texture for detail. */
export function spiritBodyWithTexture(spirit, map) {
  return spirit.make(0, { side: THREE.DoubleSide, depthFunc: THREE.LessEqualDepth }, { USE_TEX: '' }, { uMap: { value: map } });
}

/** A halo layer for the same figure: its own push-out (in the mesh's units) and strength. */
export function spiritHalo(spirit, width, strength = SPIRIT.HALO) {
  return spirit.make(width, { side: THREE.BackSide, blending: THREE.AdditiveBlending }, { HALO: '' }, { uHalo: { value: strength } });
}
