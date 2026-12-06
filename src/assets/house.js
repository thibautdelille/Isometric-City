import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// A suburban lot that fills one 1×1 tile: a house with an attached garage,
// a driveway and a front path, a lawn with shrubs and a tree. The sidewalk
// belongs to the road tile in front (see road.js), so corner lots get one on
// both street sides.
//
// A lot is built in stages (HOUSE_STAGES): a foundation slab on dirt, then the
// timber framing, then the finished house with its yard.
//
// Lot layout (local coordinates, origin at the tile center, front = +Z):
//
//        -Z (back)
//   ┌──────────────────────┐
//   │  ┌──────────┬─────┐  │
//   │  │  house   │garag│  │
//   │  └──door────┴─────┘  │
//   │ ♣  ┃ ♣       ▒▒▒▒▒   │   ♣ shrubs, ┃ path, ▒ driveway
//   │ ●  ┃         ▒▒▒▒▒   │   ● tree
//   └────┸─────────▀▀▀▀▀───┘
//        +Z (front / street)

const WALL_COLORS = [0xf1e3c8, 0xe8d2b0, 0xdfe6ea, 0xf3d9c9, 0xd9e3cf];
const ROOF_COLORS = [0xb5513c, 0x8c4a3a, 0x4f6d8a, 0x5e6b4f, 0x7a5c4a];

const FOUNDATION = 0.03;
const LOT_FRONT = 0.5; // front edge of the tile, where the road's sidewalk starts
const LAWN_INSET = 0.01; // thin gap around the lawn so neighboring lots read apart

const HOUSE = { width: 0.46, depth: 0.36, wallHeight: 0.3, pitch: 35, x: -0.13, z: -0.12 };
const GARAGE = { width: 0.24, depth: 0.3, wallHeight: 0.21, pitch: 25 };
// Both buildings share the same front wall line.
const FRONT_Z = HOUSE.z + HOUSE.depth / 2;
GARAGE.x = HOUSE.x + HOUSE.width / 2 + GARAGE.width / 2;
GARAGE.z = FRONT_Z - GARAGE.depth / 2;

// Materials are cached by color so many lots share a handful of them.
const materialCache = new Map();
function material(color, options = {}) {
  const key = `${color}:${JSON.stringify(options)}`;
  if (!materialCache.has(key)) {
    materialCache.set(key, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, ...options }));
  }
  return materialCache.get(key);
}

const MAT = {
  foundation: () => material(0x9a9a92),
  lawn: () => material(0x7fb35e),
  concrete: () => material(0xbdbdb5),
  path: () => material(0xd6c8a8),
  door: () => material(0x6b4630),
  garageDoor: () => material(0xeeeee8),
  garageDoorLine: () => material(0xb4b4ac),
  frame: () => material(0xffffff),
  glass: () => material(0x41566e, { roughness: 0.3, metalness: 0.1 }),
  chimney: () => material(0x8a5a4a),
  shrub: () => material(0x3f7a3a),
  leaves: () => material(0x4c8a3f),
  trunk: () => material(0x6e4b32),
  dirt: () => material(0xa58463),
  wood: () => material(0xd9b27c),
};

function mesh(geometry, mat) {
  const m = new THREE.Mesh(geometry, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Box whose bottom sits at `y` (not its center), positioned at (x, z). */
function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y + h / 2, z);
  return m;
}

function pick(list, rng) {
  return list[Math.floor(rng() * list.length)];
}

/** Triangular prism between the wall tops and the ridge (ridge along local X). */
function gableGeometry(width, depth, height) {
  const shape = new THREE.Shape();
  shape.moveTo(-depth / 2, 0);
  shape.lineTo(depth / 2, 0);
  shape.lineTo(0, height);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  geometry.rotateY(Math.PI / 2); // extrusion now runs along +X
  geometry.translate(-width / 2, 0, 0);
  return geometry;
}

/**
 * Walls + gable ends + a two-slab pitched roof with eaves. The ridge runs
 * along local X. The group's origin is the bottom center of the walls.
 */
