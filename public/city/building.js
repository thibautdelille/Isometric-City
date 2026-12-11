// Copied from the isometric-city project (src/assets/building.js); Rodin's change is the `balconies` option of createBuilding.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { box, material, mesh } from './kit.js';

// A city building on one tile, with any number of floors: a lobby on the
// ground floor (glass storefront and an entrance canopy facing the street),
// identical upper floors with windows on every side, and a flat roof with a
// parapet and rooftop equipment. It stands back a little from the street,
// behind a paved forecourt.
//
// Every floor is its own clickable part, 'floor-1' (the lobby) to
// 'floor-<n>' (the top floor), with userData { card: 'floor', floor }. The
// rest (forecourt and roof) is the 'building' part. Upper floors share their
// geometry, so a tall tower only costs a few draw calls per floor.
//
// Any upper floor can have a balcony on the street side: a slab in the wall
// color with a railing in the trim color, in front of the windows, and a
// glass door. Which floors have one is part of the plan, so it survives
// floors being added or removed.
//
// Local coordinates: origin at the tile center on the ground, front (street
// side) toward +Z, like a house lot.

export const FLOOR_HEIGHT = 0.2;
const LOBBY_HEIGHT = 0.26;
const WIDTH = 0.72;
const DEPTH = 0.7;
const CENTER_Z = -0.05; // pushed back to leave a forecourt in front
const GROUND = 0.012; // forecourt paving
const FRONT_Z = CENTER_Z + DEPTH / 2;

const WALL_COLORS = [0xb8643f, 0xd8cdb8, 0x9ea4ab, 0x7f8c99, 0xc9a77c, 0xe6e2da];
const TRIM_COLORS = [0xe8e4da, 0x5a5f66, 0x3f4850, 0xf2efe8];

const MAT = {
  paving: () => material(0xc9c4b8),
  lobby: () => material(0x50565e),
  glass: () => material(0x3a5068, { roughness: 0.15, metalness: 0.35 }),
  door: () => material(0x2b2f35),
  roof: () => material(0x8f9298),
  equipment: () => material(0xb7bbc0),
  tank: () => material(0x8a6a4a),
};

/** Share of new buildings that get a balcony on every upper floor. */
const BALCONY_CHANCE = 0.4;
const BALCONY = { width: 0.62, depth: 0.1, slab: 0.016, railing: 0.07 };

/** Box geometry whose bottom sits at y, for merging. */
function boxGeometry(w, h, d, x, y, z) {
  return new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
}

/**
 * Windows for one floor at height y: three per side, a little proud of the
 * walls. Pushed into `glass` as geometries, merged by the caller.
 */
function floorWindows(glass, y) {
  const w = 0.13;
  const h = 0.11;
  const proud = 0.006;
  const top = y + (FLOOR_HEIGHT - h) / 2 + 0.01;
  for (const offset of [-0.22, 0, 0.22]) {
    // Front and back walls (across X).
    glass.push(boxGeometry(w, h, proud, offset, top, CENTER_Z + DEPTH / 2 + proud / 2));
    glass.push(boxGeometry(w, h, proud, offset, top, CENTER_Z - DEPTH / 2 - proud / 2));
    // Side walls (across Z).
    glass.push(boxGeometry(proud, h, w, WIDTH / 2 + proud / 2, top, CENTER_Z + offset));
    glass.push(boxGeometry(proud, h, w, -WIDTH / 2 - proud / 2, top, CENTER_Z + offset));
  }
}

function lobby(group) {
  group.add(box(WIDTH, LOBBY_HEIGHT, DEPTH, MAT.lobby(), 0, GROUND, CENTER_Z));
  // Storefront glass across the front, with a door in the middle.
  group.add(box(WIDTH - 0.08, LOBBY_HEIGHT - 0.07, 0.01, MAT.glass(), 0, GROUND + 0.02, FRONT_Z + 0.004));
  group.add(box(0.12, 0.17, 0.014, MAT.door(), 0, GROUND, FRONT_Z + 0.008));
  // Side windows on the lobby floor.
  for (const side of [-1, 1]) {
    group.add(box(0.01, 0.12, DEPTH - 0.16, MAT.glass(), side * (WIDTH / 2 + 0.004), GROUND + 0.08, CENTER_Z));
  }
}

function canopy(group, trim) {
  const y = GROUND + LOBBY_HEIGHT - 0.04;
  group.add(box(0.3, 0.015, 0.11, trim, 0, y, FRONT_Z + 0.055));
}

