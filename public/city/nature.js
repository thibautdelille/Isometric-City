// (Rodin) Forests and meadows: patches of woods and of lighter grass over the
// open country, wherever nothing's built (towns, track, roads) and it's dry.
// In the desert (terrain.js's planDesert) instead: saguaro cacti dotted
// about, groves of Joshua trees, scrub and red rocks.
// In the style of the isometric-city assets (flat-shaded, low-poly), but not
// copied from that project.
//
// planNature() picks the patches (noise, the same every time); createNature()
// builds the trees, each kind one InstancedMesh, standing on the
// ground (hills included) at its height there; the group's userData.trees
// lists them, with their instances (trunk and crown: [mesh, index]). The meadows' lighter grass is
// the terrain's (createTerrain's `meadow`).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { groundCorners, seeded, valueNoise, WATER } from './terrain.js';

const FOREST = { period: 16, over: 0.635 }; // of the noise, the part over this is woods
const MEADOW = { period: 13, over: 0.65 };
const CLEAR = 2; // tiles kept clear round anything built
const SHORE = 3; // tiles kept clear of the sea (the beach)
const TREES = { edge: 1, core: 3 }; // a forest tile's trees, at its edge and deep in

const LEAVES = [0x3f7f3a, 0x4e9a45, 0x5fae4f, 0x467f3c];
const PINES = [0x2f6a3a, 0x3a7442, 0x2c5f36];

// The desert: past `sand` of it (planDesert's 0 to 1) it's desert, short of
// `grass` it can be woods or meadow, between it's neither. Joshua trees grow
// in groves (noise every `period` tiles, over `over`), `grove` to a tile, a
// saguaro stands on `saguaro` of the other tiles, and scrub and rocks are
// scattered all over.
const DESERT = { sand: 0.5, grass: 0.2, period: 9, over: 0.63, grove: 2, saguaro: 0.3, scrub: 0.45, rocks: 0.07 };
const CACTI = [0x4f7d3c, 0x5a8a44, 0x46713a];
const JOSHUA = { bark: 0x948066, leaves: [0x7d9a4c, 0x8aa556, 0x6f8c45] };
const SCRUB = [0x8a9a6a, 0x9aa278, 0x7f8c5e, 0xa39a6a];
const ROCKS = [0xa8674a, 0xb7795a, 0x96593f];

/**
 * Where the woods and meadows are on a `size` × `size` grid: { forest,
 * meadow, sand }, each a Uint8Array, per tile 0 or how deep in (1 at the
 * edge, up to 3); `sand` is the desert (where `desert`, planDesert's, says),
 * 2 where Joshua trees grow. `free(x, z)` says whether a tile is open ground with nothing on
 * it: true, false (kept CLEAR tiles clear), or how many tiles round it to
 * keep clear (as a lane's, 1).
 */
export function planNature(water, size, free, { seed = 'nature', desert = null } = {}) {
  const n = size;
  const woods = valueNoise(`${seed}:forest`, FOREST.period);
  const grass = valueNoise(`${seed}:meadow`, MEADOW.period);
  const groves = valueNoise(`${seed}:joshua`, DESERT.period);
  const forest = new Uint8Array(n * n);
  const meadow = new Uint8Array(n * n);
  const sand = new Uint8Array(n * n); // the desert's open ground: 1, or 2 in a Joshua tree grove
  // Clear of anything built, and of the sea and the shore of lakes and rivers.
  const open = new Uint8Array(n * n);
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      let ok = true;
      for (let dz = -SHORE; dz <= SHORE && ok; dz++) {
        for (let dx = -SHORE; dx <= SHORE && ok; dx++) {
          const tx = x + dx, tz = z + dz;
          if (tx < 0 || tz < 0 || tx >= n || tz >= n) continue;
          const d = Math.max(Math.abs(dx), Math.abs(dz));
          const wet = water[tz * n + tx];
          if ((wet === WATER.sea && d <= SHORE) || (wet && d <= 1)) ok = false;
          else if (d <= CLEAR) {
            const keep = free(tx, tz);
            if (keep !== true && d <= (keep === false ? CLEAR : keep)) ok = false;
          }
        }
      }
      open[z * n + x] = ok;
    }
  }
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const i = z * n + x;
      if (!open[i]) continue;
      const dry = desert?.[i] || 0;
      if (dry > DESERT.sand) {
        sand[i] = groves(x, z) > DESERT.over ? 2 : 1;
        continue;
      }
      if (dry > DESERT.grass) continue;
      const w = woods(x, z), g = grass(x, z);
      if (w > FOREST.over) forest[i] = 1 + Math.min(2, Math.floor((w - FOREST.over) / 0.05));
      else if (g > MEADOW.over) meadow[i] = 1 + Math.min(2, Math.floor((g - MEADOW.over) / 0.05));
    }
  }
  return { forest, meadow, sand };
}

