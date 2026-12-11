// Cel-shaded material for the story characters: two flat tones with a soft terminator,
// a lilac rim light from the sky, scene fog, and a noise dissolve (uPresence) with a
// glowing edge so a figure can materialise out of light. createOutlineMaterial() is the
// matching ink line: back faces pushed out along the normals (inverted hull).
import * as THREE from 'three';

/** Value noise (also used by the spirit material for its dissolve). */
export const NOISE = /* glsl */ `
float hash3(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}
float vnoise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y),
    f.z);
}`;

const vertexShader = /* glsl */ `
uniform float uOutline; // 0 for the body pass; outline width in object units otherwise
attribute vec3 aColor;
varying vec3 vColor;
varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec3 vWorldPos;
#include <fog_pars_vertex>

void main() {
  vColor = aColor;
  vec4 worldPos = modelMatrix * vec4(position + normal * uOutline, 1.0);
  vWorldPos = worldPos.xyz;
  vec4 mvPosition = viewMatrix * worldPos;
  vViewPos = mvPosition.xyz;
  vNormalV = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const fragmentShader = /* glsl */ `
uniform vec3 uLightDir;   // world space, pointing towards the light
uniform vec3 uShade;      // multiply tint of the shadow tone
uniform vec3 uRim;        // sky rim-light colour
uniform float uPresence;  // 0 = gone … 1 = solid
uniform float uGlow;      // 0 … 1 "made of light" while materialising
uniform vec3 uGlowColor;
uniform float uGroundY;   // world y of the ground under the figure
uniform float uHeight;    // figure height in world units
uniform vec3 uGroundTint; // colour the grass bounces onto the lower body
uniform float uInk;       // 1 = outline pass (flat ink colour)
uniform vec3 uInkColor;
varying vec3 vColor;
varying vec3 vNormalV;
varying vec3 vViewPos;
varying vec3 vWorldPos;
#include <fog_pars_fragment>
${NOISE}

void main() {
  // Dissolve: patches appear as uPresence rises, each with a bright edge.
  float n = vnoise(vWorldPos * 1.6) * 0.65 + vnoise(vWorldPos * 5.0) * 0.35;
  float edge = uPresence * 1.2 - 0.1 - n;
  if (edge < 0.0) discard;

  vec3 N = normalize(vNormalV);
  if (!gl_FrontFacing) N = -N;
  vec3 L = normalize((viewMatrix * vec4(uLightDir, 0.0)).xyz);
  float ndl = dot(N, L);
  float lit = smoothstep(-0.06, 0.1, ndl);
  float hi = smoothstep(0.62, 0.8, ndl) * 0.1;
  vec3 col = mix(vColor * uShade, vColor, lit) + vColor * hi;

  vec3 V = normalize(-vViewPos);
  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.6);
  col += uRim * rim * 0.3;

  // Seat it in the meadow: the lower body picks up the purple of the grass.
  float gy = clamp((vWorldPos.y - uGroundY) / uHeight, 0.0, 1.0);
  col *= mix(uGroundTint, vec3(1.0), smoothstep(0.08, 0.5, gy));
  col = mix(col, uInkColor, uInk);

  float edgeGlow = (1.0 - smoothstep(0.0, 0.1, edge)) * step(uPresence, 0.995);
  col = mix(col, uGlowColor, clamp(uGlow + edgeGlow, 0.0, 1.0));

  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export function createFigureMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uLightDir: { value: new THREE.Vector3(-0.62, 0.62, 0.48).normalize() },
        uOutline: { value: 0 },
        uInk: { value: 0 },
        uInkColor: { value: new THREE.Color(0x2a1647) },
        uGroundY: { value: 0 },
        uHeight: { value: 4.5 },
        uGroundTint: { value: new THREE.Color(0.62, 0.48, 0.86) },
        uShade: { value: new THREE.Color(0.56, 0.47, 0.82) },
        uRim: { value: new THREE.Color(0xf0c8ff) },
        uPresence: { value: 1 },
        uGlow: { value: 0 },
        uGlowColor: { value: new THREE.Color(1.25, 1.0, 1.45) },
      },
    ]),
    vertexShader,
    fragmentShader,
    fog: true,
    side: THREE.DoubleSide,
  });
}

/** Ink outline for a figure: shares the body material's uniforms (presence, fog, …). */
export function createOutlineMaterial(body, width = 0.007) {
  const m = new THREE.ShaderMaterial({
    uniforms: { ...body.uniforms, uOutline: { value: width }, uInk: { value: 1 } },
    vertexShader,
    fragmentShader,
    fog: true,
    side: THREE.BackSide,
  });
  return m;
}