function roof(group, top, trim, floors) {
  const parapet = 0.04;
  const t = 0.02;
  group.add(box(WIDTH - 2 * t, 0.006, DEPTH - 2 * t, MAT.roof(), 0, top, CENTER_Z));
  group.add(box(WIDTH, parapet, t, trim, 0, top, CENTER_Z + DEPTH / 2 - t / 2));
  group.add(box(WIDTH, parapet, t, trim, 0, top, CENTER_Z - DEPTH / 2 + t / 2));
  group.add(box(t, parapet, DEPTH - 2 * t, trim, WIDTH / 2 - t / 2, top, CENTER_Z));
  group.add(box(t, parapet, DEPTH - 2 * t, trim, -WIDTH / 2 + t / 2, top, CENTER_Z));

  // Stair housing and an air-conditioning unit; a water tank on taller buildings.
  group.add(box(0.16, 0.1, 0.14, trim, -0.16, top, CENTER_Z - 0.14));
  group.add(box(0.14, 0.05, 0.1, MAT.equipment(), 0.15, top, CENTER_Z + 0.12));
  if (floors >= 4) {
    const tank = mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 12), MAT.tank());
    tank.position.set(0.16, top + 0.09, CENTER_Z - 0.14);
    group.add(tank);
    for (const [dx, dz] of [[-0.04, -0.04], [0.04, -0.04], [-0.04, 0.04], [0.04, 0.04]]) {
      group.add(box(0.01, 0.04, 0.01, MAT.door(), 0.16 + dx, top, CENTER_Z - 0.14 + dz));
    }
  }
}

let upperFloor = null;

/**
 * Geometry of one upper floor, its bottom at y = 0: the wall block, its
 * windows (merged into one) and the trim band at its floor line. Built once
 * and shared by every upper floor of every building.
 */
function upperFloorGeometry() {
  if (!upperFloor) {
    const glass = [];
    floorWindows(glass, 0);
    upperFloor = {
      wall: boxGeometry(WIDTH, FLOOR_HEIGHT, DEPTH, 0, 0, CENTER_Z),
      glass: mergeGeometries(glass),
      band: boxGeometry(WIDTH + 0.012, 0.014, DEPTH + 0.012, 0, -0.007, CENTER_Z),
    };
  }
  return upperFloor;
}

let balcony = null;

/**
 * Geometry of a balcony on the front wall, its slab's bottom at y = 0 (a
 * floor's floor line): slab, railing (posts and a top rail, merged) and a
 * glass door behind the middle window. Built once and shared.
 */
function balconyGeometry() {
  if (!balcony) {
    const { width, depth, slab, railing } = BALCONY;
    const front = FRONT_Z + depth;
    const z = FRONT_Z + depth / 2;
    const bar = 0.006;
    const rail = [
      // Top rail along the front and both sides.
      boxGeometry(width, bar, bar, 0, slab + railing - bar, front - bar / 2),
      boxGeometry(bar, bar, depth, -width / 2 + bar / 2, slab + railing - bar, z),
      boxGeometry(bar, bar, depth, width / 2 - bar / 2, slab + railing - bar, z),
    ];
    const posts = 15;
    for (let i = 0; i < posts; i++) {
      const x = -width / 2 + bar / 2 + ((width - bar) * i) / (posts - 1);
      rail.push(boxGeometry(bar * 0.7, railing, bar * 0.7, x, slab, front - bar / 2));
    }
    for (const side of [-1, 1]) {
      for (const t of [1 / 3, 2 / 3]) {
        rail.push(boxGeometry(bar * 0.7, railing, bar * 0.7, side * (width / 2 - bar / 2), slab, FRONT_Z + depth * t));
      }
    }
    balcony = {
      slab: boxGeometry(width, slab, depth, 0, 0, z),
      railing: mergeGeometries(rail),
      door: boxGeometry(0.1, 0.15, 0.009, 0, slab, FRONT_Z + 0.0045),
    };
  }
  return balcony;
}

/** A clickable floor part: 'floor-<n>', shown with the 'floor' card. */
function floorPart(n) {
  const floor = new THREE.Group();
  floor.userData.part = `floor-${n}`;
  floor.userData.card = 'floor';
  floor.userData.floor = n;
  floor.userData.fill = true; // tinted when hovered or selected (see Selection)
  return floor;
}

function pick(list, rng) {
  return list[Math.floor(rng() * list.length)];
}

/** A new random plan: colors, and balconies on every upper floor or none. */
function newPlan(floors, rng) {
  const plan = { floors, wallColor: pick(WALL_COLORS, rng), trimColor: pick(TRIM_COLORS, rng), balconies: [] };
  if (rng() < BALCONY_CHANCE) plan.balconies = range(2, floors);
  return plan;
}

/** Floor numbers from a to b, both included (none if b < a). */
const range = (a, b) => Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => a + i);

