// (Rodin) A farm out in the country, over several tiles: a farmhouse with its
// porch, a red barn with a gambrel roof, a silo, a fenced paddock with cows,
// fields of crops and, on some, a windmill whose sails turn; on most, a
// tractor and a pickup in the yard, which you can drive; its lane comes in
// at the gate, the middle of its back edge. In the style of
// the isometric-city assets (kit.js's flat-shaded low-poly), but not copied
// from that project.
//
// Local coordinates: origin at the farm's middle, the ground at y = 0, the
// farm `width` tiles along X and `depth` along Z; its buildings at the back
// (-Z), the paddock and fields in front (+Z). Each material's parts are merged
// into one mesh, so a farm is a dozen meshes. In the desert a farm is a
// ranch instead (ranch.js), built from the same parts. A pen's fence and its
// animals are built apart (Pen), so pens.js can break the fence where the car
// you drive hits it and let the animals out.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { material, mesh } from './kit.js';
import { LANE } from './lane.js';
import { createFarmPickup, createTractor } from './tractor.js';

const UP = new THREE.Vector3(0, 1, 0);
const ONE = new THREE.Vector3(1, 1, 1);

const HOUSE_WALLS = [0xf3efe4, 0xe9dcc0, 0xdfe6ea, 0xf0e2c8];
const HOUSE_ROOFS = [0x4f4a47, 0x6b4636, 0x3f4d5a];
const BARNS = [0xa63a2e, 0x8e2f27, 0xb5523a, 0x8a8178]; // the last one weathered grey
const BARN_ROOFS = [0x55585c, 0x3e4147, 0x6a5a4c];
const COWS = [
  { body: 0xf4f1ea, patch: 0x24211f, head: 0xf4f1ea }, // black and white
  { body: 0x8a5a36, patch: null, head: 0x9c6a44 }, // brown
  { body: 0x2a2523, patch: null, head: 0x2a2523 }, // black
  { body: 0xc89a6a, patch: 0xf4f1ea, head: 0xc89a6a }, // tan and white
];
const CROPS = ['wheat', 'corn', 'green', 'plowed', 'hay'];

const COLOR = {
  gravel: 0xc9b48c,
  soil: 0x7a5a3a,
  furrow: 0x5e4329,
  wheat: 0xdcb64a,
  stubble: 0xd8c27c,
  bale: 0xd4ad4e,
  corn: 0x4f8a35,
  green: 0x7fb24a,
  fence: 0x8a6a48,
  trim: 0xf6f3ec,
  door: 0x5a3b28,
  glass: 0x41566e,
  silo: 0xb8bcc0,
  dome: 0x9aa3ab,
  band: 0x7d858c,
  mill: 0xf1ead8,
  millCap: 0x5a4a3e,
  sailFrame: 0x6b4a2f,
  sail: 0xf2ede2,
  trunk: 0x6b4a2f,
  leaves: 0x4e9a45,
  water: 0x5d9fc4,
  tire: 0x2a2a2a,
  hoof: 0x3a3330,
};

/**
 * Collects a farm's parts, each placed by the current frame (`at`), and
 * merges them into one mesh per material.
 */
export class Parts {
  constructor() {
    this.lists = new Map();
    this.matrix = new THREE.Matrix4();
  }

  add(geometry, mat) {
    let g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    g.clearGroups();
    g.applyMatrix4(this.matrix);
    if (!this.lists.has(mat)) this.lists.set(mat, []);
    this.lists.get(mat).push(g);
  }

