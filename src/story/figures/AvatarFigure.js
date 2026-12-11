// A realistic rigged avatar (.glb in T-pose, Mixamo-style bone names, e.g. an Avaturn
// export) posed live as a character sitting on the grass. It offers the same posing API
// as the stylised Figure, so the story can drive either:
//
//   pose      { lean, twist, sway, headYaw, headPitch, headTilt, point }  (eased in update())
//   handTarget{ L, R }  wrist positions, root-local figure units (metres)
//   rest      { lean, handL, handR }
//
// The pose is rebuilt from the bind pose every frame: pelvis seated at a fixed height,
// spine / neck / head rotated by the pose angles, legs and arms solved with two-bone IK
// (with a pole for the knee / elbow), feet kept flat, fingers curled (relaxed ↔ pointing).
//
// Root-local space ("figure space") matches Figure: y up, the character faces −z, his
// right is +x, units are metres; the story scales the root to world size.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createSpiritMaterials, spiritHalo, spiritBodyWithTexture, SPIRIT } from './spiritMaterial.js';
import { GLOW_LAYER } from '../../post/Glow.js';
import { createHairWisps, blowWisps } from './HairWisps.js';

export const AVATAR = {
  HIP_HEIGHT: 0.1, // femur heads above the ground when seated
  PELVIS_TILT: 0.2, // pelvis rolled back when sitting on the ground
  SPINE_SPLIT: [0.3, 0.35, 0.35], // share of the torso pose per spine bone
  NECK_SPLIT: [0.35, 0.65], // share of the head pose for neck / head
  // Ankle x, z (y = ankle height while standing) and knee pole per leg.
  FEET: { L: [-0.21, -0.6], R: [0.15, -0.56] },
  FOOT_YAW: { L: 0.25, R: -0.18 }, // toes turned out a little
  KNEE_POLE: { L: [-0.3, 1, -0.5], R: [0.2, 1, -0.5] },
  ELBOW_POLE: { L: [-0.6, -0.2, 0.75], R: [0.7, -0.35, 0.6] },
  // Default pose: leaning back a little on the left hand, right wrist resting on his knee.
  LEAN: 0.08,
  REST_HAND: { L: [-0.33, 0.065, 0.16], R: [0.15, 0.5, -0.27] },
  PLANT: 'L', // which hand rests flat on the ground
  PALM_DIR: [-0.55, 0, 0.83], // the planted hand's fingers point out and back (x mirrored for 'R')
  // His right hand at full reach (wrist), and the finger pose for relaxed / pointing.
  REACH_HAND: [0.3, 0.92, -0.3],
  CURL: { relaxed: [0.18, 0.32, 0.42, 0.52], point: [0.02, 1.25, 1.35, 1.4], thumb: [0.15, 0.35] },
  WRIST: { rest: 0.45, point: -0.15 }, // wrist flex (+ = droop)
  // Shirt recolour (the Avaturn outfit is one texture: checked shirt + white tee + jeans).
  // The check keeps its weave; its grey threads become `base`, its red threads `stripe`
  // (linear colour). null = keep the original colours. Try others live with
  // window.__story.act2.man.setShirt('cream').
  SHIRT: 'navy',
  SHIRTS: {
    navy: { base: [0.05, 0.065, 0.14], stripe: [0.42, 0.33, 0.66] }, // dusty navy, lilac lines
    cream: { base: [0.62, 0.56, 0.47], stripe: [0.42, 0.3, 0.58] }, // cream, soft violet lines
    charcoal: { base: [0.05, 0.05, 0.065], stripe: [0.26, 0.12, 0.3] }, // charcoal, plum lines
    lavender: { base: [0.36, 0.3, 0.55], stripe: [0.16, 0.08, 0.32] }, // dusty lavender, deep violet
  },
  // Hair blowing in the meadow wind: metres the hair ends move per unit of wind, plus a
  // steady breeze so it never hangs dead still.
  HAIR: { AMOUNT: 0.045, BREEZE: 0.014 },
  // Extra lighting so the PBR textures read in the twilight scene (linear colour).
  LIGHT: {
    keyDir: [-0.62, 0.62, 0.48], key: [0.95, 0.82, 1.0],
    sky: [0.5, 0.44, 0.66], ground: [0.26, 0.2, 0.36], rim: [0.95, 0.75, 1.05],
    groundTint: [0.82, 0.74, 0.96],
  },
  // The same rig at night: dim moonlight, so the light coming off her is what shapes him.
  LIGHT_NIGHT: {
    key: [0.1, 0.12, 0.3], sky: [0.035, 0.04, 0.12], ground: [0.012, 0.012, 0.04], rim: [0.2, 0.26, 0.6],
    groundTint: [0.5, 0.5, 0.8],
  },
  // Light falling on him from the figure of light beside him (linear colour, strength by
  // day and by night, and how fast it falls off with distance).
  HER_LIGHT: { color: [0.72, 0.8, 1.0], day: 0.55, night: 2.4, falloff: 0.07 },
};

/**
 * Per-character overrides of AVATAR. `woman`: sitting side-saddle, both legs folded to her
 * left (towards him) with her feet tucked in by her right hip, leaning lightly on her right
 * hand, left hand resting by her knees — so the story can lift her left hand as she talks.
 */