function gabledBuilding({ width, depth, wallHeight, pitch, wallMat, roofMat }) {
  const group = new THREE.Group();
  const angle = THREE.MathUtils.degToRad(pitch);
  const eave = 0.035;
  const gableOverhang = 0.03;
  const thickness = 0.022;

  group.add(box(width, wallHeight, depth, wallMat));

  const rise = (depth / 2) * Math.tan(angle);
  const gable = mesh(gableGeometry(width, depth, rise), wallMat);
  gable.position.y = wallHeight;
  group.add(gable);

  const slopeLength = (depth / 2 + eave) / Math.cos(angle);
  const slabGeometry = new THREE.BoxGeometry(width + 2 * gableOverhang, thickness, slopeLength);
  const ridge = new THREE.Vector3(0, wallHeight + rise, 0);
  for (const side of [1, -1]) {
    const slab = mesh(slabGeometry, roofMat);
    const down = new THREE.Vector3(0, -Math.sin(angle), side * Math.cos(angle));
    const normal = new THREE.Vector3(0, Math.cos(angle), side * Math.sin(angle));
    slab.rotation.x = side * angle;
    slab.position.copy(ridge).addScaledVector(down, slopeLength / 2).addScaledVector(normal, thickness / 2);
    group.add(slab);
  }

  return { group, rise };
}

/** A framed window facing +Z, centered at the given position. */
function windowMesh(x, y, z, rotY = 0, size = 0.085) {
  const group = new THREE.Group();
  group.add(mesh(new THREE.BoxGeometry(size + 0.024, size + 0.024, 0.01), MAT.frame()));
  group.add(mesh(new THREE.BoxGeometry(size, size, 0.014), MAT.glass()));
  group.position.set(x, y, z);
  group.rotation.y = rotY;
  return group;
}

function shrub(x, z, radius = 0.042) {
  const m = mesh(new THREE.IcosahedronGeometry(radius, 0), MAT.shrub());
  m.position.set(x, radius * 0.8, z);
  return m;
}

function tree(x, z) {
  const group = new THREE.Group();
  group.add(box(0.03, 0.11, 0.03, MAT.trunk()));
  const canopy = mesh(new THREE.IcosahedronGeometry(0.085, 0), MAT.leaves());
  canopy.position.y = 0.17;
  group.add(canopy);
  group.position.set(x, 0, z);
  return group;
}

// --- Construction ------------------------------------------------------------

/** Merges a group of meshes into one mesh, so a frame is one draw call. */
function mergeInto(group, mat) {
  group.updateMatrixWorld(true);
  const geometries = [];
  group.traverse((child) => {
    if (child.isMesh) geometries.push(child.geometry.clone().applyMatrix4(child.matrixWorld));
  });
  return mesh(mergeGeometries(geometries), mat);
}

/** Evenly spaced positions across a span, including both ends. */
function spread(length, spacing, inset) {
  const n = Math.max(2, Math.round(length / spacing) + 1);
  const from = -length / 2 + inset;
  const step = (length - 2 * inset) / (n - 1);
  return Array.from({ length: n }, (_, i) => from + i * step);
}

/**
 * Timber frame matching gabledBuilding(): wall plates and studs, ceiling
 * joists, rafters and a ridge beam. Ridge along local X, origin at the
 * bottom center of the walls.
 */
function framedBuilding({ width, depth, wallHeight, pitch }) {
  const parts = new THREE.Group();
  const t = 0.014; // lumber thickness
  const wood = MAT.wood();
  const angle = THREE.MathUtils.degToRad(pitch);
  const rise = (depth / 2) * Math.tan(angle);
  const eave = 0.035;

  // Bottom and top plates around all four walls.
  for (const y of [0, wallHeight - t]) {
    parts.add(box(width, t, t, wood, 0, y, depth / 2 - t / 2));
    parts.add(box(width, t, t, wood, 0, y, -depth / 2 + t / 2));
    parts.add(box(t, t, depth, wood, width / 2 - t / 2, y, 0));
    parts.add(box(t, t, depth, wood, -width / 2 + t / 2, y, 0));
  }

  // Studs. The long walls own the corner studs; the short walls fill between.
  const studH = wallHeight - 2 * t;
  for (const x of spread(width, 0.07, t / 2)) {
    parts.add(box(t, studH, t, wood, x, t, depth / 2 - t / 2));
    parts.add(box(t, studH, t, wood, x, t, -depth / 2 + t / 2));
  }
  for (const z of spread(depth, 0.07, t / 2).slice(1, -1)) {
    parts.add(box(t, studH, t, wood, width / 2 - t / 2, t, z));
    parts.add(box(t, studH, t, wood, -width / 2 + t / 2, t, z));
  }

  // Roof trusses: a ceiling joist and two rafters meeting at the ridge.
  const rafterLength = (depth / 2 + eave) / Math.cos(angle);
  const ridge = new THREE.Vector3(0, wallHeight + rise, 0);
  for (const x of spread(width, 0.09, t / 2)) {
    parts.add(box(t, t, depth, wood, x, wallHeight, 0));
    for (const side of [1, -1]) {
      const rafter = mesh(new THREE.BoxGeometry(t, t, rafterLength), wood);
      const down = new THREE.Vector3(0, -Math.sin(angle), side * Math.cos(angle));
      rafter.rotation.x = side * angle;
      rafter.position.copy(ridge).setX(x).addScaledVector(down, rafterLength / 2);
      parts.add(rafter);
    }
  }
  parts.add(box(width, t, t, wood, 0, wallHeight + rise - t / 2, 0));

  return mergeInto(parts, wood);
}

