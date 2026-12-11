// (Rodin) A ranch out in the desert, where a farm would be (farm.js): an
// adobe ranch house, flat-roofed with its beams (vigas) poking out under the
// parapet, a second storey stepped back, turquoise doors and window frames
// and a shaded porch; an adobe stable with a tin roof and stall doors; a
// water tank up on its stand; a windpump turning over a stock tank; a corral
// of horses and a fenced pasture of longhorn cattle with hay bales; a
// pickup in the yard and a saguaro by the house. Its lane comes in at the
// gate, as a farm's. In the style of the isometric-city assets (kit.js's
// flat-shaded low-poly), but not copied from that project.
//
// Local coordinates as a farm's: origin at its middle, the ground at y = 0,
// `width` tiles along X and `depth` along Z; its buildings at the back (-Z),
// the corral and pasture in front (+Z). Each material's parts are merged
// into one mesh.
import * as THREE from 'three';
import { cow, Parts, Pen, pick } from './farm.js';
import { material } from './kit.js';
import { LANE } from './lane.js';

const ADOBE = [0xc98d60, 0xd29c6e, 0xbc8058, 0xd8a77b];
const TRIM = [0x3a9e98, 0x3c6e9e, 0x5a8f4e]; // doors and window frames: turquoise, blue or green
const HORSES = [
  { body: 0x7a4a2a, mane: 0x2a1d16 }, // bay
  { body: 0x9a5a32, mane: 0x6a3a1e }, // chestnut
  { body: 0x2a2523, mane: 0x1a1614 }, // black
  { body: 0xb8b2aa, mane: 0x6a6560 }, // grey
  { body: 0xd2a868, mane: 0xf0e6cc }, // palomino
];
const LONGHORNS = [
  { body: 0xa8582e, patch: 0xf1e8d8, head: 0xa8582e },
  { body: 0xd8c4a4, patch: 0x7a4a2a, head: 0xd8c4a4 },
  { body: 0x8a4a2a, patch: null, head: 0x8a4a2a },
];
const PICKUPS = [0xa8432e, 0xe9e6dd, 0x3f6a8a, 0x6f7a5a];

const COLOR = {
  yard: 0xcfae7e,
  roof: 0x9c7556, // the flat roof inside the parapet
  wood: 0x6b4a2f,
  viga: 0x8a6440,
  glass: 0x41566e,
  tin: 0x9aa0a4,
  pasture: 0xc9b77c, // dry grass
  bale: 0xd4ad4e,
  tank: 0xa9b0b5, // galvanized
  water: 0x5d9fc4,
  tower: 0x8a8f93,
  blade: 0xd9dcde,
  vane: 0xb33a2e,
  cactus: 0x4f7d3c,
  chile: 0xb0281e,
  tire: 0x2a2a2a,
};

/** A box from (x0, y0, z0) to (x1, y1, z1). */
function block(parts, x0, x1, y0, y1, z0, z1, color) {
  parts.box(x1 - x0, y1 - y0, z1 - z0, color, (x0 + x1) / 2, y0, (z0 + z1) / 2);
}

/** A round beam `r` across from a to b (Vector3s). */
function beam(parts, a, b, r, color, sides = 5) {
  const along = new THREE.Vector3().subVectors(b, a);
  const g = new THREE.CylinderGeometry(r, r, along.length(), sides);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.clone().normalize()));
  g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  parts.add(g, material(color));
}

/** An adobe block: walls `w` × `d`, `h` high, a parapet round its flat roof, and vigas out of its front and back walls. */
function adobe(parts, x, z, w, d, h, wall, y = 0) {
  block(parts, x - w / 2, x + w / 2, y, y + h, z - d / 2, z + d / 2, wall);
  const t = 0.022, lip = 0.035; // the parapet's thickness and height
  block(parts, x - w / 2 + t, x + w / 2 - t, y + h, y + h + 0.004, z - d / 2 + t, z + d / 2 - t, COLOR.roof);
  block(parts, x - w / 2, x + w / 2, y + h, y + h + lip, z - d / 2, z - d / 2 + t, wall);
  block(parts, x - w / 2, x + w / 2, y + h, y + h + lip, z + d / 2 - t, z + d / 2, wall);
  block(parts, x - w / 2, x - w / 2 + t, y + h, y + h + lip, z - d / 2, z + d / 2, wall);
  block(parts, x + w / 2 - t, x + w / 2, y + h, y + h + lip, z - d / 2, z + d / 2, wall);
  // The roof's beams, poking out of the walls just under it.
  const count = Math.max(2, Math.round(w / 0.09));
  for (let k = 0; k < count; k++) {
    const vx = x - w / 2 + (w * (k + 0.5)) / count;
    for (const side of [-1, 1]) {
      const g = new THREE.CylinderGeometry(0.008, 0.008, 0.05, 5).rotateX(Math.PI / 2).translate(vx, y + h - 0.025, z + side * (d / 2 + 0.02));
      parts.add(g, material(COLOR.viga));
    }
  }
}

