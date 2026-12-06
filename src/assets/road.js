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
const CURB_WIDTH = 0.03;
const DASH_LENGTH = 0.12;
// Dash centers along a half-line from the tile center to its edge. A period
// of 0.25 keeps the pattern continuous across tiles.
const DASH_OFFSETS = [0.125, 0.375];

const materials = {
  asphalt: new THREE.MeshStandardMaterial({ color: 0x4d5157, roughness: 1 }),
  marking: new THREE.MeshStandardMaterial({ color: 0xf2d36b, roughness: 0.8 }),
  curb: new THREE.MeshStandardMaterial({ color: 0xa3a39c, roughness: 1 }),
};

const geometries = {
  asphalt: new THREE.BoxGeometry(1, ASPHALT_HEIGHT, 1).translate(0, ASPHALT_HEIGHT / 2, 0),
  dash: new THREE.BoxGeometry(0.035, 0.003, DASH_LENGTH).translate(0, ASPHALT_HEIGHT + 0.0015, 0),
  curb: new THREE.BoxGeometry(1, 0.02, CURB_WIDTH).translate(0, 0.01, 0),
};

function countBits(mask) {
  let n = 0;
  for (const { bit } of DIRECTIONS) if (mask & bit) n++;
  return n;
}

/**
 * Creates a road tile for the given connection mask. Returns a THREE.Group
 * whose origin is the tile center on the ground.
 */
export function createRoad(mask = 0) {
  const road = new THREE.Group();
  road.name = 'road';

  const asphalt = new THREE.Mesh(geometries.asphalt, materials.asphalt);
  asphalt.receiveShadow = true;
  road.add(asphalt);

  // Center line on straight roads, bends and dead ends. Intersections stay clear.
  const degree = countBits(mask);
  for (const { bit, dx, dz } of DIRECTIONS) {
    if (mask & bit) {
      if (degree > 2) continue;
      for (const offset of DASH_OFFSETS) {
        const dash = new THREE.Mesh(geometries.dash, materials.marking);
        dash.position.set(dx * offset, 0, dz * offset);
        dash.rotation.y = dx ? Math.PI / 2 : 0;
        dash.receiveShadow = true;
        road.add(dash);
      }
    } else {
      // Curb on every side that does not continue into another road.
      const curb = new THREE.Mesh(geometries.curb, materials.curb);
      const inset = 0.5 - CURB_WIDTH / 2;
      curb.position.set(dx * inset, 0, dz * inset);
      curb.rotation.y = dx ? Math.PI / 2 : 0;
      curb.receiveShadow = true;
      road.add(curb);
    }
  }

  return road;
}