/** Dirt ground for a lot under construction. */
function addDirt(lot) {
  const size = 1 - 2 * LAWN_INSET;
  lot.add(box(size, 0.01, size, MAT.dirt()));
}

/** A stack of lumber in the front yard; `layers` sets its height. */
function addLumberPile(lot, layers) {
  const board = new THREE.BoxGeometry(0.2, 0.014, 0.024);
  const pile = new THREE.Group();
  for (let layer = 0; layer < layers; layer++) {
    for (let i = 0; i < 3; i++) {
      const m = mesh(board, MAT.wood());
      m.position.set(0, 0.01 + 0.007 + layer * 0.014, (i - 1) * 0.028);
      pile.add(m);
    }
  }
  pile.position.set(-0.27, 0, 0.32);
  pile.rotation.y = 0.15;
  lot.add(pile);
}

/**
 * Empty group for one clickable part of a lot ('house' or 'garage'). Its
 * meshes are what a click on that building hits; see partOf().
 */
function addPart(lot, name) {
  const group = new THREE.Group();
  group.name = name;
  group.userData.part = name;
  lot.add(group);
  return group;
}

/** The lot's 'house' and 'garage' part groups (garage is null without one). */
function addParts(lot, plan) {
  return { house: addPart(lot, 'house'), garage: plan.hasGarage ? addPart(lot, 'garage') : null };
}

/** Concrete slabs for the house and (if planned) the garage. */
function addFoundations(parts) {
  parts.house.add(box(HOUSE.width + 0.03, FOUNDATION, HOUSE.depth + 0.03, MAT.foundation(), HOUSE.x, 0, HOUSE.z));
  if (parts.garage) {
    // Extends 0.015 past the garage's outer and back walls, like the house's.
    parts.garage.add(box(GARAGE.width + 0.015, FOUNDATION, GARAGE.depth + 0.03, MAT.foundation(), GARAGE.x + 0.0075, 0, GARAGE.z));
  }
}

// --- Finished house ----------------------------------------------------------

const DOOR_X = HOUSE.x - 0.08;

/** Attached garage on the house's +X side. */
function addGarage(garagePart, wallMat, roofMat) {
  // Ridge runs front-to-back.
  const garage = gabledBuilding({
    width: GARAGE.depth, // ridge length
    depth: GARAGE.width,
    wallHeight: GARAGE.wallHeight,
    pitch: GARAGE.pitch,
    wallMat,
    roofMat,
  });
  garage.group.rotation.y = Math.PI / 2;
  garage.group.position.set(GARAGE.x, FOUNDATION, GARAGE.z);
  garagePart.add(garage.group);

  const doorW = 0.17;
  const doorTall = 0.15;
  const doorZ = FRONT_Z + 0.005;
  garagePart.add(box(doorW, doorTall, 0.012, MAT.garageDoor(), GARAGE.x, FOUNDATION, doorZ));
  for (let i = 1; i <= 3; i++) {
    garagePart.add(box(doorW, 0.005, 0.016, MAT.garageDoorLine(), GARAGE.x, FOUNDATION + (doorTall * i) / 4, doorZ));
  }
}

