// Copied from the isometric-city project (src/assets/car.js), unchanged.
import * as THREE from 'three';

// Low-poly cars sized for a house lot's driveway (about 0.3 long, 0.14 wide;
// a house's walls are 0.3 tall). Three types: 'suv', 'pickup' and 'van'.
//
// Each car is built from side profiles (polygons in the length/height plane)
// extruded across its width. The cabin is glass, with body-colored panels
// and a roof laid over it, so the windows are whatever glass stays uncovered.
//
// Local coordinates: origin on the ground under the car's center, nose
// toward +Z, length along Z.

export const CAR_TYPES = ['suv', 'pickup', 'van'];
export const CAR_LABELS = { suv: 'SUV', pickup: 'Pickup', van: 'Van' };
export const CAR_COLOR_NAMES = {
  0xc0392b: 'Red',
  0x2f5d8a: 'Blue',
  0xeeeeea: 'White',
  0xa7adb3: 'Silver',
  0x2b2d31: 'Black',
  0x3f6b4a: 'Green',
  0xd9b44a: 'Yellow',
};
const CAR_COLORS = Object.keys(CAR_COLOR_NAMES).map(Number);

const WIDTH = 0.14;
const BOTTOM = 0.025; // ground clearance
const BELT = 0.088; // top of the lower body, where the windows start
const WHEEL_RADIUS = 0.026;

const materialCache = new Map();
function material(color, options = {}) {
  const key = `${color}:${JSON.stringify(options)}`;
  if (!materialCache.has(key)) {
    materialCache.set(key, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.8, ...options }));
  }
  return materialCache.get(key);
}

const MAT = {
  paint: (color) => material(color, { roughness: 0.45, metalness: 0.15 }),
  glass: () => material(0x2a3a4c, { roughness: 0.2, metalness: 0.2 }),
  tire: () => material(0x1f1f22),
  hub: () => material(0xb9bcc0),
  trim: () => material(0x3a3c40),
  bedLiner: () => material(0x2e2f33),
  headlight: () => material(0xfff6d8, { emissive: 0x555040 }),
  taillight: () => material(0xd23a2e, { emissive: 0x401010 }),
};

