// Shaders recovered verbatim from the site bundle.
export const cloudBakeFragment = `uniform float uCloudScale;
varying vec2 vUv;

const float PI  = 3.14159265359;
const float TAU = 6.28318530718;

float hash3(vec3 p) {
  ivec3 ip = ivec3(floor(p)) & 255;
  int n = ip.x + ip.y * 157 + ip.z * 113;
  n = (n << 13) ^ n;
  n = n * (n * n * 15731 + 789221) + 1376312589;
  return float(n & 0x7fffffff) / float(0x7fffffff);
}

float noise3D(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);

  float n000 = hash3(i);
  float n100 = hash3(i + vec3(1.0, 0.0, 0.0));
  float n010 = hash3(i + vec3(0.0, 1.0, 0.0));
  float n110 = hash3(i + vec3(1.0, 1.0, 0.0));
  float n001 = hash3(i + vec3(0.0, 0.0, 1.0));
  float n101 = hash3(i + vec3(1.0, 0.0, 1.0));
  float n011 = hash3(i + vec3(0.0, 1.0, 1.0));
  float n111 = hash3(i + vec3(1.0, 1.0, 1.0));

  float nx00 = mix(n000, n100, f.x);
  float nx10 = mix(n010, n110, f.x);
  float nx01 = mix(n001, n101, f.x);
  float nx11 = mix(n011, n111, f.x);

  float nxy0 = mix(nx00, nx10, f.y);
  float nxy1 = mix(nx01, nx11, f.y);

  return mix(nxy0, nxy1, f.z);
}

float fbm3D(vec3 p) {
  float value = 0.5 * noise3D(p);
  p = p * 2.0 + vec3(1.7, 9.2, 3.1);
  value += 0.25 * noise3D(p);
  p = p * 2.0 + vec3(5.3, 2.8, 7.4);
  value += 0.125 * noise3D(p);
  p = p * 2.0 + vec3(3.1, 6.5, 4.9);
  value += 0.0625 * noise3D(p);
  return value / 0.9375;
}

void main() {
  
  
  float theta = (vUv.x - 0.5) * TAU;
  float phi   = (vUv.y - 0.5) * PI;
  float cp    = cos(phi);
  vec3 dir = vec3(cp * cos(theta), sin(phi), cp * sin(theta));

  float n = fbm3D(dir * uCloudScale);
  gl_FragColor = vec4(n, 0.0, 0.0, 1.0);
}`;

export const skyVertex = `varying vec3 vWorldPosition;

#include <fog_pars_vertex>

void main() {
  
  vWorldPosition = position;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;

  #include <fog_vertex>
}`;

