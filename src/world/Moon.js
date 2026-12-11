// The moon: a round disc that always faces the camera (so it never stretches into an oval
// near the edge of the screen, as a shape painted on the sky dome does), drawn like the
// real one — the near side we always see from Earth, with its dark seas (maria) where
// they really are, the bright rayed craters Tycho, Copernicus, Kepler and Aristarchus,
// many small craters, a rough edge where day meets night, and faint earthshine on the
// dark part. Its colours lean to our lilac. The wide soft glow around it stays in the sky
// shader (src/world/shaders.js).
import * as THREE from 'three';
import { MOON } from '../config.js';

// The seas: [longitude, latitude, radius x, radius y] in degrees (east = right as we see it),
// and how dark each is. Rough outlines of the real ones.
const MARIA = [
  [-57, 18, 26, 30, 0.9], // Oceanus Procellarum
  [-16, 33, 19, 14, 1.0], // Imbrium
  [17, 28, 11, 10, 0.95], // Serenitatis
  [31, 8, 14, 11, 0.9], // Tranquillitatis
  [59, 17, 8, 7, 1.0], // Crisium
  [51, -8, 9, 11, 0.8], // Fecunditatis
  [35, -15, 6, 6, 0.8], // Nectaris
  [-17, -21, 12, 10, 0.75], // Nubium
  [-39, -24, 7, 6, 0.85], // Humorum
  [-23, -10, 7, 6, 0.7], // Cognitum
  [-31, 7, 8, 6, 0.7], // Insularum
  [4, 13, 5, 4, 0.75], // Vaporum
  [0, 56, 32, 5, 0.65], // Frigoris
];
// Bright young craters with rays: [lon, lat, crater radius, ray length (deg), brightness]
const RAYED = [
  [-11, -43, 2.3, 55, 1.0], // Tycho
  [-20, 10, 2.6, 22, 0.75], // Copernicus
  [-38, 8, 1.4, 14, 0.6], // Kepler
  [-47, 24, 1.1, 8, 0.9], // Aristarchus
];

const glslVec4s = (list) => list.map((m) => `vec4(${m.slice(0, 4).map((v) => v.toFixed(1)).join(', ')})`).join(',\n  ');

const vertexShader = /* glsl */ `
varying vec2 vQ;
void main() {
  vQ = position.xy; // -GLOW..GLOW, the disc is radius 1
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragmentShader = /* glsl */ `
uniform float uPhase, uTilt, uShow, uTime;
uniform vec3 uSky, uTint;
varying vec2 vQ;

const float D2R = 0.0174533;
const vec4 MARIA[${MARIA.length}] = vec4[](
  ${glslVec4s(MARIA)}
);
const float MARIA_DARK[${MARIA.length}] = float[](${MARIA.map((m) => m[4].toFixed(2)).join(', ')});
const vec4 RAYED[${RAYED.length}] = vec4[](
  ${glslVec4s(RAYED)}
);
const float RAYED_BRIGHT[${RAYED.length}] = float[](${RAYED.map((m) => m[4].toFixed(2)).join(', ')});

float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash2(vec2 p) { return vec2(hash(p), hash(p + 17.31)); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }

// angular distance between two points on the sphere (lon/lat in radians)
float arc(vec2 a, vec2 b) {
  return acos(clamp(sin(a.y) * sin(b.y) + cos(a.y) * cos(b.y) * cos(a.x - b.x), -1.0, 1.0));
}

// Small craters: one per cell at most. Returns height (bowl -, rim +) and its slope direction.
vec3 craters(vec2 p, float scale, float density) {
  vec2 g = p * scale, cell = floor(g);
  float h = 0.0; vec2 grad = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 c = cell + vec2(i, j);
    vec2 r = hash2(c);
    if (r.x > density) continue;
    vec2 centre = c + 0.2 + 0.6 * hash2(c + 3.7);
    float rad = 0.18 + 0.3 * r.y;
    vec2 d = g - centre;
    float t = length(d) / rad;
    if (t > 1.6) continue;
    // bowl inside, raised rim just outside, fading away beyond
    float prof = t < 1.0 ? (t * t - 1.0) * 0.8 : 0.35 * exp(-(t - 1.0) * 6.0) * (1.0 - (t - 1.0) / 0.6);
    float dprof = t < 1.0 ? 1.6 * t : -2.1 * exp(-(t - 1.0) * 6.0);
    h += prof * rad;
    grad += dprof * normalize(d + 1e-5);
  }
  return vec3(h, grad);
}

