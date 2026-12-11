// Render pipeline — port of the site's master renderer (class ioe: setupRenderer,
// setupPostProcessing, renderHeroWorld, animate) restricted to the hero world.
//
//   Before/while the intro plays:
//     hero scene ──► fbo ──► IntroTransition quad (ring reveal, ortho scene) ─┐
//   After the intro completes:                                              │
//     hero scene (rendered directly by the RenderPass) ────────────────────────┤
//                                                                           ▼
//   EffectComposer: RenderPass → EffectPass(Fluid, Vignette, HueSaturation, PageBackground)
import * as THREE from 'three';
import gsap from 'gsap';
import {
  EffectComposer, RenderPass, EffectPass, Effect, BlendFunction,
  VignetteEffect, HueSaturationEffect,
} from 'postprocessing';
import { createFluid } from './Fluid.js';
import { TRANSITION_VERTEX, TRANSITION_FRAGMENT, PAGE_BG } from './shaders.js';

const MAX_PIXEL_RATIO = 2; // Nt.maxPixelRatio (high)
const COMPOSER_MULTISAMPLING = 4; // Nt.composerMultisampling (high)

// gi — intro transition constants
export const INTRO = {
  RING_WIDTH: 2,
  RING_SHARPNESS: 10,
  RING_GLOW: 1.8,
  CA_RING_STRENGTH: 0.15,
  CA_RADIAL_STRENGTH: 0.03,
  EDGE_SOFTNESS: 0.05,
  DESAT_SPEED: 0.8,
  DURATION: 3,
  CAMERA_PUSH: 12,
  EASE: 'expoScale(8,2,power1.inOut)',
  NOISE_STRENGTH: 0.2,
  GRID_SIZE: 20,
  GRID_STRENGTH: 0.5,
};

// Theme page backgrounds (WT / qT)
export const PAGE_BACKGROUND = { light: '#f5efff', dark: '#121212' };

/** setupRenderer(): WebGL2, no MSAA/alpha/stencil, sRGB output, transparent clear. No tone mapping. */
export function createRenderer(container) {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('webgl2', {
    alpha: false, antialias: false, stencil: false, depth: true, powerPreference: 'high-performance',
  });
  const renderer = new THREE.WebGLRenderer({
    canvas, context, powerPreference: 'high-performance', antialias: false, stencil: false, depth: true,
  });
  renderer.debug.checkShaderErrors = false;
  renderer.setClearColor(0x000000, 0);
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.style.visibility = 'hidden'; // revealed after the first composed frame
  container.appendChild(renderer.domElement);
  return renderer;
}

/** XZ — fills transparent pixels with the page background (blend SET). */
class PageBackgroundEffect extends Effect {
  constructor(theme = 'light') {
    const color = new THREE.Color();
    super('PageBackgroundEffect', PAGE_BG, {
      blendFunction: BlendFunction.SET,
      uniforms: new Map([['uPageBg', new THREE.Uniform(color)]]),
    });
    this.color = color;
    this.color.setStyle(PAGE_BACKGROUND[theme], THREE.LinearSRGBColorSpace); // raw sRGB numbers, as the site does
  }
  setTheme(theme) {
    const target = new THREE.Color().setStyle(PAGE_BACKGROUND[theme], THREE.LinearSRGBColorSpace);
    gsap.to(this.color, { r: target.r, g: target.g, b: target.b, duration: 0.3, ease: 'power2.out', overwrite: true });
  }
}

/** tS — full-screen quad that reveals the hero fbo through an expanding chromatic ring. */
export class IntroTransition {
  constructor({ homeTexture, width, height, initialProgress = 1 }) {
    this.noiseTexture = new THREE.TextureLoader().load('/noise.jpg');
    this.noiseTexture.wrapS = this.noiseTexture.wrapT = THREE.RepeatWrapping;
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      uniforms: {
        homeTexture: { value: homeTexture },
        uNoise: { value: this.noiseTexture },
        uNoiseStrength: { value: INTRO.NOISE_STRENGTH },
        uTransition: { value: initialProgress },
        uResolution: { value: new THREE.Vector2(width, height) },
        uRingWidth: { value: INTRO.RING_WIDTH },
        uRingSharpness: { value: INTRO.RING_SHARPNESS },
        uRingGlow: { value: INTRO.RING_GLOW },
        uCARingStrength: { value: INTRO.CA_RING_STRENGTH },
        uCARadialStrength: { value: INTRO.CA_RADIAL_STRENGTH },
        uEdgeSoftness: { value: INTRO.EDGE_SOFTNESS },
        uDesatSpeed: { value: INTRO.DESAT_SPEED },
        uGridSize: { value: INTRO.GRID_SIZE },
        uGridStrength: { value: INTRO.GRID_STRENGTH },
        uOutroMode: { value: 0 },
        uForegroundTexture: { value: null },
        uForegroundFade: { value: 0 },
        uCenter: { value: new THREE.Vector2(0.5, 0.5) },
      },
      vertexShader: TRANSITION_VERTEX,
      fragmentShader: TRANSITION_FRAGMENT,
    });
    this.geometry = new THREE.PlaneGeometry(width, height);
    this.mesh = new THREE.Mesh(this.geometry, this.material);
  }
  get progressUniform() { return this.material.uniforms.uTransition; }
  setProgress(v) { this.material.uniforms.uTransition.value = v; }
  resize(w, h) {
    this.geometry.dispose();
    this.geometry = new THREE.PlaneGeometry(w, h);
    this.mesh.geometry = this.geometry;
    this.material.uniforms.uResolution.value.set(w, h);
  }
  dispose() {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
    this.noiseTexture.dispose();
  }
}

