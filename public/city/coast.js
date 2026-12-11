// (Rodin) The coast's towns and harbors: where they go, and what's built on
// the water. Town.update() calls planCoast() once the towns are sited, and
// builds what it plans (town.js's #coast):
// - a port town: a street along the waterfront and one behind, its houses
//   and buildings between; in front of it, the port: a quay where a
//   container ship is docked, under two gantry cranes and among stacked
//   containers, a smaller quay where the ferry is docked, its terminal and
//   the cars waiting to board; and a marina;
// - a marina town, the same but smaller, with a bigger marina;
// - a cove: a round bay cut into the shore, where sailboats lie at anchor.
// Each on a different side of the island, the towns as near the inland towns
// as there's room, joined to their roads. The shore is made straight where
// the towns meet the water (the sea's carved out in front, the land filled in
// behind), so the quays run along it. harbor.js puts the boats at the berths,
// slips and anchorages these return, and keeps the boat you steer off the
// quays and pontoons (`solids`).
//
// Each site has a frame: u along the shore, v inland from the waterfront
// (v < 0 is the sea), in tiles. What's built on the water is in the site's
// own coordinates, x = u and z = -v (out to sea), turned to face it.
// Built in the style of the isometric-city assets (kit.js), not copied.
import * as THREE from 'three';
import { box, material, mesh } from './kit.js';
import { createCar, pickCar } from './car.js';
import { WATER, WATER_LEVEL } from './terrain.js';

// Each site's size: tiles along the shore and inland; the open water it
// needs in front (tiles to the map's edge).
export const SITES = {
  port: { length: 14, depth: 4, sea: 8, name: 'Port Haven', front: 'Harbour Rd', back: 'Chandlers St' },
  marina: { length: 10, depth: 4, sea: 6, name: 'Gull Bay', front: 'Marina Walk', back: 'Ropewalk' },
  cove: { length: 10, depth: 6, sea: 5, radius: 4.2 },
};
const APART = 40; // tiles between two sites' middles, at least
const EDGE = 3; // tiles kept clear along the map's edges
const UNEVEN = 6; // how far the shore along a site may wander in or out (tiles), before it's straightened
const HILLY = 0.35; // of a site's land, at most, on a hill (it's leveled)

// The port, along its waterfront (u, tiles): the ferry's quay, then the
// container ship's, then a marina. How far each quay reaches out (z).
const PORT = { ferry: [0.8, 4.6], ferryOut: 0.9, cargo: [5, 9.5], cargoOut: 1.6, marina: [9.9, 13.8] };
const MARINA = { walk: 0.22, out: 0.9, pontoon: 0.16, finger: 0.7, every: 0.6, width: 0.05 };
const DECK = 0.02; // a quay's top, above the ground's 0
const PONTOON = WATER_LEVEL + 0.045; // a floating pontoon's top
const SHIP = { container: { length: 3, width: 0.52 }, ferry: { length: 1.6, width: 0.44 } }; // boat.js's BOATS
const GAP = 0.06; // between a docked boat and its quay

const MAT = {
  concrete: () => material(0xbdb8ad),
  edge: () => material(0xe3c34a),
  fender: () => material(0x2b2f35),
  wood: () => material(0xa47a4c),
  plank: () => material(0x8f6a42),
  pile: () => material(0x5e4a36),
  crane: () => material(0x3d6fb0),
  craneDark: () => material(0x2b4f80),
  white: () => material(0xf1efe9),
  glass: () => material(0x9fc4dc, { roughness: 0.15, metalness: 0.2 }),
  roof: () => material(0x2f6fb5),
  beacon: () => material(0xd0302a, { emissive: 0xff2a1a, emissiveIntensity: 0.8 }),
};
const CONTAINER_COLORS = [0xc8352e, 0x2f6fb5, 0x2f8f5b, 0xe8792c, 0xd9a531, 0x8a8f93, 0x6b4a8a, 0xe9e9e4];