  /** Runs `fn` with the frame moved to (x, y, z) and turned `rotY` about Y. */
  at(x, y, z, rotY, fn) {
    const saved = this.matrix.clone();
    const local = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, rotY), ONE);
    this.matrix.multiply(local);
    fn();
    this.matrix.copy(saved);
  }

  /** A box whose bottom is at y, turned `rotY` about its own middle. */
  box(w, h, d, color, x, y, z, rotY = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rotY) g.rotateY(rotY);
    this.add(g.translate(x, y + h / 2, z), material(color));
  }

  /** A roof slab between (z1, y1) and (z2, y2) (z1 < z2), `length` along X, its underside on the line. */
  slab(length, [z1, y1], [z2, y2], thickness, color) {
    const dz = z2 - z1, dy = y2 - y1, run = Math.hypot(dz, dy);
    const angle = Math.atan2(-dy, dz);
    const g = new THREE.BoxGeometry(length, thickness, run).rotateX(angle);
    // Its local up after the turn, to lift it so its underside lies on the line.
    const ny = Math.cos(angle), nz = Math.sin(angle);
    g.translate(0, (y1 + y2) / 2 + (ny * thickness) / 2, (z1 + z2) / 2 + (nz * thickness) / 2);
    this.add(g, material(color));
  }

  build(group) {
    for (const [mat, list] of this.lists) {
      const merged = mergeGeometries(list);
      list.forEach((g) => g.dispose());
      group.add(mesh(merged, mat));
    }
    this.lists.clear();
    return group;
  }
}

/** A walls-and-roof profile in (z, y), extruded `length` along X and centered. */
function profileGeometry(points, length) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (const [u, v] of points.slice(1)) shape.lineTo(u, v);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false });
  g.rotateY(Math.PI / 2); // the extrusion now runs along +X, the shape's x along -Z
  g.translate(-length / 2, 0, 0);
  return g;
}

/** A window facing +Z at (x, y, z): a white frame and the glass. */
export function windowAt(parts, x, y, z, size = 0.075) {
  parts.box(size + 0.02, size + 0.02, 0.01, COLOR.trim, x, y - (size + 0.02) / 2, z);
  parts.box(size, size, 0.014, COLOR.glass, x, y - size / 2, z);
}

/** The farmhouse: two floors, a chimney and a porch along its front (+Z). */
function farmhouse(parts, rng) {
  const width = 0.56, depth = 0.4, wall = 0.36, pitch = 40;
  const wallColor = pick(rng, HOUSE_WALLS), roof = pick(rng, HOUSE_ROOFS);
  const rise = (depth / 2) * Math.tan(THREE.MathUtils.degToRad(pitch));
  parts.box(width + 0.02, 0.03, depth + 0.02, 0x9a948a, 0, 0, 0); // foundation
  parts.add(profileGeometry([[-depth / 2, 0], [depth / 2, 0], [depth / 2, wall], [0, wall + rise], [-depth / 2, wall]], width).translate(0, 0.03, 0), material(wallColor));
  const eave = 0.04, top = 0.03 + wall + rise;
  for (const side of [-1, 1]) {
    const low = [side * (depth / 2 + eave), 0.03 + wall - eave * Math.tan(THREE.MathUtils.degToRad(pitch))];
    const ridge = [0, top];
    parts.slab(width + 0.06, side < 0 ? low : ridge, side < 0 ? ridge : low, 0.022, roof);
  }
  parts.box(0.06, 0.2, 0.06, 0x8c5a44, width * 0.3, top - 0.12, -depth * 0.15); // chimney
  // The front: a door, windows on both floors, and a porch.
  const front = depth / 2 + 0.002;
  parts.box(0.09, 0.16, 0.012, COLOR.door, 0, 0.03, front);
  for (const x of [-0.18, 0.18]) windowAt(parts, x, 0.17, front);
  for (const x of [-0.18, 0, 0.18]) windowAt(parts, x, 0.33, front);
  for (const x of [-0.2, 0.2]) windowAt(parts, x, 0.3, -front, 0.07);
  parts.box(width, 0.025, 0.14, 0xb09a7c, 0, 0, depth / 2 + 0.07); // porch floor
  for (const x of [-width / 2 + 0.02, -0.08, 0.08, width / 2 - 0.02]) parts.box(0.02, 0.17, 0.02, COLOR.trim, x, 0.025, depth / 2 + 0.13);
  parts.slab(width + 0.02, [depth / 2, 0.215], [depth / 2 + 0.16, 0.19], 0.018, roof);
}

