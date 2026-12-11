// Hair made of light for the spirit figure: a high ponytail and loose strands of thin
// glowing ribbons, plus a few faint wisps of smoke trailing off the ends. Each strand is
// a curve (root → mid → end, in head-local figure units) that ripples along its length
// and bends with the meadow's wind. The ribbons always face the camera.
import * as THREE from 'three';

export const WISPS = {
  LOOSE_LONG: 150, // flyaway strands over a real avatar's own hair (style 'loose')
  LOOSE_LENGTH: 0.4, // how far below the middle of the head her hair reaches
  LOOSE_BRIGHT: 0.4,
  LOOSE_WIND: 0.6, // her flyaways move less than a ponytail of pure light
  PONYTAIL: 64, // strands
  LOOSE: 40,
  FRINGE: 10,
  SMOKE: 12,
  LENGTH: 0.46, // ponytail length (figure units ≈ metres)
  WIDTH: 0.011, // ribbon half-width at the root
  BRIGHT: 0.5, // per strand (additive, so many strands together glow white)
  WIND: 0.11, // how far the wind pushes the tips
  BREEZE: 0.05, // steady push even when the grass is still
  SEGMENTS: 22,
};

const vertexShader = /* glsl */ `
attribute float aT;     // 0 root … 1 tip
attribute float aSide;  // -1 / 1 across the ribbon
attribute vec4 aSeed;
attribute vec3 aRoot;
attribute vec3 aMid;
attribute vec3 aEnd;
attribute vec3 aAxis;   // the direction it ripples in
attribute vec2 aStyle;  // x: width scale, y: 1 = smoke
uniform float uTime;
uniform float uWidth;
uniform float uScale;   // world units per figure unit
uniform vec3 uWind;     // head-local push at the tips
varying float vT;
varying float vSide;
varying float vSmoke;
varying float vSeed;

vec3 strand(float t) {
  vec3 p = mix(mix(aRoot, aMid, t), mix(aMid, aEnd, t), t);
  float ph = aSeed.x * 6.2831;
  float smoke = aStyle.y;
  float w = t * t;
  float ripple = sin(t * 5.0 - uTime * (1.4 + aSeed.y) + ph) * 0.024
               + sin(t * 11.0 - uTime * 2.6 + ph * 1.7) * 0.007;
  p += aAxis * ripple * w * (1.0 + smoke * 2.5);
  p.y += cos(t * 4.0 - uTime * 1.2 + ph) * 0.01 * w * (1.0 + smoke * 2.0);
  p += uWind * pow(t, 1.5) * (0.75 + aSeed.z * 0.5) * (1.0 + smoke * 2.0);
  return p;
}

void main() {
  vT = aT;
  vSide = aSide;
  vSmoke = aStyle.y;
  vSeed = aSeed.w;
  vec3 p = strand(aT);
  vec3 tangent = strand(min(aT + 0.03, 1.0)) - strand(max(aT - 0.03, 0.0));
  vec4 v = modelViewMatrix * vec4(p, 1.0);
  vec3 tv = (modelViewMatrix * vec4(tangent, 0.0)).xyz;
  vec3 across = normalize(cross(tv, v.xyz) + vec3(0.0, 1e-6, 0.0));
  float taper = mix(1.0, 0.18, pow(aT, 0.8));
  if (aStyle.y > 0.5) taper = sin(3.1416 * min(aT * 1.2, 1.0)) * 0.8 + 0.2;
  v.xyz += across * aSide * uWidth * aStyle.x * taper * uScale;
  gl_Position = projectionMatrix * v;
}`;

