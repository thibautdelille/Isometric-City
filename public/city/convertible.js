// (Rodin) Your convertible: a low red two-seater with its top down, white
// racing stripes over the hood, cream seats and chrome, and a driver in
// sunglasses at the wheel. It parks at your
// station, and it's the fastest car in town to drive (drive.js reads its
// userData.drive). In the style of car.js's cars (about the same size, made
// the same way), but not copied from that project.
//
// Local coordinates: origin on the ground under the car's center, nose
// toward +Z, length along Z, like car.js.
import * as THREE from 'three';
import { box, material, mesh } from './kit.js';
import { createSeatedPerson } from './person.js';

const WIDTH = 0.142;
const BOTTOM = 0.02; // ground clearance: lower than the other cars
const BELT = 0.072; // top of the body, where the cockpit opens
const WHEEL = 0.028;
const REAR = -0.16, FRONT = 0.16;
const COCKPIT = { rear: -0.085, front: 0.03 }; // the open tub, along Z
const SEAT_X = 0.031; // each seat's middle, either side; the driver's is +X (the left, facing forward)
const WHEEL_AT = { y: 0.088, z: 0.002 }; // the steering wheel's middle
const HIPS = { y: BELT - 0.012, z: -0.058 }; // the driver's, on the seat

// How it drives (drive.js): its top speeds in tiles a second, how fast it
// gets there (tiles a second, a second), and how sharply it steers (radians
// a second). The other cars top out at 2.6 on the road, gain 3.2 and steer 2.6.
export const CONVERTIBLE_DRIVE = { forward: 4.6, offRoad: 2.4, reverse: 1.4, accel: 6, steer: 3.3 };

const MAT = {
  paint: () => material(0xd7263d, { roughness: 0.35, metalness: 0.2 }),
  stripe: () => material(0xf6f4ee, { roughness: 0.4 }),
  seat: () => material(0xe9dcc2, { roughness: 0.85 }),
  tub: () => material(0x2a2b2f),
  wheel: () => material(0x1d1d20, { roughness: 0.5 }),
  glass: () => material(0x9fc4dc, { roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.55 }),
  chrome: () => material(0xd9dde2, { roughness: 0.25, metalness: 0.8 }),
  tire: () => material(0x1d1d20),
  headlight: () => material(0xfff6d8, { emissive: 0x555040 }),
  taillight: () => material(0xd23a2e, { emissive: 0x401010 }),
};

/** A side profile, [[z, y], ...], extruded across `width` (centered on x). */
function profile(points, width, mat, x = 0) {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  geometry.rotateY(-Math.PI / 2); // shape x → car z; extrusion → car -x
  geometry.translate(x + width / 2, 0, 0);
  return mesh(geometry, mat);
}

/** Box spanning z0..z1 and y0..y1, centered on x. */
function slab(width, y0, y1, z0, z1, mat, x = 0) {
  return box(width, y1 - y0, z1 - z0, mat, x, y0, (z0 + z1) / 2);
}

