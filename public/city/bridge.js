// (Rodin) A bridge, one tile of it: a stone deck the road or track lies on,
// level with the land on either bank, parapets along its sides and a pier
// down to the water's bed; for a farm's lane, a narrow one of wood. In the style of the isometric-city assets (kit.js's
// flat-shaded boxes), but not copied from that project.
//
// Local coordinates: origin at the tile's center, the deck's top at y = 0
// on the banks (where the road or rail tile sits), running along X (or
// along Z). Over a wide river the deck rises in a hump (rise): each tile of
// it a straight slope from the height at one end to the other's.
import * as THREE from 'three';

export const DECK = 0.06; // thick
const BED = -0.26; // down to the water's bed (terrain.js)
export const KINDS = {
  road: { width: 1, parapet: { width: 0.03, height: 0.07, at: 0.485 }, pier: 0.16 },
  rail: { width: 0.46, parapet: { width: 0.02, height: 0.045, at: 0.22 }, pier: 0.12 },
  lane: { width: 0.42, parapet: { width: 0.018, height: 0.05, at: 0.2 }, pier: 0.08, wood: true },
};

/**
 * How high a bridge `span` tiles of water long rises in its middle: not at
 * all over one tile, higher the wider the water.
 */
export function rise(span) {
  return Math.min(0.7, 0.12 * Math.max(0, span - 1));
}

/**
 * The deck's height at each tile's end over a bridge `span` tiles long: a
 * hump (a parabola) from the bank, 0, up to rise(span) in the middle and
 * down to the other bank.
 */
export function deckHeights(span) {
  const top = rise(span);
  return Array.from({ length: span + 1 }, (_, k) => (top * 4 * k * (span - k)) / (span * span));
}

// Shared by every bridge (the town frees only geometries).
const MAT = {
  deck: new THREE.MeshStandardMaterial({ color: 0xb9b2a2, roughness: 1, flatShading: true }),
  pier: new THREE.MeshStandardMaterial({ color: 0x968f80, roughness: 1, flatShading: true }),
  plank: new THREE.MeshStandardMaterial({ color: 0x8f6c48, roughness: 1, flatShading: true }),
  pile: new THREE.MeshStandardMaterial({ color: 0x6b5238, roughness: 1, flatShading: true }),
};

function box(w, h, d, mat, x, y, z) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z), mat);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** Slopes `mesh` along X: up by y0 at x = -0.5, by y1 at x = 0.5. */
function slope(mesh, y0, y1) {
  const at = mesh.geometry.attributes.position;
  for (let i = 0; i < at.count; i++) at.setY(i, at.getY(i) + y0 + (y1 - y0) * (at.getX(i) + 0.5));
  at.needsUpdate = true;
  mesh.geometry.computeVertexNormals();
  return mesh;
}

/**
 * One tile of a bridge for a road, the track or a lane (`kind`), along Z if
 * `alongZ`; its deck's top at `ends` (at the tile's lower x or z, then its
 * higher), level with the banks (0) unless it's part of a hump.
 */
export function createBridge({ kind = 'road', alongZ = false, ends = [0, 0] } = {}) {
  const { width, parapet, pier, wood } = KINDS[kind];
  const deck = wood ? MAT.plank : MAT.deck;
  // Turned a quarter round Y, the tile's local +X is the world's -Z.
  const [y0, y1] = alongZ ? [ends[1], ends[0]] : ends;
  const middle = (y0 + y1) / 2;
  const group = new THREE.Group();
  group.name = 'bridge';
  group.userData.bridge = { kind, alongZ, ends }; // physics.js fits its deck and parapets to this
  group.add(slope(box(1, DECK, width, deck, 0, -DECK, 0), y0, y1));
  for (const side of [-1, 1]) group.add(slope(box(1, parapet.height, parapet.width, deck, 0, 0, side * parapet.at), y0, y1));
  if (wood) {
    // Two piles a side, rather than a stone pier.
    for (const x of [-0.25, 0.25]) {
      const top = y0 + (y1 - y0) * (x + 0.5) - DECK;
      for (const side of [-1, 1]) group.add(box(pier / 2, top - BED, pier / 2, MAT.pile, x, BED, side * width * 0.4));
    }
  } else {
    // Up into the deck on a slope, so no gap shows under its higher side.
    const top = middle - DECK + (Math.abs(y1 - y0) * pier) / 2;
    group.add(box(pier, top - BED, width * 0.8, MAT.pier, 0, BED, 0));
  }
  if (alongZ) group.rotation.y = Math.PI / 2;
  return group;
}