const fragmentShader = /* glsl */ `
uniform float uPresence;
uniform float uGlow;
uniform float uBright;
uniform vec3 uColor;
varying float vT;
varying float vSide;
varying float vSmoke;
varying float vSeed;
void main() {
  float across = 1.0 - vSide * vSide;
  float a;
  if (vSmoke > 0.5) {
    a = pow(across, 2.0) * 0.1 * sin(3.1416 * vT);
  } else {
    a = pow(across, 4.0) * 0.85 + across * 0.22; // a thin bright core in a soft glow
    a *= smoothstep(0.0, 0.05, vT) * (1.0 - smoothstep(0.55, 1.0, vT) * 0.92);
  }
  // They grow out from the roots as she appears.
  float reach = uPresence * 1.25 - 0.1 + vSeed * 0.08;
  a *= 1.0 - smoothstep(reach - 0.15, reach, vT);
  a *= uBright * (1.0 + uGlow * 1.5) * min(1.0, uPresence * 1.4);
  gl_FragColor = vec4(uColor, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const rand = (a, b) => a + Math.random() * (b - a);

/**
 * @param {THREE.Vector3} centre head centre in head-local units
 * @param {number} r head radius
 */
export function createHairWisps(centre, r, { style = 'ponytail' } = {}) {
  const W = WISPS, C = centre;
  const strands = [];
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  const tie = C.clone().add(v(0, r * 0.72, r * 0.82));
  if (style === 'loose') {
    // Flyaways for a model that has its own (solid) hair: fine strands that follow the
    // surface of her hair down past the shoulders. Their roots sit just inside the hair, so
    // only what strays outside the outline shows — the soft, wispy edge of real hair.
    const L0 = W.LOOSE_LENGTH;
    for (let i = 0; i < W.LOOSE_LONG; i++) {
      const th = rand(-1, 1) * 2.05; // around the head from the back (0); never across her face
      const ph = rand(0.3, 1.75); // down from the crown
      const out = v(Math.sin(th), 0, Math.cos(th));
      const rr = r * rand(0.82, 0.98);
      const root = C.clone().add(v(Math.sin(ph) * out.x * rr, Math.cos(ph) * rr * 1.05, Math.sin(ph) * out.z * rr));
      const L = L0 * rand(0.5, 1.15);
      const front = Math.abs(th) > 1.75; // locks at the sides fall over the front of the shoulders
      const flare = rand(-0.01, 0.045) * (Math.random() < 0.2 ? 2 : 1); // how far the end strays out
      const midY = THREE.MathUtils.lerp(root.y, C.y - L, 0.4);
      const mid = C.clone().addScaledVector(out, r * 1.0 + flare * 0.4).setY(midY);
      const end = C.clone().addScaledVector(out, r * 1.08 + flare).add(v(0, -L, front ? -rand(0.02, 0.05) : rand(-0.01, 0.02)));
      const axis = v(out.z, rand(-0.3, 0.3), -out.x).normalize();
      strands.push({ root, mid, end, axis, width: rand(0.22, 0.5) });
    }
    const mesh = buildMesh(strands);
    mesh.userData.wind = W.LOOSE_WIND;
    mesh.material.uniforms.uBright.value = W.LOOSE_BRIGHT;
    return mesh;
  }
  // High ponytail, tied at the top back of the head, falling down her back.
  for (let i = 0; i < W.PONYTAIL; i++) {
    const root = tie.clone().add(v(rand(-1, 1) * 0.02, rand(-1, 1) * 0.015, rand(-0.5, 1) * 0.015));
    const L = W.LENGTH * rand(0.62, 1.05);
    const jx = rand(-1, 1);
    strands.push({
      root,
      mid: root.clone().add(v(jx * 0.03, 0.06, 0.11 + rand(0, 0.04))),
      end: root.clone().add(v(jx * 0.09, -L, 0.12 + rand(0, 0.09))),
      axis: v(1, 0, rand(-0.3, 0.3)).normalize(),
      width: rand(0.7, 1.3),
    });
  }
  // Loose strands from around the back and sides of the head, down to the shoulders.
  for (let i = 0; i < W.LOOSE; i++) {
    const th = rand(-1, 1) * 2.0; // from straight back (0) round to the sides of her face
    const out = v(Math.sin(th), 0, Math.cos(th));
    const root = C.clone().addScaledVector(out, r * 0.96).add(v(0, rand(-0.25, 0.75) * r, 0));
    const L = rand(0.14, 0.3);
    strands.push({
      root,
      mid: root.clone().addScaledVector(out, 0.04).add(v(0, -0.05, 0.015)),
      end: root.clone().addScaledVector(out, rand(0.03, 0.07)).add(v(0, -L, 0.04)),
      axis: v(out.z, 0, -out.x),
      width: rand(0.55, 1),
    });
  }
  // A soft fringe over the forehead, sweeping down beside the face.
  for (let i = 0; i < W.FRINGE; i++) {
    const x = rand(-1, 1) * r * 0.7;
    const root = C.clone().add(v(x * 0.6, r * 0.88, -r * 0.55));
    strands.push({
      root,
      mid: root.clone().add(v(x * 0.4, 0.0, -r * 0.5)),
      end: root.clone().add(v(x * 0.9 + Math.sign(x || 1) * 0.02, -rand(0.07, 0.12), -r * 0.45)),
      axis: v(1, 0, 0),
      width: rand(0.45, 0.7),
    });
  }
  // Wisps of smoke drifting off the ends of the ponytail.
  for (let i = 0; i < W.SMOKE; i++) {
    const root = tie.clone().add(v(rand(-0.04, 0.04), -W.LENGTH * rand(0.35, 0.75), 0.16 + rand(0, 0.05)));
    strands.push({
      root,
      mid: root.clone().add(v(rand(0.05, 0.12), rand(-0.06, 0.04), rand(0.08, 0.16))),
      end: root.clone().add(v(rand(0.18, 0.32), rand(-0.02, 0.12), rand(0.2, 0.34))),
      axis: v(0, 1, 0),
      width: rand(2, 3.5),
      smoke: 1,
    });
  }
  return buildMesh(strands);
}

function buildMesh(strands) {
  const W = WISPS;
  const S = W.SEGMENTS, perStrand = (S + 1) * 2, count = strands.length * perStrand;
  const attr = (n) => new Float32Array(count * n);
  const T = attr(1), side = attr(1), seed = attr(4), root = attr(3), mid = attr(3), end = attr(3), axis = attr(3), style = attr(2);
  const index = [];
  strands.forEach((s, k) => {
    const sd = [Math.random(), Math.random(), Math.random(), Math.random()];
    for (let i = 0; i <= S; i++) {
      for (let j = 0; j < 2; j++) {
        const o = k * perStrand + i * 2 + j;
        T[o] = i / S;
        side[o] = j ? 1 : -1;
        seed.set(sd, o * 4);
        root.set(s.root.toArray(), o * 3);
        mid.set(s.mid.toArray(), o * 3);
        end.set(s.end.toArray(), o * 3);
        axis.set(s.axis.toArray(), o * 3);
        style.set([s.width, s.smoke ?? 0], o * 2);
      }
      if (i < S) {
        const a = k * perStrand + i * 2;
        index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(attr(3), 3)); // unused (computed in the shader)
  geo.setAttribute('aT', new THREE.BufferAttribute(T, 1));
  geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  geo.setAttribute('aRoot', new THREE.BufferAttribute(root, 3));
  geo.setAttribute('aMid', new THREE.BufferAttribute(mid, 3));
  geo.setAttribute('aEnd', new THREE.BufferAttribute(end, 3));
  geo.setAttribute('aAxis', new THREE.BufferAttribute(axis, 3));
  geo.setAttribute('aStyle', new THREE.BufferAttribute(style, 2));
  geo.setIndex(index);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uWidth: { value: W.WIDTH },
      uScale: { value: 1 },
      uWind: { value: new THREE.Vector3() },
      uPresence: { value: 1 },
      uGlow: { value: 0 },
      uBright: { value: W.BRIGHT },
      uColor: { value: new THREE.Color(1, 0.98, 1) },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false; // the shader moves every vertex
  mesh.renderOrder = 23;
  return mesh;
}

const _m = new THREE.Matrix4();

/**
 * Per frame: time and the wind at the figure (the grass's own sway + gust formula), turned
 * into the head's local space.
 */
export function blowWisps(mesh, wind, time, worldScale) {
  const U = mesh.material.uniforms;
  U.uScale.value = worldScale;
  if (!wind) {
    U.uTime.value = time;
    U.uWind.value.set(0, 0, 0);
    return;
  }
  const W = wind.uniforms, t = W.uTime.value, sp = W.uWindSpeed.value, st = W.uWindStrength.value;
  U.uTime.value = t;
  mesh.updateMatrixWorld();
  const p = _v.setFromMatrixPosition(mesh.matrixWorld);
  const sway = Math.sin(t * sp * 1.5 + p.x * 0.3 + p.z * 0.2) * st;
  const gust = Math.sin(t * sp * 0.4 + p.x * 0.08) * st * 0.5;
  const push = ((sway + gust) * WISPS.WIND + WISPS.BREEZE) * (mesh.userData.wind ?? 1);
  const d = W.uWindDirection.value;
  _m.copy(mesh.matrixWorld).invert();
  U.uWind.value.set(d.x, 0, d.y).transformDirection(_m).multiplyScalar(push);
}
const _v = new THREE.Vector3();