function wheels(group, axles) {
  const tire = new THREE.CylinderGeometry(WHEEL, WHEEL, 0.026, 12);
  tire.rotateZ(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(0.014, 0.014, 0.028, 8);
  hub.rotateZ(Math.PI / 2);
  for (const z of axles) {
    for (const side of [-1, 1]) {
      const x = side * (WIDTH / 2 - 0.01);
      const t = mesh(tire, MAT.tire());
      t.position.set(x, WHEEL, z);
      const h = mesh(hub, MAT.chrome());
      h.position.set(x, WHEEL, z);
      group.add(t, h);
    }
  }
}

/** A seat facing +Z: its cushion, its back, and a headrest. */
function seat(group, x) {
  const w = 0.046;
  group.add(slab(w, BELT - 0.03, BELT - 0.012, COCKPIT.rear + 0.012, COCKPIT.rear + 0.06, MAT.seat(), x));
  const back = profile([[COCKPIT.rear + 0.004, BELT - 0.03], [COCKPIT.rear + 0.02, BELT - 0.03], [COCKPIT.rear + 0.008, BELT + 0.026], [COCKPIT.rear - 0.008, BELT + 0.026]], w, MAT.seat(), x);
  group.add(back);
  group.add(slab(0.028, BELT + 0.026, BELT + 0.044, COCKPIT.rear - 0.01, COCKPIT.rear + 0.006, MAT.seat(), x));
}

/** Creates the convertible. Nose toward +Z; its userData.drive says how it drives. */
export function createConvertible() {
  const group = new THREE.Group();
  group.name = 'car-convertible';
  const paint = MAT.paint();
  const side = (WIDTH - 0.03) / 2 + 0.0075; // the middle of each side wall round the cockpit

  // The body, in three pieces round the open cockpit: the long hood and
  // nose, the rear deck and tail, and a side wall either side of the seats.
  group.add(profile([[COCKPIT.front, BOTTOM], [FRONT, BOTTOM], [FRONT, 0.05], [FRONT - 0.04, BELT - 0.004], [COCKPIT.front, BELT]], WIDTH, paint));
  group.add(profile([[REAR, BOTTOM], [COCKPIT.rear, BOTTOM], [COCKPIT.rear, BELT], [REAR + 0.03, BELT - 0.002], [REAR, 0.058]], WIDTH, paint));
  group.add(slab(WIDTH, BOTTOM, BELT - 0.03, COCKPIT.rear, COCKPIT.front, paint));
  for (const s of [-1, 1]) group.add(slab(0.015, BELT - 0.03, BELT, COCKPIT.rear, COCKPIT.front, paint, s * side));
  // Inside: a dark tub, two seats, and a little dashboard under the windshield.
  group.add(slab(WIDTH - 0.03, BELT - 0.031, BELT - 0.029, COCKPIT.rear, COCKPIT.front, MAT.tub()));
  for (const x of [-SEAT_X, SEAT_X]) seat(group, x);
  group.add(slab(WIDTH - 0.03, BELT - 0.014, BELT, COCKPIT.front - 0.014, COCKPIT.front, MAT.tub()));
  // Behind each headrest, a hump in the rear deck.
  for (const x of [-0.031, 0.031]) group.add(profile([[REAR + 0.04, BELT - 0.002], [COCKPIT.rear - 0.004, BELT], [COCKPIT.rear - 0.012, BELT + 0.014], [REAR + 0.07, BELT + 0.006]], 0.032, paint, x));

  // Racing stripes, nose to tail (over the cockpit's gap).
  for (const x of [-0.016, 0.016]) {
    group.add(profile([[COCKPIT.front, BELT], [FRONT - 0.04, BELT - 0.004], [FRONT, 0.05], [FRONT + 0.0015, 0.05], [FRONT - 0.04 + 0.001, BELT - 0.003], [COCKPIT.front, BELT + 0.0012]], 0.012, MAT.stripe(), x));
    group.add(slab(0.012, BELT, BELT + 0.0012, REAR + 0.03, COCKPIT.rear - 0.012, MAT.stripe(), x));
  }

  // The windshield, raked back, in a chrome frame.
  const shield = new THREE.Group();
  shield.position.set(0, BELT, COCKPIT.front);
  shield.rotation.x = -0.55;
  shield.add(box(WIDTH - 0.026, 0.044, 0.003, MAT.glass(), 0, 0, 0));
  shield.add(box(WIDTH - 0.02, 0.005, 0.005, MAT.chrome(), 0, 0.042, 0));
  for (const s of [-1, 1]) shield.add(box(0.004, 0.046, 0.005, MAT.chrome(), s * (WIDTH / 2 - 0.012), 0, 0));
  group.add(shield);

  // The steering wheel on its column, and the driver, hands on it. The same
  // driver every time (its colors from a fixed seed).
  const steering = mesh(new THREE.TorusGeometry(0.013, 0.0025, 6, 16), MAT.wheel());
  steering.position.set(SEAT_X, WHEEL_AT.y, WHEEL_AT.z);
  steering.rotation.x = -0.35;
  group.add(steering);
  group.add(slab(0.005, WHEEL_AT.y - 0.016, WHEEL_AT.y - 0.004, WHEEL_AT.z + 0.002, COCKPIT.front - 0.012, MAT.wheel(), SEAT_X));
  let seed = 11;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const driver = createSeatedPerson(rng, { hands: { y: WHEEL_AT.y - HIPS.y - 0.004, z: WHEEL_AT.z - HIPS.z - 0.004 }, shades: true });
  driver.position.set(SEAT_X, HIPS.y, HIPS.z);
  group.add(driver);

  wheels(group, [-0.1, 0.1]);
  // Chrome bumpers, round headlights' lenses and the taillights.
  group.add(slab(WIDTH + 0.004, BOTTOM - 0.002, BOTTOM + 0.014, FRONT, FRONT + 0.008, MAT.chrome()));
  group.add(slab(WIDTH + 0.004, BOTTOM - 0.002, BOTTOM + 0.014, REAR - 0.008, REAR, MAT.chrome()));
  for (const s of [-1, 1]) {
    group.add(slab(0.026, 0.038, 0.05, FRONT, FRONT + 0.003, MAT.headlight(), s * (WIDTH / 2 - 0.024)));
    group.add(slab(0.03, 0.042, 0.054, REAR - 0.003, REAR, MAT.taillight(), s * (WIDTH / 2 - 0.022)));
  }

  group.userData.drive = { ...CONVERTIBLE_DRIVE };
  return group;
}
