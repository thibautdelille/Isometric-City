import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { box, material } from './kit.js';

// Cornfields: a field tile is bare soil with furrows (createFieldTile, an
// ordinary placed object), and its corn is drawn by Cornfields as instances
// of one stalk (stalkGeometry), laid out in rows by stalkLayout.
//
// Corn stands a little taller than a car (stalks 0.24, cars about 0.13), so a
// car driving through it pushes the stalks over and leaves a trail.
//
// Local coordinates of a stalk: origin at its foot, standing up +Y.

export const STALK_HEIGHT = 0.24;
export const SOIL_TOP = 0.012;
export const ROWS = 5; // rows per tile, along X
export const PER_ROW = 6;
export const STALKS_PER_TILE = ROWS * PER_ROW;

const COLORS = {
  stem: 0x5f8f2f,
  leafLow: 0x5c8f2c,
  leaf: 0x6fa83a,
  leafLight: 0x84bb48,
  tassel: 0xdcc47e,
  cob: 0xe3c35a,
};

/** Paints every vertex of a geometry one color (for merging with vertex colors). */
function paint(geometry, color) {
  const c = new THREE.Color(color);
  const colors = new Float32Array(geometry.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/**
 * A corn leaf: a blade `length` long and `width` wide that rises from the
 * stem along +X, arches and droops to a point. Three triangles.
 */
function leafGeometry(length, width) {
  const L = length;
  const w = width / 2;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([
    0, 0, -w * 0.6, 0, 0, w * 0.6, // base, at the stem
    L * 0.5, L * 0.35, -w, L * 0.5, L * 0.35, w, // the arch
    L, L * 0.1, 0, // the tip, drooping
  ], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 0.5, 1, 0.5, 0.5, 1], 2));
  geometry.setIndex([0, 1, 3, 0, 3, 2, 2, 3, 4]);
  geometry.computeVertexNormals();
  return geometry;
}

let stalk = null;

/**
 * One corn stalk, merged into a single geometry with vertex colors: a stem,
 * broad leaves arching out on alternate sides (as corn grows them), a cob and
 * a tassel on top. About 35 triangles, as fields hold tens of thousands.
 */
export function stalkGeometry() {
  if (stalk) return stalk;
  const H = STALK_HEIGHT;
  const parts = [];
  parts.push(paint(new THREE.CylinderGeometry(0.004, 0.007, H, 3, 1, true).translate(0, H / 2, 0), COLORS.stem));
  // [height on the stem, length, turn, color]: long low leaves, shorter ones up top.
  const leaves = [
    [0.03, 0.13, 0.1, COLORS.leafLow],
    [0.06, 0.14, Math.PI + 0.2, COLORS.leafLow],
    [0.09, 0.14, 0.4, COLORS.leaf],
    [0.12, 0.13, Math.PI - 0.3, COLORS.leaf],
    [0.15, 0.12, -0.2, COLORS.leafLight],
    [0.18, 0.1, Math.PI + 0.5, COLORS.leafLight],
    [0.21, 0.08, 0.6, COLORS.leafLight],
  ];
  for (const [y, length, turn, color] of leaves) {
    parts.push(paint(leafGeometry(length, 0.032).rotateY(turn).translate(0, y, 0), color));
  }
  const cob = new THREE.CylinderGeometry(0.009, 0.006, 0.045, 3, 1, true).rotateZ(-0.35).translate(0.013, 0.11, 0);
  parts.push(paint(cob, COLORS.cob));
  parts.push(paint(new THREE.ConeGeometry(0.014, 0.045, 3, 1, true).translate(0, H + 0.02, 0), COLORS.tassel));
  stalk = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return stalk;
}

let stalkMat = null;

export function stalkMaterial() {
  stalkMat ??= new THREE.MeshStandardMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    shadowSide: THREE.DoubleSide,
    roughness: 0.9,
    flatShading: true,
  });
  return stalkMat;
}

/** Seeded random numbers from a tile's coordinates, so its corn looks the same every time. */
function tileRandom(x, z) {
  let seed = (Math.imul(x, 73856093) ^ Math.imul(z, 19349663)) | 0;
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Where tile (x, z)'s stalks stand: for each, 5 numbers: its position in the
 * tile (x, z offsets from the tile's center), its turn, its size, and a
 * shade (to vary the green a little). Rows run along X, on the furrows.
 */
export function stalkLayout(x, z) {
  const rng = tileRandom(x, z);
  const layout = new Float32Array(STALKS_PER_TILE * 5);
  let i = 0;
  for (let row = 0; row < ROWS; row++) {
    for (let k = 0; k < PER_ROW; k++) {
      layout[i++] = (k + 0.5) / PER_ROW - 0.5 + (rng() - 0.5) * 0.06;
      layout[i++] = (row + 0.5) / ROWS - 0.5 + (rng() - 0.5) * 0.04;
      layout[i++] = rng() * Math.PI * 2;
      layout[i++] = 0.85 + rng() * 0.3;
      layout[i++] = 0.85 + rng() * 0.25;
    }
  }
  return layout;
}

/** A field tile without its corn: soil with a furrow under each row of stalks. */
export function createFieldTile() {
  const tile = new THREE.Group();
  tile.name = 'field';
  tile.add(box(1, SOIL_TOP - 0.004, 1, material(0x7a5b3c)));
  for (let row = 0; row < ROWS; row++) {
    const z = (row + 0.5) / ROWS - 0.5;
    tile.add(box(1, 0.004, 0.09, material(0x6a4c30), 0, SOIL_TOP - 0.004, z));
  }
  return tile;
}