void main() {
  float r = length(vQ);
  float aa = fwidth(r) * 1.5;

  // soft lilac glow just around the disc (the wide halo is in the sky)
  float lit = 0.5 - 0.5 * cos(uPhase);
  float ring = exp(-max(r - 1.0, 0.0) * 5.0) * 0.32 * (0.35 + 0.65 * lit) * step(1.0, r);
  if (r > 1.0 + aa) {
    if (ring * uShow < 0.004) discard;
    gl_FragColor = vec4(uTint, ring * uShow);
    #include <colorspace_fragment>
    return;
  }

  // the sphere as we see it, and where on the moon this is
  vec2 q = vQ / max(r, 1.0);
  vec3 n = vec3(q, sqrt(max(0.0, 1.0 - dot(q, q))));
  vec2 ll = vec2(atan(n.x, n.z), asin(clamp(n.y, -1.0, 1.0))); // lon, lat (radians)

  // highlands with fine texture; seas soft-edged and a little blotchy
  vec2 st = ll / D2R;
  float rough = fbm(st * 0.09 + 3.0);
  // the seas flow into each other like the real ones: soft blobs summed, on a warped map,
  // with ragged shores and paler patches inside
  vec2 sw = st + (vec2(fbm(st * 0.05 + 1.3), fbm(st * 0.05 + 8.1)) - 0.5) * 14.0;
  float dens = 0.0;
  for (int i = 0; i < ${MARIA.length}; i++) {
    vec4 m = MARIA[i];
    vec2 d = (sw - m.xy) / (m.zw * 1.15);
    dens += MARIA_DARK[i] * exp(-dot(d, d) * 1.3);
  }
  dens += (fbm(st * 0.16 + 4.0) - 0.5) * 0.35;
  float sea = smoothstep(0.26, 0.7, dens) * (0.82 + 0.18 * fbm(st * 0.3 + 9.0));
  float albedo = mix(0.78 + 0.22 * rough, 0.42 + 0.12 * fbm(st * 0.2), sea);

  // bright rayed craters
  float rays = 0.0;
  for (int i = 0; i < ${RAYED.length}; i++) {
    vec4 c = RAYED[i];
    float dist = arc(ll, c.xy * D2R) / D2R;
    float core = smoothstep(c.z * 1.6, c.z * 0.6, dist);
    vec2 to = st - c.xy;
    float ang = atan(to.y, to.x);
    float streak = pow(noise(vec2(ang * 9.0, float(i) * 5.0)), 4.0) * 1.6 + pow(noise(vec2(ang * 23.0, float(i))), 6.0);
    float reach = smoothstep(c.w, c.z * 2.0, dist) * step(c.z * 1.4, dist);
    rays = max(rays, RAYED_BRIGHT[i] * max(core * 0.9, streak * reach * 0.5));
  }
  albedo = mix(albedo, 1.0, clamp(rays, 0.0, 1.0) * 0.65);

  // small craters: they shape the light most near the edge between day and night
  vec3 c1 = craters(st, 0.11, 0.55), c2 = craters(st + 40.0, 0.27, 0.45);
  vec2 grad = c1.yz * 0.55 + c2.yz * 0.3;
  albedo *= 1.0 - 0.06 * smoothstep(0.0, -0.2, c1.x + c2.x);

  // light from the sun at the phase angle (waxing = lit on the right), with the surface
  // tilted by the craters; the moon reflects almost as brightly at its edge as its middle
  float sp = sin(uPhase);
  vec3 sun = normalize(vec3(sp * cos(uTilt), -abs(sp) * sin(uTilt), -cos(uPhase)));
  vec3 tx = normalize(vec3(n.z, 0.0, -n.x) + 1e-5), ty = cross(n, tx);
  vec3 nb = normalize(n - (tx * grad.x + ty * grad.y) * 0.13);
  float mu0 = dot(nb, sun), mu = max(n.z, 0.05);
  float day = smoothstep(-0.02, 0.03, mu0 + 0.03); // (+0.03: the edge of a full moon stays lit)
  float bright = day * (2.0 * max(mu0, 0.0) / (max(mu0, 0.0) + mu) * 0.75 + 0.25 * day);
  // lilac light: the bright highlands pale lilac-white, the seas a deeper violet-grey
  vec3 high = mix(vec3(1.0, 0.98, 1.0), uTint, 0.38);
  vec3 low = mix(vec3(0.62, 0.6, 0.72), uTint * 0.7, 0.5);
  vec3 surface = mix(low, high, smoothstep(0.4, 0.95, albedo)) * (0.55 + 0.5 * albedo) * bright * 1.02;

  // the dark part: night sky with a breath of earthshine (seas still faintly there)
  vec3 dark = uSky * 0.9 + uTint * 0.03 * albedo;
  vec3 col = surface + dark * (1.0 - day);
  float alpha = mix(0.45, 1.0, day) * smoothstep(1.0 + aa, 1.0 - aa, r) * uShow;
  gl_FragColor = vec4(col, alpha);
  #include <colorspace_fragment>
}`;

export class Moon {
  constructor() {
    this.glow = 1.6; // the quad reaches this far (disc radius = 1) for the glow around it
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uPhase: { value: Math.PI }, uTilt: { value: MOON.TILT }, uShow: { value: 0 }, uTime: { value: 0 },
        uSky: { value: new THREE.Color(0.06, 0.055, 0.16) },
        uTint: { value: new THREE.Color(MOON.TINT ?? '#d9cfff') },
      },
      vertexShader, fragmentShader,
      transparent: true, depthWrite: false, depthTest: true, fog: false,
    });
    const g = this.glow;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2 * g, 2 * g), this.material);
    this.mesh.renderOrder = 101; // just after the sky dome
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.dir = new THREE.Vector3(0.6, 0.22, 0.45).normalize();
  }

  /** @param {THREE.Vector3} dir towards it @param {number} phase radians @param {number} show 0..1 */
  set(dir, phase, show) {
    this.dir.copy(dir).normalize();
    this.material.uniforms.uPhase.value = phase;
    this.material.uniforms.uShow.value = show;
    this.mesh.visible = show > 0.001;
  }

  /** The night sky colour behind it (so its dark part matches the sky). */
  setSky(color) {
    this.material.uniforms.uSky.value.copy(color);
  }

  /** Every frame: far out along its direction, facing the camera square-on (always round). */
  update(camera, distance, time) {
    if (!this.mesh.visible) return;
    this.mesh.position.copy(camera.position).addScaledVector(this.dir, distance);
    this.mesh.quaternion.copy(camera.quaternion);
    this.mesh.scale.setScalar(distance * Math.tan(MOON.SIZE));
    this.material.uniforms.uTime.value = time;
  }
}