/** A site's frame: facing the sea `sea` ({ x, z }, a unit along an axis), its waterfront `front` tiles in from that edge, along the shore from `t0`. */
function frame(sea, n, front, t0, length) {
  const yaw = Math.atan2(sea.x, sea.z); // a group turned by this has its +Z out to sea
  const along = { x: Math.round(Math.cos(yaw)), z: Math.round(-Math.sin(yaw)) }; // and its +X along the shore
  const inland = { x: -sea.x, z: -sea.z };
  const line = sea.x < 0 || sea.z < 0 ? front : n - front;
  const start = along.x + along.z > 0 ? t0 : t0 + length;
  const origin = sea.x ? { x: line, z: start } : { x: start, z: line };
  const point = (u, v) => ({ x: origin.x + u * along.x + v * inland.x, z: origin.z + u * along.z + v * inland.z });
  const tile = (u, v) => {
    const p = point(u + 0.5, v + 0.5);
    return [Math.floor(p.x), Math.floor(p.z)];
  };
  return { sea, inland, along, yaw, origin, point, tile, length };
}

/** The tile `k` in from the edge facing `sea`, at `t` along it. */
function edgeTile(sea, n, k, t) {
  if (sea.x < 0) return [k, t];
  if (sea.x > 0) return [n - 1 - k, t];
  if (sea.z < 0) return [t, k];
  return [t, n - 1 - k];
}

const SIDES = [{ x: -1, z: 0 }, { x: 1, z: 0 }, { x: 0, z: -1 }, { x: 0, z: 1 }];

/**
 * Where the port town, the marina town and the cove go, and the shore
 * reshaped for them: `water` and `levels` (terrain.js's) are changed, and
 * `taken` (the towns' mask: 1 a town, 2 the tile round it) gets them too.
 * `towns` are the inland towns' rects. Returns { sites, flat (tile indices
 * to level) }, or null if there's no room for them.
 */
export function planCoast({ levels, water, n, taken, towns }) {
  const middles = towns.map((r) => ({ x: r.x + r.w / 2, z: r.z + r.h / 2 }));
  const sites = [];
  const flat = new Set();
  const at = (x, z) => z * n + x;
  const inMap = (x, z) => x >= EDGE && z >= EDGE && x < n - EDGE && z < n - EDGE;

  // How many tiles of sea there are in from the edge facing `sea`, at `t` along it.
  const shore = (sea, t) => {
    let k = 0;
    for (; k < n / 2; k++) {
      const [x, z] = edgeTile(sea, n, k, t);
      if (water[at(x, z)] !== WATER.sea) break;
    }
    return k;
  };

  for (const kind of ['port', 'marina', 'cove']) {
    const spec = SITES[kind];
    const L = spec.length, D = spec.depth;
    let best = null;
    for (const sea of SIDES) {
      if (sites.some((s) => s.sea === sea)) continue; // a side each
      const depths = Array.from({ length: n }, (_, t) => shore(sea, t));
      for (let t0 = EDGE + 2; t0 + L < n - EDGE - 2; t0++) {
        const span = depths.slice(t0, t0 + L);
        const sorted = [...span].sort((a, b) => a - b);
        const front = sorted[Math.floor(L / 2)];
        if (sorted[L - 1] - sorted[0] > UNEVEN || front < spec.sea + 1) continue;
        const f = frame(sea, n, front, t0, L);
        // Its land, and a tile round it: in the map, clear of the towns and
        // other sites, no lake or river near, not too hilly.
        let ok = true, hills = 0;
        for (let v = 0; v <= D + 2 && ok; v++) {
          for (let u = -2; u <= L + 1 && ok; u++) {
            const [x, z] = f.tile(u, v);
            if (!inMap(x, z)) { ok = false; break; }
            const i = at(x, z);
            if (water[i] === WATER.lake || water[i] === WATER.river) ok = false;
            else if (v <= D && u >= -1 && u <= L && taken[i]) ok = false;
            else if (v < D && u >= 0 && u < L && levels[i]) hills++;
          }
        }
        if (!ok || hills > HILLY * L * D) continue;
        const mid = f.point(L / 2, D / 2);
        if (sites.some((s) => Math.hypot(s.middle.x - mid.x, s.middle.z - mid.z) < APART)) continue;
        // The towns as near the inland towns as there's room; the cove as far from the other sites.
        const near = Math.min(...middles.map((m) => Math.hypot(m.x - mid.x, m.z - mid.z)));
        const score = kind === 'cove' ? -Math.min(...sites.map((s) => Math.hypot(s.middle.x - mid.x, s.middle.z - mid.z))) : near;
        if (!best || score < best.score) best = { score, f, front, mid };
      }
    }
    if (!best) continue;
    const { f, front, mid } = best;
    const site = { kind, ...spec, ...f, front, middle: mid };
    sites.push(site);

    // The shore made straight: the sea out in front (and the ground under it
    // level), the land filled in behind, and leveled.
    for (let u = 0; u < L; u++) {
      for (let v = -front; v < 0; v++) {
        const [x, z] = f.tile(u, v);
        if (x < 0 || z < 0 || x >= n || z >= n) continue;
        water[at(x, z)] = WATER.sea;
        levels[at(x, z)] = 0;
      }
    }
    for (let v = 0; v <= D; v++) {
      for (let u = -1; u <= L; u++) {
        const [x, z] = f.tile(u, v);
        const i = at(x, z);
        if (u >= 0 && u < L) water[i] = 0;
        if (!water[i]) flat.add(i);
        const inside = v < D && u >= 0 && u < L;
        taken[i] = Math.max(taken[i], inside ? 1 : 2);
      }
    }
    // The cove: a round bay cut into the land, open to the sea.
    if (kind === 'cove') {
      for (let v = 0; v < D; v++) {
        for (let u = 0; u < L; u++) {
          const [x, z] = f.tile(u, v);
          if (Math.hypot(u + 0.5 - L / 2, v + 0.5) < spec.radius) {
            water[at(x, z)] = WATER.sea;
            levels[at(x, z)] = 0;
            flat.delete(at(x, z));
          }
        }
      }
    }
  }
  return sites.length ? { sites, flat } : null;
}

