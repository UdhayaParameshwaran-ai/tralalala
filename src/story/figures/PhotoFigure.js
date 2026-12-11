// The young woman as a real person turned into light — from a photo or a video clip.
//
// A real silhouette is what makes the reference pictures look real: true proportions,
// real hair, real motion. So she is a picture (or a video) of a real woman, keyed out of
// its background and drawn as solid white on a card standing in the meadow (always turned
// to the camera). The bloom pass (src/post/Glow.js) turns the white into light.
//
// What works as a source (PHOTO_FIGURE.SRC, a file in /public):
//   KEY 'alpha' — a cut-out: PNG with a transparent background, or a WebM video with alpha
//   KEY 'dark'  — a backlit silhouette: a dark figure against a bright sky (sunset photos)
//   KEY 'light' — a bright figure against a dark background
// A video (.mp4 / .webm) plays muted and looped: her hair and her movements are real.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLOW_LAYER } from '../../post/Glow.js';
import { NOISE } from './figureMaterial.js';

export const PHOTO_FIGURE = {
  SRC: null, // e.g. '/her/her.mp4' or '/her/her.png'
  KEY: 'dark', // 'alpha' | 'dark' | 'light' (see above)
  THRESHOLD: 0.5, // brightness where the figure ends and the background begins (dark / light keys)
  SOFT: 0.06, // softness of that edge
  // A backlit picture is often bright sky above and a darker field below: below the
  // horizon line v (from the bottom of the picture) use a lower threshold. [v, threshold] or null
  HORIZON: null,
  // How she is lit: 0 = solid white light; 1 = a real backlit person — her outline and every
  // strand of hair bright, the inside of her softer and a little see-through.
  RIM: 0,
  RIM_WIDTH: 0.012, // how far in from her outline the bright rim reaches (fraction of the picture)
  FADE_BOTTOM: 0, // fraction of the card's height that fades out at its bottom edge
  CROP: [0, 0, 1, 1], // part of the picture that holds her: u0, v0, u1, v1 (v from the bottom)
  HEIGHT: 0.95, // how tall that part is in the meadow, metres (sitting ≈ 0.9, standing ≈ 1.65)
  ANCHOR: [0.5, 0], // the point of that part that sits on the ground under her (u, v)
  MIRROR: false, // flip her so she faces the other way
  CLIP: null, // a video: the part to loop, [start, end] in seconds (null = all of it)
  // A video where the camera drifts: follow her. Each frame the top of her head is found
  // (the highest pixels darker than THRESHOLD inside WINDOW) and the crop moves with it.
  // REF = where that point is on the clip's first frame (the frame CROP was measured on).
  // { WINDOW: [u0, v0, u1, v1], THRESHOLD, REF: [u, v] } or null
  TRACK: null,
  // 'white' = she is drawn as white light (a silhouette source); 'image' = the picture's own
  // shading and colour are kept (a source that is already a glowing woman), tinted by TINT.
  COLOR: 'white',
  TINT: 0.5, // 'image': how far her colours turn to lilac white (0 = as in the picture)
  BRIGHT: 1.05, // 'image': brightness
  // Her hair moves in the breeze: the part of the picture that is hair, [u0, v0, u1, v1]
  // (v from the bottom), and how far it sways (fraction of the picture). null = still.
  HAIR: null,
  SWAY: 0.006,
  DETAIL: 0.1, // how much of the picture's own shading stays in the white (0 = pure white)
  SEAT: 0.12, // fraction of her height that melts into the grass
  RIGHT: undefined, // how far to his right she sits (m); default ACT2.WOMAN.right — e.g. more room for her legs
  GLOW: 0.7, // strength of the bloom around her (the picture may already have its own glow)
  // Volume: her picture is shaped into a rounded relief (thickest in the middle of her body,
  // thin at her outline) and lit softly, so she looks solid as the camera moves round her.
  DEPTH: 0, // how far her middle stands out, as a fraction of her height (0 = a flat card)
  ROUND: 0.09, // how wide the rounded edge is, as a fraction of her width
  SHADE: 0.25, // how much the scene light shapes her (0 = none)
  TURN: 1, // how much of the way she turns to face the camera (1 = always facing it)
  GLOW_ABOVE: 0, // the bloom starts this high above the ground (m): nothing glows up through the grass
  MASK_COLUMNS: 96, // resolution of the shape the butterfly's particles gather into
};

