// Copied from the isometric-city project (src/assets/house.js); Rodin's changes are the `car` and `garageOpen` options (an open garage is hollow, with a lamp).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createCar, pickCar } from './car.js';
import { box, gabledBuilding, material, mesh, windowMesh } from './kit.js';

// A suburban lot that fills one 1×1 tile: a house with an attached garage,
// a driveway and a front path, a lawn with shrubs and a tree. The sidewalk
// belongs to the road tile in front (see road.js), so corner lots get one on
// both street sides.
//
// A lot is built in stages (HOUSE_STAGES): a foundation slab on dirt, then the
// timber framing, then the finished house with its yard.
// The garage has its own stage, so one can be added to a finished house
// later: lots without a garage have an empty 'garage-slot' you can click.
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

// (Rodin) The lamp in an open garage.
const GARAGE_LIGHT = { color: 0xffd28a, intensity: 0.15, distance: 0.7, angle: 1 };

const MAT = {
  foundation: () => material(0x9a9a92),
  lawn: () => material(0x7fb35e),
  concrete: () => material(0xbdbdb5),
  path: () => material(0xd6c8a8),
  door: () => material(0x6b4630),
  garageDoor: () => material(0xeeeee8),
  garageDoorLine: () => material(0xb4b4ac),
  // (Rodin) Inside an open garage.
  garageFloor: () => material(0x77746c),
  garageCeiling: () => material(0x55534e),
  garageLamp: () => material(0xfff1c8, { emissive: 0xffe2a0, emissiveIntensity: 2 }),
  frame: () => material(0xffffff),
  glass: () => material(0x41566e, { roughness: 0.3, metalness: 0.1 }),
  chimney: () => material(0x8a5a4a),
  shrub: () => material(0x3f7a3a),
  leaves: () => material(0x4c8a3f),
  trunk: () => material(0x6e4b32),
  dirt: () => material(0xa58463),
  wood: () => material(0xd9b27c),
};