/** The barn: a gambrel roof, ridge along X, its big doors on the +X gable end. */
function barn(parts, rng) {
  const length = 0.85, half = 0.3, wall = 0.3;
  const knee = [0.2, 0.46], ridge = 0.56;
  const red = pick(rng, BARNS), roof = pick(rng, BARN_ROOFS);
  parts.add(
    profileGeometry([[-half, 0], [half, 0], [half, wall], [knee[0], knee[1]], [0, ridge], [-knee[0], knee[1]], [-half, wall]], length),
    material(red),
  );
  const over = 0.035, t = 0.022, L = length + 0.06;
  const eave = (side) => [side * (half + over), wall - over * ((knee[1] - wall) / (half - knee[0]))];
  parts.slab(L, eave(-1), [-knee[0], knee[1]], t, roof);
  parts.slab(L, [-knee[0], knee[1]], [0, ridge], t, roof);
  parts.slab(L, [0, ridge], [knee[0], knee[1]], t, roof);
  parts.slab(L, [knee[0], knee[1]], eave(1), t, roof);
  // The doors on the gable end (+X): a big pair below, the hayloft's above, white trimmed and braced.
  const end = length / 2 + 0.004;
  const door = (w, h, y) => {
    parts.box(0.01, h, w, darker(red), end, y, 0);
    parts.box(0.014, h + 0.02, 0.016, COLOR.trim, end, y - 0.01, -w / 2);
    parts.box(0.014, h + 0.02, 0.016, COLOR.trim, end, y - 0.01, w / 2);
    parts.box(0.014, 0.016, w + 0.016, COLOR.trim, end, y + h, 0);
    const diagonal = Math.hypot(w, h);
    for (const s of [-1, 1]) {
      const g = new THREE.BoxGeometry(0.012, diagonal, 0.012).rotateX(s * Math.atan2(w, h)).translate(end + 0.002, y + h / 2, 0);
      parts.add(g, material(COLOR.trim));
    }
  };
  door(0.24, 0.21, 0);
  door(0.1, 0.09, 0.33);
  // White trim up the corners, and windows along its sides.
  for (const x of [-length / 2, length / 2]) for (const z of [-half, half]) parts.box(0.02, wall, 0.02, COLOR.trim, x, 0, z);
  for (const x of [-0.2, 0.05]) {
    parts.box(0.07, 0.06, 0.01, COLOR.trim, x, 0.17, half + 0.003);
    parts.box(0.07, 0.06, 0.01, COLOR.trim, x, 0.17, -half - 0.003);
  }
}

/** A silo: a tall round tower with a dome. */
function silo(parts) {
  const r = 0.1, h = 0.58;
  parts.add(new THREE.CylinderGeometry(r, r, h, 12).translate(0, h / 2, 0), material(COLOR.silo));
  for (const y of [0.15, 0.32, 0.49]) parts.add(new THREE.CylinderGeometry(r + 0.004, r + 0.004, 0.014, 12).translate(0, y, 0), material(COLOR.band));
  parts.add(new THREE.SphereGeometry(r + 0.004, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, h, 0), material(COLOR.dome));
}