export class Pipeline {
  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {THREE.Scene} scene   hero world scene
   * @param {THREE.PerspectiveCamera} camera hero world camera
   * @param {import('postprocessing').Effect[]} [extraEffects] applied first (e.g. the figure glow)
   */
  constructor(renderer, scene, camera, extraEffects = []) {
    this.renderer = renderer;
    this.heroScene = scene;
    this.heroCamera = camera;
    this.container = renderer.domElement.parentElement ?? document.body;
    this.transitionDone = false;
    this.revealed = false;

    const w = this.width, h = this.height;

    // Sie.fbo — hero world render target (sRGB, RGBA)
    this.fbo = new THREE.WebGLRenderTarget(1, 1);
    this.fbo.texture.colorSpace = THREE.SRGBColorSpace;
    this.fbo.texture.format = THREE.RGBAFormat;

    // Overlay scene + pixel-space ortho camera (setupScene / setupCamera)
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(w / -2, w / 2, h / 2, h / -2, -10, 10);

    this.introTransition = new IntroTransition({ homeTexture: this.fbo.texture, width: w, height: h, initialProgress: 1 });
    this.scene.add(this.introTransition.mesh);

    // setupPostProcessing()
    this.composer = new EffectComposer(renderer, { multisampling: COMPOSER_MULTISAMPLING });
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.composer.addPass(this.renderPass);
    this.fluid = createFluid(renderer, renderer.domElement, {
      showBackground: false, fluidColor: '#352d3d', distortion: 0.2, blend: 1.5, asciiIntensity: 0.1,
    });
    this.vignetteEffect = new VignetteEffect(); // offset .5, darkness .5 (defaults)
    this.saturationEffect = new HueSaturationEffect({ saturation: 0.1 });
    this.pageBackgroundEffect = new PageBackgroundEffect(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
    this.effectPass = new EffectPass(this.camera, ...extraEffects, this.fluid.effect, this.vignetteEffect, this.saturationEffect, this.pageBackgroundEffect);
    this.composer.addPass(this.effectPass);

    this.resize();
  }

  get width() { return this.container.clientWidth || window.innerWidth; }
  get height() { return this.container.clientHeight || window.innerHeight; }

  /** Uniform the intro timeline tweens 1 → 0. */
  get transitionProgress() { return this.introTransition?.progressUniform; }

  /** setRenderPassTarget(scene, camera) */
  setRenderPassTarget(scene, camera) {
    this.renderPass.mainScene = scene;
    this.renderPass.mainCamera = camera;
  }

  /** onIntroComplete(): render the hero world straight through the composer from now on. */
  completeIntro() {
    if (this.transitionDone) return;
    this.setRenderPassTarget(this.heroScene, this.heroCamera);
    this.transitionDone = true;
    this.introTransition.dispose();
    this.introTransition = null;
  }

  /** setVignetteDarkness(value, duration) */
  setVignetteDarkness(value, duration = 0.5) {
    this._vignetteTween?.kill();
    this._vignetteTween = gsap.to(this.vignetteEffect, { darkness: value, duration, ease: 'power2.out' });
  }

  setTheme(theme) { this.pageBackgroundEffect.setTheme(theme); }

  /**
   * @param {number} dt   seconds since last frame
   * @param {number} time seconds (monotonic clock; drives the fluid sim's 60 Hz stepping)
   */
  render(dt, time) {
    this.fluid.update(time);
    if (!this.transitionDone) {
      // renderToTexture(heroScene, heroCamera, fbo)
      const r = this.renderer;
      r.setRenderTarget(this.fbo);
      r.clear();
      r.render(this.heroScene, this.heroCamera);
      r.setRenderTarget(null);
    }
    this.composer.render(dt);
    if (!this.revealed) {
      this.revealed = true;
      this.container.style.visibility = '';
    }
  }

  resize() {
    const w = this.width, h = this.height;
    const r = this.renderer;
    r.setSize(w, h);
    r.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));
    this.composer.setSize(w, h);
    this.camera.left = w / -2; this.camera.right = w / 2;
    this.camera.top = h / 2; this.camera.bottom = h / -2;
    this.camera.updateProjectionMatrix();
    this.introTransition?.resize(w, h);
    this.fluid.resize();
    const size = r.getDrawingBufferSize(new THREE.Vector2());
    this.fbo.setSize(size.x, size.y);
  }

  dispose() {
    this.introTransition?.dispose();
    this.fluid.destroy();
    this.composer.dispose();
    this.fbo.dispose();
  }
}