/**
 * The trees of `plan` (from planNature), on the ground of `levels`, or at
 * `ground(x, z)`'s height if given (the terrain's, its hills smoothed).
 */
export function createNature(plan, levels, size, { seed = 'nature', ground = null } = {}) {
  const n = size;
  const rng = seeded(seed);
  const corners = groundCorners(levels, n);
  // The ground's height at (px, pz), across its tile's corners.
  const heightAt = ground || ((px, pz) => {
    const x = Math.min(n - 1, Math.floor(px)), z = Math.min(n - 1, Math.floor(pz));
    const u = px - x, v = pz - z, N = n + 1;
    const a = corners[z * N + x], b = corners[z * N + x + 1], c = corners[(z + 1) * N + x + 1], d = corners[(z + 1) * N + x];
    return (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + c * u) * v;
  });

  const trees = []; // { x, y, z, scale, pine, color }, or in the desert { kind: 'saguaro' | 'joshua', shape: 0 | 1 }
  const scrub = [], rocks = []; // { x, y, z, scale, spin, color }
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const i = z * n + x;
      const deep = plan.forest[i];
      if (deep) {
        const count = deep === 1 ? TREES.edge : deep === 2 ? 2 : TREES.core;
        for (let k = 0; k < count; k++) {
          const px = x + 0.15 + rng() * 0.7, pz = z + 0.15 + rng() * 0.7;
          const pine = rng() < 0.45;
          const palette = pine ? PINES : LEAVES;
          trees.push({ x: px, y: heightAt(px, pz) - 0.01, z: pz, scale: 0.8 + rng() * 0.55, pine, spin: rng() * Math.PI, color: palette[Math.floor(rng() * palette.length)] });
        }
      }
      const sand = plan.sand?.[i];
      if (sand) {
        const spot = () => [x + 0.15 + rng() * 0.7, z + 0.15 + rng() * 0.7];
        const plant = (kind, scale, colors) => {
          const [px, pz] = spot();
          trees.push({ x: px, y: heightAt(px, pz) - 0.005, z: pz, scale, kind, shape: Math.floor(rng() * 2), spin: rng() * Math.PI * 2, color: colors[Math.floor(rng() * colors.length)] });
        };
        if (sand === 2) for (let k = 0; k < DESERT.grove; k++) { if (rng() < 0.7) plant('joshua', 0.8 + rng() * 0.5, JOSHUA.leaves); }
        else if (rng() < DESERT.saguaro) plant('saguaro', 0.75 + rng() * 0.5, CACTI);
        for (let k = 0; k < 2; k++) if (rng() < DESERT.scrub) { const [px, pz] = spot(); scrub.push({ x: px, y: heightAt(px, pz), z: pz, scale: 0.6 + rng() * 0.8, spin: rng() * Math.PI, color: SCRUB[Math.floor(rng() * SCRUB.length)] }); }
        if (rng() < DESERT.rocks) { const [px, pz] = spot(); rocks.push({ x: px, y: heightAt(px, pz) - 0.01, z: pz, scale: 0.6 + rng() * 1.2, spin: rng() * Math.PI, color: ROCKS[Math.floor(rng() * ROCKS.length)] }); }
      }
      if (plan.meadow[i]) {
        // Now and then a lone tree out in the meadow.
        if (rng() < 0.04) {
          const px = x + 0.5, pz = z + 0.5;
          trees.push({ x: px, y: heightAt(px, pz) - 0.01, z: pz, scale: 1 + rng() * 0.3, pine: false, spin: rng() * Math.PI, color: LEAVES[Math.floor(rng() * LEAVES.length)] });
        }
      }
    }
  }

  const group = new THREE.Group();
  group.name = 'nature';
  const matrix = new THREE.Matrix4();
  const at = new THREE.Vector3(), turn = new THREE.Quaternion(), size3 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const color = new THREE.Color();
  const instanced = (geometry, material, items, place, colorOf) => {
    if (!items.length) return null;
    const mesh = new THREE.InstancedMesh(geometry, material, items.length);
    items.forEach((item, k) => {
      place(item);
      mesh.setMatrixAt(k, matrix.compose(at, turn, size3));
      if (colorOf) mesh.setColorAt(k, color.setHex(colorOf(item)));
    });
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const standing = ({ x, y, z, scale, spin }) => {
    at.set(x, y, z);
    turn.setFromAxisAngle(up, spin);
    size3.setScalar(scale);
  };
  const flat = (hex) => new THREE.MeshStandardMaterial({ color: hex, roughness: 1, flatShading: true });

  // Trunks for all; a round crown on the broadleaves, a cone on the pines.
  const woods = trees.filter((t) => !t.kind);
  const trunks = instanced(new THREE.BoxGeometry(0.035, 0.14, 0.035).translate(0, 0.07, 0), flat(0x6b4a2f), woods, standing);
  const broad = woods.filter((t) => !t.pine);
  const pines = woods.filter((t) => t.pine);
  const crowns = instanced(new THREE.IcosahedronGeometry(0.12, 0).translate(0, 0.21, 0), flat(0xffffff), broad, standing, (t) => t.color);
  const cones = instanced(new THREE.ConeGeometry(0.11, 0.3, 6).translate(0, 0.25, 0), flat(0xffffff), pines, standing, (t) => t.color);
  // Each tree's instances, [mesh, index], so a car can knock one over (physics.js).
  woods.forEach((t, k) => (t.trunk = [trunks, k]));
  broad.forEach((t, k) => (t.crown = [crowns, k]));
  pines.forEach((t, k) => (t.crown = [cones, k]));

  // The desert's: a saguaro's column and its arms (one arm or two), a
  // Joshua tree's shaggy trunk and branches and the spiky tufts at their
  // ends (two shapes of each). Its trunk and crown, as a tree's, so a car
  // knocks it over the same way.
  for (const kind of ['saguaro', 'joshua']) {
    for (const shape of [0, 1]) {
      const these = trees.filter((t) => t.kind === kind && t.shape === shape);
      if (!these.length) continue;
      const { body, top } = kind === 'saguaro' ? saguaro(shape) : joshua(shape);
      const bodies = instanced(body, kind === 'saguaro' ? flat(0xffffff) : flat(JOSHUA.bark), these, standing, kind === 'saguaro' ? (t) => t.color : null);
      const tops = instanced(top, flat(0xffffff), these, standing, (t) => t.color);
      these.forEach((t, k) => {
        t.trunk = [bodies, k];
        t.crown = [tops, k];
      });
    }
  }
  // Scrub and rocks, only for the look: a car drives over them.
  const lying = ({ x, y, z, scale, spin }) => {
    at.set(x, y, z);
    turn.setFromAxisAngle(up, spin);
    size3.set(scale, scale * 0.6, scale);
  };
  const bush = instanced(new THREE.IcosahedronGeometry(0.045, 0).translate(0, 0.03, 0), flat(0xffffff), scrub, lying, (t) => t.color);
  instanced(new THREE.DodecahedronGeometry(0.05, 0).translate(0, 0.025, 0), flat(0xffffff), rocks, lying, (t) => t.color);
  if (bush) bush.castShadow = false;
  group.userData.trees = trees;
  return group;
}

