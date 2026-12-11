// Port of class `one` — shared wind uniforms for grass, leaves and fireflies.
import * as THREE from 'three';
import { WIND } from '../config.js';

export class Wind {
  constructor(speed = WIND.DEFAULT_SPEED, strength = WIND.DEFAULT_STRENGTH) {
    this.baseDirection = new THREE.Vector2(WIND.BASE_DIRECTION_X, WIND.BASE_DIRECTION_Y).normalize();
    this.uniforms = {
      uTime: { value: 0 },
      uWindSpeed: { value: speed },
      uWindStrength: { value: strength },
      uWindDirection: { value: this.baseDirection.clone() },
    };
  }

  update(time) {
    this.uniforms.uTime.value = time % WIND.CYCLE;
    const t = this.uniforms.uTime.value;
    const a = Math.sin(t * WIND.DIRECTION_VARIATION_SPEED) * WIND.DIRECTION_VARIATION_AMOUNT;
    const c = Math.cos(a), s = Math.sin(a);
    this.uniforms.uWindDirection.value.set(
      this.baseDirection.x * c - this.baseDirection.y * s,
      this.baseDirection.x * s + this.baseDirection.y * c,
    );
  }
}