function pick(list, rng) {
  return list[Math.floor(rng() * list.length)];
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

/** A stack of lumber on the lot; `layers` sets its height. */
function addLumberPile(lot, layers, x = -0.27, z = 0.32) {
  const board = new THREE.BoxGeometry(0.2, 0.014, 0.024);
  const pile = new THREE.Group();
  for (let layer = 0; layer < layers; layer++) {
    for (let i = 0; i < 3; i++) {
      const m = mesh(board, MAT.wood());
      m.position.set(0, 0.01 + 0.007 + layer * 0.014, (i - 1) * 0.028);
      pile.add(m);
    }
  }
  pile.position.set(x, 0, z);
  pile.rotation.y = 0.15;
  lot.add(pile);
}

/**
 * Empty group for one clickable part of a lot: 'house', 'garage', or
 * 'garage-slot' (the empty spot where a garage can be built). Its meshes are
 * what a click on that part hits; see partOf().
 */
function addPart(lot, name) {
  const group = new THREE.Group();
  group.name = name;
  group.userData.part = name;
  lot.add(group);
  return group;
}

function addHouseSlab(part) {
  part.add(box(HOUSE.width + 0.03, FOUNDATION, HOUSE.depth + 0.03, MAT.foundation(), HOUSE.x, 0, HOUSE.z));
}

function addGarageSlab(part) {
  // Extends 0.015 past the garage's outer and back walls, like the house's.
  part.add(box(GARAGE.width + 0.015, FOUNDATION, GARAGE.depth + 0.03, MAT.foundation(), GARAGE.x + 0.0075, 0, GARAGE.z));
}

/** Garage dimensions for the builders, whose ridge runs along local X. */
const GARAGE_SHAPE = { width: GARAGE.depth, depth: GARAGE.width, wallHeight: GARAGE.wallHeight, pitch: GARAGE.pitch };

/** Places a garage-shaped object (ridge front-to-back) on the garage spot. */
function atGarageSpot(object) {
  object.rotation.y = Math.PI / 2;
  object.position.set(GARAGE.x, FOUNDATION, GARAGE.z);
  return object;
}

const DOOR_X = HOUSE.x - 0.08;

// Curbside spot on the road tile in front: past its 0.09 sidewalk and curb,
// half a car width (0.07) into the lane, on the asphalt (0.012 high).
const STREET_PARKING = { x: 0.02, y: 0.012, z: LOT_FRONT + 0.09 + 0.01 + 0.07 };
const WINDOW_Y = FOUNDATION + HOUSE.wallHeight * 0.58;

// --- Parts, by stage ------------------------------------------------------------

function buildHouse(part, stage, plan) {
  addHouseSlab(part);

  if (stage === 'framing') {
    const frame = framedBuilding(HOUSE);
    frame.position.set(HOUSE.x, FOUNDATION, HOUSE.z);
    part.add(frame);
  }
  if (stage !== 'complete') return;

  const house = gabledBuilding({ ...HOUSE, wallMat: material(plan.wallColor), roofMat: material(plan.roofColor) });
  house.group.position.set(HOUSE.x, FOUNDATION, HOUSE.z);
  part.add(house.group);

  const top = FOUNDATION + HOUSE.wallHeight;
  part.add(box(0.065, 0.2, 0.065, MAT.chimney(), HOUSE.x - HOUSE.width * 0.25, top, HOUSE.z - HOUSE.depth * 0.2));

  // Door and windows. With a garage, the +X wall is covered, so no window there.
  part.add(box(0.085, 0.17, 0.016, MAT.door(), DOOR_X, FOUNDATION, FRONT_Z + 0.004));
  const backZ = HOUSE.z - HOUSE.depth / 2 - 0.004;
  const leftX = HOUSE.x - HOUSE.width / 2 - 0.004;
  part.add(windowMesh(HOUSE.x + 0.1, WINDOW_Y, FRONT_Z + 0.004));
  part.add(windowMesh(HOUSE.x - 0.11, WINDOW_Y, backZ, Math.PI));
  part.add(windowMesh(HOUSE.x + 0.11, WINDOW_Y, backZ, Math.PI));
  part.add(windowMesh(leftX, WINDOW_Y, HOUSE.z, -Math.PI / 2));
  if (!plan.hasGarage) {
    part.add(windowMesh(HOUSE.x + HOUSE.width / 2 + 0.004, WINDOW_Y, HOUSE.z, Math.PI / 2));
  }
}

function buildGarage(part, stage, plan, open = false) {
  addGarageSlab(part);

  if (stage === 'framing') part.add(atGarageSpot(framedBuilding(GARAGE_SHAPE)));
  if (stage !== 'complete') return;

  const garage = gabledBuilding({ ...GARAGE_SHAPE, wallMat: material(plan.wallColor), roofMat: material(plan.roofColor) });
  part.add(atGarageSpot(garage.group));

  const doorW = 0.17;
  const doorTall = 0.15;
  const doorZ = FRONT_Z + 0.005;
  if (open) {
    addOpenGarage(part, garage.group, plan, doorW, doorTall, doorZ);
    return;
  }
  part.add(box(doorW, doorTall, 0.012, MAT.garageDoor(), GARAGE.x, FOUNDATION, doorZ));
  for (let i = 1; i <= 3; i++) {
    part.add(box(doorW, 0.005, 0.016, MAT.garageDoorLine(), GARAGE.x, FOUNDATION + (doorTall * i) / 4, doorZ));
  }
}

/**
 * (Rodin) An open garage: the solid walls (the gabled building's first
 * child) swapped for thin ones with the doorway cut out, a floor, and a lamp
 * under the ceiling lighting the inside and the driveway. The door is rolled
 * up, its bottom edge showing at the top of the doorway.
 */
function addOpenGarage(part, building, plan, doorW, doorTall, doorZ) {
  building.remove(building.children[0]);
  const wall = material(plan.wallColor);
  const t = 0.012; // wall thickness
  const { width: w, depth: d, wallHeight: h } = GARAGE;
  const x0 = GARAGE.x - w / 2;
  const x1 = GARAGE.x + w / 2;
  const back = FRONT_Z - d;
  const y = FOUNDATION;
  part.add(box(w, h, t, wall, GARAGE.x, y, back + t / 2)); // back
  part.add(box(t, h, d, wall, x0 + t / 2, y, GARAGE.z)); // against the house
  part.add(box(t, h, d, wall, x1 - t / 2, y, GARAGE.z)); // outer side
  // Front: either side of the doorway, and above it.
  const side = (w - doorW) / 2;
  part.add(box(side, h, t, wall, x0 + side / 2, y, FRONT_Z - t / 2));
  part.add(box(side, h, t, wall, x1 - side / 2, y, FRONT_Z - t / 2));
  part.add(box(doorW, h - doorTall, t, wall, GARAGE.x, y + doorTall, FRONT_Z - t / 2));
  // A ceiling under the gable, so it's dark above the lamp.
  part.add(box(w - 2 * t, 0.004, d - 2 * t, MAT.garageCeiling(), GARAGE.x, y + h - 0.004, GARAGE.z));
  part.add(box(w - 2 * t, 0.003, d - 2 * t, MAT.garageFloor(), GARAGE.x, y, GARAGE.z));

  const rolled = 0.025;
  part.add(box(doorW, rolled, 0.016, MAT.garageDoor(), GARAGE.x, y + doorTall - rolled, doorZ));
  part.add(box(doorW, 0.005, 0.018, MAT.garageDoorLine(), GARAGE.x, y + doorTall - rolled, doorZ));

  // The lamp: a glowing tube on the ceiling, and its light.
  const lampY = y + h - 0.004;
  const tube = box(0.09, 0.008, 0.016, MAT.garageLamp(), GARAGE.x, lampY - 0.008, GARAGE.z);
  tube.castShadow = false;
  part.add(tube);
  // A spotlight aimed down and out of the doorway: it casts no shadow, so a
  // point light would also light the house's wall above the garage roof.
  const light = new THREE.SpotLight(GARAGE_LIGHT.color, GARAGE_LIGHT.intensity, GARAGE_LIGHT.distance, GARAGE_LIGHT.angle, 0.6, 2);
  light.position.set(GARAGE.x, lampY - 0.012, GARAGE.z);
  light.target.position.set(GARAGE.x, 0, FRONT_Z + 0.12);
  part.add(light, light.target);
}

const ghostMaterial = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.35,
  depthWrite: false,
  flatShading: true,
});

