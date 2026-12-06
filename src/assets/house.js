import * as THREE from 'three';

// Low-poly house built from simple primitives, sized to fit inside one 1×1 tile.
// The model's origin is the center of its footprint at ground level.

const WALL_COLORS = [0xf1e3c8, 0xe8d2b0, 0xdfe6ea, 0xf3d9c9, 0xd9e3cf];
const ROOF_COLORS = [0xb5513c, 0x8c4a3a, 0x4f6d8a, 0x5e6b4f, 0x7a5c4a];

const SIZE = {
  width: 0.72, // along the ridge (local X)
  depth: 0.56, // across the ridge (local Z)
  wallHeight: 0.42,
  foundation: 0.04,
  pitch: THREE.MathUtils.degToRad(35),
  roofThickness: 0.035,
  eaveOverhang: 0.06, // past the long walls
  gableOverhang: 0.05, // past the gable ends
};

// Materials are cached by color so many houses share a handful of them.
const materialCache = new Map();
function material(color, options = {}) {
  const key = `${color}:${JSON.stringify(options)}`;
  if (!materialCache.has(key)) {
    materialCache.set(key, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, ...options }));
  }
  return materialCache.get(key);
}

function mesh(geometry, mat) {
  const m = new THREE.Mesh(geometry, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function pick(list, rng) {
  return list[Math.floor(rng() * list.length)];
}

/** Triangular prism filling the space between the wall tops and the ridge. */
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

/** A window (frame + glass) facing +Z, to be placed on a wall. */
function windowMesh(size = 0.12) {
  const group = new THREE.Group();
  group.add(mesh(new THREE.BoxGeometry(size + 0.03, size + 0.03, 0.012), material(0xffffff)));
  const glass = mesh(new THREE.BoxGeometry(size, size, 0.016), material(0x41566e, { roughness: 0.3, metalness: 0.1 }));
  group.add(glass);
  return group;
}

/**
 * Creates a house. `rng` lets callers make the result deterministic.
 * Returns a THREE.Group whose origin is the footprint center on the ground.
 */
export function createHouse({ rng = Math.random } = {}) {
  const { width: W, depth: D, wallHeight: H, foundation: F, pitch, roofThickness: T } = SIZE;
  const wallMat = material(pick(WALL_COLORS, rng));
  const roofMat = material(pick(ROOF_COLORS, rng));

  const house = new THREE.Group();
  house.name = 'house';

  // Foundation
  const base = mesh(new THREE.BoxGeometry(W + 0.04, F, D + 0.04), material(0x9a9a92));
  base.position.y = F / 2;
  house.add(base);

  // Walls
  const top = F + H;
  const walls = mesh(new THREE.BoxGeometry(W, H, D), wallMat);
  walls.position.y = F + H / 2;
  house.add(walls);

  // Gable ends
  const ridgeRise = (D / 2) * Math.tan(pitch);
  const gable = mesh(gableGeometry(W, D, ridgeRise), wallMat);
  gable.position.y = top;
  house.add(gable);

  // Roof: two slabs meeting at the ridge, overhanging the walls.
  const slopeLength = (D / 2 + SIZE.eaveOverhang) / Math.cos(pitch);
  const slabGeometry = new THREE.BoxGeometry(W + 2 * SIZE.gableOverhang, T, slopeLength);
  const ridge = new THREE.Vector3(0, top + ridgeRise, 0);
  for (const side of [1, -1]) {
    const slab = mesh(slabGeometry, roofMat);
    const angle = side * pitch;
    const down = new THREE.Vector3(0, -Math.sin(pitch), side * Math.cos(pitch)); // along the slope
    const normal = new THREE.Vector3(0, Math.cos(pitch), side * Math.sin(pitch)); // out of the roof
    slab.rotation.x = angle;
    slab.position.copy(ridge).addScaledVector(down, slopeLength / 2).addScaledVector(normal, T / 2);
    house.add(slab);
  }

  // Chimney, poking through the back slope.
  const chimney = mesh(new THREE.BoxGeometry(0.08, 0.3, 0.08), material(0x8a5a4a));
  chimney.position.set(W * 0.25, top + ridgeRise * 0.6, -D * 0.2);
  house.add(chimney);

  // Door on the front (+Z) wall.
  const doorH = 0.22;
  const door = mesh(new THREE.BoxGeometry(0.11, doorH, 0.02), material(0x6b4630));
  door.position.set(-W * 0.18, F + doorH / 2, D / 2 + 0.005);
  house.add(door);

  // Windows: two on the front, two on the back, one on each gable end.
  const windowY = F + H * 0.6;
  const place = (x, z, rotY) => {
    const w = windowMesh();
    w.position.set(x, windowY, z);
    w.rotation.y = rotY;
    house.add(w);
  };
  place(W * 0.2, D / 2 + 0.004, 0);
  place(-W * 0.2, -D / 2 - 0.004, Math.PI);
  place(W * 0.2, -D / 2 - 0.004, Math.PI);
  place(W / 2 + 0.004, 0, Math.PI / 2);
  place(-W / 2 - 0.004, 0, -Math.PI / 2);

  // Face a random direction so a street of houses doesn't look stamped out.
  house.rotation.y = Math.floor(rng() * 4) * (Math.PI / 2);
  return house;
}
