import * as THREE from 'three';
import { box, gabledBuilding, material, mesh, windowMesh } from './kit.js';
import { createCar, pickCar } from './car.js';
import { DIRECTIONS } from './road.js';

// A train station covering a strip of 4×1 tiles: a raised platform along
// the back edge, the station building in the middle, and a forecourt on the
// street side. The track is not part of it: rail tiles (rail.js) laid along
// the back edge run right past the platform. Name boards with the town's
// name stand on the platform at both ends, outside the canopy so they can
// be read from above.
//
// Layout (local coordinates, origin at the strip's center, front = +Z):
//
//   -2                                -X ↔ +X                                 +2
//   ┌──[ Town ]─────┬──────── canopy ────────┬─────[ Town ]──┐   -Z  platform (edge = tile edge)
//   │               wing   │ station │   wing                │       building
//   │ P P P P P    ¡       └──door───┘       ¡    P P P P P │       parking lots, forecourt
//   └──────────────────────────────────────────────────────┘   +Z  (street)

export const STATION_LENGTH = 4; // tiles along local X; the depth is 1 tile

const PLATFORM = { length: 3.8, height: 0.07, back: -0.5, front: -0.18 };
const BUILDING_Z = -0.01; // center of the building: its back wall meets the platform
const GROUND = 0.01; // paving height

const MAT = {
  paving: () => material(0xc9c4b8),
  platform: () => material(0xb9b4a8),
  coping: () => material(0xe8e4da),
  safetyLine: () => material(0xf2c94c),
  walls: () => material(0xe3d3b0),
  roof: () => material(0x6b3a32),
  door: () => material(0x5b3a29),
  canopy: () => material(0x4a5560),
  post: () => material(0x3c4650),
  sign: () => material(0x1f3f7a),
  clockFace: () => material(0xf7f5ee),
  clockHands: () => material(0x222222),
  bench: () => material(0x7a5a3c),
  lamp: () => material(0xfff1c4, { emissive: 0x6b5a2a }),
  asphalt: () => material(0x4d5157, { roughness: 1 }),
  stallLine: () => material(0xf2f2ee),
};

function platform(group) {
  const { length, height, back, front } = PLATFORM;
  group.add(box(length, height, front - back, MAT.platform(), 0, 0, (front + back) / 2));
  // White coping on the track edge, and a yellow line to stand behind.
  group.add(box(length, 0.003, 0.02, MAT.coping(), 0, height, back + 0.01));
  group.add(box(length, 0.003, 0.008, MAT.safetyLine(), 0, height, back + 0.04));
}

/** Canopy over the middle of the platform, from the building wall to the platform edge. */
function canopy(group) {
  const top = 0.28;
  for (const x of [-0.8, -0.27, 0.27, 0.8]) {
    group.add(box(0.018, top - PLATFORM.height, 0.018, MAT.post(), x, PLATFORM.height, PLATFORM.back + 0.08));
  }
  group.add(box(1.8, 0.015, PLATFORM.front - PLATFORM.back + 0.02, MAT.canopy(), 0, top, (PLATFORM.front + PLATFORM.back) / 2 - 0.01));
}

/** Street lamp on the forecourt. */
function lamp(group, x, z) {
  group.add(box(0.014, 0.22, 0.014, MAT.post(), x, 0, z));
  group.add(box(0.04, 0.03, 0.04, MAT.lamp(), x, 0.22, z));
  group.add(box(0.05, 0.008, 0.05, MAT.post(), x, 0.25, z));
}

// --- Parking lots --------------------------------------------------------------

// One lot at each end, between the building and the end of the strip: a row
// of stalls along the platform, and an aisle open to the street.
const PARKING = { inner: 0.8, outer: 1.95, back: PLATFORM.front + 0.02, front: 0.49 };
const STALL = { width: 0.2, depth: 0.37, count: 5 };
const ASPHALT = 0.006;

/** Small deterministic random generator, so a station's parked cars don't change when it is rebuilt. */
function seededRandom(text) {
  let seed = 0;
  for (const ch of text) seed = (Math.imul(seed, 31) + ch.codePointAt(0)) | 0;
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let parkingSignTexture = null;
function parkingSign(group, x, z) {
  if (!parkingSignTexture) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#1f5fbf';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 100px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('P', 64, 70);
    parkingSignTexture = new THREE.CanvasTexture(canvas);
    parkingSignTexture.colorSpace = THREE.SRGBColorSpace;
  }
  const size = 0.07;
  const top = 0.2;
  group.add(box(0.012, top, 0.012, MAT.post(), x, 0, z));
  const face = new THREE.MeshStandardMaterial({ map: parkingSignTexture, roughness: 0.7 });
  for (const side of [1, -1]) {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(size, size), face);
    plane.position.set(x, top + size / 2 - 0.01, z + side * 0.008);
    plane.rotation.y = side === 1 ? 0 : Math.PI;
    group.add(plane);
  }
  group.add(box(size + 0.006, size + 0.006, 0.012, MAT.post(), x, top - 0.013, z));
}

