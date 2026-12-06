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

/** Total height of a building with this many floors, roof slab included (not the parapet). */
export function buildingHeight(floors) {
  return GROUND + LOBBY_HEIGHT + (floors - 1) * FLOOR_HEIGHT;
}

/**
 * Creates a building lot. Options:
 * - `plan`: { floors, wallColor, trimColor } from an earlier version of the
 *   same building, so it keeps its look when floors are added; picked at
 *   random if omitted
 * - `floors`: for a new plan, how many floors, the lobby included (at least 1)
 * - `facing`: 0–3 quarter turns, which side the street is on, as for houses
 * - `rng`: random function
 * Returns a THREE.Group with userData { plan, facing } and clickable parts
 * 'building' (forecourt and roof) and 'floor-1' … 'floor-<floors>'.
 */
export function createBuilding({ plan, floors = 4, facing = 0, rng = Math.random } = {}) {
  plan ??= { floors, wallColor: pick(WALL_COLORS, rng), trimColor: pick(TRIM_COLORS, rng) };
  const count = Math.max(1, Math.round(plan.floors));
  const trim = material(plan.trimColor);
  const wall = material(plan.wallColor);

  const lot = new THREE.Group();
  lot.name = 'building';
  Object.assign(lot.userData, { plan: { ...plan, floors: count } });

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
    lot.add(floor);
  }

  lot.userData.facing = facing;
  lot.rotation.y = facing * (Math.PI / 2);
  return lot;
}