const vertexShader = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vNormalW;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormalW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const fragmentShader = /* glsl */ `
uniform sampler2D uMap;
uniform vec4 uCrop;
uniform float uFadeBottom, uRim, uRimWidth, uImage, uTint, uBright, uSway, uTime, uShade, uGlowPass, uGlowAbove;
uniform vec3 uLightDir;
varying vec3 vNormalW;
uniform vec4 uHair;
uniform vec4 uHead; // neck pivot (u, v), head radius, turn (radians)
uniform vec3 uHeadAt; // head centre (u, v), how far it lifts
uniform float uAspect; // picture width / height
uniform vec2 uHorizon;
uniform float uThreshold, uSoft, uDetail, uPresence, uGlow, uGroundY, uHeight, uSeat, uClipFade;
varying vec2 vUv;
varying vec3 vWorldPos;
${NOISE}
void main() {
  vec2 uv = mix(uCrop.xy, uCrop.zw, vUv);
  if (uSway > 0.0) {
    // hair in the breeze: the ends move most, the roots hardly at all
    float inX = smoothstep(uHair.x, uHair.x + 0.04, uv.x) * (1.0 - smoothstep(uHair.z - 0.04, uHair.z, uv.x));
    float down = clamp((uHair.w - uv.y) / (uHair.w - uHair.y), 0.0, 1.0);
    float w = inX * down * down * (1.0 - smoothstep(uHair.y + 0.04, uHair.y - 0.02, uv.y));
    float gust = 0.6 + 0.4 * sin(uTime * 0.37);
    uv.x += uSway * w * gust * (0.7 * sin(uTime * 1.3 + uv.y * 9.0) + 0.3 * sin(uTime * 2.3 + uv.y * 21.0));
    uv.y += uSway * 0.3 * w * sin(uTime * 1.7 + uv.x * 13.0);
  }
  if (uHead.w != 0.0) {
    // her head turns up towards the moon: the head (and the hair at it) rotates about her
    // neck and lifts a little; her shoulders and back stay where they are
    vec2 asp = vec2(uAspect, 1.0);
    float dh = length((uv - uHeadAt.xy) * asp);
    float wHead = (1.0 - smoothstep(uHead.z * 0.8, uHead.z * 1.35, dh)) * smoothstep(uHead.y - 0.03, uHead.y + 0.03, uv.y);
    float ang = -uHead.w * wHead;
    vec2 p = (uv - uHead.xy) * asp;
    p = vec2(cos(ang) * p.x - sin(ang) * p.y, sin(ang) * p.x + cos(ang) * p.y);
    uv = uHead.xy + p / asp;
    uv.y -= uHeadAt.z * wHead;
  }
  vec4 t = texture2D(uMap, uv);
  float lum = dot(t.rgb, vec3(0.2126, 0.7152, 0.0722));
  float thr = mix(uHorizon.y, uThreshold, smoothstep(uHorizon.x - 0.03, uHorizon.x + 0.03, uv.y));
#if defined(KEY_ALPHA)
  #define MASK(s) (s).a
  float m = t.a;
  float shade = lum;
#elif defined(KEY_DARK)
  #define MASK(s) (1.0 - smoothstep(thr - uSoft, thr + uSoft, dot((s).rgb, vec3(0.2126, 0.7152, 0.0722))))
  float m = 1.0 - smoothstep(thr - uSoft, thr + uSoft, lum);
  float shade = 1.0 - lum / max(thr, 0.01); // the darkest parts are the most solid
#else
  #define MASK(s) smoothstep(thr - uSoft, thr + uSoft, dot((s).rgb, vec3(0.2126, 0.7152, 0.0722)))
  float m = smoothstep(thr - uSoft, thr + uSoft, lum);
  float shade = lum;
#endif
  // the same noise dissolve as the other figures (she appears out of the light)
  float n = vnoise(vWorldPos * 1.6) * 0.65 + vnoise(vWorldPos * 5.0) * 0.35;
  float edge = uPresence * 1.2 - 0.1 - n;
  if (edge < 0.0) discard;
  float gy = clamp((vWorldPos.y - uGroundY) / uHeight, 0.0, 1.0);
  float a = m * smoothstep(0.0, uSeat, gy) * uClipFade * smoothstep(0.0, uFadeBottom + 1e-4, vUv.y);
  if (uGlowPass > 0.5) a *= smoothstep(uGlowAbove, uGlowAbove + 0.12, (vWorldPos.y - uGroundY) / uHeight);
  if (a < 0.01) discard;
  float flash = clamp(uGlow + (1.0 - smoothstep(0.0, 0.1, edge)) * step(uPresence, 0.995), 0.0, 1.0);
  vec3 col = vec3(1.0) - vec3(0.1, 0.08, 0.02) * uDetail * clamp(shade, 0.0, 1.0); // over-exposed white
  if (uImage > 0.5) {
    // the picture's own light: her shading, hair and folds, turned a little towards lilac white
    vec3 c = mix(t.rgb, vec3(lum) * vec3(0.95, 0.92, 1.08), uTint) * uBright;
    // On black, the picture's soft edges are dimmed by the black around them: show them in
    // the colour of her light instead, so her outline glows rather than darkens.
    c = mix(vec3(0.9, 0.88, 1.0), c, smoothstep(thr + 0.05, thr + 0.45, lum));
    col = pow(clamp(c, 0.0, 1.0), vec3(2.2)); // the picture is sRGB; the output is converted back
  }
  if (uShade > 0.0) {
    // her volume: lit softly from the scene's light, and brighter where she curves away
    // from us (her light shows most at her edges, like light through a lampshade)
    vec3 nrm = normalize(vNormalW) * (gl_FrontFacing ? 1.0 : -1.0);
    vec3 view = normalize(cameraPosition - vWorldPos);
    float lit = 0.5 + 0.5 * dot(nrm, normalize(uLightDir));
    float edgeLight = pow(1.0 - clamp(abs(dot(nrm, view)), 0.0, 1.0), 2.0);
    col *= mix(1.0, 0.72 + 0.4 * lit, uShade);
    col += vec3(0.85, 0.82, 1.0) * edgeLight * uShade * 0.4 * m;
  }
  if (uRim > 0.0) {
    // rim light: how much of her is missing around this point (8 taps, two rings)
    float miss = 0.0;
    for (int i = 0; i < 8; i++) {
      float ang = float(i) * 0.7854;
      vec2 o = vec2(cos(ang), sin(ang) * 1.78) * uRimWidth;
      miss += 1.0 - MASK(texture2D(uMap, uv + o));
      miss += 1.0 - MASK(texture2D(uMap, uv + o * 2.2));
    }
    float rim = clamp(miss / 6.0, 0.0, 1.0);
    vec3 inner = vec3(0.78, 0.76, 1.0);
    col = mix(col, mix(inner, vec3(1.0), rim), uRim);
    a *= mix(1.0, 0.62 + 0.38 * rim, uRim);
  }
  gl_FragColor = vec4(mix(col, vec3(1.0), flash), clamp(a + flash * m, 0.0, 1.0));
  #include <colorspace_fragment>
}`;

