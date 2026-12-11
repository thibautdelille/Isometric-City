// (Rodin) A tractor, and the farms' pickups: what stands in a farm's or a
// ranch's yard, for you to drive (drive.js reads their userData.drive), and
// what drives up and down the dirt lanes (commuters.js). The tractor is slow
// but no slower off the road; the farm pickup handles the lanes and the
// fields better than the town's cars. The tractor is in the style of
// car.js's cars (about the same size, made the same way), but not copied
// from that project; the pickup is car.js's.
//
// Local coordinates: origin on the ground under its middle, nose toward +Z,
// like car.js.
import * as THREE from 'three';
import { box, material, mesh } from './kit.js';
import { createCar } from './car.js';

const TRACTORS = [
  { paint: 0x3f8a3c, hub: 0xe8c234 }, // green, yellow wheels
  { paint: 0xc23b2c, hub: 0xeeeae0 }, // red
  { paint: 0x2f6db5, hub: 0xeeeae0 }, // blue
  { paint: 0xe07a24, hub: 0x2a2a2a }, // orange
];
const PICKUPS = [0x8a3a2e, 0x5a6b48, 0xe9e4d6, 0x3d5a78, 0x7a6a55];

// How each drives (drive.js), in tiles a second (top speeds; accel a second
// more), and radians a second (steer). The town's cars top out at 2.6 on the
// road and 1.7 off it.
export const TRACTOR_DRIVE = { forward: 1.5, offRoad: 1.5, reverse: 0.8, accel: 2, steer: 2.3 };
export const PICKUP_DRIVE = { forward: 2.5, offRoad: 2.2 };

const MAT = {
  tire: () => material(0x1f1f22),
  glass: () => material(0x2a3a4c, { roughness: 0.2, metalness: 0.2 }),
  dark: () => material(0x2e2f33),
  // car.js's lamps' colors, so lights.js lights them.
  headlight: () => material(0xfff6d8, { emissive: 0x555040 }),
  taillight: () => material(0xd23a2e, { emissive: 0x401010 }),
};

/** Box spanning z0..z1 and y0..y1, centered on x. */
const slab = (w, y0, y1, z0, z1, mat, x = 0) => box(w, y1 - y0, z1 - z0, mat, x, y0, (z0 + z1) / 2);

/** A wheel and its hub at (x, z), `r` its radius and `w` its width; drive.js bounces it on its spring. */
function wheel(group, x, z, r, w, hub) {
  const tire = mesh(new THREE.CylinderGeometry(r, r, w, 12).rotateZ(Math.PI / 2), MAT.tire());
  const cap = mesh(new THREE.CylinderGeometry(r * 0.5, r * 0.5, w + 0.004, 8).rotateZ(Math.PI / 2), material(hub));
  for (const m of [tire, cap]) {
    m.position.set(x, r, z);
    m.userData.wheel = true;
    group.add(m);
  }
}

/** A tractor, its colors the `k`th of TRACTORS: big back wheels, a long hood, a glass cab and an exhaust stack. */
export function createTractor(k = 0) {
  const { paint: color, hub } = TRACTORS[k % TRACTORS.length];
  const paint = material(color, { roughness: 0.5 });
  const group = new THREE.Group();
  group.name = 'tractor';
  // The hood and engine, out front; under the cab, its body.
  group.add(slab(0.064, 0.036, 0.09, -0.02, 0.118, paint));
  group.add(slab(0.05, 0.03, 0.036, 0.0, 0.118, MAT.dark()));
  group.add(slab(0.076, 0.03, 0.08, -0.11, -0.02, paint));
  group.add(slab(0.058, 0.04, 0.084, 0.118, 0.124, MAT.dark())); // the grille
  // The cab: glass, its corner posts and its roof.
  group.add(slab(0.096, 0.08, 0.158, -0.106, -0.022, MAT.glass()));
  for (const x of [-0.046, 0.046]) for (const z of [-0.104, -0.024]) group.add(slab(0.008, 0.08, 0.158, z - 0.004, z + 0.004, paint, x));
  group.add(slab(0.11, 0.158, 0.166, -0.114, -0.014, material(0xeeeae0)));
  // Mudguards over the back wheels, and the exhaust stack up the hood.
  for (const s of [-1, 1]) group.add(slab(0.034, 0.104, 0.112, -0.12, -0.01, paint, s * 0.062));
  const stack = mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.07, 6), MAT.dark());
  stack.position.set(0.02, 0.12, 0.085);
  group.add(stack);
  // Its lamps: two on the grille, two on the mudguards' backs.
  for (const s of [-1, 1]) {
    group.add(slab(0.014, 0.07, 0.082, 0.124, 0.127, MAT.headlight(), s * 0.02));
    group.add(slab(0.012, 0.09, 0.1, -0.124, -0.12, MAT.taillight(), s * 0.062));
  }
  wheel(group, 0.062, -0.065, 0.052, 0.032, hub);
  wheel(group, -0.062, -0.065, 0.052, 0.032, hub);
  wheel(group, 0.045, 0.08, 0.03, 0.02, hub);
  wheel(group, -0.045, 0.08, 0.03, 0.02, hub);
  group.userData.drive = { ...TRACTOR_DRIVE };
  return group;
}

/** A farm pickup, its color the `k`th of PICKUPS: car.js's, but better off the road. */
export function createFarmPickup(k = 0) {
  const group = createCar({ type: 'pickup', color: PICKUPS[k % PICKUPS.length] });
  group.userData.drive = { ...PICKUP_DRIVE };
  return group;
}

/** A tractor or a farm pickup, which and its colors from `rng`. */
export function createFarmVehicle(rng = Math.random) {
  const tractor = rng() < 0.5;
  const k = Math.floor(rng() * 8);
  return tractor ? createTractor(k) : createFarmPickup(k);
}
