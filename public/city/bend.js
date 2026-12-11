// (Rodin) Bends: a road tile whose two neighbors are at a right angle,
// drawn as a quarter-circle round the corner between them (like the
// railway's curves, rail.js) instead of road.js's square turn: the asphalt
// and its center line follow the curve, the sidewalk on the outside of it
// sweeps round (the grass shows past it), and the one on the inside is a
// rounded corner. Its sizes and colors are road.js's, so it meets the
// straight road either side; road.js itself is copied unchanged. The farms'
// lanes (lane.js) curve the same way, with arcBand.
//
// Local coordinates: origin at the tile's center on the ground. Geometries
// are shared between tiles with the same neighbors (userData.sharedGeometry).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DIRECTIONS } from './road.js';

// road.js's sizes and materials.
const ASPHALT = 0.012;
const SIDEWALK = { width: 0.09, height: 0.02 };
const CURB = { width: 0.014, height: 0.022 };
const DASH = { width: 0.035, length: 0.12, height: 0.003, period: 0.25 };
const materials = {
  asphalt: new THREE.MeshStandardMaterial({ color: 0x4d5157, roughness: 1 }),
  marking: new THREE.MeshStandardMaterial({ color: 0xf2d36b, roughness: 0.8 }),
  sidewalk: new THREE.MeshStandardMaterial({ color: 0xcfcfc8, roughness: 1 }),
  curb: new THREE.MeshStandardMaterial({ color: 0xa3a39c, roughness: 1 }),
};

/**
 * The curve a tile joining the neighbors in `mask` turns along, or null if
 * it doesn't turn (it joins other than two neighbors at a right angle):
 * the corner it goes round (cx, cz) and the angles from there to the middles
 * of the two sides, the short way round. The middle of the road is 0.5 from
 * the corner.
 */
export function bendOf(mask) {
  const sides = DIRECTIONS.filter(({ bit }) => mask & bit);
  if (sides.length !== 2) return null;
  const [a, b] = sides;
  if (a.dx === -b.dx && a.dz === -b.dz) return null; // straight on
  const cx = (a.dx + b.dx) / 2, cz = (a.dz + b.dz) / 2;
  const t0 = Math.atan2(a.dz / 2 - cz, a.dx / 2 - cx);
  let t1 = Math.atan2(b.dz / 2 - cz, b.dx / 2 - cx);
  if (t1 - t0 > Math.PI) t1 -= 2 * Math.PI;
  if (t0 - t1 > Math.PI) t1 += 2 * Math.PI;
  return { cx, cz, t0, t1 };
}

/**
 * A flat band round `bend`'s corner from radius r0 to r1 (0: a quarter
 * disc), `height` thick, its bottom at y; with no height, just its top, at y
 * (no sides to show a seam where it meets the next tile).
 */
export function arcBand({ cx, cz, t0, t1 }, r0, r1, height, y = 0) {
  const steps = 24;
  const flip = height ? 1 : -1; // a flat one is laid down the other way up, so its shape's y is -z
  const at = (r, t) => new THREE.Vector2(cx + Math.cos(t) * r, flip * (cz + Math.sin(t) * r));
  const outer = [], inner = [];
  for (let i = 0; i <= steps; i++) {
    const t = t0 + ((t1 - t0) * i) / steps;
    outer.push(at(r1, t));
    if (r0 > 0) inner.push(at(r0, t));
  }
  const shape = new THREE.Shape([...outer, ...(r0 > 0 ? inner.reverse() : [new THREE.Vector2(cx, flip * cz)])]);
  if (!height) return new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2).translate(0, y, 0);
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 1 });
  geometry.rotateX(Math.PI / 2); // shape (x, y) → ground (x, z); extrusion goes down
  geometry.translate(0, y + height, 0);
  return geometry;
}

const cache = new Map(); // mask → { asphalt, sidewalk, curb, marking } geometries

function geometries(mask) {
  if (cache.has(mask)) return cache.get(mask);
  const bend = bendOf(mask);
  const W = SIDEWALK.width, C = CURB.width;
  // The road runs between the sidewalks, from W to 1 - W round the corner; the curbs on its side of each.
  const parts = {
    asphalt: [arcBand(bend, 0, 1, 0, ASPHALT)],
    sidewalk: [arcBand(bend, 0, W, SIDEWALK.height), arcBand(bend, 1 - W, 1, SIDEWALK.height)],
    curb: [arcBand(bend, W - C, W, CURB.height), arcBand(bend, 1 - W, 1 - W + C, CURB.height)],
    marking: [],
  };
  // The center line's dashes, about as far apart as on a straight, along it.
  const length = Math.abs(bend.t1 - bend.t0) * 0.5;
  const count = Math.round(length / DASH.period);
  for (let i = 0; i < count; i++) {
    const t = bend.t0 + ((bend.t1 - bend.t0) * (i + 0.5)) / count;
    const dash = new THREE.BoxGeometry(DASH.width, DASH.height, DASH.length);
    dash.rotateY(-t); // its length along the curve
    dash.translate(bend.cx + Math.cos(t) * 0.5, ASPHALT + DASH.height / 2, bend.cz + Math.sin(t) * 0.5);
    parts.marking.push(dash);
  }
  const merged = {};
  for (const [name, list] of Object.entries(parts)) {
    merged[name] = mergeGeometries(list);
    list.forEach((g) => g.dispose());
  }
  cache.set(mask, merged);
  return merged;
}

/** A road tile that turns the corner between the two neighbors in `mask` (bendOf(mask) isn't null). */
export function createRoadBend(mask) {
  const road = new THREE.Group();
  road.name = 'road';
  for (const [name, geometry] of Object.entries(geometries(mask))) {
    const m = new THREE.Mesh(geometry, materials[name]);
    m.receiveShadow = true;
    m.userData.sharedGeometry = true;
    road.add(m);
  }
  return road;
}