export const AVATAR_POSES = {
  man: {},
  woman: {
    SHIRT: null,
    LEAN: 0.04,
    PELVIS_TILT: 0.16,
    FEET: { L: [-0.02, 0.03], R: [0.14, -0.05] },
    FOOT_YAW: { L: 1.1, R: 0.9 },
    KNEE_POLE: { L: [-1, 0.25, -0.7], R: [-0.8, 0.35, -0.9] },
    ELBOW_POLE: { L: [-0.6, -0.25, 0.7], R: [0.6, -0.2, 0.75] },
    REST_HAND: { L: [-0.03, 0.43, -0.3], R: [0.3, 0.065, 0.15] },
    PLANT: 'R',
    WRIST: { rest: 0.35, point: 0.35 },
  },
};

/** Other skeleton naming styles → the Mixamo names the rig uses. */
const BONE_ALIASES = (() => {
  const m = {
    pelvis: 'Hips', spine_01: 'Spine', spine_02: 'Spine1', spine_03: 'Spine2', neck_01: 'Neck', head: 'Head',
    // Renderpeople
    hip: 'Hips', neck: 'Neck', head_end: 'HeadTop_End',
    // 3ds Max biped
    'Bip01 Pelvis': 'Hips', 'Bip01 Spine': 'Spine', 'Bip01 Spine1': 'Spine1', 'Bip01 Spine2': 'Spine2', 'Bip01 Neck': 'Neck', 'Bip01 Head': 'Head',
  };
  for (const [s, S] of [['l', 'Left'], ['r', 'Right']]) {
    Object.assign(m, {
      [`clavicle_${s}`]: `${S}Shoulder`, [`upperarm_${s}`]: `${S}Arm`, [`lowerarm_${s}`]: `${S}ForeArm`, [`hand_${s}`]: `${S}Hand`,
      [`thigh_${s}`]: `${S}UpLeg`, [`calf_${s}`]: `${S}Leg`, [`foot_${s}`]: `${S}Foot`, [`ball_${s}`]: `${S}ToeBase`,
      [`shoulder_${s}`]: `${S}Shoulder`, [`upperleg_${s}`]: `${S}UpLeg`, [`lowerleg_${s}`]: `${S}Leg`, // Renderpeople
    });
    const B = `Bip01 ${s.toUpperCase()} `;
    Object.assign(m, {
      [`${B}Clavicle`]: `${S}Shoulder`, [`${B}UpperArm`]: `${S}Arm`, [`${B}Forearm`]: `${S}ForeArm`, [`${B}Hand`]: `${S}Hand`,
      [`${B}Thigh`]: `${S}UpLeg`, [`${B}Calf`]: `${S}Leg`, [`${B}Foot`]: `${S}Foot`, [`${B}Toe0`]: `${S}ToeBase`,
    });
    for (const [f, F] of [['thumb', 'Thumb'], ['index', 'Index'], ['middle', 'Middle'], ['ring', 'Ring'], ['pinky', 'Pinky']])
      for (const k of [1, 2, 3]) m[`${f}_0${k}_${s}`] = `${S}Hand${F}${k}`;
    ['Finger0', 'Finger1', 'Finger2', 'Finger3', 'Finger4'].forEach((f, i) => {
      const F = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'][i];
      m[`${B}${f}`] = `${S}Hand${F}1`; m[`${B}${f}1`] = `${S}Hand${F}2`; m[`${B}${f}2`] = `${S}Hand${F}3`;
    });
  }
  return m;
})();
/**
 * "mixamorig:LeftArm" → "LeftArm"; "pelvis" → "Hips"; "rp_sophia_…_upperarm_l_024" → "LeftArm"
 * (a prefixed name, with or without a numbered ending, matches an alias at its end).
 */
function plainBoneName(name) {
  const n = name.replace(/^mixamorig\d*[:_]?/, '');
  if (BONE_ALIASES[n]) return BONE_ALIASES[n];
  for (const cand of [n, n.replace(/_\d+$/, '')]) {
    const lower = cand.toLowerCase();
    for (const k in BONE_ALIASES) {
      const key = k.toLowerCase();
      if (lower === key || lower.endsWith(`_${key}`) || lower.endsWith(`:${key}`)) return BONE_ALIASES[k];
    }
  }
  return n;
}

const FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'];
const AX = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _rootInv = new THREE.Matrix4();
const _p = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const _e = new THREE.Vector3(), _f = new THREE.Vector3(), _g = new THREE.Vector3();
const clamp = THREE.MathUtils.clamp;

/** Rotation taking the frame (x0, y0) onto (x1, y1); y is made orthogonal to x. */
function frameRotation(x0, y0, x1, y1, out) {
  const b0 = basis(x0, y0, _m), b1 = basis(x1, y1, _m2);
  b0.transpose(); // inverse of a rotation
  return out.setFromRotationMatrix(b1.multiply(b0));
}
function basis(x, y, m) {
  const X = _e.copy(x).normalize();
  const Y = _f.copy(y).addScaledVector(X, -y.dot(X)).normalize();
  const Z = _g.crossVectors(X, Y);
  return m.makeBasis(X, Y, Z);
}

// ---- material: the avatar's own PBR textures + a twilight light rig + the story's dissolve
function patchMaterial(mat, U, { outfit = false, hair = null } = {}) {
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, U);
    if (hair) Object.assign(shader.uniforms, hair);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
