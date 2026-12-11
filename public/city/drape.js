// (Rodin) Lays a tile's pieces along the ground, as a cloth over it: a
// road's asphalt, sidewalks, curbs and center line (road.js's, bend.js's)
// where the road climbs a hill, so it curves over the crest and into the
// dip with the rolling ground rather than tilting as one flat board with a
// kink at each end. road.js stays unchanged: this works on the meshes it
// made.
//
// Each piece is cut along the lines the ground's own triangles follow
// (terrain.js: a lattice every 1/FINE of a tile, each square split along a
// diagonal), so every bit of it lies over one flat triangle of the ground,
// and lifted by the ground's height there: it stays as thick as it was,
// following the ground exactly.
import * as THREE from 'three';

const STEP = 0.25; // terrain.js's lattice: 1 / FINE
const LIFT = 0.003; // tiles above the ground, so its underside doesn't flicker through it

// The lines it's cut along, as a value of the point (in tiles) that's a
// multiple of STEP on each: across x, across z, and both diagonals.
const FAMILIES = [(x, z) => x, (x, z) => z, (x, z) => x + z, (x, z) => x - z];

/**
 * Lays `object` (a tile's group of meshes, centred on (cx, cz)) along the
 * ground at `surfaceAt(x, z)` (terrain.js's): each mesh gets a geometry of
 * its own, cut and lifted, in the group's own coordinates, and the group
 * stands level at height 0. Marks it userData.draped (its geometries are
 * its own, to free with it).
 */
export function drape(object, surfaceAt, cx, cz) {
  object.position.y = 0;
  object.rotation.set(0, 0, 0);
  object.scale.set(1, 1, 1);
  for (const mesh of object.children) {
    if (!mesh.isMesh) continue;
    mesh.updateMatrix();
    const source = mesh.geometry.clone().applyMatrix4(mesh.matrix);
    const flat = source.index ? source.toNonIndexed() : source;
    const p = flat.attributes.position;
    const out = [];
    for (let i = 0; i < p.count; i += 3) {
      const tri = [0, 1, 2].map((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)]);
      for (const poly of cut([tri], cx, cz)) {
        for (let k = 1; k < poly.length - 1; k++) for (const v of [poly[0], poly[k], poly[k + 1]]) out.push(v[0], v[1] + surfaceAt(cx + v[0], cz + v[2]) + LIFT, v[2]);
      }
    }
    source.dispose();
    if (flat !== source) flat.dispose();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
    geometry.computeVertexNormals();
    mesh.geometry = geometry;
    mesh.position.set(0, 0, 0);
    mesh.rotation.set(0, 0, 0);
    mesh.scale.set(1, 1, 1);
    mesh.userData.sharedGeometry = false;
  }
  object.userData.draped = true;
}

/** `polys` (convex, points [x, y, z] about (cx, cz)) cut along every line of every family. */
function cut(polys, cx, cz) {
  for (const f of FAMILIES) {
    const next = [];
    for (const poly of polys) {
      const values = poly.map(([x, , z]) => f(cx + x, cz + z) / STEP);
      const lines = [];
      for (let k = Math.floor(Math.min(...values)) + 1; k < Math.max(...values); k++) lines.push(k);
      let rest = poly, restValues = values;
      for (const k of lines) {
        const [below, above, aboveValues] = split(rest, restValues, k);
        if (below.length >= 3) next.push(below);
        rest = above;
        restValues = aboveValues;
      }
      if (rest.length >= 3) next.push(rest);
    }
    polys = next;
  }
  return polys;
}

/** A convex polygon split where its points' `values` cross `k`: the part below, the part above and its values. */
function split(poly, values, k) {
  const below = [], above = [], aboveValues = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const va = values[i], vb = values[(i + 1) % poly.length];
    if (va <= k) below.push(a);
    if (va >= k) {
      above.push(a);
      aboveValues.push(va);
    }
    if ((va < k && vb > k) || (va > k && vb < k)) {
      const t = (k - va) / (vb - va);
      const at = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
      below.push(at);
      above.push(at);
      aboveValues.push(k);
    }
  }
  return [below, above, aboveValues];
}