function buildFinished(lot, plan) {
  const wallMat = material(plan.wallColor);
  const roofMat = material(plan.roofColor);
  const parts = addParts(lot, plan);

  // Ground: lawn, front path and (with a garage) driveway.
  const lawnSize = 1 - 2 * LAWN_INSET;
  lot.add(box(lawnSize, 0.01, lawnSize, MAT.lawn()));
  const pathLength = LOT_FRONT - FRONT_Z;
  lot.add(box(0.065, 0.013, pathLength, MAT.path(), DOOR_X, 0, FRONT_Z + pathLength / 2));
  if (plan.hasGarage) {
    lot.add(box(0.19, 0.014, pathLength, MAT.concrete(), GARAGE.x, 0, FRONT_Z + pathLength / 2));
  }

  // House.
  addFoundations(parts);
  const house = gabledBuilding({ ...HOUSE, wallMat, roofMat });
  house.group.position.set(HOUSE.x, FOUNDATION, HOUSE.z);
  parts.house.add(house.group);

  const top = FOUNDATION + HOUSE.wallHeight;
  parts.house.add(box(0.065, 0.2, 0.065, MAT.chimney(), HOUSE.x - HOUSE.width * 0.25, top, HOUSE.z - HOUSE.depth * 0.2));

  // Door and windows. With a garage, the +X wall is covered, so no window there.
  const doorH = 0.17;
  parts.house.add(box(0.085, doorH, 0.016, MAT.door(), DOOR_X, FOUNDATION, FRONT_Z + 0.004));
  const windowY = FOUNDATION + HOUSE.wallHeight * 0.58;
  const backZ = HOUSE.z - HOUSE.depth / 2 - 0.004;
  const leftX = HOUSE.x - HOUSE.width / 2 - 0.004;
  parts.house.add(windowMesh(HOUSE.x + 0.1, windowY, FRONT_Z + 0.004));
  parts.house.add(windowMesh(HOUSE.x - 0.11, windowY, backZ, Math.PI));
  parts.house.add(windowMesh(HOUSE.x + 0.11, windowY, backZ, Math.PI));
  parts.house.add(windowMesh(leftX, windowY, HOUSE.z, -Math.PI / 2));

  if (parts.garage) {
    addGarage(parts.garage, wallMat, roofMat);
  } else {
    const rightX = HOUSE.x + HOUSE.width / 2 + 0.004;
    parts.house.add(windowMesh(rightX, windowY, HOUSE.z, Math.PI / 2));
  }

  // Front yard.
  const shrubZ = FRONT_Z + 0.05;
  lot.add(shrub(DOOR_X - 0.1, shrubZ));
  lot.add(shrub(DOOR_X + 0.09, shrubZ, 0.036));
  lot.add(tree(-0.38, 0.28));
}

function buildFoundation(lot, plan) {
  addDirt(lot);
  addFoundations(addParts(lot, plan));
  addLumberPile(lot, 4);
}

function buildFraming(lot, plan) {
  addDirt(lot);
  const parts = addParts(lot, plan);
  addFoundations(parts);

  const house = framedBuilding(HOUSE);
  house.position.set(HOUSE.x, FOUNDATION, HOUSE.z);
  parts.house.add(house);

  if (parts.garage) {
    const garage = framedBuilding({ width: GARAGE.depth, depth: GARAGE.width, wallHeight: GARAGE.wallHeight, pitch: GARAGE.pitch });
    garage.rotation.y = Math.PI / 2;
    garage.position.set(GARAGE.x, FOUNDATION, GARAGE.z);
    parts.garage.add(garage);
  }

  addLumberPile(lot, 2);
}

// --- Public API ----------------------------------------------------------------

/** Construction stages, in order. */
export const HOUSE_STAGES = ['foundation', 'framing', 'complete'];

const BUILDERS = { foundation: buildFoundation, framing: buildFraming, complete: buildFinished };

/**
 * Turns a house lot to face a direction, in quarter turns:
 * 0 → front (door and driveway) faces +Z, 1 → +X, 2 → -Z, 3 → -X.
 */
export function setHouseFacing(lot, facing) {
  lot.userData.facing = facing;
  lot.rotation.y = facing * (Math.PI / 2);
}

/**
 * The clickable part an object belongs to: { name: 'house' | 'garage', group }
 * from the nearest ancestor part group, or null (lawn, trees, roads...).
 */
export function partOf(object) {
  for (let o = object; o; o = o.parent) {
    if (o.userData.part) return { name: o.userData.part, group: o };
  }
  return null;
}

/** Share of randomly generated lots that get a garage. */
const GARAGE_CHANCE = 0.6;

/**
 * Creates a house lot. Options:
 * - `stage`: 'foundation', 'framing' or 'complete' (default)
 * - `plan`: { wallColor, roofColor, hasGarage } from an earlier stage of the
 *   same lot, so it keeps its look as it is built; picked at random if omitted
 * - `garage`: whether a new plan has a garage and driveway (random by default)
 * - `facing`: 0–3 quarter turns, which side the street is on (random by default)
 * - `rng`: random function, to make the result deterministic
 * Returns a THREE.Group whose origin is the tile center on the ground, with
 * `userData` { plan, stage, facing }.
 */
export function createHouse({ rng = Math.random, facing, garage, stage = 'complete', plan } = {}) {
  plan ??= {
    wallColor: pick(WALL_COLORS, rng),
    roofColor: pick(ROOF_COLORS, rng),
    hasGarage: garage ?? rng() < GARAGE_CHANCE,
  };
  const lot = new THREE.Group();
  lot.name = `house-${stage}`;
  lot.userData.plan = plan;
  lot.userData.stage = stage;

  BUILDERS[stage](lot, plan);

  setHouseFacing(lot, facing ?? Math.floor(rng() * 4));
  return lot;
}