varying vec3 vAvWorld;
${hair ? '#define AV_HAIR' : ''}
#ifdef AV_HAIR
attribute float aHairSway; // 0 at the roots → 1 at the tips
uniform vec3 uHairWind;    // wind push at the tips, in this mesh's local space
uniform float uHairTime;
#endif`)
      .replace('#include <skinning_vertex>', `#include <skinning_vertex>
#ifdef AV_HAIR
  {
    // Blow with the meadow's wind (same gusts as the grass), each lock a little out of step.
    float ph = dot(position, vec3(37.0, 23.0, 29.0));
    float flutter = 0.75 + 0.25 * sin(uHairTime * 7.3 + ph) + 0.12 * sin(uHairTime * 13.1 + ph * 1.7);
    float w = aHairSway * aHairSway * aHairSway; // stiff near the scalp, free at the ends
    transformed += uHairWind * w * flutter;
  }
#endif`)
      .replace('#include <project_vertex>', '#include <project_vertex>\nvAvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
${outfit ? '#define AV_OUTFIT' : ''}
varying vec3 vAvWorld;
uniform float uPresence, uGlow, uGroundY, uHeight;
uniform vec3 uGlowColor, uGroundTint, uKeyDir, uKeyColor, uSky, uGroundCol, uRim;
uniform vec3 uHerPos, uHerLight;
uniform float uHerFall;
uniform vec3 uShirtBase, uShirtStripe;
uniform float uShirtOn;
float avHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float avNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(avHash(i), avHash(i + vec3(1,0,0)), f.x), mix(avHash(i + vec3(0,1,0)), avHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(avHash(i + vec3(0,0,1)), avHash(i + vec3(1,0,1)), f.x), mix(avHash(i + vec3(0,1,1)), avHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}`)
      .replace('#include <clipping_planes_fragment>', /* glsl */ `#include <clipping_planes_fragment>
  float avN = avNoise(vAvWorld * 1.6) * 0.65 + avNoise(vAvWorld * 5.0) * 0.35;
  float avEdge = uPresence * 1.2 - 0.1 - avN;
  if (avEdge < 0.0) discard;`)
      .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
  #ifdef AV_OUTFIT
  if (uShirtOn > 0.5) {
    // Which texels are the checked shirt: not denim (clearly blue), not the white tee.
    vec3 c = diffuseColor.rgb;
    float hi = max(max(c.r, c.g), c.b), lo = min(min(c.r, c.g), c.b);
    float denim = smoothstep(1.2, 1.5, c.b / max(c.r, 0.004)) * step(c.g * 1.05, c.b);
    float tee = smoothstep(0.38, 0.5, lo) * (1.0 - smoothstep(0.06, 0.12, hi - lo));
    float shirt = (1.0 - denim) * (1.0 - tee);
    // Re-weave it: red threads → stripe colour, grey threads → base, keeping the light/dark.
    float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    float red = clamp((c.r - max(c.g, c.b)) / max(c.r, 0.004), 0.0, 1.0);
    float shade = clamp(mix(lum / 0.14, c.r / 0.4, red), 0.15, 2.2);
    vec3 woven = mix(uShirtBase, uShirtStripe, smoothstep(0.2, 0.7, red)) * shade;
    diffuseColor.rgb = mix(c, woven, shirt);
  }
  #endif
  float avGy = clamp((vAvWorld.y - uGroundY) / uHeight, 0.0, 1.0);
  diffuseColor.rgb *= mix(uGroundTint, vec3(1.0), smoothstep(0.03, 0.35, avGy));`)
      .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
  {
    vec3 nW = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
    vec3 hemi = mix(uGroundCol, uSky, nW.y * 0.5 + 0.5);
    float wrap = clamp((dot(nW, uKeyDir) + 0.3) / 1.3, 0.0, 1.0);
    reflectedLight.indirectDiffuse += diffuseColor.rgb * hemi;
    reflectedLight.directDiffuse += diffuseColor.rgb * uKeyColor * wrap * wrap;
    float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
    reflectedLight.directDiffuse += uRim * rim * 0.22 * (0.4 + 0.6 * diffuseColor.rgb);
    // The light of the figure beside him: wraps round him, strongest on the side facing her.
    vec3 avTo = uHerPos - vAvWorld;
    float avD2 = dot(avTo, avTo);
    float avNl = clamp((dot(nW, avTo * inversesqrt(avD2 + 1e-4)) + 0.3) / 1.3, 0.0, 1.0);
    reflectedLight.directDiffuse += (diffuseColor.rgb * 0.75 + 0.25) * uHerLight * avNl * avNl / (1.0 + avD2 * uHerFall);
  }`)
      .replace('#include <dithering_fragment>', /* glsl */ `
  float avGlowEdge = (1.0 - smoothstep(0.0, 0.1, avEdge)) * step(uPresence, 0.995);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, uGlowColor, clamp(uGlow + avGlowEdge, 0.0, 1.0));
  #include <dithering_fragment>`);
  };
  mat.customProgramCacheKey = () => (hair ? 'story-avatar-hair' : outfit ? 'story-avatar-outfit' : 'story-avatar');
  mat.needsUpdate = true;
}

export class AvatarFigure {
  /**
   * Load a T-pose avatar and build the seated rig.
   * @param {string} url
   */
  static async load(url, opts) {
    const gltf = await new GLTFLoader().loadAsync(url);
    return new AvatarFigure(gltf.scene, opts);
  }