// ---------------------------------------------------------------- what's on the water

/** A solid rect in a site's frame (x0..x1 along, z0..z1 out to sea), as harbor.js checks them: its middle, axes and half sizes. */
function solid(site, x0, x1, z0, z1) {
  const c = site.point((x0 + x1) / 2, -(z0 + z1) / 2);
  return { x: c.x, z: c.z, ax: site.along, az: site.sea, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2 };
}

/** A box spanning x0..x1, y0..y1 and z0..z1. */
function block(x0, x1, y0, y1, z0, z1, mat) {
  return box(x1 - x0, y1 - y0, z1 - z0, mat, (x0 + x1) / 2, y0, (z0 + z1) / 2);
}

/** Stacked containers, one mesh, each its own color: rows along x from x0 to x1, z0 to z1, up to `high`. */
function containers(x0, x1, z0, z1, high, rng) {
  const unit = { l: 0.21, w: 0.088, h: 0.07, gap: 0.014 };
  const boxes = [];
  for (let x = x0; x + unit.l <= x1; x += unit.l + unit.gap) {
    for (let z = z0; z + unit.w <= z1; z += unit.w + 0.006) {
      const tiers = Math.floor(rng() * (high + 1));
      for (let t = 0; t < tiers; t++) boxes.push({ x: x + unit.l / 2, y: DECK + t * (unit.h + 0.002), z: z + unit.w / 2, color: CONTAINER_COLORS[Math.floor(rng() * CONTAINER_COLORS.length)] });
    }
  }
  const stack = new THREE.InstancedMesh(new THREE.BoxGeometry(unit.l, unit.h, unit.w).translate(0, unit.h / 2, 0), material(0xffffff), Math.max(1, boxes.length));
  const m = new THREE.Matrix4(), color = new THREE.Color();
  boxes.forEach((b, i) => {
    stack.setMatrixAt(i, m.makeTranslation(b.x, b.y, b.z));
    stack.setColorAt(i, color.setHex(b.color));
  });
  stack.count = boxes.length;
  stack.castShadow = stack.receiveShadow = true;
  return stack;
}