function mesh(geometry, mat) {
  const m = new THREE.Mesh(geometry, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Box whose bottom sits at `y`, spanning z0..z1 along the car, centered on x. */
function slab(width, y0, y1, z0, z1, mat, x = 0) {
  const m = mesh(new THREE.BoxGeometry(width, y1 - y0, z1 - z0), mat);
  m.position.set(x, (y0 + y1) / 2, (z0 + z1) / 2);
  return m;
}

/** A side profile, [[z, y], ...], extruded across `width` (centered on x = 0). */
function profile(points, width, mat) {
  const shape = new THREE.Shape(points.map(([z, y]) => new THREE.Vector2(z, y)));
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  geometry.rotateY(-Math.PI / 2); // shape x → car z; extrusion → car -x
  geometry.translate(width / 2, 0, 0);
  return mesh(geometry, mat);
}

/** Lower body with a sloped nose, from the rear (z0) to the front (z1). */
function lowerBody(z0, z1, paint) {
  return profile([[z0, BOTTOM], [z1, BOTTOM], [z1, 0.072], [z1 - 0.03, BELT], [z0, BELT]], WIDTH, paint);
}

function wheels(group, axles) {
  const geometry = new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, 0.024, 10);
  geometry.rotateZ(Math.PI / 2);
  const hubGeometry = new THREE.CylinderGeometry(0.011, 0.011, 0.026, 6);
  hubGeometry.rotateZ(Math.PI / 2);
  for (const z of axles) {
    for (const side of [-1, 1]) {
      const x = side * (WIDTH / 2 - 0.009);
      const tire = mesh(geometry, MAT.tire());
      tire.position.set(x, WHEEL_RADIUS, z);
      const hub = mesh(hubGeometry, MAT.hub());
      hub.position.set(x, WHEEL_RADIUS, z);
      group.add(tire, hub);
    }
  }
}

/** Bumpers, headlights and taillights at the car's two ends. */
function ends(group, rear, front) {
  group.add(slab(WIDTH + 0.006, BOTTOM - 0.004, 0.045, front, front + 0.01, MAT.trim()));
  group.add(slab(WIDTH + 0.006, BOTTOM - 0.004, 0.045, rear - 0.01, rear, MAT.trim()));
  for (const side of [-1, 1]) {
    const x = side * (WIDTH / 2 - 0.022);
    group.add(slab(0.03, 0.055, 0.07, front, front + 0.004, MAT.headlight(), x));
    group.add(slab(0.022, 0.055, 0.075, rear - 0.004, rear, MAT.taillight(), x));
  }
}

// --- Types ---------------------------------------------------------------------

function suv(group, paint) {
  const rear = -0.15;
  const front = 0.15;
  group.add(lowerBody(rear, front, paint));
  // Glass cabin, then a pillar between the doors and one behind the rear door.
  group.add(profile([[rear + 0.004, BELT], [0.06, BELT], [0.02, 0.148], [rear + 0.01, 0.148]], WIDTH - 0.012, MAT.glass()));
  group.add(slab(WIDTH - 0.008, BELT, 0.148, -0.035, -0.02, paint));
  group.add(slab(WIDTH - 0.008, BELT, 0.148, rear + 0.006, rear + 0.04, paint));
  group.add(slab(WIDTH - 0.006, 0.148, 0.156, rear + 0.004, 0.026, paint));
  wheels(group, [-0.095, 0.095]);
  ends(group, rear, front);
}

function pickup(group, paint) {
  const rear = -0.165;
  const front = 0.155;
  const cabRear = -0.035;
  // Chassis under the whole truck, the cab section with its hood, then the bed.
  group.add(slab(WIDTH, BOTTOM, 0.06, rear, cabRear, paint));
  group.add(lowerBody(cabRear, front, paint));
  group.add(profile([[cabRear + 0.004, BELT], [0.07, BELT], [0.035, 0.142], [cabRear + 0.01, 0.142]], WIDTH - 0.012, MAT.glass()));
  group.add(slab(WIDTH - 0.006, 0.142, 0.15, cabRear + 0.006, 0.04, paint));
  // Bed: liner floor, side walls and tailgate.
  const wall = 0.012;
  group.add(slab(WIDTH - 2 * wall, 0.06, 0.063, rear + wall, cabRear, MAT.bedLiner()));
  for (const side of [-1, 1]) {
    group.add(slab(wall, 0.06, BELT, rear, cabRear, paint, side * (WIDTH / 2 - wall / 2)));
  }
  group.add(slab(WIDTH, 0.06, BELT, rear, rear + wall, paint));
  wheels(group, [-0.11, 0.095]);
  ends(group, rear, front);
}

function van(group, paint) {
  const rear = -0.15;
  const front = 0.15;
  group.add(lowerBody(rear, front, paint));
  // Tall glass cabin; the cargo area behind the front doors is covered by
  // body panels, so only the windshield and front side windows show.
  const top = 0.17;
  group.add(profile([[rear + 0.002, BELT], [0.09, BELT], [0.045, top], [rear + 0.004, top]], WIDTH - 0.012, MAT.glass()));
  group.add(slab(WIDTH - 0.008, BELT, top, rear, -0.005, paint));
  group.add(slab(WIDTH - 0.006, top, top + 0.008, rear, 0.05, paint));
  wheels(group, [-0.1, 0.1]);
  ends(group, rear, front);
}

const BUILDERS = { suv, pickup, van };

// --- Public API ------------------------------------------------------------------

/** A random car for a lot's plan: { type, color }. */
export function pickCar(rng = Math.random) {
  return {
    type: CAR_TYPES[Math.floor(rng() * CAR_TYPES.length)],
    color: CAR_COLORS[Math.floor(rng() * CAR_COLORS.length)],
  };
}

/** Creates a car ({ type, color }, as from pickCar()). Nose toward +Z. */
export function createCar({ type = 'suv', color = CAR_COLORS[0] } = {}) {
  const group = new THREE.Group();
  group.name = `car-${type}`;
  BUILDERS[type](group, MAT.paint(color));
  return group;
}
