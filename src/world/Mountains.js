// Port of class `ene` — the low-poly rock ring around the lake (mountain.glb).
import * as THREE from 'three';
import { MOUNTAINS, SCENE } from '../config.js';
import { loadGLB } from '../loaders.js';

export class Mountains {
  constructor() {
    this.model = null;
    this.params = { ...MOUNTAINS.PARAMS };
  }

  async init() {
    this.model = await loadGLB(MOUNTAINS.MODEL_PATH);
    this.configureGroundRender(this.model);

    // Same sequence as the site: scale, centre on the floor, then apply the
    // tuned params (which override the centring position with x/y/z).
    this.model.scale.setScalar(this.params.scale);
    this.model.rotation.set(0, 0, 0);
    this.model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.model);
    const center = box.getCenter(new THREE.Vector3());
    this.model.position.set(-center.x, SCENE.FLOOR_Y - box.min.y, -center.z);
    this.applyParams();
    return this.model;
  }

  configureGroundRender(root) {
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.frustumCulled = false;
      o.castShadow = false;
      o.receiveShadow = false;
      o.renderOrder = 50;
      for (const m of [o.material].flat()) {
        m.side = THREE.DoubleSide;
        m.depthWrite = true;
        m.depthTest = true;
        m.needsUpdate = true;
      }
    });
  }

  applyParams() {
    const p = this.params;
    this.model.visible = p.visible;
    this.model.position.set(p.x, p.y, p.z);
    this.model.rotation.set(p.rotX, p.rotY, p.rotZ);
    this.model.scale.setScalar(p.scale);
    this.model.updateMatrixWorld(true);
  }
}
