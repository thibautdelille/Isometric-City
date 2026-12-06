import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { box, gabledBuilding, material, mesh, windowMesh } from './kit.js';

// A train station covering a strip of 4×1 tiles: the track along the back,
// a raised platform with a canopy in the middle, and the station building on
// the street side. Name boards with the town's name stand on the platform at
// both ends, outside the canopy so they can be read from above.
//
// Layout (local coordinates, origin at the strip's center, front = +Z):
//
//   -2                                -X ↔ +X                                 +2
//   ═══════════════════════════════ track ════════════════════════════════   -Z
//      [Town]   ┌──────── canopy ────────┐   [Town]        platform
//               └──────┬─────────┬───────┘
//               wing   │ station │   wing                  building
//                      └──door───┘                                         +Z (street)

export const STATION_LENGTH = 4; // tiles along local X; the depth is 1 tile

const TRACK_Z = -0.32;
const GAUGE = 0.13;
const PLATFORM = { length: 3.7, height: 0.07, back: -0.165, front: 0.13 };
const BUILDING_Z = 0.3; // center of the building, between the platform and the street
const GROUND = 0.01; // paving height

const MAT = {
  paving: () => material(0xc9c4b8),
  ballast: () => material(0x8b8178),
  sleeper: () => material(0x6b5440),
  rail: () => material(0x8a8d91, { roughness: 0.4, metalness: 0.6 }),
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
};

/** Ballast, sleepers and two rails running the full length, so tracks of neighboring stations meet. */
function track(group) {
  const length = STATION_LENGTH;
  group.add(box(length, 0.02, 0.28, MAT.ballast(), 0, GROUND, TRACK_Z));
  const sleepers = [];
  for (let x = -length / 2 + 0.04; x < length / 2; x += 0.08) {
    sleepers.push(new THREE.BoxGeometry(0.035, 0.01, 0.24).translate(x, GROUND + 0.025, TRACK_Z));
  }
  group.add(mesh(mergeGeometries(sleepers), MAT.sleeper()));
  for (const side of [-1, 1]) {
    group.add(box(length, 0.014, 0.012, MAT.rail(), 0, GROUND + 0.03, TRACK_Z + (side * GAUGE) / 2));
  }
}

function platform(group) {
  const { length, height, back, front } = PLATFORM;
  group.add(box(length, height, front - back, MAT.platform(), 0, 0, (front + back) / 2));
  group.add(box(length, 0.003, 0.02, MAT.coping(), 0, height, back + 0.01));
  group.add(box(length, 0.003, 0.008, MAT.safetyLine(), 0, height, back + 0.035));
}

/** Canopy over the middle of the platform, from the building wall to the platform edge. */
function canopy(group) {
  const top = 0.28;
  for (const x of [-0.9, -0.3, 0.3, 0.9]) {
    group.add(box(0.018, top - PLATFORM.height, 0.018, MAT.post(), x, PLATFORM.height, -0.09));
  }
  group.add(box(2.1, 0.015, PLATFORM.front - PLATFORM.back + 0.02, MAT.canopy(), 0, top, (PLATFORM.front + PLATFORM.back) / 2 - 0.01));
}

function bench(group, x) {
  const y = PLATFORM.height;
  const z = 0.07;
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

/** White name on station blue, as a texture for a board of the given aspect ratio. */
function nameTexture(name) {
  if (textureCache.has(name)) return textureCache.get(name);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#1f3f7a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = 60;
  do {
    ctx.font = `600 ${size}px system-ui, -apple-system, sans-serif`;
    size -= 2;
  } while (ctx.measureText(name).width > canvas.width - 60 && size > 16);
  ctx.fillText(name, canvas.width / 2, canvas.height / 2 + 3);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  textureCache.set(name, texture);
  return texture;
}

/** A name board on two posts, readable from both sides of the platform. */
function nameBoard(group, name, x) {
  const width = 0.6;
  const height = 0.11;
  const thickness = 0.014;
  const bottom = PLATFORM.height + 0.1;
  const z = -0.03;
  for (const side of [-1, 1]) {
    group.add(box(0.014, bottom - PLATFORM.height + height, 0.014, MAT.post(), x + side * (width / 2 - 0.05), PLATFORM.height, z));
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
 * one clickable part, 'station', and `userData` { kind: 'station', name, facing }.
 */
export function createStation({ name, facing = 0 }) {
  const root = new THREE.Group();
  root.name = 'station';
  Object.assign(root.userData, { kind: 'station', name, facing });

  const part = new THREE.Group();
  part.userData.part = 'station';
  root.add(part);

  part.add(box(STATION_LENGTH - 0.02, GROUND, 0.98, MAT.paving()));
  track(part);
  platform(part);
  canopy(part);
  bench(part, -0.6);
  bench(part, 0.6);
  building(part);
  nameBoard(part, name, -1.4);
  nameBoard(part, name, 1.4);

  root.rotation.y = facing * (Math.PI / 2);
  return root;
}

/** The tiles a station covers when placed at (x, z) with this facing: 4 in a row, (x, z) the second. */
export function stationFootprint(x, z, facing) {
  const alongX = facing % 2 === 0;
  return Array.from({ length: STATION_LENGTH }, (_, i) => (alongX ? { x: x - 1 + i, z } : { x, z: z - 1 + i }));
}
