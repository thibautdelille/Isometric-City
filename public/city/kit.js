// Copied from the isometric-city project (src/assets/kit.js), unchanged.
import * as THREE from 'three';

// Building blocks shared by the assets: cached flat-shaded materials, boxes,
// gabled buildings and windows.

// Materials are cached by color so many lots share a handful of them.
const materialCache = new Map();
export function material(color, options = {}) {
  const key = `${color}:${JSON.stringify(options)}`;
  if (!materialCache.has(key)) {
    materialCache.set(key, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.9, ...options }));
  }
  return materialCache.get(key);
}

export function mesh(geometry, mat) {
  const m = new THREE.Mesh(geometry, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

/** Box whose bottom sits at `y` (not its center), positioned at (x, z). */
export function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y + h / 2, z);
  return m;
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
export function gabledBuilding({ width, depth, wallHeight, pitch, wallMat, roofMat }) {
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
export function windowMesh(x, y, z, rotY = 0, size = 0.085) {
  const group = new THREE.Group();
  group.add(mesh(new THREE.BoxGeometry(size + 0.024, size + 0.024, 0.01), material(0xffffff)));
  group.add(mesh(new THREE.BoxGeometry(size, size, 0.014), material(0x41566e, { roughness: 0.3, metalness: 0.1 })));
  group.position.set(x, y, z);
  group.rotation.y = rotY;
  return group;
}
