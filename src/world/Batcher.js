import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Draws the world's placed objects in few draw calls.
//
// Every lot is built from dozens of small meshes (walls, windows, railings,
// car parts), so a full city is tens of thousands of meshes: far too many to
// draw one by one, and even too many to walk through every frame. So the
// placed objects themselves are never drawn (World keeps them in a group
// outside the scene, which clicks raycast) and the batcher draws them
// instead. It splits the map into CHUNK×CHUNK squares and,
// for each, merges the meshes of all its objects into one mesh per material.
//
// A chunk is rebuilt (on the next world.update()) when anything is placed or
// removed on one of its tiles; world.refresh(x, z) does it after an object
// was changed in place, or a part of it shown or hidden. Parts that are shown
// and hidden often, like a ghost garage on hover, set userData.noBake: they
// are drawn by "live" copies that follow their visibility every frame.

export const CHUNK = 8;

const chunkKey = (cx, cz) => `${cx},${cz}`;

export class Batcher {
  /** `root` is the group the placed objects are in (kept out of the scene). */
  constructor(world, root) {
    this.world = world;
    this.root = root;
    this.group = new THREE.Group();
    this.group.name = 'batches';
    this.chunks = new Map(); // chunk key → { meshes, live: [{ original, copy }] }
    this.dirty = new Set(); // chunk keys
  }

  /** Marks the chunk holding tile (x, z) for a rebuild. */
  markTile(x, z) {
    this.dirty.add(chunkKey(Math.floor(x / CHUNK), Math.floor(z / CHUNK)));
  }

  /** Rebuilds every chunk marked since the last call, and updates live copies. */
  flush() {
    for (const key of this.dirty) {
      const [cx, cz] = key.split(',').map(Number);
      this.#rebuild(cx, cz);
    }
    this.dirty.clear();
    for (const chunk of this.chunks.values()) {
      for (const { original, copy } of chunk.live) copy.visible = this.#shown(original);
    }
  }

  /** Whether an object is visible along with all its parents, up to the placed object. */
  #shown(object) {
    for (let o = object; o && o !== this.root; o = o.parent) if (!o.visible) return false;
    return true;
  }

  #rebuild(cx, cz) {
    const key = chunkKey(cx, cz);
    const old = this.chunks.get(key);
    for (const mesh of old?.meshes ?? []) {
      this.group.remove(mesh);
      if (mesh.userData.merged) mesh.geometry.dispose(); // copies share their original's geometry
    }

    // The objects anchored in this chunk (a multi-tile object by its first tile).
    const objects = new Set();
    for (let z = cz * CHUNK; z < (cz + 1) * CHUNK; z++) {
      for (let x = cx * CHUNK; x < (cx + 1) * CHUNK; x++) {
        const tile = this.world.getTile(x, z);
        if (tile?.object && (tile.area?.[0] ?? tile) === tile) objects.add(tile.object);
      }
    }

    const found = { buckets: new Map(), single: [], live: [] };
    for (const object of objects) {
      object.updateMatrixWorld(true);
      collect(object, found, false);
    }

    const meshes = [];
    for (const bucket of found.buckets.values()) {
      const merged = mergeGeometries(bucket.geometries);
      for (const g of bucket.geometries) g.dispose();
      if (merged) {
        const mesh = new THREE.Mesh(merged, bucket.material);
        mesh.castShadow = bucket.castShadow;
        mesh.receiveShadow = bucket.receiveShadow;
        mesh.userData.merged = true;
        meshes.push(mesh);
      } else {
        // Not mergeable after all: draw each on its own.
        found.single.push(...bucket.meshes);
      }
    }
    for (const original of found.single) meshes.push(copyOf(original));
    const live = found.live.map((original) => ({ original, copy: copyOf(original) }));
    meshes.push(...live.map(({ copy }) => copy));

    for (const mesh of meshes) {
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrixWorld();
      this.group.add(mesh);
    }
    this.chunks.set(key, { meshes, live });
  }
}

/**
 * Sorts the meshes under `object` into `found`: geometries to merge, by
 * bucket (material and the rest, see bucketKey); meshes that can't be merged;
 * and meshes under a noBake part, drawn by live copies.
 */
function collect(object, found, live) {
  live ||= !!object.userData.noBake;
  // Hidden parts aren't drawn, unless they are live (shown later).
  if (!object.visible && !live) return;
  if (object.isMesh) {
    if (live) {
      found.live.push(object);
    } else if (!canMerge(object)) {
      found.single.push(object);
    } else {
      const key = bucketKey(object);
      let bucket = found.buckets.get(key);
      if (!bucket) {
        const { material, castShadow, receiveShadow } = object;
        bucket = { material, castShadow, receiveShadow, geometries: [], meshes: [] };
        found.buckets.set(key, bucket);
      }
      bucket.geometries.push(object.geometry.clone().applyMatrix4(object.matrixWorld));
      bucket.meshes.push(object);
    }
  }
  for (const child of object.children) collect(child, found, live);
}

/**
 * Meshes merged together must share their material and shadow flags, and
 * their geometries the same attributes and indexing.
 */
function bucketKey(mesh) {
  const { geometry } = mesh;
  const attributes = Object.keys(geometry.attributes).sort().join('+');
  return [mesh.material.uuid, mesh.castShadow, mesh.receiveShadow, !!geometry.index, attributes].join('|');
}

function canMerge(mesh) {
  return (
    !mesh.isInstancedMesh &&
    !mesh.isSkinnedMesh &&
    !Array.isArray(mesh.material) &&
    Object.keys(mesh.geometry.morphAttributes).length === 0 &&
    // A mirroring transform would turn the copy's faces inside out.
    mesh.matrixWorld.determinant() > 0
  );
}

/** A mesh drawing `original` where it is, sharing its geometry and material. */
function copyOf(original) {
  const copy = new THREE.Mesh(original.geometry, original.material);
  copy.matrix.copy(original.matrixWorld);
  copy.castShadow = original.castShadow;
  copy.receiveShadow = original.receiveShadow;
  copy.renderOrder = original.renderOrder;
  return copy;
}
