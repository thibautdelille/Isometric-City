import * as THREE from 'three';

/** Translucent square that highlights the tile under the pointer. */
export class TileCursor extends THREE.Group {
  constructor() {
    super();
    const fill = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, depthWrite: false }),
    );
    const outline = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)),
      new THREE.LineBasicMaterial({ color: 0xffffff }),
    );
    this.add(fill, outline);
    this.position.y = 0.01;
    this.renderOrder = 1;
    this.visible = false;
  }

  moveTo(x, z) {
    this.position.set(x + 0.5, 0.01, z + 0.5);
    this.visible = true;
  }

  hide() {
    this.visible = false;
  }
}