/** A windmill's tower and cap, turned `rotY`; its sails (returned) face its +Z and turn about Z. */
function windmill(parts, group, x, z, rotY) {
  const h = 0.64;
  parts.at(x, 0, z, rotY, () => {
    parts.add(new THREE.CylinderGeometry(0.095, 0.165, h, 8).translate(0, h / 2, 0), material(COLOR.mill));
    parts.add(new THREE.ConeGeometry(0.125, 0.16, 8).translate(0, h + 0.08, 0), material(COLOR.millCap));
    parts.box(0.065, 0.11, 0.01, COLOR.door, 0, 0, 0.158);
    parts.box(0.012, 0.012, 0.09, COLOR.millCap, 0, h - 0.05, 0.07); // the axle
    windowAt(parts, 0, 0.38, 0.132, 0.05);
  });

  const sails = new Parts();
  for (let k = 0; k < 4; k++) {
    const turn = (k * Math.PI) / 2;
    const stock = new THREE.BoxGeometry(0.016, 0.42, 0.014).translate(0, 0.21, 0).rotateZ(turn);
    sails.add(stock, material(COLOR.sailFrame));
    const cloth = new THREE.BoxGeometry(0.085, 0.3, 0.005).translate(0.05, 0.235, 0.004).rotateZ(turn);
    sails.add(cloth, material(COLOR.sail));
    for (const r of [0.09, 0.19, 0.29, 0.38]) {
      const bar = new THREE.BoxGeometry(0.095, 0.009, 0.009).translate(0.045, r, 0.006).rotateZ(turn);
      sails.add(bar, material(COLOR.sailFrame));
    }
  }
  sails.add(new THREE.CylinderGeometry(0.025, 0.025, 0.035, 8).rotateX(Math.PI / 2), material(COLOR.millCap));
  const hub = sails.build(new THREE.Group());
  hub.name = 'sails';
  // On the cap's front, facing +Z of the windmill.
  const pivot = new THREE.Group();
  pivot.position.set(x, h - 0.045, z);
  pivot.rotation.y = rotY;
  hub.position.set(0, 0, 0.125);
  pivot.add(hub);
  group.add(pivot);
  return hub;
}

/** A cow facing +X, its look from `kind` (COWS), grazing (head down) or not. */
export function cow(parts, kind, grazing) {
  const len = 0.15, tall = 0.07, wide = 0.065, legs = 0.05;
  parts.box(len, tall, wide, kind.body, 0, legs, 0);
  if (kind.patch) {
    parts.box(0.05, tall + 0.004, wide + 0.004, kind.patch, -0.03, legs - 0.002, 0);
    parts.box(0.03, tall * 0.6, wide + 0.006, kind.patch, 0.045, legs + tall * 0.4, 0);
  }
  for (const x of [-0.055, 0.055]) for (const z of [-0.022, 0.022]) {
    parts.box(0.016, legs, 0.016, kind.body, x, 0, z);
    parts.box(0.018, 0.01, 0.018, COLOR.hoof, x, 0, z);
  }
  const headY = grazing ? 0.025 : legs + tall * 0.55;
  parts.box(0.05, 0.045, 0.042, kind.head, len / 2 + 0.02, headY, 0);
  parts.box(0.02, 0.028, 0.036, 0xd9a0a0, len / 2 + 0.05, headY + 0.003, 0); // muzzle
  parts.box(0.012, 0.012, 0.07, 0xe8e0cc, len / 2 + 0.01, headY + 0.04, 0); // horns
  parts.box(0.06, 0.006, 0.006, kind.body, -len / 2 - 0.02, legs + tall - 0.02, 0, 0); // tail
}

export const FENCE = { color: COLOR.fence, post: { w: 0.02, h: 0.1 }, rail: { h: 0.012, d: 0.008, ys: [0.04, 0.075] } };

/**
 * A rail fence round the rectangle [x0, x1] × [z0, z1], with a gap for the
 * gate on the back side. With `panels`, each post and the rails from it to
 * the next go in it too, as { x, z, to: { x, z } | null, skip, out: { x, z } }
 * (`skip`: the gate's gap along the rails, `out`: the way out of the pen).
 */
