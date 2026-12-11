// Copied from the isometric-city project (src/assets/train.js), unchanged.
import * as THREE from 'three';
import { box, material, mesh } from './kit.js';

// Commuter train cars, sized for rail.js track (gauge 0.14) and the station
// platform (0.07 high, so the car floor is level with it). A train is a cab
// car at each end with a middle car between them: both ends look alike, so
// the train can reverse at the end of a line.
//
// Local coordinates: origin on the ground under the car's center, length
// along Z, a cab's nose toward +Z.

export const TRAIN_CAR = { length: 0.62, width: 0.26 };

const BOTTOM = 0.07; // underside of the body, at platform height
const ROOF = 0.31;
const HALF = TRAIN_CAR.length / 2;

const MAT = {
  body: () => material(0xeef0f2, { roughness: 0.5, metalness: 0.1 }),
  stripe: () => material(0x1f5fbf, { roughness: 0.5 }),
  glass: () => material(0x2a3a4c, { roughness: 0.2, metalness: 0.2 }),
  door: () => material(0x9aa2ab, { roughness: 0.5 }),
  roof: () => material(0x9aa0a6),
  bogie: () => material(0x2b2d31),
  headlight: () => material(0xfff6d8, { emissive: 0x555040 }),
};

/** A side profile, [[z, y], ...], extruded across `width` (centered on x = 0). */
function profile(points, width, mat) {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  geometry.rotateY(-Math.PI / 2); // shape x → car z; extrusion → car -x
  geometry.translate(width / 2, 0, 0);
  return mesh(geometry, mat);
}

/** Bogies (wheel sets) under both ends of a car. */
function bogies(car) {
  for (const z of [-0.2, 0.2]) {
    car.add(box(0.18, 0.03, 0.15, MAT.bogie(), 0, 0.038, z));
  }
}

/** Window band, blue stripe and two doors on each side. */
function sides(car, z0, z1) {
  const W = TRAIN_CAR.width;
  const mid = (z0 + z1) / 2;
  car.add(box(W + 0.004, 0.07, z1 - z0, MAT.glass(), 0, 0.19, mid));
  car.add(box(W + 0.005, 0.022, TRAIN_CAR.length - 0.03, MAT.stripe(), 0, 0.105, 0));
  for (const z of [-0.14, 0.14]) {
    car.add(box(W + 0.007, 0.18, 0.07, MAT.door(), 0, BOTTOM + 0.005, z));
    car.add(box(W + 0.009, 0.06, 0.05, MAT.glass(), 0, 0.18, z));
  }
}

function middleCar(car) {
  const W = TRAIN_CAR.width;
  car.add(box(W, ROOF - BOTTOM, TRAIN_CAR.length, MAT.body(), 0, BOTTOM, 0));
  car.add(box(W - 0.04, 0.015, TRAIN_CAR.length - 0.06, MAT.roof(), 0, ROOF, 0));
  sides(car, -HALF + 0.04, HALF - 0.04);

  // Pantograph: a base and a folded arm up to the overhead line.
  car.add(box(0.1, 0.012, 0.08, MAT.bogie(), 0, ROOF + 0.015, 0.05));
  const arm = mesh(new THREE.BoxGeometry(0.008, 0.008, 0.12), MAT.bogie());
  arm.position.set(0, ROOF + 0.06, 0.03);
  arm.rotation.x = -0.6;
  car.add(arm);
  car.add(box(0.14, 0.008, 0.012, MAT.bogie(), 0, ROOF + 0.09, -0.01));
}

function cabCar(car) {
  const W = TRAIN_CAR.width;
  // Body with a sloped nose at +Z.
  const noseBottom = [HALF, 0.17];
  const noseTop = [HALF - 0.08, ROOF];
  car.add(profile([[-HALF, BOTTOM], [HALF, BOTTOM], noseBottom, noseTop, [-HALF, ROOF]], W, MAT.body()));
  car.add(box(W - 0.04, 0.015, TRAIN_CAR.length - 0.12, MAT.roof(), 0, ROOF, -0.03));
  sides(car, -HALF + 0.04, HALF - 0.12);

  // Windshield on the slope, slightly proud of it.
  const [z0, y0] = noseBottom;
  const [z1, y1] = noseTop;
  const along = (t) => [z0 + (z1 - z0) * t, y0 + (y1 - y0) * t];
  const len = Math.hypot(z1 - z0, y1 - y0);
  const n = [(y1 - y0) / len, -(z1 - z0) / len]; // outward normal of the slope, in (z, y)
  const a = along(0.25);
  const b = along(0.9);
  const out = (p) => [p[0] + n[0] * 0.004, p[1] + n[1] * 0.004];
  car.add(profile([a, out(a), out(b), b], W - 0.05, MAT.glass()));

  // Nose stripe and headlights.
  car.add(box(W + 0.002, 0.022, 0.006, MAT.stripe(), 0, 0.105, HALF + 0.001));
  for (const side of [-1, 1]) {
    car.add(box(0.04, 0.02, 0.006, MAT.headlight(), side * 0.08, 0.135, HALF + 0.002));
  }
}

/** Creates one train car: a cab car (nose toward +Z) or a middle car. */
export function createTrainCar({ cab = false } = {}) {
  const car = new THREE.Group();
  car.name = cab ? 'train-cab' : 'train-car';
  if (cab) cabCar(car);
  else middleCar(car);
  bogies(car);
  return car;
}