/**
 * A parking lot at one end of the strip (side -1 or 1). Returns the cars
 * parked in it, for the caller to add (they are clickable parts of their own).
 */
function parkingLot(group, side, rng) {
  const { inner, outer, back, front } = PARKING;
  const width = outer - inner;
  const cx = side * (inner + outer) / 2;
  group.add(box(width, ASPHALT, front - back, MAT.asphalt(), cx, GROUND, (front + back) / 2));

  // Stall lines, nose-in toward the platform.
  const rowWidth = STALL.width * STALL.count;
  const start = cx - rowWidth / 2;
  const top = GROUND + ASPHALT;
  for (let i = 0; i <= STALL.count; i++) {
    group.add(box(0.008, 0.002, STALL.depth, MAT.stallLine(), start + i * STALL.width, top, back + STALL.depth / 2 + 0.01));
  }

  // Two to four of the stalls taken.
  const taken = new Set();
  const count = 2 + Math.floor(rng() * 3);
  while (taken.size < count) taken.add(Math.floor(rng() * STALL.count));
  const cars = [];
  for (const i of [...taken].sort()) {
    const spec = pickCar(rng);
    const car = createCar(spec);
    car.userData.car = spec;
    car.rotation.y = Math.PI; // nose toward the platform
    car.position.set(start + (i + 0.5) * STALL.width, top, back + 0.2);
    cars.push(car);
  }

  parkingSign(group, side * (outer - 0.06), front - 0.04);
  return cars;
}

function bench(group, x) {
  const y = PLATFORM.height;
  const z = PLATFORM.front - 0.05; // against the building, facing the track
  group.add(box(0.16, 0.012, 0.04, MAT.bench(), x, y + 0.035, z));
  group.add(box(0.16, 0.04, 0.008, MAT.bench(), x, y + 0.047, z + 0.02));
  for (const side of [-1, 1]) group.add(box(0.01, 0.035, 0.035, MAT.post(), x + side * 0.065, y, z));
}

/** A tall central hall with its gable to the street, and a lower wing on each side. */
function building(group) {
  const walls = MAT.walls();
  const roof = MAT.roof();
  const hall = { width: 0.56, depth: 0.34, wallHeight: 0.32 };
  const front = BUILDING_Z + hall.depth / 2;
  const back = BUILDING_Z - hall.depth / 2;

  // Ridge along Z, so the gables face the street and the platform.
  const center = gabledBuilding({ width: hall.depth, depth: hall.width, wallHeight: hall.wallHeight, pitch: 35, wallMat: walls, roofMat: roof });
  center.group.rotation.y = Math.PI / 2;
  center.group.position.set(0, GROUND, BUILDING_Z);
  group.add(center.group);

  const wing = { width: 0.4, depth: 0.3, wallHeight: 0.22, pitch: 30 };
  for (const side of [-1, 1]) {
    const w = gabledBuilding({ ...wing, wallMat: walls, roofMat: roof });
    w.group.position.set(side * (hall.width / 2 + wing.width / 2), GROUND, BUILDING_Z);
    group.add(w.group);
  }

  // Doors: to the street, and onto the platform.
  group.add(box(0.12, 0.2, 0.016, MAT.door(), 0, GROUND, front + 0.004));
  group.add(box(0.12, 0.17, 0.016, MAT.door(), 0, PLATFORM.height, back - 0.004));

  // Windows on both long sides of the hall and the wings.
  const windowY = GROUND + 0.13;
  const wingFront = BUILDING_Z + wing.depth / 2 + 0.004;
  const wingBack = BUILDING_Z - wing.depth / 2 - 0.004;
  for (const x of [-0.58, -0.38, 0.38, 0.58]) {
    group.add(windowMesh(x, windowY, wingFront, 0, 0.08));
    group.add(windowMesh(x, windowY + 0.03, wingBack, Math.PI, 0.08));
  }
  for (const x of [-0.18, 0.18]) {
    group.add(windowMesh(x, windowY + 0.04, front + 0.004, 0, 0.09));
    group.add(windowMesh(x, windowY + 0.06, back - 0.004, Math.PI, 0.09));
  }

  // Clock in the street-side gable.
  const clock = new THREE.Group();
  clock.add(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.012, 16).rotateX(Math.PI / 2), MAT.clockFace()));
  const hour = mesh(new THREE.BoxGeometry(0.006, 0.026, 0.004), MAT.clockHands());
  hour.position.set(0.008, 0.008, 0.008);
  hour.rotation.z = -Math.PI / 4;
  const minute = mesh(new THREE.BoxGeometry(0.005, 0.04, 0.004), MAT.clockHands());
  minute.position.set(0, 0.018, 0.008);
  clock.add(hour, minute);
  clock.position.set(0, GROUND + hall.wallHeight + 0.075, front + 0.006);
  group.add(clock);
}

// --- Name boards ------------------------------------------------------------------

const textureCache = new Map();