export function fence(parts, x0, x1, z0, z1, gate, panels = null) {
  const post = (x, z) => parts.box(FENCE.post.w, FENCE.post.h, FENCE.post.w, COLOR.fence, x, 0, z);
  const run = (ax, az, bx, bz, skip, out) => {
    const length = Math.hypot(bx - ax, bz - az);
    const count = Math.max(1, Math.round(length / 0.22));
    for (let k = 0; k <= count; k++) {
      const x = ax + ((bx - ax) * k) / count, z = az + ((bz - az) * k) / count;
      post(x, z);
      panels?.push({ x, z, to: k < count ? { x: ax + ((bx - ax) * (k + 1)) / count, z: az + ((bz - az) * (k + 1)) / count } : null, skip: skip || null, out });
    }
    const along = Math.abs(bx - ax) > Math.abs(bz - az);
    const rail = (from, to, y) => {
      const mx = along ? (from + to) / 2 : ax, mz = along ? az : (from + to) / 2;
      const w = along ? to - from : 0.008, d = along ? 0.008 : to - from;
      parts.box(w, 0.012, d, COLOR.fence, mx, y, mz);
    };
    const a = along ? Math.min(ax, bx) : Math.min(az, bz), b = along ? Math.max(ax, bx) : Math.max(az, bz);
    for (const y of FENCE.rail.ys) {
      if (skip) {
        rail(a, skip[0], y);
        rail(skip[1], b, y);
      } else rail(a, b, y);
    }
  };
  run(x0, z0, x1, z0, gate, { x: 0, z: -1 });
  run(x0, z1, x1, z1, null, { x: 0, z: 1 });
  run(x0, z0, x0, z1, null, { x: -1, z: 0 });
  run(x1, z0, x1, z1, null, { x: 1, z: 0 });
}

/**
 * A pen over [x0, x1] × [z0, z1] (a farm's paddock, a ranch's corral or
 * pasture): its fence and its animals each merged on their own, apart from
 * the farm's other parts, and what pens.js needs to break the fence and let
 * the animals out: the fence's panels, and each animal's place and look.
 */
export class Pen {
  constructor(x0, x1, z0, z1, gate) {
    this.rect = { x0, x1, z0, z1 };
    this.fence = new Parts();
    this.herd = new Parts();
    this.panels = [];
    this.animals = [];
    fence(this.fence, x0, x1, z0, z1, gate, this.panels);
  }

  /** An animal at (x, z) turned `yaw`: `species` (horses.js's), its colors `kind`, grazing or not, drawn by `draw(parts)`. */
  animal(x, z, yaw, species, kind, graze, draw) {
    this.herd.at(x, 0, z, yaw, () => draw(this.herd));
    this.animals.push({ x, z, yaw, species, kind, graze });
  }

  /** Builds its fence and its animals into `group`; returns what goes in the group's userData.pens. */
  build(group) {
    const fenceGroup = this.fence.build(new THREE.Group());
    fenceGroup.name = 'fence';
    const herdGroup = this.herd.build(new THREE.Group());
    herdGroup.name = 'herd';
    group.add(fenceGroup, herdGroup);
    return { rect: this.rect, panels: this.panels, animals: this.animals, fence: fenceGroup, herd: herdGroup };
  }
}

/** A field over [x0, x1] × [z0, z1]: `crop` in rows along Z. */
function field(parts, crop, x0, x1, z0, z1, rng) {
  const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const base = crop === 'hay' ? COLOR.stubble : COLOR.soil;
  parts.box(w, 0.012, d, base, cx, 0, cz);
  if (crop === 'hay') {
    // Mown, and the hay rolled into bales.
    const bales = 3 + Math.floor(rng() * 4);
    for (let k = 0; k < bales; k++) {
      const bx = x0 + 0.1 + rng() * (w - 0.2), bz = z0 + 0.1 + rng() * (d - 0.2);
      const g = new THREE.CylinderGeometry(0.04, 0.04, 0.055, 10).rotateZ(Math.PI / 2).rotateY(rng() * Math.PI).translate(bx, 0.052, bz);
      parts.add(g, material(COLOR.bale));
    }
    return;
  }
  const look = {
    wheat: { color: COLOR.wheat, height: 0.04, width: 0.07, gap: 0.1 },
    corn: { color: COLOR.corn, height: 0.07, width: 0.045, gap: 0.09 },
    green: { color: COLOR.green, height: 0.022, width: 0.05, gap: 0.08 },
    plowed: { color: COLOR.furrow, height: 0.008, width: 0.04, gap: 0.07 },
  }[crop];
  const rows = Math.max(1, Math.floor((w - 0.06) / look.gap));
  const start = cx - ((rows - 1) * look.gap) / 2;
  for (let k = 0; k < rows; k++) parts.box(look.width, look.height, d - 0.06, look.color, start + k * look.gap, 0.012, cz);
}