/** A ship-to-shore gantry crane at x, its legs on the quay (z 0.2 to `legs`), its boom out over the water to `reach`. */
function gantry(x, legs, reach) {
  const g = new THREE.Group();
  const top = 0.78, w = 0.2, t = 0.03;
  for (const z of [0.2, legs]) for (const s of [-1, 1]) g.add(block(x + s * w - t / 2, x + s * w + t / 2, DECK, top, z - t / 2, z + t / 2, MAT.crane()));
  for (const z of [0.2, legs]) g.add(block(x - w - t, x + w + t, top - 0.05, top, z - t, z + t, MAT.crane())); // the portal's beams
  for (const s of [-1, 1]) g.add(block(x + s * w - t / 2, x + s * w + t / 2, top - 0.02, top + 0.02, -0.45, reach, MAT.crane())); // the boom
  g.add(block(x - w, x + w, top + 0.02, top + 0.12, -0.45, -0.1, MAT.white())); // the machinery house
  g.add(block(x - 0.012, x + 0.012, top + 0.02, top + 0.3, legs - 0.1, legs - 0.07, MAT.craneDark())); // the A-frame's mast
  g.add(block(x - 0.08, x + 0.08, top - 0.07, top - 0.02, reach - 0.9, reach - 0.75, MAT.craneDark())); // the trolley
  g.add(block(x - 0.004, x + 0.004, top - 0.25, top - 0.07, reach - 0.83, reach - 0.82, MAT.fender())); // its cable
  g.add(block(x - 0.11, x + 0.11, top - 0.27, top - 0.25, reach - 0.88, reach - 0.77, MAT.edge())); // and spreader
  const beacon = block(x - 0.012, x + 0.012, top + 0.3, top + 0.32, legs - 0.097, legs - 0.073, MAT.beacon());
  beacon.castShadow = false;
  g.add(beacon);
  return g;
}

/** A quay from x0 to x1, out to `out`, its top at DECK and its walls down to the bed: its yellow edge, fenders and bollards. */
function quay(x0, x1, out) {
  const g = new THREE.Group();
  g.add(block(x0, x1, -0.32, DECK, 0, out, MAT.concrete()));
  g.add(block(x0, x1, DECK, DECK + 0.002, out - 0.04, out - 0.02, MAT.edge()));
  g.add(block(x0 + 0.05, x1 - 0.05, WATER_LEVEL - 0.01, DECK - 0.01, out, out + 0.015, MAT.fender()));
  const bollard = new THREE.CylinderGeometry(0.012, 0.014, 0.03, 8).translate(0, 0.015, 0);
  for (let x = x0 + 0.2; x < x1 - 0.1; x += 0.5) {
    const b = mesh(bollard, MAT.fender());
    b.position.set(x, DECK, out - 0.07);
    g.add(b);
  }
  return g;
}

/**
 * The port in front of the port town: the ferry's quay with its terminal,
 * its ramp and the cars waiting, the container ship's quay with its cranes
 * and containers, and a marina. Returns { group (in the site's frame),
 * solids, berths: { container, ferry } ({ x, z, yaw }), slips }.
 */
export function createPort(site, rng) {
  const group = new THREE.Group();
  group.name = 'port';
  const solids = [];
  const docked = (kind, x0, x1, out) => {
    const ship = SHIP[kind];
    const p = site.point((x0 + x1) / 2, -(out + GAP + ship.width / 2));
    return { kind, x: p.x, z: p.z, yaw: Math.atan2(site.along.x, site.along.z) };
  };

  // The ferry's quay.
  const [f0, f1] = PORT.ferry;
  group.add(quay(f0, f1, PORT.ferryOut));
  solids.push(solid(site, f0, f1, 0, PORT.ferryOut));
  // Its terminal: glass, a blue roof.
  group.add(block(f1 - 1.2, f1 - 0.15, DECK, DECK + 0.16, 0.12, 0.6, MAT.glass()));
  group.add(block(f1 - 1.25, f1 - 0.1, DECK + 0.16, DECK + 0.19, 0.08, 0.64, MAT.roof()));
  group.add(block(f1 - 1.25, f1 - 0.1, DECK, DECK + 0.03, 0.08, 0.64, MAT.white()));
  // The ramp down to the ferry's car deck, and the cars waiting to board.
  group.add(block(f0 + 1.45, f0 + 1.75, DECK - 0.01, DECK + 0.01, PORT.ferryOut - 0.05, PORT.ferryOut + GAP + 0.05, MAT.fender()));
  for (const [z, count] of [[0.3, 5], [0.62, 4]]) {
    for (let k = 0; k < count; k++) {
      const car = createCar(pickCar(rng));
      car.rotation.y = Math.PI / 2; // nose along +X, toward the ramp
      car.position.set(f0 + 0.15 + k * 0.4, DECK, z);
      group.add(car);
    }
  }

  // The container ship's quay: its cranes, and the containers waiting.
  const [c0, c1] = PORT.cargo;
  group.add(quay(c0, c1, PORT.cargoOut));
  solids.push(solid(site, c0, c1, 0, PORT.cargoOut));
  group.add(containers(c0 + 0.2, c1 - 0.2, 0.15, 0.95, 3, rng));
  for (const x of [c0 + 1.3, c0 + 3.1]) group.add(gantry(x, PORT.cargoOut - 0.25, PORT.cargoOut + 1.1));

  const marina = createMarina(site, ...PORT.marina);
  group.add(marina.group);
  solids.push(...marina.solids);
  return { group, solids, berths: [docked('ferry', f0, f1, PORT.ferryOut), docked('container', c0, c1, PORT.cargoOut)], slips: marina.slips };
}