/** A window facing +Z at (x, y, z) (its middle): a colored frame and the glass. */
function window(parts, x, y, z, trim, size = 0.06) {
  parts.box(size + 0.018, size + 0.018, 0.01, trim, x, y - (size + 0.018) / 2, z);
  parts.box(size, size, 0.014, COLOR.glass, x, y - size / 2, z);
}

/** The ranch house: adobe, a second storey stepped back, its door, windows and porch along the front (+Z). */
function ranchHouse(parts, rng) {
  const wall = pick(rng, ADOBE), trim = pick(rng, TRIM);
  const w = 0.6, d = 0.4, h = 0.22;
  adobe(parts, 0, 0, w, d, h, wall);
  // The upper storey, on the back of one side.
  const side = rng() < 0.5 ? -1 : 1;
  adobe(parts, side * 0.12, -0.06, 0.3, 0.24, 0.17, wall, h);
  window(parts, side * 0.12, h + 0.12, 0.062, trim);
  // A kiva chimney on the other corner.
  block(parts, -side * 0.24 - 0.035, -side * 0.24 + 0.035, h, h + 0.1, -0.15, -0.08, wall);
  const front = d / 2 + 0.002;
  parts.box(0.085, 0.15, 0.012, trim, -side * 0.05, 0, front); // the door
  for (const x of [-side * 0.22, side * 0.16]) window(parts, x, 0.16, front, trim);
  for (const x of [-0.18, 0.18]) window(parts, x, 0.15, -front, trim, 0.05);
  // A string of red chiles by the door.
  parts.box(0.014, 0.07, 0.014, COLOR.chile, -side * 0.11, 0.07, front + 0.01);
  // The porch: posts and a flat roof of poles, its floor of packed earth.
  const porch = 0.14;
  parts.box(w - 0.06, 0.012, porch, 0xb38a62, 0, 0, d / 2 + porch / 2);
  for (const x of [-w / 2 + 0.05, 0, w / 2 - 0.05]) parts.box(0.022, 0.17, 0.022, COLOR.wood, x, 0.012, d / 2 + porch - 0.015);
  parts.box(w - 0.02, 0.018, porch + 0.02, COLOR.wood, 0, 0.182, d / 2 + porch / 2);
}

/** The stable: long, low adobe, a tin roof sloping to the back, stall doors along its front (+Z). */
function stable(parts, rng) {
  const wall = pick(rng, ADOBE);
  const w = 0.8, d = 0.34, front = 0.22, back = 0.17;
  parts.add(
    new THREE.ExtrudeGeometry(new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(d / 2, back), new THREE.Vector2(-d / 2, front)]), { depth: w, bevelEnabled: false })
      .rotateY(Math.PI / 2)
      .translate(-w / 2, 0, 0),
    material(wall),
  );
  // (The shape's x runs along -Z after the turn, so its -x end is the front.)
  parts.slab(w + 0.06, [-d / 2 - 0.04, back - 0.01], [d / 2 + 0.05, front + 0.012], 0.014, COLOR.tin);
  const stalls = 4;
  for (let k = 0; k < stalls; k++) {
    const x = -w / 2 + (w * (k + 0.5)) / stalls;
    parts.box(0.11, 0.13, 0.01, COLOR.wood, x, 0, d / 2 + 0.003);
    parts.box(0.11, 0.01, 0.014, 0x4a3220, x, 0.065, d / 2 + 0.006);
  }
}