export const skyFragment = `uniform float uTime;
uniform vec3 uSkyColor;

uniform vec3 uCloudColor;
uniform vec3 uCloudShadow;
uniform float uCloudDensity;
uniform float uCloudSpeed;
uniform sampler2D tCloud;

uniform float uNight;
uniform vec3 uMoonDir;    // towards the moon
uniform float uMoonPhase; // radians: 0 new, PI full, 2PI new again
uniform float uMoon;      // 0..1 how much of it has appeared
uniform float uMoonSize;  // radius on the sky, radians
uniform float uMoonTilt;  // how far the lit edge leans towards the horizon

varying vec3 vWorldPosition;

const float PI  = 3.14159265359;
const float TAU = 6.28318530718;

float hash21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float moonNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}

// One star per grid cell (only in some cells), twinkling.
float starLayer(vec2 uv, vec2 grid, float rarity, float size, float bright) {
  vec2 st = uv * grid;
  vec2 cell = floor(st);
  float h = hash21(cell);
  vec2 centre = vec2(0.3 + 0.4 * fract(h * 7.0), 0.3 + 0.4 * fract(h * 11.0));
  float star = smoothstep(size, 0.0, distance(fract(st), centre)) * step(rarity, h);
  float twinkle = 0.55 + 0.45 * sin(uTime * (2.0 + h * 5.0) + h * 100.0);
  return star * twinkle * bright * (0.5 + 0.5 * fract(h * 31.0));
}

void main() {
  vec3 direction = normalize(vWorldPosition);

  
  vec3 skyBase = uSkyColor;

  
  float horizonGlow = 1.0 - smoothstep(0.0, 0.5, abs(direction.y));
  skyBase = mix(skyBase, skyBase * 1.12, horizonGlow * 0.25);

  
  
  
  vec3 violetHalo = vec3(0.45, 0.22, 0.72);
  float haloBand = horizonGlow * 0.10 + smoothstep(0.7, 0.0, abs(direction.y)) * 0.03;
  skyBase += violetHalo * haloBand * uNight;

  
  
  
  
  vec2 skyUV = vec2(
    atan(direction.z, direction.x) / TAU + 0.5,
    asin(clamp(direction.y, -1.0, 1.0)) / PI + 0.5
  );
  vec2 uv = skyUV;

  
  
  uv.x -= uTime * uCloudSpeed * 0.0025;

  float cloudNoise = texture2D(tCloud, uv).r;

  
  float heightMask = smoothstep(0.0, 0.4, direction.y) * smoothstep(0.95, 0.5, direction.y);

  
  float threshold = 0.55 - uCloudDensity * 0.25;
  float cloudMask = smoothstep(threshold, threshold + 0.15, cloudNoise) * heightMask;

  
  
  
  float moonCover = 0.0; // where the moon is: the clouds thin out there so its shape stays clear
  if (uNight > 0.0) {
    float skyMask = smoothstep(0.02, 0.25, direction.y);
    float cloudOcclude = 1.0 - cloudMask;

    // Stars: a sparse layer of bright ones and a dense layer of faint ones.
    float stars = starLayer(skyUV, vec2(160.0, 80.0), 0.955, 0.05, 0.9)
                + starLayer(skyUV + 0.37, vec2(420.0, 210.0), 0.9, 0.08, 0.6);
    vec3 starColor = vec3(0.95, 0.92, 1.0);
    skyBase = mix(skyBase, starColor, clamp(stars, 0.0, 1.0) * skyMask * cloudOcclude * uNight);

    // The moon, lit like the real one: a sphere seen from Earth with the sun at the phase
    // angle (0 = new moon, PI = full; below PI the right side is lit = waxing).
    vec3 md = normalize(uMoonDir);
    vec3 mx = normalize(cross(md, vec3(0.0, 1.0, 0.0)));
    vec3 my = cross(mx, md);
    float facing = dot(direction, md);
    vec2 q = vec2(dot(direction, mx), dot(direction, my)) / uMoonSize;
    float r = length(q);
    float lit = 0.5 - 0.5 * cos(uMoonPhase); // lit fraction of the disc
    float show = uMoon * uNight * step(0.0, facing);
    if (show > 0.0) {
      // soft light around it, stronger the fuller it is
      float halo = (exp(-r * 0.55) * 0.5 + exp(-r * 0.16) * 0.22) * (0.25 + 0.75 * lit);
      skyBase += vec3(0.56, 0.5, 0.95) * halo * show * (1.0 - cloudMask * 0.5);
      // (the disc itself is drawn by src/world/Moon.js: always round, with a real surface)
      moonCover = smoothstep(5.0, 1.2, r) * show; // clouds clear around it
    }
  }

  
  vec3 cloudFinal = mix(uCloudShadow, uCloudColor, cloudNoise * 0.5 + 0.5);

  
  vec3 finalColor = mix(skyBase, cloudFinal, cloudMask * 0.65 * (1.0 - moonCover * 0.85));

  gl_FragColor = vec4(finalColor, 1.0);
}`;

