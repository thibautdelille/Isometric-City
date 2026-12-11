// (Rodin) A dirt lane, one tile of it: a strip of packed earth with two
// wheel ruts, out from the tile's middle toward each neighbor it joins (a
// bitmask of road.js's DIRECTIONS), as the farms' lanes to the roads; round
// a corner, a curve (bend.js). In the
// style of the isometric-city assets, but not copied from that project.
//
// Local coordinates: origin at the tile's center on the ground. Geometries
// are shared between tiles with the same neighbors (userData.sharedGeometry,
// so the town doesn't free them). drapeLane() lays a tile along the ground
// instead, over rolling hills: its own geometries, cut finer, each point at
// the ground's height there.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { DIRECTIONS } from './road.js';
import { arcBand, bendOf } from './bend.js';
import { material, mesh } from './kit.js';

export const LANE = { width: 0.34, height: 0.006, rut: { width: 0.035, at: 0.075, height: 0.007 }, dirt: 0xb59a6e, ruts: 0x8f7650 };

const cache = new Map(); // mask (and whether cut finer) → { dirt, ruts } geometries
const DRAPE = { cuts: 4, lift: 0.004, ruts: 0.002 }; // pieces along an arm when draped; raised off the ground by, and the ruts off the dirt by more

function geometries(mask, fine = false) {
  const key = `${mask}:${fine}`;
  if (cache.has(key)) return cache.get(key);
  const cuts = fine ? DRAPE.cuts : 1;
  const { width, height, rut } = LANE;
  const bend = bendOf(mask);
  if (bend) {
    // Turning a corner: round it, its ruts too.
    const merged = {
      dirt: arcBand(bend, 0.5 - width / 2, 0.5 + width / 2, height),
      ruts: mergeGeometries([-1, 1].map((side) => arcBand(bend, 0.5 + side * rut.at - rut.width / 2, 0.5 + side * rut.at + rut.width / 2, rut.height))),
    };
    cache.set(key, merged);
    return merged;
  }
  const dirt = [new THREE.BoxGeometry(width, height, width, cuts, 1, cuts).translate(0, height / 2, 0)];
  const ruts = [];
  const arms = DIRECTIONS.filter(({ bit }) => mask & bit);
  const junction = arms.length >= 3;
  for (const { bit, dx, dz } of arms) {
    // An arm from the middle to the edge, its ruts either side of its middle.
    const arm = new THREE.BoxGeometry(dx ? 0.5 : width, height, dz ? 0.5 : width, cuts, 1, cuts).translate(dx * 0.25, height / 2, dz * 0.25);
    dirt.push(arm);
    // At a junction, a lane that ends at the one going through turns off it: its ruts curve away to either side (below), not straight on.
    if (junction && !arms.some((o) => o.dx === -dx && o.dz === -dz)) continue;
    for (const side of [-1, 1]) {
      const along = 0.5 + rut.width / 2;
      const g = new THREE.BoxGeometry(dx ? along : rut.width, rut.height, dz ? along : rut.width, dx ? cuts : 1, 1, dz ? cuts : 1);
      g.translate(dx * (along / 2 - rut.width / 2) + (dz ? side * rut.at : 0), rut.height / 2, dz * (along / 2 - rut.width / 2) + (dx ? side * rut.at : 0));
      ruts.push(g);
    }
  }
  // At a junction, the wheels' curve from each lane into each one beside it, on dirt.
  if (junction) {
    for (const a of arms) {
      for (const b of arms) {
        if (a.bit >= b.bit || a.dx === -b.dx) continue; // each pair at a right angle once
        const curve = bendOf(a.bit | b.bit);
        dirt.push(arcBand(curve, 0.5 - width / 2, 0.5 + width / 2, height));
        for (const side of [-1, 1]) ruts.push(arcBand(curve, 0.5 + side * rut.at - rut.width / 2, 0.5 + side * rut.at + rut.width / 2, rut.height));
      }
    }
  }
  const flat = (list) => list.map((g) => (g.index ? g.toNonIndexed() : g)); // boxes and arcs, merged
  const merged = { dirt: mergeGeometries(flat(dirt)), ruts: ruts.length ? mergeGeometries(flat(ruts)) : null };
  [...dirt, ...ruts].forEach((g) => g.dispose());
  cache.set(key, merged);
  return merged;
}

/** A lane tile joining the neighbors in `mask`. */
export function createLane(mask) {
  const group = new THREE.Group();
  group.name = 'lane';
  group.userData.mask = mask;
  const { dirt, ruts } = geometries(mask);
  for (const [geometry, color] of [[dirt, LANE.dirt], [ruts, LANE.ruts]]) {
    if (!geometry) continue;
    const m = mesh(geometry, material(color));
    m.castShadow = false;
    m.userData.sharedGeometry = true;
    group.add(m);
  }
  return group;
}

/**
 * Lays `lane` (from createLane, placed on its tile, centered at (cx, cz))
 * along the ground, `heightAt(x, z)`: its own geometries, cut finer, each
 * point raised to the ground there, so it follows the hills' curves rather
 * than a tile's even ramp.
 */
export function drapeLane(lane, heightAt, cx, cz) {
  lane.position.y = 0;
  lane.rotation.set(0, 0, 0);
  lane.scale.set(1, 1, 1);
  const { dirt, ruts } = geometries(lane.userData.mask, true);
  lane.children.forEach((m, k) => {
    const geometry = (k === 0 ? dirt : ruts).clone();
    const p = geometry.attributes.position;
    const lift = DRAPE.lift + (k ? DRAPE.ruts : 0);
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + heightAt(cx + p.getX(i), cz + p.getZ(i)) + lift);
    geometry.computeVertexNormals();
    m.geometry = geometry;
    m.userData.sharedGeometry = false;
  });
}