/** Pieces merged into one geometry, each a geometry already placed. */
function merged(pieces) {
  const list = pieces.map((g) => {
    const flatG = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(flatG.attributes)) if (!['position', 'normal'].includes(name)) flatG.deleteAttribute(name);
    return flatG;
  });
  return mergeGeometries(list);
}

/** A rounded green stem `r` across from (x, y0) up to y1, along Y. */
function stem(r, x, y0, y1, z = 0) {
  const g = new THREE.CylinderGeometry(r, r, y1 - y0, 8).translate(x, (y0 + y1) / 2, z);
  const cap = new THREE.SphereGeometry(r, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2).translate(x, y1, z);
  return [g, cap];
}

/** A saguaro, as { body, top }: its column, and its arms (one, or two either side), each out and then up. */
function saguaro(shape) {
  const r = 0.026, tall = 0.4;
  const body = merged(stem(r, 0, 0, tall));
  const arms = [];
  const arm = (side, y, up) => {
    const out = 0.06 * side;
    arms.push(new THREE.CylinderGeometry(0.019, 0.019, Math.abs(out), 8).rotateZ(Math.PI / 2).translate(out / 2, y, 0));
    arms.push(new THREE.SphereGeometry(0.019, 8, 4).translate(out, y, 0));
    arms.push(...stem(0.019, out, y, y + up));
  };
  if (shape === 0) {
    arm(1, 0.17, 0.13);
    arm(-1, 0.22, 0.1);
  } else arm(1, 0.2, 0.12);
  return { body, top: merged(arms) };
}