  /**
   * @param {THREE.Object3D} model
   * @param {{pose?: object, look?: 'real'|'spirit'}} [opts] pose = overrides of AVATAR
   *   (e.g. AVATAR_POSES.woman); look 'spirit' = a translucent figure of light
   */
  constructor(model, { pose = {}, look = 'real' } = {}) {
    this.cfg = { ...AVATAR, ...pose };
    this.look = look;
    const L = this.cfg.LIGHT;
    this.root = new THREE.Group();
    this.inner = new THREE.Group();
    this.inner.rotation.y = Math.PI; // glTF characters face +z; story figures face −z
    this.root.add(this.inner);
    this.inner.add(model);

    const U = (this.uniforms = {
      uPresence: { value: 1 }, uGlow: { value: 0 }, uGlowColor: { value: new THREE.Color(1.25, 1.0, 1.45) },
      uGroundY: { value: 0 }, uHeight: { value: 4.5 },
      uGroundTint: { value: new THREE.Color(...L.groundTint) },
      uKeyDir: { value: new THREE.Vector3(...L.keyDir).normalize() },
      uKeyColor: { value: new THREE.Color(...L.key) },
      uSky: { value: new THREE.Color(...L.sky) }, uGroundCol: { value: new THREE.Color(...L.ground) },
      uRim: { value: new THREE.Color(...L.rim) },
      uShirtOn: { value: 0 }, uShirtBase: { value: new THREE.Color() }, uShirtStripe: { value: new THREE.Color() },
      uHerPos: { value: new THREE.Vector3() }, uHerLight: { value: new THREE.Color(0, 0, 0) },
      uHerFall: { value: this.cfg.HER_LIGHT.falloff },
    });
    // Day ↔ night versions of the light rig (setNight blends between them).
    const N = this.cfg.LIGHT_NIGHT;
    this._lightMix = [[U.uKeyColor, L.key, N.key], [U.uSky, L.sky, N.sky], [U.uGroundCol, L.ground, N.ground], [U.uRim, L.rim, N.rim], [U.uGroundTint, L.groundTint, N.groundTint]]
      .map(([u, day, night]) => ({ u: u.value, day: new THREE.Color(...day), night: new THREE.Color(...night) }));
    this.night = 0;
    this.material = { uniforms: U }; // same shape as Figure.material for the story
    this.meshes = [];
    this.hairMeshes = [];
    model.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false; // the bind-pose bounds don't cover the seated pose
      this.meshes.push(o);
      const name = `${o.name} ${[o.material].flat()[0]?.name ?? ''}`;
      const outfit = /look|outfit|top/i.test(name);
      const hair = /hair/i.test(name) ? { uHairWind: { value: new THREE.Vector3() }, uHairTime: { value: 0 } } : null;
      if (hair && look !== 'spirit') this.hairMeshes.push({ mesh: o, uniforms: hair });
      if (look !== 'spirit') for (const m of [o.material].flat()) patchMaterial(m, U, { outfit, hair });
    });
    this.setShirt(this.cfg.SHIRT);

    // Bones by plain Mixamo name ("mixamorig:LeftArm" → "LeftArm", "upperarm_l" → "LeftArm").
    this.bones = {};
    model.traverse((o) => {
      if (!o.isBone) return;
      const name = plainBoneName(o.name);
      if (!this.bones[name]) this.bones[name] = o;
    });
    const need = ['Hips', 'Spine', 'Neck', 'Head', 'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'];
    const missing = need.filter((n) => !this.bones[n]);
    if (missing.length) {
      const all = [];
      model.traverse((o) => o.isBone && all.push(o.name));
      throw new Error(`Avatar is missing bones: ${missing.join(', ')} (it has: ${all.join(', ')})`);
    }

    // Units: the rig works in metres. Some exports (e.g. Renderpeople) are in centimetres.
    {
      this.root.updateWorldMatrix(true, true);
      const head = new THREE.Vector3().setFromMatrixPosition(this.bones.Head.matrixWorld);
      const foot = new THREE.Vector3().setFromMatrixPosition(this.bones.LeftFoot.matrixWorld);
      const h = head.distanceTo(foot); // ≈ 1.4–1.6 m for an adult
      if (h > 4 || h < 0.4) model.scale.multiplyScalar(1.5 / h);
    }

    this._captureBind();
    this._buildRig();
    this._weighHair();
    if (look === 'spirit') this._makeSpirit();

    this.phase = 0;
    this.ease = 7;
    this.pose = { lean: this.cfg.LEAN, twist: 0, sway: 0, headYaw: 0, headPitch: 0, headTilt: 0, point: 0 };
    this.cur = { ...this.pose };
    this.handTarget = { L: new THREE.Vector3(...this.cfg.REST_HAND.L), R: new THREE.Vector3(...this.cfg.REST_HAND.R) };
    this.handCur = { L: this.handTarget.L.clone(), R: this.handTarget.R.clone() };
    this.pole = { L: new THREE.Vector3(...this.cfg.ELBOW_POLE.L), R: new THREE.Vector3(...this.cfg.ELBOW_POLE.R) };
    this.rest = { handL: this.handTarget.L.clone(), handR: this.handTarget.R.clone(), lean: this.pose.lean };
    this.reachHand = new THREE.Vector3(...this.cfg.REACH_HAND);
    this.snap();
  }

  // ---- made of light ------------------------------------------------------------

  /**
   * Swap the PBR look for the glowing silhouette: per mesh a depth pass, the translucent
   * body and a halo shell (all skinned to the same skeleton), plus long loose hair of light
   * strands on the head.
   */
  _makeSpirit() {
    const U = this.uniforms;
    this.root.updateWorldMatrix(true, true);
    _rootInv.copy(this.root.matrixWorld).invert();
    this.spirit = createSpiritMaterials({ uPresence: U.uPresence, uGlow: U.uGlow, uGroundY: U.uGroundY, uHeight: U.uHeight });
    for (const mesh of this.meshes) {
      // The halo's push-out is in the mesh's own units: metres → mesh units.
      mesh.updateWorldMatrix(true, false);
      const s = _s.setFromMatrixScale(_m.multiplyMatrices(_rootInv, mesh.matrixWorld)).x || 1;
      const depth = mesh.clone(false);
      const map = [mesh.material].flat()[0]?.map;
      mesh.material = map ? spiritBodyWithTexture(this.spirit, map) : this.spirit.body;
      depth.material = this.spirit.depth;
      depth.renderOrder = 20;
      mesh.renderOrder = 21;
      mesh.parent.add(depth);
      // The bloom pass renders these again on their own and blurs them into her light.
      mesh.layers.enable(GLOW_LAYER);
      depth.layers.enable(GLOW_LAYER);
      // Optional halo shells, each wider and fainter (none by default).
      SPIRIT.HALOS.forEach(([width, strength], i) => {
        const halo = mesh.clone(false);
        halo.material = spiritHalo(this.spirit, width / s, strength);
        halo.renderOrder = 22 + i * 0.01;
        mesh.parent.add(halo);
      });
    }

    // Hair of light, in a frame that follows the head bone but is laid out in figure space.
    const B = this.bones, head = B.Head, hb = this.bind.get(head);
    const top = B.HeadTop_End ? this.bind.get(B.HeadTop_End).pF : hb.pF.clone().add(_a.set(0, 0.2, 0));
    const centre = hb.pF.clone().lerp(top, 0.45).add(_a.set(0, 0, 0.01));
    const r = Math.max(0.075, Math.min(0.11, hb.pF.distanceTo(top) * 0.48));
    const frame = new THREE.Group();
    head.updateWorldMatrix(true, false);
    _m.multiplyMatrices(_rootInv, head.matrixWorld).invert(); // root space → head-bone space
    _m2.makeTranslation(centre.x, centre.y, centre.z);
    _m.multiply(_m2).decompose(frame.position, frame.quaternion, frame.scale);
    head.add(frame);
    this.wisps = createHairWisps(new THREE.Vector3(), r, { style: 'loose' });
    this.wisps.layers.enable(GLOW_LAYER);
    frame.add(this.wisps);
  }

  /**
   * All surfaces in the current pose, merged, in a space where an object at the root's
   * position / rotation with scale 1 lines up with the figure (for the particle shape).
   */
  surfaceGeometry() {
    this.root.updateMatrixWorld(true);
    const toRoot = new THREE.Matrix4().compose(this.root.position, this.root.quaternion, _s.set(1, 1, 1)).invert();
    const parts = [];
    const v = new THREE.Vector3();
    for (const mesh of this.meshes) {
      const src = mesh.geometry, pos = src.attributes.position;
      const idx = src.index ? src.index.array : null;
      const n = idx ? idx.length : pos.count;
      const out = new Float32Array(n * 3);
      const cache = new Map();
      for (let i = 0; i < n; i++) {
        const vi = idx ? idx[i] : i;
        let p = cache.get(vi);
        if (!p) {
          v.fromBufferAttribute(pos, vi);
          if (mesh.isSkinnedMesh) mesh.applyBoneTransform(vi, v);
          p = v.applyMatrix4(mesh.matrixWorld).applyMatrix4(toRoot).toArray();
          cache.set(vi, p);
        }
        out.set(p, i * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(out, 3));
      parts.push(g);
    }
    return mergeGeometries(parts);
  }

  // ---- bind pose ----------------------------------------------------------------

  _rootSpace(obj, pos, quat) {
    obj.updateWorldMatrix(true, false);
    _m.multiplyMatrices(_rootInv, obj.matrixWorld).decompose(pos || _p, quat || _q, _s);
  }

  _captureBind() {
    this.root.updateWorldMatrix(true, true);
    _rootInv.copy(this.root.matrixWorld).invert();
    this.bind = new Map();
    for (const bone of Object.values(this.bones)) {
      const pF = new THREE.Vector3(), qF = new THREE.Quaternion();
      this._rootSpace(bone, pF, qF);
      this.bind.set(bone, { local: bone.quaternion.clone(), pos: bone.position.clone(), pF, qF, qFInv: qF.clone().invert() });
    }
  }

  /** F-space axis → the same axis in a bone's local frame at bind. */
  _localAxis(bone, axisF) {
    return axisF.clone().applyQuaternion(this.bind.get(bone).qFInv).normalize();
  }

  _buildRig() {
    const B = this.bones, bind = (b) => this.bind.get(b);
    const pF = (n) => bind(B[n]).pF;

    // Seated hip height: put the femur heads HIP_HEIGHT above the ground.
    const legY = (pF('LeftUpLeg').y + pF('RightUpLeg').y) / 2;
    this.hipsSeat = new THREE.Vector3(pF('Hips').x, this.cfg.HIP_HEIGHT + (pF('Hips').y - legY), pF('Hips').z);
    this.ankleY = (pF('LeftFoot').y + pF('RightFoot').y) / 2;

    // Torso / head bones with their local axes for the F-space x / y / z rotations.
    const chain = (names, split) => names.map((n, i) => B[n] && { bone: B[n], f: split[i], axes: AX.map((a) => this._localAxis(B[n], a)) }).filter(Boolean);
    this.spineChain = chain(['Spine', 'Spine1', 'Spine2'], this.cfg.SPINE_SPLIT);
    this.headChain = chain(['Neck', 'Head'], this.cfg.NECK_SPLIT);
    this.hipsAxis = this._localAxis(B.Hips, AX[0]);

    // Limbs: lengths and rest directions; p0 = where the middle joint goes when it bends.
    const limb = (a, b, c, p0) => {
      const A = pF(a), Bm = pF(b), C = pF(c);
      const u0 = Bm.clone().sub(A).normalize(), l0 = C.clone().sub(Bm).normalize();
      const pole = p0.clone().addScaledVector(u0, -p0.dot(u0)).normalize();
      return { a: B[a], b: B[b], c: B[c], L1: A.distanceTo(Bm), L2: Bm.distanceTo(C), u0, l0, p0: pole, n0: new THREE.Vector3().crossVectors(u0, pole).normalize() };
    };
    const back = new THREE.Vector3(0, 0, 1), fwd = new THREE.Vector3(0, 0, -1);
    this.arms = { L: limb('LeftArm', 'LeftForeArm', 'LeftHand', back), R: limb('RightArm', 'RightForeArm', 'RightHand', back) };
    this.legs = { L: limb('LeftUpLeg', 'LeftLeg', 'LeftFoot', fwd), R: limb('RightUpLeg', 'RightLeg', 'RightFoot', fwd) };
    this.kneePole = { L: new THREE.Vector3(...this.cfg.KNEE_POLE.L), R: new THREE.Vector3(...this.cfg.KNEE_POLE.R) };
    for (const side of ['L', 'R']) {
      const arm = this.arms[side];
      arm.reach = arm.L1 + arm.L2;
      arm.clavicle = B[side === 'L' ? 'LeftShoulder' : 'RightShoulder'];
      if (arm.clavicle) arm.clavAxis = this._localAxis(arm.clavicle, AX[2]);
    }

    // Hands: palm normal at bind, wrist flex axis, finger curl axes.
    this.hands = {};
    for (const side of ['L', 'R']) {
      const P = side === 'L' ? 'Left' : 'Right';
      const hand = B[`${P}Hand`], h = bind(hand).pF;
      const mid = B[`${P}HandMiddle1`] ? pF(`${P}HandMiddle1`) : h.clone().add(this.arms[side].l0);
      const along = mid.clone().sub(h).normalize();
      let palm = new THREE.Vector3(0, -1, 0);
      if (B[`${P}HandIndex1`] && B[`${P}HandPinky1`]) {
        const n = new THREE.Vector3().crossVectors(pF(`${P}HandIndex1`).clone().sub(h), pF(`${P}HandPinky1`).clone().sub(h)).normalize();
        palm = n.dot(_a.set(0, -1, 0)) < 0 ? n.negate() : n;
      }
      const flexAxisF = new THREE.Vector3().crossVectors(along, palm).normalize();
      const fingers = [];
      for (const fname of FINGERS) {
        const joints = [1, 2, 3].map((k) => B[`${P}Hand${fname}${k}`]).filter(Boolean);
        if (!joints.length) continue;
        fingers.push({
          name: fname,
          joints: joints.map((j, k) => {
            const p0 = bind(j).pF, p1 = joints[k + 1] ? bind(joints[k + 1]).pF : null;
            const d = p1 ? p1.clone().sub(p0).normalize() : p0.clone().sub(bind(joints[k - 1] || hand).pF).normalize();
            const n = fname === 'Thumb' ? palm.clone().addScaledVector(along, -0.4) : palm;
            return { bone: j, axis: this._localAxis(j, new THREE.Vector3().crossVectors(d, n).normalize()) };
          }),
        });
      }
      this.hands[side] = { bone: hand, along, palm, flexAxis: this._localAxis(hand, flexAxisF), fingers };
    }
    const tipJoint = ['RightHandIndex3', 'RightHandIndex2', 'RightHandIndex1'].find((n) => B[n]);
    this.tip = tipJoint && { j: B[tipJoint], prev: B[tipJoint.replace(/\d$/, (k) => k - 1)] || B.RightHand };

    // Planted hand: palm flat on the ground, fingers out and back.
    const P = this.cfg.PLANT, ph = this.hands[P];
    const want = new THREE.Vector3(...this.cfg.PALM_DIR);
    if (P === 'R') want.x *= -1;
    want.setY(0).normalize();
    this.plantQ = frameRotation(ph.along, ph.palm, want, new THREE.Vector3(0, -1, 0), new THREE.Quaternion()).multiply(bind(ph.bone).qF);
    this.footQ = {};
    for (const side of ['L', 'R']) {
      const foot = B[side === 'L' ? 'LeftFoot' : 'RightFoot'];
      this.footQ[side] = new THREE.Quaternion().setFromAxisAngle(AX[1], this.cfg.FOOT_YAW[side]).multiply(bind(foot).qF);
    }
  }

  /**
   * Per-vertex sway weight for the hair: 0 on the scalp → 1 at the ends, from each vertex's
   * distance to the middle of the skull in the bind pose.
   */
  _weighHair() {
    if (!this.hairMeshes.length) return;
    const head = this.bind.get(this.bones.Head).pF;
    const centre = new THREE.Vector3(head.x, head.y + 0.085, head.z - 0.01);
    for (const { mesh } of this.hairMeshes) {
      mesh.updateWorldMatrix(true, false);
      const toRoot = new THREE.Matrix4().multiplyMatrices(_rootInv, mesh.matrixWorld);
      const pos = mesh.geometry.attributes.position, n = pos.count;
      const d = new Float32Array(n), v = new THREE.Vector3();
      for (let i = 0; i < n; i++) d[i] = v.fromBufferAttribute(pos, i).applyMatrix4(toRoot).distanceTo(centre);
      const sorted = Float32Array.from(d).sort();
      const r0 = sorted[Math.floor(n * 0.3)], r1 = sorted[Math.floor(n * 0.995)]; // inner 30% (scalp layer) stays put
      const w = new Float32Array(n);
      for (let i = 0; i < n; i++) w[i] = clamp((d[i] - r0) / Math.max(r1 - r0, 1e-4), 0, 1);
      mesh.geometry.setAttribute('aHairSway', new THREE.BufferAttribute(w, 1));
    }
  }

  /** Let the hair blow with the scene's wind (a Wind instance: uniforms uTime, uWindSpeed, uWindStrength). */
  setWind(wind) {
    this.wind = wind;
  }

  _blowHair() {
    if (!this.wind || !this.hairMeshes.length) return;
    const W = this.wind.uniforms, t = W.uTime.value, sp = W.uWindSpeed.value, st = W.uWindStrength.value;
    const p = this.root.position;
    // The grass's own sway + gust at this spot, so hair and meadow move together.
    const sway = Math.sin(t * sp * 1.5 + p.x * 0.3 + p.z * 0.2) * st;
    const gust = Math.sin(t * sp * 0.4 + p.x * 0.08) * st * 0.5;
    const push = (sway + gust) * this.cfg.HAIR.AMOUNT + this.cfg.HAIR.BREEZE; // metres at the tips
    for (const h of this.hairMeshes) {
      _m.copy(h.mesh.matrixWorld).invert();
      // world direction → mesh-local direction; then metres → mesh-local units
      const local = h.uniforms.uHairWind.value.set(1, 0, 0.3).normalize().transformDirection(_m);
      const metresToLocal = this.root.scale.x / h.mesh.matrixWorld.getMaxScaleOnAxis();
      local.multiplyScalar(push * metresToLocal);
      h.uniforms.uHairTime.value = t;
    }
  }

  // ---- posing -------------------------------------------------------------------

  /** Set a bone's root-space rotation. */
  _setQF(bone, qF) {
    this._rootSpace(bone.parent, null, _q2);
    bone.quaternion.copy(_q2.invert().multiply(qF));
  }

  /** Bind-local rotation followed by rotations about bind-frame axes. */
  _rotLocal(bone, axes, angles, f = 1) {
    const q = bone.quaternion.copy(this.bind.get(bone).local);
    for (let i = 0; i < 3; i++) if (angles[i]) q.multiply(_q.setFromAxisAngle(axes[i], angles[i] * f));
  }

  /** Two-bone IK: put limb's end joint at `target` (root space), middle joint towards `pole`. */
  _solve(limb, target, pole) {
    const { L1, L2 } = limb;
    const H = new THREE.Vector3();
    this._rootSpace(limb.a, H);
    const toT = _b.copy(target).sub(H);
    const d = clamp(toT.length(), Math.abs(L1 - L2) + 1e-3, L1 + L2 - 1e-3);
    const dir = toT.normalize();
    const side = _c.copy(pole).addScaledVector(dir, -pole.dot(dir));
    if (side.lengthSq() < 1e-8) side.copy(limb.p0);
    side.normalize();
    const cosA = clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
    const u1 = new THREE.Vector3().copy(dir).multiplyScalar(cosA).addScaledVector(side, Math.sqrt(1 - cosA * cosA));
    const mid = H.clone().addScaledVector(u1, L1);
    const l1 = H.addScaledVector(dir, d).sub(mid).normalize();
    const n1 = new THREE.Vector3().crossVectors(u1, side).normalize();

    const qa = frameRotation(limb.u0, limb.p0, u1, side, new THREE.Quaternion());
    this._setQF(limb.a, qa.multiply(this.bind.get(limb.a).qF));
    const qb = frameRotation(limb.l0, limb.n0, l1, n1, new THREE.Quaternion());
    this._setQF(limb.b, qb.multiply(this.bind.get(limb.b).qF));
  }

  _apply(time = 0) {
    const c = this.cur, B = this.bones, bind = (b) => this.bind.get(b);
    this.root.updateWorldMatrix(true, false);
    _rootInv.copy(this.root.matrixWorld).invert();

    // Pelvis: seated and rolled back.
    const hips = B.Hips;
    hips.quaternion.copy(bind(hips).local).multiply(_q.setFromAxisAngle(this.hipsAxis, this.cfg.PELVIS_TILT));
    hips.parent.updateWorldMatrix(true, false);
    _m.multiplyMatrices(_rootInv, hips.parent.matrixWorld).invert();
    hips.position.copy(this.hipsSeat).applyMatrix4(_m);

    // Torso and head.
    const breath = Math.sin(time * 1.5 + this.phase) * 0.012;
    const torso = [c.lean - this.cfg.PELVIS_TILT + breath, c.twist, c.sway];
    for (const s of this.spineChain) this._rotLocal(s.bone, s.axes, torso, s.f);
    const head = [c.headPitch - breath * 0.6, c.headYaw - c.twist, c.headTilt];
    for (const s of this.headChain) this._rotLocal(s.bone, s.axes, head, s.f);

    // Legs: ankles planted, feet flat.
    for (const side of ['L', 'R']) {
      const [x, z] = this.cfg.FEET[side];
      this._solve(this.legs[side], _d.set(x, this.ankleY, z), this.kneePole[side]);
      this._setQF(this.legs[side].c, this.footQ[side]);
    }

    // Arms. The right shoulder lifts a little as he reaches.
    const point = clamp(c.point, 0, 1);
    for (const side of ['L', 'R']) {
      const arm = this.arms[side];
      if (arm.clavicle) {
        const lift = side === 'R' ? 0.16 * point : 0;
        arm.clavicle.quaternion.copy(bind(arm.clavicle).local);
        if (lift) arm.clavicle.quaternion.multiply(_q.setFromAxisAngle(arm.clavAxis, lift));
      }
      this._solve(arm, this.handCur[side], this.pole[side]);
    }

    // Hands: one planted palm-down; the other droops at rest (the right opens and points
    // while reaching).
    const plant = this.cfg.PLANT, free = plant === 'L' ? 'R' : 'L';
    this._setQF(this.hands[plant].bone, this.plantQ);
    const F = this.hands[free];
    F.bone.quaternion.copy(bind(F.bone).local).multiply(
      _q.setFromAxisAngle(F.flexAxis, THREE.MathUtils.lerp(this.cfg.WRIST.rest, this.cfg.WRIST.point, free === 'R' ? point : 0)));
    const C = this.cfg.CURL;
    for (const side of ['L', 'R']) {
      const amt = side === plant ? 0.25 : 1;
      this.hands[side].fingers.forEach((fg) => {
        const fi = FINGERS.indexOf(fg.name);
        fg.joints.forEach((j, k) => {
          let a;
          if (fg.name === 'Thumb') a = C.thumb[Math.min(k, 1)] * (1 + 0.6 * point * (side === 'R'));
          else a = THREE.MathUtils.lerp(C.relaxed[fi - 1], C.point[fi - 1], side === 'R' ? point : 0) * (k === 0 ? 0.8 : 1);
          j.bone.quaternion.copy(bind(j.bone).local).multiply(_q.setFromAxisAngle(j.axis, a * amt));
        });
      });
    }
  }

  /** Ease towards the pose / hand targets. */
  update(dt, time) {
    this._blowHair();
    if (this.spirit) {
      this.spirit.uniforms.uTime.value = time;
      if (this.wisps) {
        blowWisps(this.wisps, this.wind, time, this.root.scale.x);
        this.wisps.material.uniforms.uGlow.value = this.uniforms.uGlow.value;
      }
    }
    const k = 1 - Math.exp(-dt * this.ease);
    for (const key in this.pose) this.cur[key] += (this.pose[key] - this.cur[key]) * k;
    this.handCur.L.lerp(this.handTarget.L, k);
    this.handCur.R.lerp(this.handTarget.R, k);
    this._apply(time);
  }

  /** Jump straight to the target pose. */
  snap() {
    Object.assign(this.cur, this.pose);
    this.handCur.L.copy(this.handTarget.L);
    this.handCur.R.copy(this.handTarget.R);
    this._apply(0);
  }

  /** Recolour the checked shirt: a name from this.cfg.SHIRTS, {base, stripe}, or null for the original. */
  setShirt(choice) {
    const c = typeof choice === 'string' ? this.cfg.SHIRTS[choice] : choice;
    this.uniforms.uShirtOn.value = c ? 1 : 0;
    if (!c) return;
    this.uniforms.uShirtBase.value.setRGB(...c.base);
    this.uniforms.uShirtStripe.value.setRGB(...c.stripe);
  }

  // ---- story API (same as Figure) --------------------------------------------------

  setGround(y) {
    this.uniforms.uGroundY.value = y;
    this.uniforms.uHeight.value = this.root.scale.y;
  }

  setPresence(v) {
    this.uniforms.uPresence.value = v;
    if (this.wisps) this.wisps.material.uniforms.uPresence.value = v;
    this.root.visible = v > 0.003;
  }

  /** 0 = day, 1 = night: his own light rig dims to moonlight. */
  setNight(v) {
    this.night = v;
    for (const m of this._lightMix) m.u.lerpColors(m.day, m.night, v);
  }

  /**
   * Light falling on him from the figure of light beside him.
   * @param {THREE.Vector3} worldPos where her light comes from
   * @param {number} amount 0..1 (how much of her is there)
   */
  setHerLight(worldPos, amount) {
    const H = this.cfg.HER_LIGHT;
    this.uniforms.uHerPos.value.copy(worldPos);
    this.uniforms.uHerLight.value.setRGB(...H.color).multiplyScalar(amount * THREE.MathUtils.lerp(H.day, H.night, this.night));
  }

  toParent(v, out = new THREE.Vector3()) {
    return out.copy(v).multiply(this.root.scale).applyQuaternion(this.root.quaternion).add(this.root.position);
  }

  fromParent(v, out = new THREE.Vector3()) {
    return out.copy(v).sub(this.root.position).applyQuaternion(_q.copy(this.root.quaternion).invert()).divide(this.root.scale);
  }

  _posF(bone, out) {
    this.root.updateWorldMatrix(true, false);
    _rootInv.copy(this.root.matrixWorld).invert();
    this._rootSpace(bone, out);
    return out;
  }

  /** Root-local position of the head pivot (base of the skull). */
  headLocal(out = new THREE.Vector3()) {
    return this._posF(this.bones.Head, out);
  }

  lookAngles(pointLocal) {
    const h = this.headLocal(_a);
    const v = _b.copy(pointLocal).sub(h);
    v.y -= 0.09; // eyes sit above the pivot
    return { yaw: Math.atan2(-v.x, -v.z), pitch: Math.atan2(v.y, Math.hypot(v.x, v.z)) };
  }

  /** Root-local shoulder joint (where the IK chain starts). */
  shoulderLocal(side, out = new THREE.Vector3()) {
    return this._posF(this.arms[side].a, out);
  }

  armReach(side) {
    return this.arms[side].reach;
  }

  /** Root-local centre of a hand. */
  handLocal(side, out = new THREE.Vector3()) {
    const P = side === 'L' ? 'Left' : 'Right';
    return this._posF(this.bones[`${P}HandMiddle1`] || this.bones[`${P}Hand`], out);
  }

  /** Root-local point just above his right index fingertip (where the butterfly lands). */
  touchLocal(out = new THREE.Vector3()) {
    if (!this.tip) return this.handLocal('R', out);
    const tip = this._posF(this.tip.j, out);
    const prev = this._posF(this.tip.prev, _c);
    return tip.addScaledVector(_d.copy(tip).sub(prev).normalize(), 0.024).add(_d.set(0, 0.022, 0));
  }
}
