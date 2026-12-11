// Copied from the isometric-city project (src/assets/road.js), unchanged.
import * as THREE from 'three';

// Road tiles. Each tile's look depends on which neighbors are also roads,
// given as a bitmask of the four directions below.

export const N = 1; // -Z
export const E = 2; // +X
export const S = 4; // +Z
export const W = 8; // -X

export const DIRECTIONS = [
  { bit: N, dx: 0, dz: -1 },
  { bit: E, dx: 1, dz: 0 },
  { bit: S, dx: 0, dz: 1 },
  { bit: W, dx: -1, dz: 0 },
];

const ASPHALT_HEIGHT = 0.012;
const SIDEWALK_WIDTH = 0.09;
const SIDEWALK_HEIGHT = 0.02;
const CURB_WIDTH = 0.014;
const CURB_HEIGHT = SIDEWALK_HEIGHT + 0.002;
const DASH_LENGTH = 0.12;
// Dash centers along a half-line from the tile center to its edge. A period
// of 0.25 keeps the pattern continuous across tiles.
const DASH_OFFSETS = [0.125, 0.375];

// Distance from the tile center to the middle of a sidewalk / its curb.
const SIDEWALK_OFFSET = 0.5 - SIDEWALK_WIDTH / 2;
const CURB_OFFSET = 0.5 - SIDEWALK_WIDTH + CURB_WIDTH / 2;

const materials = {
  asphalt: new THREE.MeshStandardMaterial({ color: 0x4d5157, roughness: 1 }),
  marking: new THREE.MeshStandardMaterial({ color: 0xf2d36b, roughness: 0.8 }),
  sidewalk: new THREE.MeshStandardMaterial({ color: 0xcfcfc8, roughness: 1 }),
  curb: new THREE.MeshStandardMaterial({ color: 0xa3a39c, roughness: 1 }),
};

// Box geometries cached by size, each with its bottom at y = 0.
const geometryCache = new Map();
function boxGeometry(w, h, d, y = 0) {
  const key = `${w}:${h}:${d}:${y}`;
  if (!geometryCache.has(key)) {
    geometryCache.set(key, new THREE.BoxGeometry(w, h, d).translate(0, y + h / 2, 0));
  }
  return geometryCache.get(key);
}

function flat(road, geometry, material, x, z, rotY = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, 0, z);
  m.rotation.y = rotY;
  m.receiveShadow = true;
  road.add(m);
}

function countBits(mask) {
  let n = 0;
  for (const { bit } of DIRECTIONS) if (mask & bit) n++;
  return n;
}

/**
 * Sidewalk along one side of the tile, with a curb on its road-facing edge.
 * The curb stops where it meets the sidewalk of an adjacent side.
 */
function addSidewalk(road, mask, dx, dz) {
  // Neighbors at the low and high ends of this sidewalk.
  const [lowBit, highBit] = dx ? [N, S] : [W, E];
  const lo = -0.5 + (mask & lowBit ? 0 : SIDEWALK_WIDTH);
  const hi = 0.5 - (mask & highBit ? 0 : SIDEWALK_WIDTH);
  const mid = (lo + hi) / 2;

  if (dx) {
    flat(road, boxGeometry(SIDEWALK_WIDTH, SIDEWALK_HEIGHT, 1), materials.sidewalk, dx * SIDEWALK_OFFSET, 0);
    flat(road, boxGeometry(CURB_WIDTH, CURB_HEIGHT, hi - lo), materials.curb, dx * CURB_OFFSET, mid);
  } else {
    flat(road, boxGeometry(1, SIDEWALK_HEIGHT, SIDEWALK_WIDTH), materials.sidewalk, 0, dz * SIDEWALK_OFFSET);
    flat(road, boxGeometry(hi - lo, CURB_HEIGHT, CURB_WIDTH), materials.curb, mid, dz * CURB_OFFSET);
  }
}

/**
 * Square of sidewalk in a corner where both neighboring sides continue into
 * roads, so sidewalks wrap around the block corner at bends and intersections.
 */
function addCornerSidewalk(road, sx, sz) {
  const x = sx * SIDEWALK_OFFSET;
  const z = sz * SIDEWALK_OFFSET;
  flat(road, boxGeometry(SIDEWALK_WIDTH, SIDEWALK_HEIGHT, SIDEWALK_WIDTH), materials.sidewalk, x, z);
  flat(road, boxGeometry(SIDEWALK_WIDTH, CURB_HEIGHT, CURB_WIDTH), materials.curb, x, sz * CURB_OFFSET);
  flat(road, boxGeometry(CURB_WIDTH, CURB_HEIGHT, SIDEWALK_WIDTH), materials.curb, sx * CURB_OFFSET, z);
}

/**
 * Creates a road tile for the given connection mask. Sides that do not
 * continue into another road get a sidewalk, so any lot next to a road
 * (including corner lots) is lined with sidewalk.
 * Returns a THREE.Group whose origin is the tile center on the ground.
 */
export function createRoad(mask = 0) {
  const road = new THREE.Group();
  road.name = 'road';

  flat(road, boxGeometry(1, ASPHALT_HEIGHT, 1), materials.asphalt, 0, 0);

  // Center line on straight roads, bends and dead ends. Intersections stay clear.
  const degree = countBits(mask);
  for (const { bit, dx, dz } of DIRECTIONS) {
    if (!(mask & bit)) {
      addSidewalk(road, mask, dx, dz);
    } else if (degree <= 2) {
      for (const offset of DASH_OFFSETS) {
        const dash = boxGeometry(0.035, 0.003, DASH_LENGTH, ASPHALT_HEIGHT);
        flat(road, dash, materials.marking, dx * offset, dz * offset, dx ? Math.PI / 2 : 0);
      }
    }
  }

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const xBit = sx < 0 ? W : E;
      const zBit = sz < 0 ? N : S;
      if (mask & xBit && mask & zBit) addCornerSidewalk(road, sx, sz);
    }
  }

  return road;
}