/** A water tank up on its stand: four legs, a round wooden tank, its cone roof. */
function waterTank(parts) {
  const legs = 0.22, r = 0.075;
  for (const x of [-0.05, 0.05]) for (const z of [-0.05, 0.05]) parts.box(0.014, legs, 0.014, COLOR.wood, x, 0, z);
  for (const y of [0.07, 0.15]) {
    parts.box(0.11, 0.01, 0.01, COLOR.wood, 0, y, -0.05);
    parts.box(0.11, 0.01, 0.01, COLOR.wood, 0, y, 0.05);
  }
  parts.add(new THREE.CylinderGeometry(r, r, 0.13, 10).translate(0, legs + 0.065, 0), material(0x8a6a48));
  for (const y of [legs + 0.03, legs + 0.1]) parts.add(new THREE.CylinderGeometry(r + 0.003, r + 0.003, 0.01, 10).translate(0, y, 0), material(0x4a4f54));
  parts.add(new THREE.ConeGeometry(r + 0.01, 0.06, 10).translate(0, legs + 0.16, 0), material(0x6a5a4c));
}

/**
 * A windpump: a steel lattice tower, a stock tank at its foot, and on top
 * its wheel of blades facing +Z (returned, to turn about its Z) and the tail
 * vane behind that keeps it in the wind.
 */
function windpump(parts, group, x, z, rotY) {
  const h = 0.72;
  parts.at(x, 0, z, 0, () => {
    const foot = 0.075, top = 0.018;
    const corner = (sx, sz, y) => new THREE.Vector3(sx * (foot + (top - foot) * (y / h)), y, sz * (foot + (top - foot) * (y / h)));
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) beam(parts, corner(sx, sz, 0), corner(sx, sz, h), 0.006, COLOR.tower, 4);
    for (const y of [0.15, 0.32, 0.48, 0.62]) {
      const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => corner(sx, sz, y));
      for (let k = 0; k < 4; k++) beam(parts, ring[k], ring[(k + 1) % 4], 0.004, COLOR.tower, 4);
    }
    // The stock tank beside it, full.
    parts.add(new THREE.CylinderGeometry(0.1, 0.1, 0.045, 14).translate(0, 0.0225, 0.2), material(COLOR.tank));
    parts.add(new THREE.CylinderGeometry(0.092, 0.092, 0.004, 14).translate(0, 0.042, 0.2), material(COLOR.water));
    beam(parts, new THREE.Vector3(0, 0.05, 0), new THREE.Vector3(0, 0.05, 0.11), 0.005, COLOR.tank, 4);
  });
  // The head, turned into the wind: its tail vane, and the wheel.
  const pivot = new THREE.Group();
  pivot.position.set(x, h, z);
  pivot.rotation.y = rotY;
  const head = new Parts();
  head.box(0.03, 0.03, 0.06, COLOR.tower, 0, 0, 0.01);
  head.box(0.008, 0.008, 0.16, COLOR.tower, 0, 0.012, -0.09);
  head.box(0.004, 0.075, 0.1, COLOR.vane, 0, -0.02, -0.17);
  head.build(pivot);
  const wheel = new Parts();
  const blades = 14;
  for (let k = 0; k < blades; k++) {
    const turn = (k / blades) * Math.PI * 2;
    wheel.add(new THREE.BoxGeometry(0.03, 0.09, 0.004).rotateY(0.35).translate(0, 0.1, 0).rotateZ(turn), material(COLOR.blade));
  }
  for (const r of [0.06, 0.145]) wheel.add(new THREE.TorusGeometry(r, 0.004, 4, 20), material(COLOR.tower));
  wheel.add(new THREE.CylinderGeometry(0.018, 0.018, 0.03, 8).rotateX(Math.PI / 2), material(COLOR.tower));
  const hub = wheel.build(new THREE.Group());
  hub.name = 'sails';
  hub.position.set(0, 0.015, 0.06);
  pivot.add(hub);
  group.add(pivot);
  return hub;
}