// --- Plan changes -------------------------------------------------------------
// Pure functions returning a new plan; City rebuilds the building from it.
// Floors are numbered from 1 (the lobby); only upper floors have balconies.

/** Whether floor n has a balcony. */
export function hasBalcony(plan, n) {
  return (plan.balconies ?? []).includes(n);
}

/**
 * The plan with `floors` floors (at least 1), adding or removing them at the
 * top. New floors get a balcony if the top floor has one.
 */
export function withFloors(plan, floors) {
  const count = Math.max(1, Math.round(floors));
  let balconies = (plan.balconies ?? []).filter((n) => n <= count);
  if (count > plan.floors && hasBalcony(plan, plan.floors)) {
    balconies = [...balconies, ...range(plan.floors + 1, count)];
  }
  return { ...plan, floors: count, balconies };
}

/**
 * The plan with a new floor n (2 or more), the floors from n up moving one
 * up. It gets a balcony if the floor below it has one (or, above the lobby,
 * the floor above it).
 */
export function insertFloor(plan, n) {
  n = Math.min(Math.max(2, n), plan.floors + 1);
  const neighbor = n - 1 >= 2 ? n - 1 : n;
  const balconies = (plan.balconies ?? []).map((b) => (b >= n ? b + 1 : b));
  if (hasBalcony(plan, neighbor)) balconies.push(n);
  return { ...plan, floors: plan.floors + 1, balconies };
}

/** The plan without floor n (not the lobby), the floors above it moving one down. */
export function removeFloor(plan, n) {
  if (n < 2 || n > plan.floors) return plan;
  const balconies = (plan.balconies ?? []).filter((b) => b !== n).map((b) => (b > n ? b - 1 : b));
  return { ...plan, floors: plan.floors - 1, balconies };
}

/** The plan with or without a balcony on floor n (an upper floor). */
export function withBalcony(plan, n, on) {
  if (n < 2 || n > plan.floors) return plan;
  const balconies = (plan.balconies ?? []).filter((b) => b !== n);
  if (on) balconies.push(n);
  return { ...plan, balconies };
}

/** Total height of a building with this many floors, roof slab included (not the parapet). */
export function buildingHeight(floors) {
  return GROUND + LOBBY_HEIGHT + (floors - 1) * FLOOR_HEIGHT;
}

/**
 * Creates a building lot. Options:
 * - `plan`: { floors, wallColor, trimColor, balconies } from an earlier
 *   version of the same building, so it keeps its look when floors are
 *   added; picked at random if omitted. `balconies` lists the floors that
 *   have one
 * - `floors`: for a new plan, how many floors, the lobby included (at least 1)
 * - `facing`: 0–3 quarter turns, which side the street is on, as for houses
 * - `rng`: random function
 * - (Rodin) `balconies`: which floors have a balcony, in place of the plan's
 * Returns a THREE.Group with userData { plan, facing } and clickable parts
 * 'building' (forecourt and roof) and 'floor-1' … 'floor-<floors>'.
 */
export function createBuilding({ plan, floors = 4, facing = 0, rng = Math.random, balconies: only } = {}) {
  plan ??= newPlan(floors, rng);
  if (only) plan = { ...plan, balconies: only };
  const count = Math.max(1, Math.round(plan.floors));
  const balconies = new Set(plan.balconies ?? []);
  const trim = material(plan.trimColor);
  const wall = material(plan.wallColor);

  const lot = new THREE.Group();
  lot.name = 'building';
  Object.assign(lot.userData, {
    plan: { ...plan, floors: count, balconies: [...balconies].filter((n) => n >= 2 && n <= count).sort((a, b) => a - b) },
  });

  // The building as a whole: forecourt and roof (its outline spans every floor).
  const building = new THREE.Group();
  building.userData.part = 'building';
  building.add(box(0.98, GROUND, 0.98, MAT.paving()));
  roof(building, buildingHeight(count), trim, count);
  lot.add(building);

  const lobbyFloor = floorPart(1);
  lobby(lobbyFloor);
  canopy(lobbyFloor, trim);
  lot.add(lobbyFloor);

  const geometry = upperFloorGeometry();
  for (let n = 2; n <= count; n++) {
    const floor = floorPart(n);
    floor.position.y = buildingHeight(n - 1);
    floor.add(mesh(geometry.wall, wall), mesh(geometry.glass, MAT.glass()), mesh(geometry.band, trim));
    if (balconies.has(n)) {
      const b = balconyGeometry();
      // In the building's colors: the slab like its walls, the railing like its trim.
      floor.add(mesh(b.slab, wall), mesh(b.railing, trim), mesh(b.door, MAT.glass()));
    }
    lot.add(floor);
  }

  lot.userData.facing = facing;
  lot.rotation.y = facing * (Math.PI / 2);
  return lot;
}