/**
 * The empty spot where a garage can go: a see-through garage, hidden until
 * the spot is hovered or selected (Selection shows it). Hidden meshes are
 * still hit by clicks, which is what makes the spot clickable.
 */
function buildGarageSlot(part) {
  const ghost = atGarageSpot(gabledBuilding({ ...GARAGE_SHAPE, wallMat: ghostMaterial, roofMat: ghostMaterial }).group);
  ghost.traverse((child) => { child.castShadow = false; child.receiveShadow = false; });
  ghost.visible = false;
  part.add(ghost);
  part.userData.ghost = ghost;
}

/**
 * Parks the lot's car: nose-in on the driveway if there is one, otherwise at
 * the curb of the street in front (on the road tile, past the sidewalk),
 * parallel to it on the right-hand side. A street car is kept in
 * lot.userData.streetCar so City can hide it when there is no road in front.
 */
function parkCar(lot, spec, onDriveway) {
  const car = createCar(spec);
  car.userData.part = 'car'; // clickable, like the house and garage
  if (onDriveway) {
    car.rotation.y = Math.PI; // toward the garage door
    car.position.set(GARAGE.x, 0.014, FRONT_Z + (LOT_FRONT - FRONT_Z) * 0.54);
  } else {
    car.rotation.y = -Math.PI / 2; // nose toward -X
    car.position.set(STREET_PARKING.x, STREET_PARKING.y, STREET_PARKING.z);
    lot.userData.streetCar = car;
  }
  lot.add(car);
}

/**
 * Builds a whole lot. The house and the garage each have their own stage, so
 * a garage can be added to a finished house and built on its own.
 */
