import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DIRECTIONS, N, E, S, W } from './road.js';
import { material, mesh } from './kit.js';

// Rail tiles: ballast, sleepers and two rails, laid along the tile's middle
// so tracks on neighboring tiles meet. Like roads, a tile's look depends on
// which neighbors are also rails (a bitmask of N, E, S, W from road.js):
//   - none, one, or two opposite neighbors: a straight track
//   - two neighbors at a right angle: a quarter-circle curve
//   - three or four: a straight through, plus a half track to the other side(s)
//
// Beside a station, a straight track is shifted sideways toward the platform
// so trains stop right against it (see `shift` in createRail). It eases over
// in an S-bend on the platform's end tiles, so it still meets the next tile
// in the middle of their shared edge.

export const GAUGE = 0.14; // distance between the rails
const BALLAST_WIDTH = 0.3;
const BALLAST_HEIGHT = 0.02;
const SLEEPER = { length: 0.25, width: 0.035, height: 0.01 };
const SLEEPERS_PER_TILE = 12; // spacing that divides 1, so the pattern continues across tiles
const RAIL = { width: 0.012, height: 0.014 };
const RAIL_Y = BALLAST_HEIGHT + SLEEPER.height; // bottom of the rails

/**
 * How far the track moves toward a station platform: its edge is the tile
 * edge (0.5 from the middle), so a 0.26-wide train is left a 0.05 gap and the
 * ballast runs up to the platform wall.
 */
export const PLATFORM_SHIFT = 0.32;

/**
 * Centerline point of a shifted straight track, in tile coordinates (origin at
 * the tile center). `a` runs from -0.5 to 0.5 along the track's axis (+X, or
 * +Z when the shift is along X). shift: { normal: { dx, dz } toward the
 * platform, from, to: sideways offset at a = -0.5 and at a = 0.5 }, eased in
 * between (smoothstep) so the bend starts and ends straight.
 */
export function shiftedPoint(shift, a) {
  const alongX = shift.normal.dx === 0;
  const u = a + 0.5;
  const ease = u * u * (3 - 2 * u);
  const offset = shift.from + (shift.to - shift.from) * ease;
  return {
    x: (alongX ? a : 0) + shift.normal.dx * offset,
    z: (alongX ? 0 : a) + shift.normal.dz * offset,
  };
}

const MAT = {
  ballast: () => material(0x8b8178),
  sleeper: () => material(0x6b5440),
  rail: () => material(0x8a8d91, { roughness: 0.4, metalness: 0.6 }),
};

function boxAt(w, h, d, x, y, z) {
  return new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z);
}

/**
 * Straight track along X from x0 to x1 (tile coordinates), then turned to
 * run along Z if `alongZ`. `lift` raises the ballast slightly where two
 * straights cross, so their tops don't flicker.
 */
function straight(parts, x0, x1, alongZ, lift = 0) {
  const length = x1 - x0;
  const mid = (x0 + x1) / 2;
  const turn = (g) => (alongZ ? g.rotateY(Math.PI / 2) : g);
  parts.ballast.push(turn(boxAt(length, BALLAST_HEIGHT + lift, BALLAST_WIDTH, mid, 0, 0)));
  for (let i = 0; i < SLEEPERS_PER_TILE; i++) {
    const x = (i + 0.5) / SLEEPERS_PER_TILE - 0.5;
    if (x < x0 || x > x1) continue;
    parts.sleepers.push(turn(boxAt(SLEEPER.width, SLEEPER.height, SLEEPER.length, x, BALLAST_HEIGHT + lift, 0)));
  }
  for (const side of [-1, 1]) {
    parts.rails.push(turn(boxAt(length, RAIL.height, RAIL.width, mid, RAIL_Y + lift, (side * GAUGE) / 2)));
  }
}

/** A flat band along an arc (center cx, cz; radius r; width w), `height` thick, its bottom at y. */
function arcBand(cx, cz, r, w, theta0, theta1, height, y) {
  const steps = 16;
  const outer = [];
  const inner = [];
  for (let i = 0; i <= steps; i++) {
    const t = theta0 + ((theta1 - theta0) * i) / steps;
    outer.push(new THREE.Vector2(cx + Math.cos(t) * (r + w / 2), cz + Math.sin(t) * (r + w / 2)));
    inner.push(new THREE.Vector2(cx + Math.cos(t) * (r - w / 2), cz + Math.sin(t) * (r - w / 2)));
  }
  const shape = new THREE.Shape([...outer, ...inner.reverse()]);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 1 });
  geometry.rotateX(Math.PI / 2); // shape (x, y) → ground (x, z); extrusion goes down
  geometry.translate(0, y + height, 0);
  return geometry;
}

/**
 * A flat band following a centerline ([{ x, z }]), `offset` to its side (the
 * left of the direction of travel) and `width` wide, `height` thick, bottom at y.
 */
function band(points, offset, width, height, y) {
  const outer = [];
  const inner = [];
  points.forEach((p, i) => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const nx = -(b.z - a.z) / len;
    const nz = (b.x - a.x) / len;
    outer.push(new THREE.Vector2(p.x + nx * (offset + width / 2), p.z + nz * (offset + width / 2)));
    inner.push(new THREE.Vector2(p.x + nx * (offset - width / 2), p.z + nz * (offset - width / 2)));
  });
  const shape = new THREE.Shape([...outer, ...inner.reverse()]);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 1 });
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, y + height, 0);
  return geometry;
}