export const fireflyVertex = `uniform float uTime;
uniform float uWindSpeed;
uniform float uWindStrength;
uniform vec2 uWindDirection;
uniform float uPixelRatio;
uniform vec3 uCameraPosition;
uniform float uSpread;
uniform vec2 uOfficeCenter;
uniform vec2 uOfficeHalf;
uniform float uOfficeRoofY;

attribute vec3 aVelocity;
attribute float aSize;
attribute float aPhase;

varying float vAlpha;
varying float vGlow;
varying float vBlur;

void main() {
    
    vec3 pos = position;
    float half_spread = uSpread * 0.5;
    pos.x = uCameraPosition.x + mod(pos.x - uCameraPosition.x + half_spread, uSpread) - half_spread;
    pos.z = uCameraPosition.z + mod(pos.z - uCameraPosition.z + half_spread, uSpread) - half_spread;

    
    float edgeDistX = abs(pos.x - uCameraPosition.x) / half_spread;
    float edgeDistZ = abs(pos.z - uCameraPosition.z) / half_spread;
    float edgeFade = smoothstep(1.0, 0.6, max(edgeDistX, edgeDistZ));

    float t = uTime;
    float phase = aPhase * 6.2831853;

    
    float wanderX = sin(t * 0.4 * aVelocity.x + phase) * 2.5
                   + sin(t * 0.17 + phase * 1.3) * 1.5;
    float wanderZ = cos(t * 0.35 * aVelocity.z + phase * 0.7) * 2.5
                   + cos(t * 0.22 + phase * 1.7) * 1.5;
    float wanderY = sin(t * 0.6 * aVelocity.y + phase * 1.1) * 1.0
                   + sin(t * 0.25 + phase) * 0.8;

    pos.x += wanderX;
    pos.y += wanderY;
    pos.z += wanderZ;

    
    pos.x += sin(t * uWindSpeed * 0.3 + phase) * uWindStrength * 2.0 * uWindDirection.x;
    pos.z += sin(t * uWindSpeed * 0.3 + phase * 1.4) * uWindStrength * 2.0 * uWindDirection.y;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    float dist = length(mvPosition.xyz);

    
    float pulse = sin(t * (1.5 + aVelocity.x * 2.0) + phase) * 0.5 + 0.5;
    
    float flash = pow(pulse, 4.0);
    vGlow = mix(0.15, 1.0, flash);

    
    vBlur = smoothstep(25.0, 3.0, dist);

    
    vec2 od = abs(pos.xz - uOfficeCenter) - uOfficeHalf;
    float officeDist = length(max(od, 0.0)) + min(max(od.x, od.y), 0.0);
    float indoor = (1.0 - smoothstep(0.0, 3.0, officeDist))
                 * (1.0 - smoothstep(uOfficeRoofY - 2.0, uOfficeRoofY, pos.y));

    
    vAlpha = smoothstep(250.0, 30.0, dist) * smoothstep(0.0, 3.0, dist) * edgeFade;
    vAlpha *= 1.0 - indoor;

    gl_Position = projectionMatrix * mvPosition;

    
    float glowSize = 1.0 + flash * 1.5;
    gl_PointSize = aSize * uPixelRatio * glowSize * (180.0 / -mvPosition.z);
    gl_PointSize = clamp(gl_PointSize, 0.5, 24.0);
}`;

export const fireflyFragment = `uniform vec3 uColor;
uniform vec3 uCoreColor;

varying float vAlpha;
varying float vGlow;
varying float vBlur;

void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;

    
    if (d > 1.0) discard;

    
    float coreTight = mix(12.0, 2.0, vBlur);
    float haloTight = mix(3.0, 0.8, vBlur);

    float core = exp(-d * d * coreTight);
    float halo = exp(-d * d * haloTight);

    
    float edgeFade = 1.0 - smoothstep(0.6, 1.0, d);

    float shape = mix(halo * 0.3, core + halo * 0.4, vGlow) * edgeFade;
    
    float alpha = shape * vAlpha * vGlow * mix(1.0, 0.4, vBlur);

    if (alpha < 0.005) discard;

    vec3 color = mix(uColor, uCoreColor, core * vGlow);

    gl_FragColor = vec4(color, alpha);
}`;

