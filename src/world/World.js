import * as THREE from 'three';

/**
 * A square grid of 1×1 tiles on the XZ plane.
 * Tile (x, z) covers [x, x + 1] × [z, z + 1]; its center is (x + 0.5, 0, z + 0.5).
 *
 * Each tile holds a small data record and at most one placed Object3D,
 * so assets can be dropped in later with `world.place(x, z, mesh)`.
 */
export class World {
  constructor(size = 64) {
    this.size = size;
    this.group = new THREE.Group();
    this.objects = new THREE.Group();
    this.group.add(this.objects);

    this.tiles = [];
    for (let z = 0; z < size; z++) {
      for (let x = 0; x < size; x++) {
        this.tiles.push({ x, z, type: 'grass', object: null });
      }
    }

    this.#buildGround();
    this.#buildGridLines();
  }

  inBounds(x, z) {
    return x >= 0 && z >= 0 && x < this.size && z < this.size;
  }

  getTile(x, z) {
    return this.inBounds(x, z) ? this.tiles[z * this.size + x] : null;
  }

  /** Converts a world-space point to integer tile coordinates (may be out of bounds). */
  worldToTile(point) {
    return { x: Math.floor(point.x), z: Math.floor(point.z) };
  }

  tileCenter(x, z, out = new THREE.Vector3()) {
    return out.set(x + 0.5, 0, z + 0.5);
  }

  /** Places an object on a tile (replacing any existing one). Returns the tile. */
  place(x, z, object) {
    const tile = this.getTile(x, z);
    if (!tile) return null;
    this.remove(x, z);
    this.tileCenter(x, z, object.position);
    tile.object = object;
    this.objects.add(object);
    return tile;
  }

  remove(x, z) {
    const tile = this.getTile(x, z);
    if (!tile?.object) return null;
    const object = tile.object;
    this.objects.remove(object);
    tile.object = null;
    return object;
  }

  // ---------------------------------------------------------------------------

  #buildGround() {
    const geometry = new THREE.PlaneGeometry(this.size, this.size);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(this.size / 2, 0, this.size / 2);
    const material = new THREE.MeshStandardMaterial({ color: 0x6fa053, roughness: 1 });
    this.ground = new THREE.Mesh(geometry, material);
    this.ground.receiveShadow = true;
    this.group.add(this.ground);
  }

  #buildGridLines() {
    const n = this.size;
    const positions = [];
    for (let i = 0; i <= n; i++) {
      positions.push(i, 0, 0, i, 0, n); // lines along Z
      positions.push(0, 0, i, n, 0, i); // lines along X
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const material = new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.12 });
    this.gridLines = new THREE.LineSegments(geometry, material);
    this.gridLines.position.y = 0.002;
    this.group.add(this.gridLines);
  }
}