function buildLot(lot, plan, stage, garageStage, garageOpen = false) {
  const houseDone = stage === 'complete';
  const lotSize = 1 - 2 * LAWN_INSET;
  const pathLength = LOT_FRONT - FRONT_Z;

  // Ground: a lawn and front path once the house is done, dirt before that.
  if (houseDone) {
    lot.add(box(lotSize, 0.01, lotSize, MAT.lawn()));
    lot.add(box(0.065, 0.013, pathLength, MAT.path(), DOOR_X, 0, FRONT_Z + pathLength / 2));
  } else {
    lot.add(box(lotSize, 0.01, lotSize, MAT.dirt()));
  }

  buildHouse(addPart(lot, 'house'), stage, plan);

  const hasDriveway = plan.hasGarage && garageStage === 'complete';
  if (plan.hasGarage) {
    buildGarage(addPart(lot, 'garage'), garageStage, plan, garageOpen);
    if (hasDriveway) {
      lot.add(box(0.19, 0.014, pathLength, MAT.concrete(), GARAGE.x, 0, FRONT_Z + pathLength / 2));
    } else if (houseDone) {
      // Dug-up patch of lawn around a garage being added to a finished house.
      lot.add(box(GARAGE.width + 0.06, 0.011, GARAGE.depth + pathLength, MAT.dirt(), GARAGE.x, 0, GARAGE.z + pathLength / 2));
    }
  } else {
    buildGarageSlot(addPart(lot, 'garage-slot'));
  }

  if (houseDone) {
    const shrubZ = FRONT_Z + 0.05;
    lot.add(shrub(DOOR_X - 0.1, shrubZ));
    lot.add(shrub(DOOR_X + 0.09, shrubZ, 0.036));
    lot.add(tree(-0.38, 0.28));
  }

  if (plan.car) parkCar(lot, plan.car, hasDriveway);

  // Lumber while anything is being built: a bigger pile while pouring slabs.
  const building = [stage, plan.hasGarage ? garageStage : 'complete'].filter((s) => s !== 'complete');
  if (building.length) {
    const layers = building.includes('foundation') ? 4 : 2;
    // With the house done, the pile sits where the driveway will go.
    if (houseDone) addLumberPile(lot, layers, GARAGE.x, 0.36);
    else addLumberPile(lot, layers);
  }
}

// --- Public API ----------------------------------------------------------------

/** Construction stages, in order. */
export const HOUSE_STAGES = ['foundation', 'framing', 'complete'];

/**
 * Turns a house lot to face a direction, in quarter turns:
 * 0 → front (door and driveway) faces +Z, 1 → +X, 2 → -Z, 3 → -X.
 */
export function setHouseFacing(lot, facing) {
  lot.userData.facing = facing;
  lot.rotation.y = facing * (Math.PI / 2);
}

/**
 * The clickable part an object belongs to: { name, group }, with name
 * 'house', 'garage', 'garage-slot' or 'car',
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
 * - `stage`: the house's stage, 'foundation', 'framing' or 'complete' (default)
 * - `garageStage`: the garage's stage, if it has one (default: same as the house)
 * - `plan`: { wallColor, roofColor, hasGarage, garageWithHouse, car } from an
 *   earlier version of the same lot, so it keeps its look as it is built; picked
 *   at random if omitted. garageWithHouse means the garage is built along with
 *   the house rather than added later. car is { type, color } (see car.js),
 *   parked in the driveway once the garage is finished, at the curb in front
 *   otherwise; a plan without one gets a random car.
 * - `garage`: whether a new plan has a garage and driveway (random by default)
 * - `facing`: 0–3 quarter turns, which side the street is on (random by default)
 * - `rng`: random function, to make the result deterministic
 * - `car`: (Rodin) the car for a new plan, { type, color }, or null for none (random if omitted)
 * - `garageOpen`: (Rodin) whether a finished garage's door is rolled up
 * Returns a THREE.Group whose origin is the tile center on the ground, with
 * `userData` { plan, stage, garageStage, facing, streetCar }. streetCar is the
 * car parked on the street in front, if it isn't on the driveway; it stands on
 * the next tile, so hide it when that tile is not a road.
 */
export function createHouse({ rng = Math.random, facing, garage, stage = 'complete', garageStage, plan, car, garageOpen = false } = {}) {
  if (!plan) {
    const hasGarage = garage ?? rng() < GARAGE_CHANCE;
    plan = { wallColor: pick(WALL_COLORS, rng), roofColor: pick(ROOF_COLORS, rng), hasGarage, garageWithHouse: hasGarage };
  }
  // Read before the facing so the random draws stay in the same order.
  const turn = facing ?? Math.floor(rng() * 4);
  garageStage = plan.hasGarage ? (garageStage ?? stage) : null;
  if (plan.car === undefined) plan = { ...plan, car: car === undefined ? pickCar(rng) : car };

  const lot = new THREE.Group();
  lot.name = `house-${stage}`;
  Object.assign(lot.userData, { plan, stage, garageStage });

  buildLot(lot, plan, stage, garageStage, garageOpen);

  setHouseFacing(lot, turn);
  return lot;
}