export const leafVertex = `uniform float uTime;
uniform float uWindSpeed;
uniform float uWindStrength;
uniform vec2 uWindDirection;
uniform float uPixelRatio;
uniform vec3 uCameraPosition;
uniform float uSpread;
uniform vec2 uOfficeCenter;
uniform vec2 uOfficeHalf;
uniform float uOfficeRoofY;

attribute float aPhase;
attribute float aSize;
attribute vec3 aVelocity;

varying float vAlpha;
varying float vRotation;
varying float vLeafType;
varying float vBlur;

void main() {
    
    vec3 pos = position;
    float half_spread = uSpread * 0.5;
    pos.x = uCameraPosition.x + mod(pos.x - uCameraPosition.x + half_spread, uSpread) - half_spread;
    pos.z = uCameraPosition.z + mod(pos.z - uCameraPosition.z + half_spread, uSpread) - half_spread;

    
    float edgeDistX = abs(pos.x - uCameraPosition.x) / half_spread;
    float edgeDistZ = abs(pos.z - uCameraPosition.z) / half_spread;
    float edgeFade = smoothstep(1.0, 0.6, max(edgeDistX, edgeDistZ));

    float t = uTime * uWindSpeed;
    float phase = aPhase * 6.2831853;

    
    pos.x += sin(t * 0.2 + phase) * uWindStrength * uWindDirection.x * aVelocity.x * 8.0;
    pos.z += sin(t * 0.2 + phase * 1.4) * uWindStrength * uWindDirection.y * aVelocity.z * 8.0;

    
    float spiralSpeed = 0.4 + aVelocity.x * 0.3;
    pos.x += sin(t * spiralSpeed + phase) * 3.0;
    pos.z += cos(t * spiralSpeed * 0.8 + phase * 1.3) * 2.5;

    
    pos.y += sin(t * 0.3 + phase) * 2.0;
    pos.y -= mod(t * aVelocity.y * 0.3 + aPhase * 100.0, 40.0) - 20.0;

    
    vRotation = t * (2.0 + aVelocity.x * 3.0) + phase;

    
    vLeafType = aPhase;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    float dist = length(mvPosition.xyz);

    
    vBlur = smoothstep(30.0, 5.0, dist);

    
    vec2 od = abs(pos.xz - uOfficeCenter) - uOfficeHalf;
    float officeDist = length(max(od, 0.0)) + min(max(od.x, od.y), 0.0);
    float indoor = (1.0 - smoothstep(0.0, 3.0, officeDist))
                 * (1.0 - smoothstep(uOfficeRoofY - 2.0, uOfficeRoofY, pos.y));

    vAlpha = smoothstep(200.0, 60.0, dist) * smoothstep(0.0, 3.0, dist) * edgeFade;
    vAlpha *= 1.0 - indoor;

    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = aSize * uPixelRatio * (120.0 / -mvPosition.z);
    gl_PointSize = clamp(gl_PointSize, 2.0, 40.0);
}`;

export const leafFragment = `uniform vec3 uColor;
uniform vec3 uColor2;

varying float vAlpha;
varying float vRotation;
varying float vLeafType;
varying float vBlur;

vec2 rot(vec2 p, float a) {
    float c = cos(a), s = sin(a);
    return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
}

float leafShape(vec2 p) {
    
    float stretch = 1.8 + vLeafType * 0.6;
    p.x *= stretch;

    
    float taper = 1.0 + p.y * 0.6;
    p.x *= taper;

    
    float d = length(p);

    
    float vein = abs(p.x) * 4.0;
    float veinLine = smoothstep(0.05, 0.0, vein) * 0.15;

    
    float sideVein = abs(fract(p.y * 3.0 + 0.5) - 0.5);
    float sideVeinLine = smoothstep(0.15, 0.05, sideVein) * smoothstep(0.4, 0.2, abs(p.x)) * 0.1;

    return d - 0.35 + veinLine + sideVeinLine;
}

void main() {
    vec2 uv = gl_PointCoord * 2.0 - 1.0;

    
    uv = rot(uv, vRotation);

    
    float tumble = sin(vRotation * 0.7) * 0.6;
    uv.x *= 1.0 + tumble;

    float sdf = leafShape(uv);
    
    float edgeWidth = mix(0.07, 0.25, vBlur);
    float shape = smoothstep(edgeWidth, -0.02, sdf);

    if (shape < 0.01) discard;

    
    vec3 color = mix(uColor, uColor2, vLeafType);

    
    float edgeDark = smoothstep(-0.15, 0.05, sdf) * 0.3 * (1.0 - vBlur * 0.7);
    color *= 1.0 - edgeDark;

    
    gl_FragColor = vec4(color, shape * vAlpha * 0.85 * mix(1.0, 0.5, vBlur));
}`;
