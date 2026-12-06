import * as THREE from 'three';

export const CURSOR_COLORS = {
  ok: 0xffffff,
  blocked: 0xff6b6b,
  demolish: 0xffa94d,
};

/** Translucent square that highlights the tile under the pointer. */
export class TileCursor extends THREE.Group {
  constructor() {
    super();
    this.fillMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, depthWrite: false });
    this.lineMaterial = new THREE.LineBasicMaterial({ color: 0xffffff });
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.fillMaterial);
    const outline = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)),
      this.lineMaterial,
    );
    this.add(fill, outline);
    this.renderOrder = 1;
    this.visible = false;
  }

  moveTo(x, z) {
    // Slightly above the tallest flat ground detail (sidewalks) so it is not hidden.
    this.position.set(x + 0.5, 0.02, z + 0.5);
    this.visible = true;
  }

  setColor(color) {
    this.fillMaterial.color.setHex(color);
    this.lineMaterial.color.setHex(color);
  }

  hide() {
    this.visible = false;
  }
}