const BOARD = { width: 0.85, height: 0.16 };

/** White name on station blue, as a texture with the board's proportions. */
function nameTexture(name) {
  if (textureCache.has(name)) return textureCache.get(name);
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = Math.round((1024 * BOARD.height) / BOARD.width);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1f3f7a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 8;
  ctx.strokeRect(14, 14, canvas.width - 28, canvas.height - 28);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // As large as fits: 60% of the board's height, smaller for long names.
  let size = Math.round(canvas.height * 0.6);
  do {
    ctx.font = `600 ${size}px system-ui, -apple-system, sans-serif`;
    size -= 2;
  } while (ctx.measureText(name).width > canvas.width - 90 && size > 20);
  ctx.fillText(name, canvas.width / 2, canvas.height / 2 + 4);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  textureCache.set(name, texture);
  return texture;
}

/** A name board on two posts, readable from both sides of the platform. */
function nameBoard(group, name, x) {
  const { width, height } = BOARD;
  const thickness = 0.016;
  const bottom = PLATFORM.height + 0.12;
  const z = (PLATFORM.back + PLATFORM.front) / 2;
  for (const side of [-1, 1]) {
    group.add(box(0.018, bottom - PLATFORM.height + height, 0.018, MAT.post(), x + side * (width / 2 - 0.08), PLATFORM.height, z));
  }
  group.add(box(width, height, thickness, MAT.sign(), x, bottom, z));

  const text = new THREE.MeshStandardMaterial({ map: nameTexture(name), roughness: 0.7 });
  const face = new THREE.PlaneGeometry(width - 0.01, height - 0.01);
  for (const side of [1, -1]) {
    const plane = new THREE.Mesh(face, text);
    plane.position.set(x, bottom + height / 2, z + side * (thickness / 2 + 0.001));
    plane.rotation.y = side === 1 ? 0 : Math.PI;
    plane.receiveShadow = true;
    group.add(plane);
  }
}

// --- Public API ------------------------------------------------------------------

/**
 * Creates a train station named after the town. `facing` is in quarter turns,
 * like a house's: 0 → the building's street side faces +Z and the strip runs
 * along X; 1 → faces +X and the strip runs along Z; 2 → -Z; 3 → -X.
 * Returns a THREE.Group whose origin is the strip's center on the ground, with
 * clickable parts 'station' and 'parked-car-<n>' (each with userData { car,
 * card: 'parked-car' }), and `userData` { kind: 'station', name, facing }.
 */
export function createStation({ name, facing = 0 }) {
  const root = new THREE.Group();
  root.name = 'station';
  Object.assign(root.userData, { kind: 'station', name, facing });

  const part = new THREE.Group();
  part.userData.part = 'station';
  root.add(part);

  part.add(box(STATION_LENGTH - 0.02, GROUND, 0.98, MAT.paving()));
  platform(part);
  canopy(part);
  bench(part, -0.55);
  bench(part, 0.55);
  building(part);
  for (const x of [-0.6, 0.6]) lamp(part, x, 0.36);
  // Parked cars are clickable on their own: parts named 'parked-car-0', -1...,
  // all shown with the 'parked-car' card. They sit beside the station part, so
  // the station's outline doesn't include them.
  const rng = seededRandom(name);
  const cars = [...parkingLot(part, -1, rng), ...parkingLot(part, 1, rng)];
  cars.forEach((car, i) => {
    car.userData.part = `parked-car-${i}`;
    car.userData.card = 'parked-car';
    root.add(car);
  });
  nameBoard(part, name, -1.42);
  nameBoard(part, name, 1.42);

  root.rotation.y = facing * (Math.PI / 2);
  return root;
}

/**
 * The tiles along a station's platform side, where its track goes: for a
 * station covering `area` with this facing, the 4 tiles beyond its back edge,
 * in order along `forward` (the direction index of +X or +Z, along the strip).
 * `normal` points from those tiles toward the platform, and `key` names the
 * station by its lowest tile.
 */
export function stationPlatform(area, facing) {
  const front = [2, 1, 0, 3][facing]; // direction index the street side faces
  const back = DIRECTIONS[(front + 2) % 4];
  const forward = facing % 2 === 0 ? 1 : 2; // E (+X) or S (+Z)
  const tiles = area
    .map((t) => ({ x: t.x + back.dx, z: t.z + back.dz }))
    .sort((a, b) => (forward === 1 ? a.x - b.x : a.z - b.z));
  const { dx, dz } = DIRECTIONS[front];
  const key = `${Math.min(...area.map((t) => t.x))},${Math.min(...area.map((t) => t.z))}`;
  return { key, tiles, forward, normal: { dx, dz } };
}

/** The tiles a station covers when placed at (x, z) with this facing: 4 in a row, (x, z) the second. */
export function stationFootprint(x, z, facing) {
  const alongX = facing % 2 === 0;
  return Array.from({ length: STATION_LENGTH }, (_, i) => (alongX ? { x: x - 1 + i, z } : { x, z: z - 1 + i }));
}