/** A horse facing +X, its colors from `kind` (HORSES), grazing (head down) or not. */
function horse(parts, kind, grazing) {
  const len = 0.15, tall = 0.06, wide = 0.05, legs = 0.075;
  parts.box(len, tall, wide, kind.body, 0, legs, 0);
  for (const x of [-0.055, 0.055]) for (const z of [-0.016, 0.016]) {
    parts.box(0.013, legs, 0.013, kind.body, x, 0, z);
    parts.box(0.015, 0.012, 0.015, 0x2a2523, x, 0, z);
  }
  // Its neck up (or down to the ground) and forward, its head on it, its mane along it.
  const neck = new THREE.Vector3(len / 2 - 0.01, legs + tall * 0.7, 0);
  const head = grazing ? new THREE.Vector3(len / 2 + 0.06, 0.03, 0) : new THREE.Vector3(len / 2 + 0.035, legs + tall + 0.065, 0);
  beam(parts, neck, head, 0.018, kind.body, 6);
  beam(parts, neck.clone().add(new THREE.Vector3(-0.012, 0.016, 0)), head.clone().add(new THREE.Vector3(-0.012, 0.014, 0)), 0.008, kind.mane, 4);
  const g = new THREE.BoxGeometry(0.06, 0.028, 0.03).rotateZ(grazing ? -1.2 : -0.5).translate(head.x + 0.02, head.y - 0.005, 0);
  parts.add(g, material(kind.body));
  parts.box(0.008, 0.016, 0.008, kind.body, head.x - 0.005, head.y + 0.008, -0.008); // ears
  parts.box(0.008, 0.016, 0.008, kind.body, head.x - 0.005, head.y + 0.008, 0.008);
  beam(parts, new THREE.Vector3(-len / 2, legs + tall - 0.01, 0), new THREE.Vector3(-len / 2 - 0.03, legs - 0.02, 0), 0.01, kind.mane, 4); // tail
}

/** A longhorn facing +X: a cow (farm.js's), and its long horns. */
function longhorn(parts, kind) {
  cow(parts, kind, false);
  const x = 0.085, y = 0.05 + 0.07 * 0.55 + 0.04;
  parts.box(0.012, 0.012, 0.19, 0xeee6d2, x, y, 0);
  for (const s of [-1, 1]) parts.box(0.01, 0.03, 0.01, 0xeee6d2, x, y, s * 0.095);
}

/** A pickup facing +X. */
function pickup(parts, rng) {
  const color = pick(rng, PICKUPS);
  parts.box(0.17, 0.04, 0.075, color, 0, 0.022, 0);
  parts.box(0.06, 0.04, 0.072, color, 0.015, 0.062, 0); // the cab
  parts.box(0.062, 0.03, 0.074, COLOR.glass, 0.016, 0.066, 0);
  parts.box(0.075, 0.025, 0.006, color, -0.05, 0.062, 0.034); // the bed's sides
  parts.box(0.075, 0.025, 0.006, color, -0.05, 0.062, -0.034);
  for (const x of [-0.055, 0.055]) for (const s of [-1, 1]) parts.add(new THREE.CylinderGeometry(0.022, 0.022, 0.014, 10).rotateX(Math.PI / 2).translate(x, 0.022, s * 0.037), material(COLOR.tire));
}

/** A saguaro, as nature.js's: its column and an arm or two. */
function saguaro(parts, x, z, scale) {
  const r = 0.026 * scale, tall = 0.4 * scale;
  parts.add(new THREE.CylinderGeometry(r, r, tall, 8).translate(x, tall / 2, z), material(COLOR.cactus));
  for (const [s, y, up] of [[1, 0.17, 0.13], [-1, 0.22, 0.1]]) {
    const ox = x + s * 0.06 * scale;
    parts.add(new THREE.CylinderGeometry(0.019 * scale, 0.019 * scale, 0.06 * scale, 8).rotateZ(Math.PI / 2).translate(x + s * 0.03 * scale, y * scale, z), material(COLOR.cactus));
    parts.add(new THREE.CylinderGeometry(0.019 * scale, 0.019 * scale, up * scale, 8).translate(ox, (y + up / 2) * scale, z), material(COLOR.cactus));
  }
}

/**
 * A ranch `width` × `depth` tiles (3 or more each), its look from `rng`:
 * as createFarm (farm.js), it returns { group, sails, gate }, `sails` its
 * windpump's wheel (to turn about its Z) or null, and its group's
 * userData.solids its buildings' footprints.
 */
