// Port of class `cN` — planar reflection render for the water surface, with an
// oblique near-plane clip so nothing below the water leaks into the reflection.
import * as THREE from 'three';

export class WaterReflection {
  constructor(waterWorldY, resolution = 512, aspect = 1) {
    this.waterWorldY = waterWorldY;
    this.resolution = resolution;
    this.textureMatrix = new THREE.Matrix4();
    this.virtualCamera = new THREE.PerspectiveCamera();
    this.normal = new THREE.Vector3();
    this.reflectorWorldPosition = new THREE.Vector3();
    this.cameraWorldPosition = new THREE.Vector3();
    this.view = new THREE.Vector3();
    this.lookAtPosition = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.rotationMatrix = new THREE.Matrix4();
    this.clipPlane = new THREE.Vector4();
    this.q = new THREE.Vector4();
    this.reflectorPlane = new THREE.Plane();
    this.pointsCache = [];
    this.pointsCacheDirty = true;

    const w = Math.round(resolution * aspect);
    this.renderTarget = new THREE.WebGLRenderTarget(w, resolution, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.reflectionTexture = this.renderTarget.texture;
  }

  invalidatePointsCache() {
    this.pointsCacheDirty = true;
  }

  resize(aspect) {
    const w = Math.round(this.resolution * aspect);
    const h = this.resolution;
    if (this.renderTarget.width !== w || this.renderTarget.height !== h) this.renderTarget.setSize(w, h);
  }

  /** hideMeshes: objects that must not appear in the reflection (water, particles…). */
  render(renderer, scene, camera, hideMeshes) {
    const hidden = [];
    for (const m of hideMeshes) {
      if (m && m.visible) {
        hidden.push(m);
        m.visible = false;
      }
    }

    // Point sprites are sized in pixels; scale them down to the reflection RT height.
    const ratio = this.renderTarget.height / renderer.domElement.clientHeight;
    if (this.pointsCacheDirty) {
      this.pointsCache.length = 0;
      const seen = new Set();
      scene.traverse((o) => {
        if (!o.isPoints) return;
        const u = o.material?.uniforms;
        if (!u) return;
        const pr = u.pixelRatio ?? u.uPixelRatio;
        if (pr && !seen.has(pr)) {
          seen.add(pr);
          this.pointsCache.push({ uniform: pr, original: pr.value });
        }
      });
      this.pointsCacheDirty = false;
    }
    for (const p of this.pointsCache) {
      p.original = p.uniform.value;
      p.uniform.value *= ratio;
    }

    this.reflectorWorldPosition.set(0, this.waterWorldY, 0);
    this.normal.set(0, 1, 0);
    this.cameraWorldPosition.setFromMatrixPosition(camera.matrixWorld);

    this.view.subVectors(this.reflectorWorldPosition, this.cameraWorldPosition);
    this.view.reflect(this.normal).negate();
    this.view.add(this.reflectorWorldPosition);

    this.rotationMatrix.extractRotation(camera.matrixWorld);
    this.lookAtPosition.set(0, 0, -1).applyMatrix4(this.rotationMatrix).add(this.cameraWorldPosition);

    this.target.subVectors(this.reflectorWorldPosition, this.lookAtPosition);
    this.target.reflect(this.normal).negate();
    this.target.add(this.reflectorWorldPosition);

    const vc = this.virtualCamera;
    vc.position.copy(this.view);
    vc.up.set(0, 1, 0).applyMatrix4(this.rotationMatrix).reflect(this.normal);
    vc.lookAt(this.target);
    vc.far = camera.far;
    vc.near = camera.near;
    vc.updateMatrixWorld(true);
    vc.projectionMatrix.copy(camera.projectionMatrix);

    this.textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    this.textureMatrix.multiply(vc.projectionMatrix);
    this.textureMatrix.multiply(vc.matrixWorldInverse);

    // Oblique clip plane (Lengyel)
    this.reflectorPlane.setFromNormalAndCoplanarPoint(this.normal, this.reflectorWorldPosition);
    this.reflectorPlane.applyMatrix4(vc.matrixWorldInverse);
    this.clipPlane.set(
      this.reflectorPlane.normal.x,
      this.reflectorPlane.normal.y,
      this.reflectorPlane.normal.z,
      this.reflectorPlane.constant,
    );
    const pm = vc.projectionMatrix.elements;
    this.q.x = (Math.sign(this.clipPlane.x) + pm[8]) / pm[0];
    this.q.y = (Math.sign(this.clipPlane.y) + pm[9]) / pm[5];
    this.q.z = -1;
    this.q.w = (1 + pm[10]) / pm[14];
    this.clipPlane.multiplyScalar(2 / this.clipPlane.dot(this.q));
    pm[2] = this.clipPlane.x;
    pm[6] = this.clipPlane.y;
    pm[10] = this.clipPlane.z + 1;
    pm[14] = this.clipPlane.w;

    const prevRT = renderer.getRenderTarget();
    const xr = renderer.xr.enabled;
    const shadowAuto = renderer.shadowMap.autoUpdate;
    renderer.xr.enabled = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.renderTarget);
    renderer.state.buffers.depth.setMask(true);
    renderer.clear();
    renderer.render(scene, vc);
    renderer.xr.enabled = xr;
    renderer.shadowMap.autoUpdate = shadowAuto;
    renderer.setRenderTarget(prevRT);

    for (const m of hidden) m.visible = true;
    for (const p of this.pointsCache) p.uniform.value = p.original;
  }

  dispose() {
    this.renderTarget.dispose();
  }
}
