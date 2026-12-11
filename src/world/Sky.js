// Port of class `nee` — sky dome with a pre-baked equirectangular fBm cloud texture.
import * as THREE from 'three';
import { SKY, NIGHT, MOON } from '../config.js';
import { cloudBakeFragment, skyVertex, skyFragment } from './shaders.js';

export class Sky {
  constructor(options = SKY) {
    this.options = options;
    this.mesh = null;
    this.material = null;
    this.cloudRT = null;
  }

  init(renderer) {
    this.bakeCloudTexture(renderer);
    this.generateSky();
    return this.mesh;
  }

  bakeCloudTexture(renderer) {
    this.cloudRT = new THREE.WebGLRenderTarget(SKY.CLOUD_RT_WIDTH, SKY.CLOUD_RT_HEIGHT, {
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
    });
    const tex = this.cloudRT.texture;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;

    const mat = new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: cloudBakeFragment,
      uniforms: { uCloudScale: { value: this.options.cloudScale } },
      depthTest: false,
      depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    const scene = new THREE.Scene();
    scene.add(quad);
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.cloudRT);
    renderer.render(scene, cam);
    renderer.setRenderTarget(prev);
    quad.geometry.dispose();
    mat.dispose();
  }

  generateSky() {
    const o = this.options;
    const geo = new THREE.SphereGeometry(o.sphereRadius, o.sphereWidthSegments, o.sphereHeightSegments);
    this.material = new THREE.ShaderMaterial({
      vertexShader: skyVertex,
      fragmentShader: skyFragment,
      uniforms: {
        ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
        uTime: { value: 0 },
        uSkyColor: { value: new THREE.Color(o.skyColor) },
        uCloudColor: { value: new THREE.Color(o.cloudColor) },
        uCloudShadow: { value: new THREE.Color(o.cloudShadow) },
        uCloudDensity: { value: o.cloudDensity },
        uCloudSpeed: { value: o.cloudSpeed },
        tCloud: { value: this.cloudRT.texture },
        uNight: { value: 0 },
        uMoonDir: { value: new THREE.Vector3(0.6, 0.22, 0.45).normalize() },
        uMoonPhase: { value: Math.PI },
        uMoon: { value: 0 },
        uMoonSize: { value: MOON.SIZE },
        uMoonTilt: { value: MOON.TILT },
      },
      side: THREE.BackSide,
    });
    const u = this.material.uniforms;
    this._nightMix = [[u.uSkyColor, NIGHT.skyColor], [u.uCloudColor, NIGHT.cloudColor], [u.uCloudShadow, NIGHT.cloudShadow]]
      .map(([uni, night]) => ({ u: uni.value, day: uni.value.clone(), night: new THREE.Color(night) }));
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.renderOrder = 100;
    mesh.frustumCulled = false;
    this.mesh = mesh;
  }

  /** 0 = day, 1 = night: dark sky, thinner clouds, stars. */
  setNight(v) {
    const u = this.material.uniforms;
    for (const m of this._nightMix) m.u.lerpColors(m.day, m.night, v);
    u.uCloudDensity.value = THREE.MathUtils.lerp(this.options.cloudDensity, NIGHT.cloudDensity, v);
    u.uNight.value = v;
  }

  /**
   * The moon.
   * @param {THREE.Vector3} dir towards it (unit vector)
   * @param {number} phase radians: 0 new, PI full, 2PI new again
   * @param {number} show 0..1 how much of it has appeared
   */
  setMoon(dir, phase, show) {
    const u = this.material.uniforms;
    u.uMoonDir.value.copy(dir);
    u.uMoonPhase.value = phase;
    u.uMoon.value = show;
  }

  /** Called every frame: the dome follows the camera. */
  update(time, camera) {
    if (!this.mesh) return;
    this.mesh.position.copy(camera.position);
    this.material.uniforms.uTime.value = time;
  }

  dispose() {
    this.mesh?.geometry.dispose();
    this.material?.dispose();
    this.cloudRT?.dispose();
  }
}