export function createRanch({ rng, width = 3, depth = 3, wind = 0 }) {
  const parts = new Parts();
  const group = new THREE.Group();
  group.name = 'ranch';
  const W = width / 2, D = depth / 2;
  const flip = rng() < 0.5 ? -1 : 1; // the house on the left or the right
  const X = (x) => flip * x;

  // The yard at the back, packed earth: the house at one end, the stable and the water tank at the other.
  const back = -D + 0.08, yardFront = -D + 1.25;
  parts.box(width - 0.16, 0.006, yardFront - back, COLOR.yard, 0, 0, (back + yardFront) / 2);
  const solids = [{ x: X(-W + 0.42), z: -D + 0.36, w: 0.62, d: 0.56 }, { x: X(W - 0.62), z: -D + 0.34, w: 0.84, d: 0.4 }];
  parts.at(X(-W + 0.42), 0, -D + 0.3, 0, () => ranchHouse(parts, rng));
  parts.at(X(W - 0.62), 0, -D + 0.3, 0, () => stable(parts, rng));
  parts.at(X(W - 0.16), 0, -D + 0.75, 0, () => waterTank(parts));
  solids.push({ x: X(W - 0.16), z: -D + 0.75, w: 0.14, d: 0.14 });
  // Hay bales stacked by the stable.
  for (const [dx, dy] of [[0, 0], [0.09, 0], [0.045, 0.07]]) {
    parts.add(new THREE.CylinderGeometry(0.04, 0.04, 0.055, 10).rotateX(Math.PI / 2).translate(X(W - 0.42 + dx), 0.04 + dy, -D + 0.62), material(COLOR.bale));
  }
  // The gate: a drive in from the back edge, between the house and the stable.
  const gate = { x: X(-W + ((width - 1) >> 1) + 0.5), z: -D };
  parts.box(LANE.width, LANE.height, 0.2, LANE.dirt, gate.x, 0, -D + 0.1);
  for (const side of [-1, 1]) parts.box(LANE.rut.width, LANE.rut.height, 0.2, LANE.ruts, gate.x + side * LANE.rut.at, 0, -D + 0.1);
  saguaro(parts, X(-W + 0.12), -D + 0.95, 1.1);
  if (rng() < 0.7) parts.at(X(-0.1), 0, -D + 0.9, rng() * Math.PI * 2, () => pickup(parts, rng));

  // In front: the corral of horses on the house's side, the pasture of longhorns on the other.
  const front = D - 0.08, start = yardFront + 0.12;
  const corral = { x0: -W + 0.08, x1: -W + 0.08 + Math.min(1.3, width * 0.4) };
  const [cx0, cx1] = flip > 0 ? [corral.x0, corral.x1] : [-corral.x1, -corral.x0];
  const gateAt = X(-W + 0.95);
  const corralPen = new Pen(cx0, cx1, start, front, [gateAt - 0.08, gateAt + 0.08]);
  const pens = [corralPen];
  // `make()`: an animal's { species, kind, graze, draw(parts) }.
  const herd = (pen, x0, x1, count, make) => {
    const spots = [];
    for (let tries = 0; spots.length < count && tries < 60; tries++) {
      const x = x0 + 0.14 + rng() * (x1 - x0 - 0.28), z = start + 0.14 + rng() * (front - start - 0.28);
      if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 0.24)) continue;
      spots.push({ x, z });
      const yaw = rng() * Math.PI * 2;
      const a = make();
      pen.animal(x, z, yaw, a.species, a.kind, a.graze, a.draw);
    }
  };
  herd(corralPen, cx0, cx1, 3 + Math.floor(rng() * 2), () => {
    const kind = pick(rng, HORSES), graze = rng() < 0.4;
    return { species: 'horse', kind, graze, draw: (p) => horse(p, kind, graze) };
  });

  // The windpump stands past the pasture, on the far side.
  const sails = windpump(parts, group, X(W - 0.3), (start + front) / 2, wind);
  solids.push({ x: X(W - 0.3), z: (start + front) / 2 + 0.1, w: 0.2, d: 0.42 });
  const px0 = corral.x1 + 0.14, px1 = W - 0.6;
  const [a, b] = flip > 0 ? [px0, px1] : [-px1, -px0];
  if (b - a > 0.5) {
    parts.box(b - a, 0.008, front - start, COLOR.pasture, (a + b) / 2, 0, (start + front) / 2);
    const pasture = new Pen(a, b, start, front, null);
    pens.push(pasture);
    const kind = pick(rng, LONGHORNS);
    herd(pasture, a, b, 3 + Math.floor(rng() * 3), () => {
      const k = rng() < 0.2 ? pick(rng, LONGHORNS) : kind;
      return { species: 'longhorn', kind: k, graze: false, draw: (p) => longhorn(p, k) };
    });
    for (let k = 0; k < 2; k++) {
      const x = a + 0.12 + rng() * (b - a - 0.24), z = start + 0.12 + rng() * (front - start - 0.24);
      parts.add(new THREE.CylinderGeometry(0.04, 0.04, 0.055, 10).rotateZ(Math.PI / 2).rotateY(rng() * Math.PI).translate(x, 0.045, z), material(COLOR.bale));
    }
  }

  parts.build(group);
  group.userData.solids = solids;
  group.userData.pens = pens.map((pen) => pen.build(group));
  return { group, sails, gate };
}

