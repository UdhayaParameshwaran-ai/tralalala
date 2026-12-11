// Port of class `rne` — camera-wrapped fireflies and tumbling purple leaves.
import * as THREE from 'three';
import { ATMOSPHERE } from '../config.js';
import { fireflyVertex, fireflyFragment, leafVertex, leafFragment } from './shaders.js';

// Port of `bw` — random point cloud with velocity/size/phase attributes.
function createDriftGeometry({ count, spread, heightMin, heightMax, heightOffset = 0, velocityRange, verticalVelocityRange, sizeRange }) {
  const pos = new Float32Array(count * 3);
  const vel = new Float32Array(count * 3);
  const size = new Float32Array(count);
  const phase = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const k = i * 3;
    pos[k] = (Math.random() - 0.5) * spread;
    pos[k + 1] = heightMin + heightOffset + Math.random() * (heightMax - heightMin);
    pos[k + 2] = (Math.random() - 0.5) * spread;
    vel[k] = velocityRange[0] + Math.random() * (velocityRange[1] - velocityRange[0]);
    vel[k + 1] = verticalVelocityRange[0] + Math.random() * (verticalVelocityRange[1] - verticalVelocityRange[0]);
    vel[k + 2] = velocityRange[0] + Math.random() * (velocityRange[1] - velocityRange[0]);
    size[i] = sizeRange[0] + Math.random() * (sizeRange[1] - sizeRange[0]);
    phase[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aVelocity', new THREE.BufferAttribute(vel, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  return g;
}

export class Atmosphere {
  constructor(wind) {
    this.wind = wind;
    this.group = new THREE.Group();
    this.cameraPositionUniform = { value: new THREE.Vector3() };
    // The site masks particles out of its office building. There is no
    // building here, so the footprint is parked far away with zero size.
    this.officeUniforms = {
      uOfficeCenter: { value: new THREE.Vector2(1e6, 1e6) },
      uOfficeHalf: { value: new THREE.Vector2(0, 0) },
      uOfficeRoofY: { value: -1e6 },
    };
  }

  init() {
    this.createFireflies();
    this.createLeaves();
    return this.group;
  }

  pixelRatio() {
    return Math.min(window.devicePixelRatio, 2);
  }

  createFireflies() {
    const A = ATMOSPHERE;
    const geo = createDriftGeometry({
      count: A.FIREFLY_COUNT,
      spread: A.SPREAD,
      heightMin: A.HEIGHT_MIN,
      heightMax: A.HEIGHT_MAX,
      velocityRange: [0.3, 1],
      verticalVelocityRange: [0.2, 0.7],
      sizeRange: [1, 2.5],
    });
    this.fireflyMaterial = new THREE.ShaderMaterial({
      vertexShader: fireflyVertex,
      fragmentShader: fireflyFragment,
      uniforms: {
        ...this.wind.uniforms,
        uColor: { value: new THREE.Color(A.FIREFLY_COLOR) },
        uCoreColor: { value: new THREE.Color(A.FIREFLY_CORE_COLOR) },
        uPixelRatio: { value: this.pixelRatio() },
        uCameraPosition: this.cameraPositionUniform,
        uSpread: { value: A.SPREAD },
        ...this.officeUniforms,
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.fireflyMesh = new THREE.Points(geo, this.fireflyMaterial);
    this.fireflyMesh.frustumCulled = false;
    this.group.add(this.fireflyMesh);
  }

  createLeaves() {
    const A = ATMOSPHERE;
    const geo = createDriftGeometry({
      count: A.LEAF_COUNT,
      spread: A.SPREAD,
      heightMin: A.HEIGHT_MIN,
      heightMax: A.HEIGHT_MAX,
      heightOffset: 2,
      velocityRange: [0.3, 1],
      verticalVelocityRange: [0.1, 0.5],
      sizeRange: [4, 10],
    });
    this.leafMaterial = new THREE.ShaderMaterial({
      vertexShader: leafVertex,
      fragmentShader: leafFragment,
      uniforms: {
        ...this.wind.uniforms,
        uColor: { value: new THREE.Color(A.LEAF_COLOR) },
        uColor2: { value: new THREE.Color(A.LEAF_COLOR_2) },
        uPixelRatio: { value: this.pixelRatio() },
        uCameraPosition: this.cameraPositionUniform,
        uSpread: { value: A.SPREAD },
        ...this.officeUniforms,
      },
      transparent: true,
      depthWrite: false,
    });
    this.leafMesh = new THREE.Points(geo, this.leafMaterial);
    this.leafMesh.frustumCulled = false;
    this.group.add(this.leafMesh);
  }

  update(camera) {
    this.cameraPositionUniform.value.copy(camera.position);
  }

  onResize() {
    const pr = this.pixelRatio();
    this.fireflyMaterial.uniforms.uPixelRatio.value = pr;
    this.leafMaterial.uniforms.uPixelRatio.value = pr;
  }
}
