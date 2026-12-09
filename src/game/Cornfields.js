import * as THREE from 'three';
import {
  SOIL_TOP,
  STALKS_PER_TILE,
  stalkGeometry,
  stalkLayout,
  stalkMaterial,
} from '../assets/corn.js';

// The corn on 'field' tiles. Fields cover thousands of tiles, so each
// CHUNK×CHUNK square's corn is one InstancedMesh of the same stalk: a handful
// of draw calls for every field on the map.
//
// Each stalk is standing or lying down. flatten() knocks over the stalks a
// car drives through, toward where it is going, and they stay down: that's
// the trail. The state is kept per tile, so a chunk rebuilt (a field added
// next to it, say) keeps its trails; bulldozing a field tile forgets its own.

const CHUNK = 8;
// Lying stalks turn a dry yellow, so trails show (it multiplies the stalk's green, hence above 1).
const TRAMPLED_TINT = new THREE.Color(1.7, 1.2, 0.6);

const chunkKey = (cx, cz) => `${cx},${cz}`;
const tileKey = (x, z) => `${x},${z}`;

export class Cornfields {
  constructor({ world, scene }) {
    this.world = world;
    this.group = new THREE.Group();
    this.group.name = 'corn';
    scene.add(this.group);
    this.chunks = new Map(); // chunk key → { mesh, starts: Map tile key → first instance }
    this.tiles = new Map(); // tile key → { layout, fallen: Float32Array (heading it fell toward, NaN if standing) }
    this.dirty = new Set();
    world.listeners.push((x, z) => this.dirty.add(chunkKey(Math.floor(x / CHUNK), Math.floor(z / CHUNK))));
  }

  /** Rebuilds the chunks whose tiles changed. Call once per frame. */
  update() {
    for (const key of this.dirty) {
      const [cx, cz] = key.split(',').map(Number);
      this.#rebuild(cx, cz);
    }
    this.dirty.clear();
  }

  /** How many stalks are lying down, out of how many, on the whole map. */
  count() {
    let fallen = 0;
    let total = 0;
    for (const tile of this.tiles.values()) {
      total += tile.fallen.length;
      for (const f of tile.fallen) if (!Number.isNaN(f)) fallen++;
    }
    return { fallen, total };
  }

  /**
   * Knocks over the standing stalks within `radius` of the segment from
   * `back` to `front` ({ x, z } world points), toward `heading` (radians, 0 =
   * +Z, as an object's rotation.y). Returns how many fell.
   */
  flatten(back, front, radius, heading) {
    const minX = Math.floor(Math.min(back.x, front.x) - radius);
    const maxX = Math.floor(Math.max(back.x, front.x) + radius);
    const minZ = Math.floor(Math.min(back.z, front.z) - radius);
    const maxZ = Math.floor(Math.max(back.z, front.z) + radius);
    let fell = 0;
    for (let z = minZ; z <= maxZ; z++) {
      for (let x = minX; x <= maxX; x++) {
        const tile = this.tiles.get(tileKey(x, z));
        const chunk = this.chunks.get(chunkKey(Math.floor(x / CHUNK), Math.floor(z / CHUNK)));
        const start = chunk?.starts.get(tileKey(x, z));
        if (!tile || start === undefined) continue;
        for (let i = 0; i < STALKS_PER_TILE; i++) {
          if (!Number.isNaN(tile.fallen[i])) continue;
          const px = x + 0.5 + tile.layout[i * 5];
          const pz = z + 0.5 + tile.layout[i * 5 + 1];
          if (distanceToSegment(px, pz, back, front) > radius) continue;
          tile.fallen[i] = heading + (Math.random() - 0.5) * 0.7;
          this.#write(chunk.mesh, start + i, x, z, tile, i);
          fell++;
        }
        if (fell) {
          chunk.mesh.instanceMatrix.needsUpdate = true;
          chunk.mesh.instanceColor.needsUpdate = true;
        }
      }
    }
    return fell;
  }

  // ---------------------------------------------------------------------------

  #rebuild(cx, cz) {
    const key = chunkKey(cx, cz);
    const old = this.chunks.get(key);
    if (old) {
      this.group.remove(old.mesh);
      old.mesh.dispose();
      this.chunks.delete(key);
    }

    const fields = [];
    for (let z = cz * CHUNK; z < (cz + 1) * CHUNK; z++) {
      for (let x = cx * CHUNK; x < (cx + 1) * CHUNK; x++) {
        const tile = this.world.getTile(x, z);
        if (!tile) continue;
        if (tile.type === 'field') fields.push(tile);
        else this.tiles.delete(tileKey(x, z)); // bulldozed: replanted fresh if it becomes a field again
      }
    }
    if (!fields.length) return;

    const mesh = new THREE.InstancedMesh(stalkGeometry(), stalkMaterial(), fields.length * STALKS_PER_TILE);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const starts = new Map();
    fields.forEach(({ x, z }, n) => {
      const k = tileKey(x, z);
      let tile = this.tiles.get(k);
      if (!tile) {
        tile = { layout: stalkLayout(x, z), fallen: new Float32Array(STALKS_PER_TILE).fill(NaN) };
        this.tiles.set(k, tile);
      }
      starts.set(k, n * STALKS_PER_TILE);
      for (let i = 0; i < STALKS_PER_TILE; i++) this.#write(mesh, n * STALKS_PER_TILE + i, x, z, tile, i);
    });
    mesh.computeBoundingSphere();
    this.group.add(mesh);
    this.chunks.set(key, { mesh, starts });
  }

  /** Sets instance `index` to stalk i of tile (x, z): standing, or lying toward where it fell. */
  #write(mesh, index, x, z, tile, i) {
    const [lx, lz, turn, size, shade] = tile.layout.subarray(i * 5, i * 5 + 5);
    const fallen = tile.fallen[i];
    position.set(x + 0.5 + lx, SOIL_TOP, z + 0.5 + lz);
    if (Number.isNaN(fallen)) {
      quaternion.setFromAxisAngle(UP, turn);
      color.setScalar(shade);
    } else {
      // Tipped over about its foot, top toward `fallen` (a turn about Y, then
      // a near quarter turn about X takes +Y toward +Z).
      quaternion.setFromEuler(euler.set(1.45 - (shade - 0.85) * 0.4, fallen, 0, 'YXZ'));
      color.copy(TRAMPLED_TINT).multiplyScalar(shade);
    }
    scale.setScalar(size);
    mesh.setMatrixAt(index, matrix.compose(position, quaternion, scale));
    mesh.setColorAt(index, color);
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const position = new THREE.Vector3();
const quaternion = new THREE.Quaternion();
const scale = new THREE.Vector3();
const matrix = new THREE.Matrix4();
const euler = new THREE.Euler();
const color = new THREE.Color();

/** Distance from point (px, pz) to the segment from a to b. */
function distanceToSegment(px, pz, a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const lengthSq = dx * dx + dz * dz;
  const t = lengthSq ? Math.max(0, Math.min(1, ((px - a.x) * dx + (pz - a.z) * dz) / lengthSq)) : 0;
  return Math.hypot(px - (a.x + dx * t), pz - (a.z + dz * t));
}
