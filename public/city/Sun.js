// Copied from the isometric-city project (src/core/Sun.js), unchanged.
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Directional light whose shadow frustum follows the camera and is sized to
 * the visible area, so shadow-map texels stay small at any zoom level.
 * The frustum center snaps to whole texels to stop shadows shimmering while panning.
 */
export class Sun {
  constructor({ direction = new THREE.Vector3(25, 50, -15), mapSize = 2048, margin = 6 } = {}) {
    this.direction = direction.clone().normalize(); // points from the ground toward the sun
    this.distance = 120;
    this.margin = margin; // extra world units so off-screen objects can still cast shadows in
    this.mapSize = mapSize;

    this.light = new THREE.DirectionalLight(0xffffff, 2);
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(mapSize, mapSize);
    this.light.shadow.bias = -0.0001;
    this.light.shadow.normalBias = 0.02;
    this.light.shadow.camera.near = 1;
    this.light.shadow.camera.far = this.distance * 2;

    // Light-space axes, used to snap the frustum to the texel grid.
    this.axisX = new THREE.Vector3().crossVectors(UP, this.direction).normalize();
    this.axisY = new THREE.Vector3().crossVectors(this.direction, this.axisX).normalize();
    this.center = new THREE.Vector3();
    this.radius = 0;
  }

  addTo(scene) {
    scene.add(this.light, this.light.target);
  }

  /** Call every frame with the IsoCamera. */
  update(iso) {
    const cam = iso.camera;

    // Half extents of the visible ground area. Vertical screen space is
    // stretched on the ground by 1 / sin(elevation).
    const halfW = cam.right / cam.zoom;
    const halfH = cam.top / cam.zoom / Math.sin(iso.elevation);
    // Quantize the radius so the texel size only changes in small steps.
    const rawRadius = Math.hypot(halfW, halfH) + this.margin;
    const radius = 2 ** (Math.ceil(Math.log2(rawRadius) * 4) / 4);

    if (radius !== this.radius) {
      this.radius = radius;
      const sc = this.light.shadow.camera;
      sc.left = -radius;
      sc.right = radius;
      sc.top = radius;
      sc.bottom = -radius;
      sc.updateProjectionMatrix();
    }

    // Snap the center to the shadow-map texel grid in light space.
    const texel = (2 * radius) / this.mapSize;
    const c = this.center.copy(iso.target);
    const px = c.dot(this.axisX);
    const py = c.dot(this.axisY);
    c.addScaledVector(this.axisX, Math.round(px / texel) * texel - px);
    c.addScaledVector(this.axisY, Math.round(py / texel) * texel - py);

    this.light.target.position.copy(c);
    this.light.position.copy(c).addScaledVector(this.direction, this.distance);
    this.light.target.updateMatrixWorld();
  }
}