/** Straight track shifted toward a platform (see shiftedPoint). */
function shiftedStraight(parts, shift) {
  const steps = 16;
  const points = Array.from({ length: steps + 1 }, (_, i) => shiftedPoint(shift, -0.5 + i / steps));
  parts.ballast.push(band(points, 0, BALLAST_WIDTH, BALLAST_HEIGHT, 0));
  for (let i = 0; i < SLEEPERS_PER_TILE; i++) {
    const a = (i + 0.5) / SLEEPERS_PER_TILE - 0.5;
    const p = shiftedPoint(shift, a);
    const ahead = shiftedPoint(shift, a + 0.01);
    const behind = shiftedPoint(shift, a - 0.01);
    const sleeper = new THREE.BoxGeometry(SLEEPER.width, SLEEPER.height, SLEEPER.length);
    sleeper.rotateY(-Math.atan2(ahead.z - behind.z, ahead.x - behind.x)); // across the track
    sleeper.translate(p.x, BALLAST_HEIGHT + SLEEPER.height / 2, p.z);
    parts.sleepers.push(sleeper);
  }
  for (const side of [-1, 1]) {
    parts.rails.push(band(points, (side * GAUGE) / 2, RAIL.width, RAIL.height, RAIL_Y));
  }
}

/**
 * Quarter-circle track between the middles of two adjacent sides, around
 * the tile corner between them (radius 0.5).
 */
function curve(parts, a, b) {
  const cx = (a.dx + b.dx) / 2;
  const cz = (a.dz + b.dz) / 2;
  const r = 0.5;
  const theta0 = Math.atan2(a.dz / 2 - cz, a.dx / 2 - cx);
  let theta1 = Math.atan2(b.dz / 2 - cz, b.dx / 2 - cx);
  // Go the short way round (a quarter turn).
  if (theta1 - theta0 > Math.PI) theta1 -= 2 * Math.PI;
  if (theta0 - theta1 > Math.PI) theta1 += 2 * Math.PI;

  parts.ballast.push(arcBand(cx, cz, r, BALLAST_WIDTH, theta0, theta1, BALLAST_HEIGHT, 0));
  // Sleepers spaced like on straights, measured along the curve.
  const count = Math.round((Math.abs(theta1 - theta0) * r * SLEEPERS_PER_TILE));
  for (let i = 0; i < count; i++) {
    const t = theta0 + ((theta1 - theta0) * (i + 0.5)) / count;
    const sleeper = new THREE.BoxGeometry(SLEEPER.length, SLEEPER.height, SLEEPER.width);
    sleeper.rotateY(-t); // its length along the radius
    sleeper.translate(cx + Math.cos(t) * r, BALLAST_HEIGHT + SLEEPER.height / 2, cz + Math.sin(t) * r);
    parts.sleepers.push(sleeper);
  }
  for (const side of [-1, 1]) {
    parts.rails.push(arcBand(cx, cz, r + (side * GAUGE) / 2, RAIL.width, theta0, theta1, RAIL.height, RAIL_Y));
  }
}

/**
 * Creates a rail tile for the given connection mask. `shift` (see
 * shiftedPoint) moves a straight track sideways, beside a station platform.
 * Returns a THREE.Group whose origin is the tile center on the ground, with
 * `userData.shift` (null if none).
 */
export function createRail(mask = 0, shift = null) {
  const parts = { ballast: [], sleepers: [], rails: [] };
  const sides = DIRECTIONS.filter(({ bit }) => mask & bit);
  const has = (bit) => !!(mask & bit);
  const throughX = has(E) && has(W);
  const throughZ = has(N) && has(S);

  if (shift) {
    shiftedStraight(parts, shift);
  } else if (sides.length === 2 && !throughX && !throughZ) {
    curve(parts, sides[0], sides[1]);
  } else if (sides.length <= 2) {
    // Isolated, dead end or straight: along the connected axis (X by default).
    straight(parts, -0.5, 0.5, has(N) || has(S));
  } else {
    // Junction or crossing: straight through, half tracks to the other sides.
    if (throughX) straight(parts, -0.5, 0.5, false);
    if (throughZ) straight(parts, -0.5, 0.5, true, throughX ? 0.001 : 0);
    const lift = 0.0005;
    if (!throughX) {
      if (has(E)) straight(parts, 0, 0.5, false, lift);
      if (has(W)) straight(parts, -0.5, 0, false, lift);
    }
    if (!throughZ) {
      // A half track along Z, toward +Z (S) or -Z (N). rotateY(π/2) maps x → -z.
      if (has(S)) straight(parts, -0.5, 0, true, lift);
      if (has(N)) straight(parts, 0, 0.5, true, lift);
    }
  }

  const rail = new THREE.Group();
  rail.name = 'rail';
  rail.userData.shift = shift;
  rail.add(mesh(mergeGeometries(parts.ballast), MAT.ballast()));
  rail.add(mesh(mergeGeometries(parts.sleepers), MAT.sleeper()));
  rail.add(mesh(mergeGeometries(parts.rails), MAT.rail()));
  return rail;
}