const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();

/** Load an image or a video (resolves once its first frame can be read). */
function loadSource(src, clip) {
  const isVideo = /\.(mp4|webm|mov|m4v)(\?|$)/i.test(src);
  return new Promise((resolve, reject) => {
    if (isVideo) {
      const v = document.createElement('video');
      Object.assign(v, { src, muted: true, loop: true, playsInline: true, crossOrigin: 'anonymous', preload: 'auto' });
      v.addEventListener('loadeddata', () => {
        const done = () => resolve({ el: v, w: v.videoWidth, h: v.videoHeight, video: true });
        if (!clip) return done();
        v.addEventListener('seeked', done, { once: true }); // start on the clip's first frame
        v.currentTime = clip[0];
      }, { once: true });
      v.addEventListener('error', () => reject(new Error(`could not load ${src}`)), { once: true });
      v.load();
    } else {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve({ el: img, w: img.naturalWidth, h: img.naturalHeight, video: false });
      img.onerror = () => reject(new Error(`could not load ${src}`));
      img.src = src;
    }
  });
}

export class PhotoFigure {
  /** @param {Partial<typeof PHOTO_FIGURE>} [cfg] */
  static async load(cfg = {}) {
    const c = { ...PHOTO_FIGURE, ...cfg };
    if (!c.SRC) throw new Error('PHOTO_FIGURE.SRC is not set');
    return new PhotoFigure(await loadSource(c.SRC, c.CLIP), c);
  }

