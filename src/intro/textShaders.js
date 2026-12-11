// WebGL text shaders recovered from the site's bundle.
//   WAVE_*   : title "noise reveal" (sie / rie) — radial ripple + chroma + edge glow
//   DECODE_* : paragraph scramble-decode (One / Fne)

export const WAVE_VERTEX = /* glsl */ `uniform float uProgress;
uniform float uTime;
uniform float uRippleStrength;
uniform float uRippleFreq;
uniform float uRippleSpeed;

varying vec2 vUv;
varying float vDistort;

#define PI 3.14159265359

void main() {
  vUv = uv;
  vec3 pos = position;

  float p = clamp(uProgress, 0.0, 1.0);
  float dist = length(uv - 0.5);

  float radius = p * 1.2;
  float ring = dist - radius;

  float bell = p * (1.0 - p) * 4.0;

  float ripple = sin(ring * uRippleFreq - uTime * uRippleSpeed) * exp(-ring * ring * 12.0);
  float d = -ripple * uRippleStrength * bell;

  pos.z += d;
  vDistort = d;

  vec2 dir = uv - 0.5;
  float push = ripple * bell * 0.03 * uRippleStrength;
  pos.x += dir.x * push;
  pos.y += dir.y * push;

  gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
}
`;

export const WAVE_FRAGMENT = /* glsl */ `uniform sampler2D uTexture;
uniform sampler2D uFlow;
uniform float uDissolve;
uniform float uFlowStrength;
uniform float uProgress;
uniform float uOpacity;
uniform float uParentOpacity;
uniform float uChromaStrength;
uniform float uEdgeGlow;
uniform vec3  uGlowColor;

varying vec2 vUv;
varying float vDistort;

void main() {
  float p = clamp(uProgress, 0.0, 1.0);
  float d = clamp(uDissolve, 0.0, 1.0);

  if (uProgress >= 1.0 && uDissolve <= 0.0) {
    vec4 tex = texture2D(uTexture, vUv);
    float alphaFast = tex.a * uOpacity * uParentOpacity;
    if (alphaFast < 1.0 / 255.0) discard;
    gl_FragColor = vec4(tex.rgb, alphaFast);
    return;
  }

  float warpBell = d * (1.0 - d) * 4.0;
  vec2 flow = (texture2D(uFlow, vUv * 1.3).rg - 0.5) * 2.0 * uFlowStrength * warpBell;
  vec2 uv = vUv + flow;

  float dist = length(uv - 0.5);
  float radius = p * 1.2;
  float reveal = smoothstep(radius, radius - 0.15, dist);

  float chroma = abs(vDistort) * uChromaStrength;
  vec2 dir = normalize(uv - 0.5 + 0.001);
  float r = texture2D(uTexture, uv + dir * chroma).r;
  float g = texture2D(uTexture, uv).g;
  float b = texture2D(uTexture, uv - dir * chroma).b;
  float a = texture2D(uTexture, uv).a;

  float n = texture2D(uFlow, vUv * 0.8).b;
  float dRemap = d * 1.24 - 0.12;
  float mask = smoothstep(n - 0.12, n + 0.12, dRemap);

  float ringDist = abs(dist - radius);
  float glow = exp(-ringDist * 20.0) * uEdgeGlow * p * (1.0 - p) * 4.0;

  float alpha = a * reveal * uOpacity * uParentOpacity * (1.0 - mask);
  if (alpha < 1.0 / 255.0) discard;
  gl_FragColor = vec4(vec3(r, g, b) + uGlowColor * glow, alpha);
}
`;

export const DECODE_VERTEX = /* glsl */ `varying vec2 vUv;

void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

export const DECODE_FRAGMENT = /* glsl */ `uniform sampler2D uFinalTex;
uniform sampler2D uAccentTex;
uniform sampler2D uIdMap1;
uniform sampler2D uIdMap2;
uniform sampler2D uScrambleAtlas;
uniform float uScrambleCount;
uniform float uProgress;
uniform float uTime;
uniform float uScrambleFps;
uniform float uScrambleEnd;
uniform float uAccentEnd;
uniform float uFadeFrames;
uniform float uWave;
uniform float uMaxEffIdx;
uniform float uMaxLineSpan;
uniform vec3 uColorAccent;
uniform float uOpacity;
uniform float uParentOpacity;

varying vec2 vUv;

float hashScramble(float i, float slot) {
  return fract(sin(i * 12.9898 + slot * 78.233) * 43758.5453);
}

void main() {
  if (uProgress >= 1.0) {
    vec4 fin = texture2D(uFinalTex, vUv);
    float alphaFast = fin.a * uOpacity * uParentOpacity;
    if (alphaFast < 0.001) discard;
    gl_FragColor = vec4(fin.rgb, alphaFast);
    return;
  }

  vec4 m1 = texture2D(uIdMap1, vUv);
  if (m1.a < 0.5) discard;

  float charIdx = floor(m1.r * 255.0 + 0.5);
  float effIdxInLine = m1.g * uMaxEffIdx;
  float lineSpan = m1.b * uMaxLineSpan;
  vec4 m2 = texture2D(uIdMap2, vUv);
  float localU = m2.r;
  float localV = m2.g;

  float charProg = (uProgress * lineSpan - effIdxInLine) / uWave;
  if (charProg <= 0.0) discard;

  float timeSlot = floor(uTime * uScrambleFps);
  vec4 outColor;

  if (charProg < uScrambleEnd) {
    float h = hashScramble(charIdx, timeSlot);
    float scrambleIdx = floor(h * uScrambleCount);
    vec2 scrUV = vec2((scrambleIdx + localU) / uScrambleCount, 1.0 - localV);
    vec4 g = texture2D(uScrambleAtlas, scrUV);
    outColor = vec4(uColorAccent, g.a);
  } else if (charProg < uAccentEnd) {
    outColor = texture2D(uAccentTex, vUv);
  } else {
    float fadeT = (charProg - uAccentEnd) / uFadeFrames;
    vec4 acc = texture2D(uAccentTex, vUv);
    vec4 fin = texture2D(uFinalTex, vUv);
    outColor = mix(acc, fin, clamp(fadeT, 0.0, 1.0));
  }

  float alpha = outColor.a * uOpacity * uParentOpacity;
  if (alpha < 0.001) discard;
  gl_FragColor = vec4(outColor.rgb, alpha);
}
`;
