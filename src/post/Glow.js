// Real bloom for the figure made of light (the young woman).
//
// Everything on GLOW_LAYER is drawn alone into a small off-screen target, blurred over a
// chain of mip levels (so the light spreads far, like an over-exposed photo), and added
// on top of the finished frame: white-hot close to her, coloured further out.
//
//   scene (GLOW_LAYER only) ──► mask ──► mip blur ──► GlowEffect (in the composer's EffectPass)
import * as THREE from 'three';
import { Effect, MipmapBlurPass } from 'postprocessing';

/** Objects that should glow enable this layer (as well as the default one). */
export const GLOW_LAYER = 3;

export const GLOW = {
  SCALE: 0.5, // mask size relative to the canvas
  LEVELS: 8, // mip levels: more = the light reaches further
  RADIUS: 0.92, // 0..1, how much each wider level keeps
  TINT: '#7f8dff', // colour of the light far from her (day)
  TINT_NIGHT: '#5f7bff', // … and at night (cooler, like a long exposure)
  NEAR: 2.6, // white-hot light hugging her outline
  FAR: 5.5, // the coloured light spreading out
};

const fragment = /* glsl */ `
uniform sampler2D tGlow;
uniform float uStrength;
uniform float uNear;
uniform float uFar;
uniform vec3 uTint;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  float g = texture2D(tGlow, uv).r * uStrength;
  // Coloured where the light is thin, burning out to white where it is thick.
  vec3 light = uTint * g * uFar + vec3(g * g) * uNear;
  light = 1.0 - exp(-light);
  outputColor = vec4(1.0 - (1.0 - inputColor.rgb) * (1.0 - light), inputColor.a);
}`;

class GlowEffect extends Effect {
  constructor(texture) {
    super('FigureGlowEffect', fragment, {
      uniforms: new Map([
        ['tGlow', new THREE.Uniform(texture)],
        ['uStrength', new THREE.Uniform(0)],
        ['uNear', new THREE.Uniform(GLOW.NEAR)],
        ['uFar', new THREE.Uniform(GLOW.FAR)],
        ['uTint', new THREE.Uniform(new THREE.Color(GLOW.TINT))],
      ]),
    });
  }
}

const _clear = new THREE.Color();

export class FigureGlow {
  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.Scene} scene
   * @param {THREE.Camera} camera
   */
  constructor(renderer, scene, camera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    /** 0 = off (nothing is rendered), 1 = full glow. Set every frame by the story. */
    this.strength = 0;
    this.mask = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: true });
    this.blur = new MipmapBlurPass();
    this.blur.levels = GLOW.LEVELS;
    this.blur.radius = GLOW.RADIUS;
    this.blur.initialize(renderer, false, THREE.HalfFloatType);
    this.effect = new GlowEffect(this.blur.texture);
    this._day = new THREE.Color(GLOW.TINT);
    this._night = new THREE.Color(GLOW.TINT_NIGHT);
    this.resize();
  }

  /** 0 = day, 1 = night: the far light turns cooler. */
  setNight(v) {
    this.effect.uniforms.get('uTint').value.lerpColors(this._day, this._night, v);
  }

  resize() {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const w = Math.max(2, Math.round(size.x * GLOW.SCALE)), h = Math.max(2, Math.round(size.y * GLOW.SCALE));
    this.mask.setSize(w, h);
    this.blur.setSize(w, h);
  }

  /** Call once per frame, after the camera and the scene are updated, before the composer. */
  render() {
    const u = this.effect.uniforms.get('uStrength');
    u.value = this.strength;
    if (this.strength <= 0.001) return;
    const r = this.renderer, cam = this.camera;
    const layers = cam.layers.mask, target = r.getRenderTarget(), alpha = r.getClearAlpha();
    r.getClearColor(_clear);
    cam.layers.set(GLOW_LAYER);
    r.setRenderTarget(this.mask);
    r.setClearColor(0x000000, 1);
    r.clear();
    r.render(this.scene, cam);
    cam.layers.mask = layers;
    r.setClearColor(_clear, alpha);
    this.blur.render(r, this.mask, null);
    r.setRenderTarget(target);
  }

  dispose() {
    this.mask.dispose();
    this.blur.dispose();
  }
}