/** A Joshua tree, as { body, top }: its trunk forking into branches that bend up, and a spiky tuft at the end of each. */
function joshua(shape) {
  const wood = [new THREE.CylinderGeometry(0.018, 0.024, 0.13, 6).translate(0, 0.065, 0)];
  const tufts = [];
  // Each branch: from the fork, `lean` radians off upright toward `turn` (round Y), `long`.
  const branches = shape === 0
    ? [[0.7, 0, 0.12], [0.6, 2.2, 0.1], [0.4, 4.2, 0.13]]
    : [[0.8, 0.6, 0.11], [0.55, 3.6, 0.12]];
  for (const [lean, turn, long] of branches) {
    const g = new THREE.CylinderGeometry(0.011, 0.015, long, 5).translate(0, long / 2, 0).rotateZ(-lean).rotateY(turn).translate(0, 0.12, 0);
    wood.push(g);
    const tip = new THREE.Vector3(0, long, 0).applyAxisAngle(new THREE.Vector3(0, 0, 1), -lean).applyAxisAngle(new THREE.Vector3(0, 1, 0), turn).add(new THREE.Vector3(0, 0.12, 0));
    // A short bend up, then the tuft: spiky leaves, a star of cones.
    wood.push(new THREE.CylinderGeometry(0.009, 0.011, 0.05, 5).translate(tip.x, tip.y + 0.022, tip.z));
    const y = tip.y + 0.05;
    tufts.push(new THREE.OctahedronGeometry(0.038, 0).scale(1, 1.25, 1).translate(tip.x, y + 0.02, tip.z));
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2 + turn;
      tufts.push(new THREE.ConeGeometry(0.008, 0.05, 3).rotateZ(-1.1).rotateY(a).translate(tip.x + Math.cos(a) * 0.02, y + 0.012, tip.z - Math.sin(a) * 0.02));
    }
  }
  return { body: merged(wood), top: merged(tufts) };
}

/** Frees the nature's geometries and materials. */
export function disposeNature(group) {
  group.traverse((o) => {
    o.geometry?.dispose();
    o.material?.dispose();
    o.dispose?.();
  });
}