  constructor(source, cfg) {
    this.isPhoto = true;
    this.glowScale = cfg.GLOW;
    this.cfg = cfg;
    this.source = source;
    const [u0, v0, u1, v1] = cfg.CROP;
    const H = cfg.HEIGHT, W = H * ((u1 - u0) * source.w) / ((v1 - v0) * source.h);
    const ay = cfg.ANCHOR[1], ax = cfg.MIRROR ? 1 - cfg.ANCHOR[0] : cfg.ANCHOR[0]; // ANCHOR is measured on the picture as it is
    this.size = { W, H, x0: -ax * W, y0: -ay * H };

    const tex = source.video ? new THREE.VideoTexture(source.el) : new THREE.Texture(source.el);
    tex.colorSpace = THREE.NoColorSpace; // the key works on the picture's own (sRGB) values
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    this.texture = tex;

    const key = cfg.KEY === 'alpha' ? 'KEY_ALPHA' : cfg.KEY === 'light' ? 'KEY_LIGHT' : 'KEY_DARK';
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: tex },
        uCrop: { value: new THREE.Vector4(cfg.MIRROR ? u1 : u0, v0, cfg.MIRROR ? u0 : u1, v1) },
        uThreshold: { value: cfg.THRESHOLD }, uSoft: { value: cfg.SOFT }, uDetail: { value: cfg.DETAIL },
        uPresence: { value: 1 }, uGlow: { value: 0 }, uTime: { value: 0 }, uClipFade: { value: 1 },
        uFadeBottom: { value: cfg.FADE_BOTTOM ?? 0 }, uRim: { value: cfg.RIM ?? 0 },
        uImage: { value: cfg.COLOR === 'image' ? 1 : 0 }, uTint: { value: cfg.TINT ?? 0.5 }, uBright: { value: cfg.BRIGHT ?? 1 },
        uHair: { value: new THREE.Vector4(...(cfg.HAIR ?? [0, 0, 1, 1])) }, uSway: { value: cfg.HAIR ? cfg.SWAY ?? 0.006 : 0 }, uRimWidth: { value: cfg.RIM_WIDTH ?? 0.012 },
        uHorizon: { value: new THREE.Vector2(...(cfg.HORIZON ?? [-1, cfg.THRESHOLD])) },
        uGroundY: { value: 0 }, uHeight: { value: 4.5 }, uSeat: { value: cfg.SEAT },
        uShade: { value: cfg.DEPTH > 0 ? cfg.SHADE ?? 0.25 : 0 }, uLightDir: { value: new THREE.Vector3(-0.5, 0.8, 0.4) },
        uGlowPass: { value: 0 }, uGlowAbove: { value: cfg.GLOW_ABOVE ?? 0 },
        uHead: { value: new THREE.Vector4(...(cfg.HEAD ? [cfg.HEAD[0], cfg.HEAD[1], cfg.HEAD[4], 0] : [0, 0, 0, 0])) },
        uAspect: { value: source.w / source.h },
        uHeadAt: { value: new THREE.Vector3(...(cfg.HEAD ? [cfg.HEAD[2], cfg.HEAD[3], 0] : [0, 0, 0])) },
      },
      defines: { [key]: '' },
      vertexShader, fragmentShader,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });

    const geo = cfg.DEPTH > 0 ? this._relief() : new THREE.PlaneGeometry(W, H);
    geo.translate(this.size.x0 + W / 2, this.size.y0 + H / 2, 0);
    this.root = new THREE.Group();
    const card = new THREE.Mesh(geo, this.material);
    card.renderOrder = 21; // after the meadow, so the grass in front of her hides her
    card.frustumCulled = false;
    card.layers.enable(GLOW_LAYER); // the bloom pass blurs her into light
    // In the bloom pass (only the glow layer is drawn) leave out what the grass hides.
    card.onBeforeRender = (r, sc, camera) => {
      this.material.uniforms.uGlowPass.value = camera.layers.mask === 1 << GLOW_LAYER ? 1 : 0;
    };
    this.root.add(card);
    this.card = card;

    // Same shape as the other figures, for the story.
    this.pose = {};
    this.rest = {};
    this.handTarget = { L: new THREE.Vector3(), R: new THREE.Vector3() };
  }

  /**
   * A still picture is brought to life a little: she breathes, and the story can lean her
   * (pose.lean: + = towards him, i.e. her top to the viewer's left) and lift her (pose.lift,
   * e.g. sitting up as she laughs). A video moves by itself.
   */
  update(dt, time) {
    this.material.uniforms.uTime.value = time;
    const k = 1 - Math.exp(-dt * 4), p = this.pose, c = (this._cur ??= { lean: 0, lift: 0 });
    c.lean += ((p.lean ?? 0) - c.lean) * k;
    c.lift += ((p.lift ?? 0) - c.lift) * k;
    const breath = Math.sin(time * 1.4 + 1.7);
    this.card.rotation.z = c.lean + breath * 0.004;
    // her head turning up towards the moon (pose.look 0..1); in the picture as it is, the
    // moon side is away from him, so the turn flips with the mirror
    c.look = (c.look ?? 0) + ((p.look ?? 0) - (c.look ?? 0)) * k;
    if (this.cfg.HEAD) {
      const turn = this.cfg.HEAD_TURN ?? 0.16, side = this.cfg.MIRROR ? 1 : -1;
      this.material.uniforms.uHead.value.w = side * turn * c.look;
      this.material.uniforms.uHeadAt.value.z = (this.cfg.HEAD_LIFT ?? 0.006) * c.look;
    }
    this.card.scale.set(1 - breath * 0.002, 1 + breath * 0.006 + c.lift, 1);

    this._track(dt);

    // A video clip loops on its chosen part; she fades a little across the jump.
    const clip = this.cfg.CLIP, el = this.source.el;
    if (this.source.video && !clip) this._kick(el.currentTime, dt);
    if (this.source.video && clip) {
      const t = el.currentTime, [a, b] = clip, f = 0.45;
      if (t >= b - 0.04 || t < a - 0.2) el.currentTime = a;
      this._kick(t, dt);
      const s = (e0, e1, x) => { const q = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return q * q * (3 - 2 * q); };
      this.material.uniforms.uClipFade.value = 0.3 + 0.7 * s(a, a + f, t) * s(b, b - f, t);
    }
  }

  /** Follow her through a drifting camera (cfg.TRACK): move the crop with the top of her head. */
  _track(dt) {
    const T = this.cfg.TRACK;
    if (!T || !this.source.video || !this.root.visible) return;
    this._trackT = (this._trackT ?? 0) + dt;
    if (this._trackT < 1 / 20) return;
    this._trackT = 0;
    const s = this.source, [w0, v0, w1, v1] = T.WINDOW, cw = 120, ch = Math.round(cw * ((v1 - v0) * s.h) / ((w1 - w0) * s.w));
    if (!this._tc) { this._tc = document.createElement('canvas'); this._tc.width = cw; this._tc.height = ch; this._tg = this._tc.getContext('2d', { willReadFrequently: true }); }
    const g = this._tg;
    g.drawImage(s.el, w0 * s.w, (1 - v1) * s.h, (w1 - w0) * s.w, (v1 - v0) * s.h, 0, 0, cw, ch);
    const px = g.getImageData(0, 0, cw, ch).data, thr = T.THRESHOLD * 255;
    const dark = (i) => 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2] < thr;
    let top = -1;
    for (let y = 0; y < ch && top < 0; y++) { let n = 0; for (let x = 0; x < cw; x++) if (dark((y * cw + x) * 4)) n++; if (n >= 2) top = y; }
    if (top < 0) return;
    let sx = 0, n = 0;
    const band = Math.max(2, Math.round(ch * 0.06));
    for (let y = top; y < Math.min(ch, top + band); y++) for (let x = 0; x < cw; x++) if (dark((y * cw + x) * 4)) { sx += x; n++; }
    const u = w0 + (sx / n + 0.5) / cw * (w1 - w0), v = v1 - (top + 0.5) / ch * (v1 - v0);
    const d = (this._shift ??= new THREE.Vector2(u - T.REF[0], v - T.REF[1]));
    d.x += (u - T.REF[0] - d.x) * 0.5;
    d.y += (v - T.REF[1] - d.y) * 0.5;
    const [a0, b0, a1, b1] = this.cfg.CROP, m = this.cfg.MIRROR;
    this.material.uniforms.uCrop.value.set((m ? a1 : a0) + d.x, b0 + d.y, (m ? a0 : a1) + d.x, b1 + d.y);
  }

  /** Some browsers leave an off-screen video stuck on a frame: nudge it if it stops moving. */
  _kick(t, dt) {
    const el = this.source.el;
    if (!this.root.visible || el.seeking) { this._still = 0; return; }
    this._still = t === this._lastT ? (this._still ?? 0) + dt : 0;
    this._lastT = t;
    if (this._still > 0.6) { this._still = 0; el.play().catch(() => {}); }
  }

  /**
   * A plane bent into her shape: each point stands out by how far it is inside her outline
   * (a rounded edge ROUND wide, then flat), so the middle of her is DEPTH thick.
   */
  _relief() {
    const { W, H } = this.size, c = this.cfg;
    const cols = 120, rows = Math.max(2, Math.round(cols * H / W));
    const { m } = this._mask(cols, rows);
    // distance (in cells) from each inside cell to the outline: two-pass chamfer
    const INF = 1e6, d = new Float32Array(cols * rows);
    for (let i = 0; i < d.length; i++) d[i] = m[i] > 0.5 ? INF : 0;
    const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows ? 0 : d[y * cols + x]);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const i = y * cols + x; if (!d[i]) continue;
      d[i] = Math.min(d[i], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + 1.414, at(x + 1, y - 1) + 1.414);
    }
    for (let y = rows - 1; y >= 0; y--) for (let x = cols - 1; x >= 0; x--) {
      const i = y * cols + x; if (!d[i]) continue;
      d[i] = Math.min(d[i], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + 1.414, at(x - 1, y + 1) + 1.414);
    }
    const R = Math.max(1, c.ROUND * cols), depth = c.DEPTH * H;
    // height: rises gently from her outline (no steep step there, which the grid would show
    // as jagged stairs), then blurred so the surface and its light are smooth
    let h = new Float32Array(cols * rows);
    for (let i = 0; i < h.length; i++) { const t = Math.min(1, d[i] / R); h[i] = t * t * (3 - 2 * t); }
    const tmp = new Float32Array(h.length);
    for (let pass = 0; pass < 4; pass++) {
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        let s = 0, n = 0;
        for (let k = -1; k <= 1; k++) { const xx = x + k; if (xx >= 0 && xx < cols) { s += h[y * cols + xx]; n++; } }
        tmp[y * cols + x] = s / n;
      }
      for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
        let s = 0, n = 0;
        for (let k = -1; k <= 1; k++) { const yy = y + k; if (yy >= 0 && yy < rows) { s += tmp[yy * cols + x]; n++; } }
        h[y * cols + x] = s / n;
      }
    }
    const geo = new THREE.PlaneGeometry(W, H, cols - 1, rows - 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      // plane vertices run left→right, top→bottom; the mask is the picture as it is
      const col = i % cols, row = Math.floor(i / cols);
      const pc = c.MIRROR ? cols - 1 - col : col;
      pos.setZ(i, depth * h[row * cols + pc]);
    }
    geo.computeVertexNormals();
    return geo;
  }

  /** The direction the scene's main light comes from (world space), for her shading. */
  setLight(dir) {
    this.material.uniforms.uLightDir.value.copy(dir);
  }

  snap() {}

  setWind() {}

  /** Turn to face the camera (about the vertical axis only). */
  faceCamera(camera) {
    const cam = _v.setFromMatrixPosition(camera.matrixWorld);
    this.root.parent?.worldToLocal(cam);
    const face = Math.atan2(cam.x - this.root.position.x, cam.z - this.root.position.z);
    const base = (this._baseYaw ??= face); // where she faced when she first appeared
    let diff = face - base;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    this.root.rotation.y = base + diff * (this.cfg.TURN ?? 1);
  }

  setGround(y) {
    this.material.uniforms.uGroundY.value = y;
    this.material.uniforms.uHeight.value = this.root.scale.y;
  }

  setPresence(v) {
    this.material.uniforms.uPresence.value = v;
    const on = v > 0.003;
    this.root.visible = on;
    // A video only plays while she is there.
    if (this.source.video) {
      const el = this.source.el;
      if (on && el.paused) el.play().catch(() => {});
      else if (!on && !el.paused) el.pause();
    }
  }

  toParent(v, out = new THREE.Vector3()) {
    return out.copy(v).multiply(this.root.scale).applyQuaternion(this.root.quaternion).add(this.root.position);
  }

  fromParent(v, out = new THREE.Vector3()) {
    return out.copy(v).sub(this.root.position).applyQuaternion(_q.copy(this.root.quaternion).invert()).divide(this.root.scale);
  }

  /** Her mask (0..1 per cell) read from the picture's current frame, `cols` cells across. */
  _mask(cols, rowsWanted) {
    const c = this.cfg, s = this.source;
    const [u0, v0, u1, v1] = c.CROP;
    const rows = rowsWanted ?? Math.max(2, Math.round(cols * this.size.H / this.size.W));
    const cv = document.createElement('canvas');
    cv.width = cols;
    cv.height = rows;
    const g = cv.getContext('2d', { willReadFrequently: true });
    // crop (v from the bottom) → canvas rows from the top
    g.drawImage(s.el, u0 * s.w, (1 - v1) * s.h, (u1 - u0) * s.w, (v1 - v0) * s.h, 0, 0, cols, rows);
    const px = g.getImageData(0, 0, cols, rows).data;
    const m = new Float32Array(cols * rows);
    const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let i = 0; i < cols * rows; i++) {
      const v = v1 - (Math.floor(i / cols) + 0.5) / rows * (v1 - v0); // picture v of this cell
      const thr = c.HORIZON && v < c.HORIZON[0] ? c.HORIZON[1] : c.THRESHOLD;
      const lum = (0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]) / 255;
      const k = c.KEY === 'alpha' ? px[i * 4 + 3] / 255
        : c.KEY === 'light' ? smooth(thr - c.SOFT, thr + c.SOFT, lum)
          : 1 - smooth(thr - c.SOFT, thr + c.SOFT, lum);
      const fy = 1 - (Math.floor(i / cols) + 0.5) / rows; // 0 at the card's bottom
      m[i] = k * (c.FADE_BOTTOM ? Math.min(1, fy / c.FADE_BOTTOM) : 1);
    }
    return { m, cols, rows };
  }

  /**
   * Her shape as triangles (one small square per filled cell of the mask), in a space
   * where an object at the root's position / rotation with scale 1 lines up with her:
   * the butterfly's particles gather into exactly her outline.
   */
  surfaceGeometry() {
    const { m, cols, rows } = this._mask(this.cfg.MASK_COLUMNS);
    const { W, H, x0, y0 } = this.size, cw = W / cols, ch = H / rows;
    const seatH = this.cfg.SEAT * 0.5 * H;
    const pos = [];
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        if (m[r * cols + col] < 0.5) continue;
        const cx = this.cfg.MIRROR ? cols - 1 - col : col;
        const x = x0 + cx * cw, y = y0 + (rows - 1 - r) * ch;
        if (y < y0 + seatH) continue; // the part hidden in the grass
        pos.push(x, y, 0, x + cw, y, 0, x + cw, y + ch, 0, x, y, 0, x + cw, y + ch, 0, x, y + ch, 0);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    // root-local, scaled like the root (the particle figure has scale 1)
    this.root.updateMatrixWorld(true);
    const toRoot = new THREE.Matrix4().compose(this.root.position, this.root.quaternion, new THREE.Vector3(1, 1, 1)).invert();
    if (this.root.parent) toRoot.multiply(_m.copy(this.root.parent.matrixWorld).invert());
    geo.applyMatrix4(_m.multiplyMatrices(toRoot, this.card.matrixWorld));
    return mergeGeometries([geo]);
  }
}