/**
 * A marina from x0 to x1 along the waterfront: a boardwalk along it, a
 * gangway down to a floating pontoon, and finger piers out from that, the
 * slips between them. Returns { group, solids, slips: [{ x, z, yaw }] } (the
 * slips' middles, a boat in one lying bow to the pontoon).
 */
export function createMarina(site, x0, x1) {
  const group = new THREE.Group();
  group.name = 'marina';
  const solids = [];
  const { walk, out, pontoon, finger, every, width } = MARINA;
  const mid = (x0 + x1) / 2;
  // The boardwalk, on piles, at the ground's height.
  group.add(block(x0, x1, -0.012, 0.008, 0, walk, MAT.wood()));
  for (let x = x0 + 0.1; x < x1; x += 0.5) group.add(block(x - 0.015, x + 0.015, -0.3, -0.012, walk - 0.03, walk, MAT.pile()));
  // The gangway down to the pontoon.
  const gang = block(mid - 0.05, mid + 0.05, -0.006, 0.006, walk, out, MAT.plank());
  gang.rotation.x = Math.atan2(0.008 - PONTOON, out - walk) * 0.5;
  group.add(gang);
  solids.push(solid(site, mid - 0.06, mid + 0.06, walk, out));
  // The pontoon, floating, and its fingers.
  const p0 = x0 + 0.15, p1 = x1 - 0.15;
  group.add(block(p0, p1, PONTOON - 0.03, PONTOON, out, out + pontoon, MAT.wood()));
  solids.push(solid(site, p0, p1, out, out + pontoon));
  const slips = [];
  const yaw = Math.atan2(site.inland.x, site.inland.z); // bow to the pontoon, toward the land
  const fingers = [];
  for (let x = p0; x <= p1 + 1e-6; x += every) fingers.push(x);
  for (const x of fingers) {
    group.add(block(x - width / 2, x + width / 2, PONTOON - 0.025, PONTOON - 0.003, out + pontoon, out + pontoon + finger, MAT.wood()));
    group.add(block(x - 0.012, x + 0.012, -0.3, PONTOON + 0.06, out + pontoon + finger - 0.025, out + pontoon + finger, MAT.pile()));
    solids.push(solid(site, x - width / 2, x + width / 2, out + pontoon, out + pontoon + finger));
  }
  for (let k = 0; k + 1 < fingers.length; k++) {
    const x = (fingers[k] + fingers[k + 1]) / 2;
    const p = site.point(x, -(out + pontoon + 0.05));
    slips.push({ x: p.x, z: p.z, yaw });
  }
  return { group, solids, slips };
}

/** Where the cove's boats lie at anchor: { x, z } in its water, well clear of its shores. */
export function coveAnchorages(site) {
  const c = site.length / 2;
  return [[-1.3, 1.1], [1.3, 1.2], [-0.4, 2.5], [1.0, 2.7]].map(([du, v]) => site.point(c + du, v));
}

/** Puts what's built on a site's water where it goes: its frame turned to face the sea. */
export function placeOnSite(site, group) {
  group.rotation.y = site.yaw;
  group.position.set(site.origin.x, 0, site.origin.z);
  return group;
}
