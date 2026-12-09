import * as THREE from 'three';
import { Batcher } from './Batcher.js';

/**
 * By default three.js draws a mesh's back faces into the shadow map. For an
 * object standing on the ground, those back faces meet the ground at the same
 * depth, so the depth bias lets a thin lit strip show where the wall touches
 * the ground. Casting from the front faces keeps the shadow flush with the base.
 * A material that already sets shadowSide keeps its own value.
 */
export function prepareShadows(object) {
  object.traverse((child) => {
    if (!child.isMesh) return;
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    for (const material of materials) {
      if (material.shadowSide == null) material.shadowSide = THREE.FrontSide;
    }
  });
}

/**
 * A square grid of 1×1 tiles on the XZ plane.
 * Tile (x, z) covers [x, x + 1] × [z, z + 1]; its center is (x + 0.5, 0, z + 0.5).
 *
 * Each tile holds a small data record and at most one placed Object3D,
 * so assets can be dropped in later with `world.place(x, z, mesh)`. A
 * bigger building covers several tiles with `world.placeArea(tiles, mesh)`:
 * each of them then holds the same object, and `area`, the list of them.
 *
 * Placed objects are drawn through a Batcher (see Batcher.js): call
 * `world.update()` once per frame, and `world.refresh(x, z)` after changing
 * a placed object in place (turning it, showing or hiding a part).
 */
export class World {
  constructor(size = 64) {
    this.size = size;
    this.group = new THREE.Group();
    // Placed objects are drawn by the batcher, not themselves: they are kept
    // out of the scene (so three.js doesn't walk through them every frame),
    // in a group of their own that clicks raycast. Nothing moves them, so
    // their matrices are only worked out when they are placed or refreshed.
    this.objects = new THREE.Group();
    this.batcher = new Batcher(this, this.objects);
    this.listeners = []; // (x, z) => void, called when a tile's contents change
    this.group.add(this.batcher.group);

    this.tiles = [];
    for (let z = 0; z < size; z++) {
      for (let x = 0; x < size; x++) {
        this.tiles.push({ x, z, type: 'grass', object: null, area: null });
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

  /** Brings the batched drawing up to date with what's placed. Call once per frame. */
  update() {
    this.batcher.flush();
  }

  /** Redraws the object on tile (x, z) after it was changed in place (turned, say). */
  refresh(x, z) {
    for (const t of this.getTile(x, z)?.area ?? [{ x, z }]) this.batcher.markTile(t.x, t.z);
  }

  tileCenter(x, z, out = new THREE.Vector3()) {
    return out.set(x + 0.5, 0, z + 0.5);
  }

  /**
   * Places an object on a tile (replacing any existing one) and sets the
   * tile's type, e.g. 'road' or 'house'. Returns the tile.
   */
  place(x, z, object, type = 'building') {
    const tile = this.getTile(x, z);
    if (!tile) return null;
    this.remove(x, z);
    prepareShadows(object);
    this.tileCenter(x, z, object.position);
    tile.object = object;
    tile.type = type;
    this.objects.add(object);
    object.updateMatrixWorld(true);
    this.#changed(x, z);
    return tile;
  }

  /**
   * Places one object over several tiles ([{ x, z }], all in bounds), centered
   * on them, replacing whatever was there. Every tile gets the object and the
   * type, so any of them can be picked or bulldozed. Returns the tiles.
   */
  placeArea(area, object, type = 'building') {
    for (const { x, z } of area) this.remove(x, z);
    prepareShadows(object);
    const n = area.length;
    object.position.set(
      area.reduce((sum, t) => sum + t.x, 0) / n + 0.5,
      0,
      area.reduce((sum, t) => sum + t.z, 0) / n + 0.5,
    );
    const tiles = area.map(({ x, z }) => this.getTile(x, z));
    for (const tile of tiles) Object.assign(tile, { object, type, area: tiles });
    this.objects.add(object);
    object.updateMatrixWorld(true);
    for (const { x, z } of area) this.#changed(x, z);
    return tiles;
  }

  /**
   * Clears a tile back to grass, along with the other tiles of its area if
   * its object covers several. Returns the removed object, if any.
   */
  remove(x, z) {
    const tile = this.getTile(x, z);
    if (!tile?.object) return null;
    const object = tile.object;
    this.objects.remove(object);
    for (const t of tile.area ?? [tile]) {
      Object.assign(t, { object: null, type: 'grass', area: null });
      this.#changed(t.x, t.z);
    }
    return object;
  }

  // ---------------------------------------------------------------------------

  #changed(x, z) {
    this.batcher.markTile(x, z);
    for (const listener of this.listeners) listener(x, z);
  }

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