/** A broadleaf tree, as nature.js's. */
function tree(parts, x, z, scale) {
  parts.box(0.035 * scale, 0.14 * scale, 0.035 * scale, COLOR.trunk, x, 0, z);
  parts.add(new THREE.IcosahedronGeometry(0.12 * scale, 0).translate(x, 0.21 * scale, z), material(COLOR.leaves));
}

/**
 * Parks `vehicle` (tractor.js's) at (x, z) in `group`, its nose turned `yaw`
 * from +Z: its own object, not merged, so you can pick it and drive it
 * (town.js's pickOf, drive.js), and the car you drive can shove it.
 */
export function yard(group, vehicle, x, z, yaw, part) {
  vehicle.position.set(x, 0, z);
  vehicle.rotation.y = yaw;
  vehicle.userData.part = part;
  vehicle.userData.knock = 'car';
  group.add(vehicle);
  return vehicle;
}

export const pick = (rng, list) => list[Math.floor(rng() * list.length)];
const darker = (hex) => new THREE.Color(hex).multiplyScalar(0.78).getHex();

/**
 * A farm `width` × `depth` tiles (3 or more each), its look from `rng`.
 * `wind` is where its windmill (if it has one) faces, as a turn about Y in
 * the farm's coordinates: the town gives all of them the same, in its own.
 * Returns { group, sails, gate }: `sails` is the windmill's sails (to turn
 * about their Z) or null; `gate` ({ x, z }) is where a lane comes in, on
 * its back edge, at the middle of a tile. The group's userData.solids are
 * its buildings' footprints ({ x, z, w, d }), which stop a car (physics.js).
 */
