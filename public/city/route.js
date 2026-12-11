// (Rodin) A* over the tile grid, for laying the railway and roads round the
// hills: a path of tiles from a start (and the way it's heading) to a goal,
// moving between neighbors along rows and columns, the cheapest by the costs
// the caller gives, with a cost for each turn so paths keep to long straights.
import { DIRECTIONS } from './road.js';

const BACK = 8; // how many tiles back a path checks it doesn't come beside

class Heap {
  constructor() {
    this.items = [];
  }
  get size() {
    return this.items.length;
  }
  push(item) {
    const a = this.items;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.items;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l].f < a[m].f) m = l;
        if (r < a.length && a[r].f < a[m].f) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top;
  }
}

/**
 * The cheapest path on a `size` × `size` grid from `from` ({ x, z, dir }, dir
 * a DIRECTIONS index: the way it's heading on the start tile) to `to` ({ x,
 * z }), as [[x, z]] from start to goal, or null if there's none.
 * - enter(x, z, dir, px, pz): the cost of stepping onto (x, z) heading `dir`
 *   from (px, pz), or Infinity where it can't go
 * - turns(x, z, dir): the directions it may leave (x, z) in, having arrived
 *   heading `dir` (by default ahead, left and right)
 * - turnCost: added for each change of direction
 * - goal(x, z): instead of `to`, whether (x, z) is a goal (the nearest
 *   one is found, searching outward without aiming)
 * A path never comes back beside one of its own last few tiles (a U-turn),
 * which would join it to itself.
 */
export function route({ size, from, to, goal, enter, turns, turnCost = 2 }) {
  const n = size;
  const index = (x, z, d) => ((z * n + x) << 2) | d;
  const best = new Float64Array(n * n * 4).fill(Infinity);
  const back = new Int32Array(n * n * 4).fill(-1);
  const h = goal ? () => 0 : (x, z) => Math.abs(x - to.x) + Math.abs(z - to.z);
  const reached = goal ?? ((x, z) => x === to.x && z === to.z);
  const heap = new Heap();
  const start = index(from.x, from.z, from.dir);
  best[start] = 0;
  heap.push({ f: h(from.x, from.z), g: 0, s: start });
  const ways = (x, z, d) => turns?.(x, z, d) ?? [d, (d + 1) % 4, (d + 3) % 4];
  // Whether (x, z) is beside one of the tiles before state s's (its parent's parent and on).
  const doublesBack = (s, x, z) => {
    let t = back[s];
    for (let k = 0; k < BACK && t !== -1; k++, t = back[t]) {
      const c = t >> 2;
      const tx = c % n, tz = (c - tx) / n;
      if (Math.abs(tx - x) + Math.abs(tz - z) <= 1) return true;
    }
    return false;
  };
  while (heap.size) {
    const { g, s } = heap.pop();
    if (g > best[s]) continue;
    const d = s & 3;
    const cell = s >> 2;
    const x = cell % n, z = (cell - x) / n;
    if (reached(x, z)) {
      const path = [];
      for (let t = s; t !== -1; t = back[t]) {
        const c = t >> 2;
        path.push([c % n, Math.floor(c / n)]);
      }
      return path.reverse();
    }
    for (const nd of ways(x, z, d)) {
      const { dx, dz } = DIRECTIONS[nd];
      const nx = x + dx, nz = z + dz;
      if (nx < 0 || nz < 0 || nx >= n || nz >= n) continue;
      if (doublesBack(s, nx, nz)) continue;
      const step = enter(nx, nz, nd, x, z);
      if (step === Infinity) continue;
      const ng = g + step + (nd === d ? 0 : turnCost);
      const t = index(nx, nz, nd);
      if (ng >= best[t]) continue;
      best[t] = ng;
      back[t] = s;
      heap.push({ f: ng + h(nx, nz), g: ng, s: t });
    }
  }
  return null;
}