export function createFarm({ rng, width = 3, depth = 3, wind = 0 }) {
  const parts = new Parts();
  const group = new THREE.Group();
  group.name = 'farm';
  const W = width / 2, D = depth / 2;
  const flip = rng() < 0.5 ? -1 : 1; // the house on the left or the right
  const X = (x) => flip * x;

  // The farmyard at the back: gravel, the house at one end, the barn and the silo at the other.
  const back = -D + 0.08, yardFront = -D + 1.25;
  parts.box(width - 0.16, 0.006, yardFront - back, COLOR.gravel, 0, 0, (back + yardFront) / 2);
  // What a car stops at (physics.js): the buildings' footprints, { x, z, w, d }.
  const solids = [{ x: X(-W + 0.42), z: -D + 0.36, w: 0.58, d: 0.42 }, { x: X(W - 0.78), z: -D + 0.54, w: 0.85, d: 0.6 }];
  parts.at(X(-W + 0.42), 0, -D + 0.36, 0, () => farmhouse(parts, rng));
  // The barn, its doors facing the front.
  parts.at(X(W - 0.78), 0, -D + 0.54, -Math.PI / 2, () => barn(parts, rng));
  if (rng() < 0.75) {
    parts.at(X(W - 0.22), 0, -D + 0.26, 0, () => silo(parts));
    solids.push({ x: X(W - 0.22), z: -D + 0.26, w: 0.2, d: 0.2 });
  }
  // The gate: a drive in from the back edge, between the house and the barn.
  const gate = { x: X(-W + ((width - 1) >> 1) + 0.5), z: -D };
  parts.box(LANE.width, LANE.height, 0.2, LANE.dirt, gate.x, 0, -D + 0.1);
  for (const side of [-1, 1]) parts.box(LANE.rut.width, LANE.rut.height, 0.2, LANE.ruts, gate.x + side * LANE.rut.at, 0, -D + 0.1);
  tree(parts, X(-W + 0.12), -D + 0.95, 1.1);
  if (rng() < 0.5) tree(parts, X(-W + 0.9), -D + 0.12, 0.9);
  // A trough by the paddock's gate.
  parts.box(0.12, 0.035, 0.05, 0x8a8178, X(-W + 0.95), 0, -D + 1.12);
  parts.box(0.1, 0.004, 0.034, COLOR.water, X(-W + 0.95), 0.033, -D + 1.12);

  const mill = rng() < 0.55;
  // Its tractor, standing in the yard: one you can drive (tractor.js).
  if (rng() < 0.6) {
    const yaw = rng() * Math.PI * 2;
    yard(group, createTractor(Math.floor(rng() * 8)), X(-0.15), -D + 0.95, yaw, 'tractor');
  }

  // In front: the paddock on the house's side, fields on the other.
  const front = D - 0.08, start = yardFront + 0.12;
  const paddock = { x0: -W + 0.08, x1: -W + 0.08 + Math.min(1.3, width * 0.4), z0: start, z1: front };
  const [px0, px1] = flip > 0 ? [paddock.x0, paddock.x1] : [-paddock.x1, -paddock.x0];
  const gateAt = X(-W + 0.95);
  const pen = new Pen(px0, px1, paddock.z0, paddock.z1, [gateAt - 0.08, gateAt + 0.08]);
  const herd = pick(rng, COWS);
  const spots = [];
  const cows = 3 + Math.floor(rng() * 3);
  for (let tries = 0; spots.length < cows && tries < 60; tries++) {
    const x = px0 + 0.14 + rng() * (px1 - px0 - 0.28), z = paddock.z0 + 0.14 + rng() * (paddock.z1 - paddock.z0 - 0.28);
    if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 0.22)) continue;
    spots.push({ x, z });
    // Now and then one of another color in the herd.
    const kind = rng() < 0.15 ? pick(rng, COWS) : herd;
    const yaw = rng() * Math.PI * 2, graze = rng() < 0.5;
    pen.animal(x, z, yaw, 'cow', kind, graze, (p) => cow(p, kind, graze));
  }

  // The fields: one per 1.4 tiles or so of what's left, a gap between them.
  // A windmill stands past the fields, on a strip of grass along the side.
  const sails = mill ? windmill(parts, group, X(W - 0.3), (start + front) / 2, wind) : null;
  if (mill) solids.push({ x: X(W - 0.3), z: (start + front) / 2, w: 0.33, d: 0.33 });
  const fx0 = paddock.x1 + 0.14, fx1 = mill ? W - 0.6 : W - 0.08;
  const count = Math.max(1, Math.round((fx1 - fx0) / 1.3));
  const gap = 0.1, each = (fx1 - fx0 - gap * (count - 1)) / count;
  let last = null;
  for (let k = 0; k < count; k++) {
    const a = fx0 + k * (each + gap), b = a + each;
    let crop = pick(rng, CROPS);
    if (crop === last) crop = pick(rng, CROPS);
    last = crop;
    const [x0, x1] = flip > 0 ? [a, b] : [-b, -a];
    field(parts, crop, x0, x1, start, front, rng);
  }

  // And, by the house, the farm's pickup, nose along the yard.
  if (rng() < 0.65) yard(group, createFarmPickup(Math.floor(rng() * 8)), X(-W + 0.56), -D + 0.98, (flip * Math.PI) / 2, 'pickup');

  parts.build(group);
  group.userData.solids = solids;
  group.userData.pens = [pen.build(group)];
  return { group, sails, gate };
}
