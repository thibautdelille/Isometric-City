// (Rodin) Hills and water: the ground in levels, irregular rolling hills
// over the country, a coast, lakes and rivers, made before anything is built
// (the towns go on flat dry ground between them, the railway winds round the
// hills, and the railway and roads cross the water on bridges). In the style of the
// isometric-city assets (flat-shaded, grass on top), but not copied from
// that project.
//
// A tile's level is a whole number, 0 the flat ground the towns are on, each
// level LEVEL_HEIGHT higher. planHills() picks the levels, planWater() the
// sea all round, the lakes and the rivers (on the flat, the valleys cut
// through the hills), flatten() levels the ground where something's built,
// and createTerrain() builds it all as one mesh: grass, flat on each level
// and sloping from one level down to the next, so a car could drive
// up, its colors blended from tile to tile; sand along the coast; and the
// water, its edge curving rather than following the tiles, its bed sloping
// down from the banks under a still surface. planDesert() makes one quarter
// of the island a desert: sand instead of grass, its hills red rock.
import * as THREE from 'three';
import { glareUniforms, waterMaterial } from './water.js';
import { cloudShadows } from './clouds.js';
import { route } from './route.js';

export const LEVEL_HEIGHT = 1;
const MAX_LEVEL = 4;
const SCALE = 22; // tiles across a hill, about
const SEA = 0.6; // of the noise, the part under this stays flat (more = fewer hills)
const BAND = 0.05; // of the noise, a level's worth
const WIDTH = 5; // tiles across, at least, of any level of a hill (odd)
const R = (WIDTH - 1) / 2;
const TERRACE = 2; // tiles, at least, between one level's edge and the next one up's
const RAMP = 1; // tiles a slope takes to climb a level

const COAST = 13; // tiles of sea, about, round the island
const ROUND = 4; // how square the island is: 2 a circle, more a square with rounder corners
const LAKES = 2;
const RIVERS = 2;
const RIVER_WIDTH = 4; // tiles across
const BEACH = 2; // tiles of sand along the sea
export const WATER = { sea: 1, lake: 2, river: 3 };
export const WATER_LEVEL = -0.08; // the water's surface, under the ground's 0
const BED = -0.26; // the water's bed, away from its banks
const OPEN_SEA = 3000; // tiles of sea past the map's edges, each way

const COLORS = {
  tops: [0x6fa053, 0x78aa59, 0x80b25f, 0x89b965, 0x92c06c], // by level, lighter higher
  slope: 0x6d8a45, // mixed into the grass where the ground slopes
  meadow: 0xa8c463, // mixed into a meadow's grass (nature.js)
  field: 0x86683f, // a cornfield's soil (corn.js)
  sand: 0xdccb93,
  bed: 0x8c8a62, // under a lake or river
  seabed: 0xbfae7c,
  // The desert (planDesert): its sand by level, redder rock higher up, and
  // redder still where the ground slopes, like a mesa's sides.
  desert: [0xdcb682, 0xd5a574, 0xcb9365, 0xc08158, 0xb4714c],
  desertSlope: 0xa95f3d,
};

// The desert: the quarter of the island toward its +X, -Z corner (to the
// right of the view as it first opens), its edge wandering `wander` tiles in
// and out (noise every `period` tiles) and fading from grass to sand over
// `fade` tiles.
const DESERT = { wander: 7, period: 11, fade: 3 };

/** A random function seeded by a string. */
export function seeded(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

/** Smooth value noise over the plane, in [0, 1], from a lattice of random values. */
export function valueNoise(seed, period) {
  const rng = seeded(seed);
  const N = 64;
  const lattice = Float32Array.from({ length: N * N }, rng);
  const at = (i, j) => lattice[(((j % N) + N) % N) * N + (((i % N) + N) % N)];
  const fade = (t) => t * t * (3 - 2 * t);
  return (x, z) => {
    const fx = x / period, fz = z / period;
    const i = Math.floor(fx), j = Math.floor(fz);
    const u = fade(fx - i), v = fade(fz - j);
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * u;
    const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * u;
    return a + (b - a) * v;
  };
}

/**
 * Lowers `levels` (n × n) so that a level is TERRACE tiles in, at least,
 * from the edge of the one below: the hills rise in terraces, rounded at
 * their corners (a diagonal step counts as √2).
 */
function settle(levels, n) {
  const f = Float32Array.from(levels);
  const STEP = 1 / TERRACE, DIAGONAL = Math.SQRT2 / TERRACE;
  const relax = (i, j, cost) => {
    if (f[i] > f[j] + cost) f[i] = f[j] + cost;
  };
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const i = z * n + x;
      if (x > 0) relax(i, i - 1, STEP);
      if (z > 0) {
        relax(i, i - n, STEP);
        if (x > 0) relax(i, i - n - 1, DIAGONAL);
        if (x < n - 1) relax(i, i - n + 1, DIAGONAL);
      }
    }
  }
  for (let z = n - 1; z >= 0; z--) {
    for (let x = n - 1; x >= 0; x--) {
      const i = z * n + x;
      if (x < n - 1) relax(i, i + 1, STEP);
      if (z < n - 1) {
        relax(i, i + n, STEP);
        if (x < n - 1) relax(i, i + n + 1, DIAGONAL);
        if (x > 0) relax(i, i + n - 1, DIAGONAL);
      }
    }
  }
  // Up: a tile beside one a level lower keeps its level, so ground that
  // already rises in terraces stays as it is (settling twice changes nothing).
  for (let i = 0; i < n * n; i++) levels[i] = Math.ceil(f[i] - 1e-4);
}

/** At each level, only what a square WIDTH across fits in stays up: no strips. */
function open(levels, n) {
  for (let level = 1; level <= MAX_LEVEL; level++) {
    const up = (x, z) => x >= 0 && z >= 0 && x < n && z < n && levels[z * n + x] >= level;
    const fits = new Uint8Array(n * n); // the squares' centers
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        let all = true;
        for (let dz = -R; dz <= R && all; dz++) for (let dx = -R; dx <= R && all; dx++) all = up(x + dx, z + dz);
        fits[z * n + x] = all;
      }
    }
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        if (!up(x, z)) continue;
        let kept = false;
        for (let dz = -R; dz <= R && !kept; dz++) for (let dx = -R; dx <= R && !kept; dx++) kept = x + dx >= 0 && z + dz >= 0 && x + dx < n && z + dz < n && fits[(z + dz) * n + x + dx];
        if (!kept) levels[z * n + x] = level - 1;
      }
    }
  }
}

/** Terraces (see settle), no strips (see open), and terraces again after. */
function shape(levels, n) {
  settle(levels, n);
  open(levels, n);
  settle(levels, n);
}

/**
 * The level of each tile of a `size` × `size` world (a Uint8Array, row by
 * row), the same for the same `seed`: hills where the noise rises, rising in
 * terraces at least TERRACE tiles wide, and nothing narrower than WIDTH
 * tiles at any level.
 */
export function planHills(size, { seed = 'hills' } = {}) {
  const n = size;
  const octaves = [[valueNoise(`${seed}:1`, SCALE), 0.6], [valueNoise(`${seed}:2`, SCALE / 2.3), 0.28], [valueNoise(`${seed}:3`, SCALE / 5), 0.12]];
  const levels = new Uint8Array(n * n);
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      const h = octaves.reduce((sum, [noise, weight]) => sum + noise(x, z) * weight, 0);
      levels[z * n + x] = Math.max(0, Math.min(MAX_LEVEL, Math.floor((h - SEA) / BAND) + 1));
    }
  }
  shape(levels, n);
  return levels;
}

/**
 * How much of a desert each tile of a `size` × `size` world is (a
 * Float32Array, row by row, 0 for grass to 1 for sand): a quarter of the
 * island, its edge wandering. The same every time for the same `seed`.
 */
export function planDesert(size, { seed = 'desert' } = {}) {
  const n = size, c = (n - 1) / 2;
  const edge = valueNoise(`${seed}:edge`, DESERT.period);
  const desert = new Float32Array(n * n);
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      // How far into the quarter: past the middle both ways.
      const into = Math.min(x - c, c - z) + (edge(x, z) - 0.5) * 2 * DESERT.wander;
      desert[z * n + x] = smooth(-DESERT.fade / 2, DESERT.fade / 2, into);
    }
  }
  return desert;
}

/**
 * Levels the ground at the tiles `flat` (indices, row by row) and lets the
 * hills round them come down to it in terraces: a cutting where a road or
 * the track goes through a hill.
 */
export function flatten(levels, size, flat) {
  for (const i of flat) levels[i] = 0;
  shape(levels, size);
}

/**
 * The water on a `size` × `size` grid, after planHills(levels): a
 * Uint8Array, per tile 0 for dry land or a WATER kind. The sea is all
 * round: the land is an island, a rounded square, its shore wandering in
 * and out (and the sea goes on past the map, see createOpenSea). A couple
 * of lakes lie on low ground; rivers run from them (or from the hills,
 * without) out to the nearest coast, winding (route.js, the cheapest way
 * over low ground, through a lake if one's on the way), RIVER_WIDTH tiles wide. The ground under the water, and a tile round it, is leveled
 * (`levels` is changed), so the rivers cut valleys through the hills. The
 * same every time for the same seed.
 */
export function planWater(levels, size, { seed = 'water' } = {}) {
  const n = size;
  const rng = seeded(seed);
  const water = new Uint8Array(n * n);
  const at = (x, z) => (x >= 0 && z >= 0 && x < n && z < n ? water[z * n + x] : 0);

  // The sea, all round: in from the island's edge, a square rounded at its
  // corners (ROUND), `depth` tiles, the shore wandering in and out.
  const c = (n - 1) / 2;
  const depth = (x, z) => {
    const u = Math.abs(x - c) / c, v = Math.abs(z - c) / c;
    return (1 - (u ** ROUND + v ** ROUND) ** (1 / ROUND)) * c;
  };
  const shore = valueNoise(`${seed}:shore`, 18);
  const ripple = valueNoise(`${seed}:ripple`, 6);
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      if (depth(x, z) < COAST + (shore(x, z) - 0.5) * 18 + (ripple(x, z) - 0.5) * 4) water[z * n + x] = WATER.sea;
    }
  }

  // Lakes: on low ground, away from the sea and the edges.
  const blob = valueNoise(`${seed}:lakes`, 4);
  const lakes = [];
  let tries = 0;
  for (let made = 0; made < LAKES && tries < 60; tries++) {
    const cx = 20 + Math.floor(rng() * (n - 40)), cz = 20 + Math.floor(rng() * (n - 40));
    const r = 3.5 + rng() * 3;
    if (depth(cx, cz) < COAST + 25 || levels[cz * n + cx]) continue;
    let near = false;
    for (let dz = -r - 6; dz <= r + 6 && !near; dz++) for (let dx = -r - 6; dx <= r + 6 && !near; dx++) if (at(Math.round(cx + dx), Math.round(cz + dz))) near = true;
    if (near) continue;
    for (let dz = -Math.ceil(r * 1.4); dz <= r * 1.4; dz++) {
      for (let dx = -Math.ceil(r * 1.4); dx <= r * 1.4; dx++) {
        const x = cx + dx, z = cz + dz;
        if (x < 0 || z < 0 || x >= n || z >= n) continue;
        if (Math.hypot(dx, dz) / r + (blob(x, z) - 0.5) * 0.8 < 1) water[z * n + x] = WATER.lake;
      }
    }
    lakes.push([cx, cz]);
    made++;
  }

  // Rivers: from a lake (or a spring inland, with no lake) out to the
  // sea, on the coast straight out from the island's middle that way, over
  // the lowest ground, winding (a little noise in the way), RIVER_WIDTH tiles
  // wide (across the way it runs, about the path).
  const wind = valueNoise(`${seed}:wind`, 7);
  for (let k = 0; k < RIVERS; k++) {
    let [sx, sz] = lakes[k] || [];
    if (sx === undefined) {
      for (let i = 0; i < 40; i++) {
        const x = 20 + Math.floor(rng() * (n - 40)), z = 20 + Math.floor(rng() * (n - 40));
        if (depth(x, z) >= COAST + 25 && !water[z * n + x]) {
          [sx, sz] = [x, z];
          break;
        }
      }
      if (sx === undefined) continue;
    }
    // Out from the middle, a little to one side, to the first of the sea.
    const turn = Math.atan2(sz - c, sx - c) + (rng() - 0.5) * 0.8;
    let to = null;
    for (let d = 1; d < n && !to; d++) {
      const x = Math.round(sx + Math.cos(turn) * d), z = Math.round(sz + Math.sin(turn) * d);
      if (x < 1 || z < 1 || x >= n - 1 || z >= n - 1) break;
      if (water[z * n + x] === WATER.sea) to = { x, z };
    }
    if (!to) continue;
    const ox = Math.cos(turn), oz = Math.sin(turn);
    const dir = Math.abs(ox) > Math.abs(oz) ? (ox > 0 ? 1 : 3) : oz > 0 ? 2 : 0; // heading out
    const path = route({
      size: n,
      from: { x: sx, z: sz, dir },
      to,
      turnCost: 0.6,
      enter: (x, z) => {
        const i = z * n + x;
        if (water[i] === WATER.sea) return 0.2;
        if (water[i] === WATER.lake) return 0.4;
        return 1 + levels[i] * 6 + wind(x, z) * 3;
      },
    });
    if (!path) continue;
    path.forEach(([x, z], i) => {
      const [nx, nz] = path[Math.min(i + 1, path.length - 1)];
      const [px, pz] = path[Math.max(i - 1, 0)];
      // Running along z, widened along x; along x, along z; both at a turn,
      // so its outside corner isn't notched.
      const across = [nz !== pz && [1, 0], nx !== px && [0, 1]].filter(Boolean);
      for (const [ax, az] of across) {
        for (let a = -Math.floor((RIVER_WIDTH - 1) / 2); a <= Math.ceil((RIVER_WIDTH - 1) / 2); a++) {
          const wx = x + ax * a, wz = z + az * a;
          if (wx < 0 || wz < 0 || wx >= n || wz >= n || water[wz * n + wx]) continue;
          water[wz * n + wx] = WATER.river;
        }
      }
    });
  }

  // Level the ground under the water and a tile round it.
  const flat = [];
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      let wet = false;
      for (let dz = -1; dz <= 1 && !wet; dz++) for (let dx = -1; dx <= 1 && !wet; dx++) if (at(x + dx, z + dz)) wet = true;
      if (wet) flat.push(z * n + x);
    }
  }
  flatten(levels, n, flat);
  return water;
}

/**
 * The ground's height at each tile corner, as a Float32Array of (size + 1)²
 * (corner (x, z) at z * (size + 1) + x): each corner as high as the lowest
 * tile it touches, then eased so no corner is more than 1/RAMP of a level
 * above the corners round it. So a hill slopes down to the ground beside it,
 * a level over RAMP tiles, and the flat ground stays flat (easing only lowers
 * corners).
 */
export function groundCorners(levels, size) {
  const levelAt = (x, z) => (x >= 0 && z >= 0 && x < size && z < size ? levels[z * size + x] : 0);
  // In steps of 1/RAMP of a level.
  const n = size + 1;
  const steps = new Uint8Array(n * n);
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      steps[z * n + x] = RAMP * Math.min(levelAt(x - 1, z - 1), levelAt(x, z - 1), levelAt(x - 1, z), levelAt(x, z));
    }
  }
  // No corner more than a step above any corner round it: a pass each way.
  const ease = (x, z, dx, dz) => {
    const nx = x + dx, nz = z + dz;
    if (nx < 0 || nz < 0 || nx >= n || nz >= n) return;
    const i = z * n + x;
    steps[i] = Math.min(steps[i], steps[nz * n + nx] + 1);
  };
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) for (const [dx, dz] of [[-1, -1], [0, -1], [1, -1], [-1, 0]]) ease(x, z, dx, dz);
  for (let z = n - 1; z >= 0; z--) for (let x = n - 1; x >= 0; x--) for (const [dx, dz] of [[1, 1], [0, 1], [-1, 1], [1, 0]]) ease(x, z, dx, dz);
  return Float32Array.from(steps, (step) => (step / RAMP) * LEVEL_HEIGHT);
}

// The shore: the land's share round a point, smoothed and wobbled, decides
// where the water's edge is, so it curves rather than following the tiles.
const FINE = 4; // near the shore a tile's ground is cut FINE × FINE, so its edge can curve
const SOFTEN = 1; // tiles: half the width of the square the land's share is taken over
const WOBBLE = { period: 2.5, amount: 0.2 }; // noise along the shore, so it isn't too even
const BANK = 0.15; // of the land's share past the edge: where the bank comes up to the ground
const SHELF = 0.35; // and before it: where the bed goes down to BED
const KEEP_OFF = 0.25; // tiles between the water's edge and anything built
// The hills: their ramps smoothed over ROLL either way (twice), so they
// roll rather than step, except on and KEEP round what's built that's
// `keep` (the track climbs the ramps as they were; the lanes and the roads
// between the towns are laid along the ground instead, lane.js's drapeLane
// and drape.js).
const ROLL = 0.75; // tiles
const KEEP = 1; // tiles
const smooth = (a, b, t) => {
  const u = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/** `values` (m × m) averaged over `r` either way, along each axis, twice: a smooth blur. */
function rolled(values, m, r) {
  let from = Float32Array.from(values), to = new Float32Array(m * m);
  const clamp = (v) => Math.max(0, Math.min(m - 1, v));
  for (let pass = 0; pass < 4; pass++) {
    const alongX = pass % 2 === 0;
    for (let j = 0; j < m; j++) {
      for (let i = 0; i < m; i++) {
        let sum = 0;
        for (let d = -r; d <= r; d++) sum += alongX ? from[j * m + clamp(i + d)] : from[clamp(j + d) * m + i];
        to[j * m + i] = sum / (2 * r + 1);
      }
    }
    [from, to] = [to, from];
  }
  return from;
}

/**
 * The land's share round (x, z): 1 well inland, 0 out on the water, 0.5 at
 * its edge. It's the share of dry ground in a square SOFTEN either way, so
 * the shore's corners round off and its steps become slopes, with a little
 * noise. Tiles `built` on (roads, the track, the towns) stay dry, the
 * water's edge curving round them KEEP_OFF away.
 */
function shoreField(water, size, built, seed) {
  const noise = valueNoise(`${seed}:shore`, WOBBLE.period);
  const clamp = (v) => Math.max(0, Math.min(size - 1, v));
  const dry = (x, z) => (water[clamp(z) * size + clamp(x)] ? 0 : 1);
  const overlap = (t, p) => Math.max(0, Math.min(t + 1, p + SOFTEN) - Math.max(t, p - SOFTEN));
  return (px, pz) => {
    let sum = 0;
    for (let tz = Math.floor(pz - SOFTEN); tz < pz + SOFTEN; tz++) {
      const oz = overlap(tz, pz);
      for (let tx = Math.floor(px - SOFTEN); tx < px + SOFTEN; tx++) sum += dry(tx, tz) * overlap(tx, px) * oz;
    }
    let land = sum / (4 * SOFTEN * SOFTEN);
    land += (noise(px, pz) - 0.5) * 2 * WOBBLE.amount * 4 * land * (1 - land);
    if (built) {
      // Dry on a tile that's built on, the water's edge KEEP_OFF from it.
      for (let tz = Math.floor(pz) - 1; tz <= Math.floor(pz) + 1; tz++) {
        for (let tx = Math.floor(px) - 1; tx <= Math.floor(px) + 1; tx++) {
          if (tx < 0 || tz < 0 || tx >= size || tz >= size || !built[tz * size + tx]) continue;
          const d = Math.hypot(Math.max(tx - px, 0, px - tx - 1), Math.max(tz - pz, 0, pz - tz - 1));
          land = Math.max(land, 1 - d / (2 * KEEP_OFF));
        }
      }
    }
    return land;
  };
}

/**
 * The ground of `levels` (from planHills) and `water` (from planWater) on a
 * `size` × `size` grid, as a group: one mesh for the ground, one for the
 * water's surface, and the grid's lines over the ground. Not pickable: it
 * goes beside the world's objects, not in them.
 *
 * The ground is one surface, no walls, at groundCorners(): the hills slope
 * down to the ground beside them, ramps a car could climb, smoothed so they
 * roll (ROLL), except on and round the tiles `built` on. Its colors are
 * the tiles' (grass by its level, lighter higher; meadow; a cornfield's soil
 * where `field`, n × n, says; sand along the sea; the desert's sand and red
 * rock, as much as `desert` (planDesert's) says), blended from one tile into the next so no tile shows an edge. The
 * water's edge curves (shoreField): a low bank, then the bed going down to
 * BED. Near the shore and over the hills the ground's cut finer, FINE ×
 * FINE a tile, so it can curve. The water's surface is flat at WATER_LEVEL, a little below the land,
 * and hidden wherever the ground's above it. `built` (n × n, optional) marks
 * the tiles built on, which the water never reaches into; `keep` (built,
 * unless given) the ones whose ground isn't smoothed.
 *
 * userData.bed is the ground with the water's beds as { heights, n, k }: its
 * height every 1/k of a tile (for physics.js and town.js's floorAt).
 */
export function createTerrain(levels, size, water = new Uint8Array(size * size), meadow = null, built = null, { seed = 'water', keep = built, field = null, desert = null } = {}) {
  const n = size + 1;
  const ground = groundCorners(levels, size);
  const land = shoreField(water, size, built, seed);
  const wetTile = (x, z) => x >= 0 && z >= 0 && x < size && z < size && water[z * size + x] > 0;

  // The ground every 1/FINE of a tile: groundCorners' ramps, smoothed
  // (hills), but as it was on tiles built on and just round them.
  const m = size * FINE + 1;
  const lattice = (fn) => {
    const out = new Float32Array(m * m);
    for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) out[j * m + i] = fn(i / FINE, j / FINE, i, j);
    return out;
  };
  const base = lattice((px, pz) => {
    const ix = Math.min(size - 1, Math.floor(px)), iz = Math.min(size - 1, Math.floor(pz)), fx = px - ix, fz = pz - iz;
    const at = (a, b) => ground[b * n + a];
    return (at(ix, iz) * (1 - fx) + at(ix + 1, iz) * fx) * (1 - fz) + (at(ix, iz + 1) * (1 - fx) + at(ix + 1, iz + 1) * fx) * fz;
  });
  const soft = rolled(base, m, Math.round(ROLL * FINE));
  const kept = lattice((px, pz) => {
    if (!keep) return 0;
    let share = 0;
    for (let tz = Math.floor(pz) - 1; tz <= Math.floor(pz) + 1; tz++) {
      for (let tx = Math.floor(px) - 1; tx <= Math.floor(px) + 1; tx++) {
        if (tx < 0 || tz < 0 || tx >= size || tz >= size || !keep[tz * size + tx]) continue;
        const d = Math.hypot(Math.max(tx - px, 0, px - tx - 1), Math.max(tz - pz, 0, pz - tz - 1));
        share = Math.max(share, 1 - smooth(0, KEEP, d));
      }
    }
    return share;
  });
  const shaped = lattice((px, pz, i, j) => {
    const k = j * m + i;
    return soft[k] + (base[k] - soft[k]) * kept[k];
  });

  // Which tiles are cut finer: those with the shore near them, and those
  // the hills curve over (not flat, nor one even slope).
  const fine = new Uint8Array(size * size);
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const wet = wetTile(x, z);
      for (let dz = -1; dz <= 1 && !fine[z * size + x]; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const tx = Math.max(0, Math.min(size - 1, x + dx)), tz = Math.max(0, Math.min(size - 1, z + dz));
          if (wetTile(tx, tz) !== wet) { fine[z * size + x] = 1; break; }
        }
      }
      if (fine[z * size + x]) continue;
      const i0 = x * FINE, j0 = z * FINE, at = (i, j) => shaped[j * m + i];
      const a = at(i0, j0), b = at(i0 + FINE, j0), c = at(i0, j0 + FINE), d = at(i0 + FINE, j0 + FINE);
      for (let j = 0; j <= FINE && !fine[z * size + x]; j++) {
        for (let i = 0; i <= FINE; i++) {
          const u = i / FINE, v = j / FINE;
          const flat = (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
          if (Math.abs(at(i0 + i, j0 + j) - flat) > 0.002) { fine[z * size + x] = 1; break; }
        }
      }
    }
  }

  // The height every 1/FINE of a tile, the water's beds sunk in, worked out when it's needed.
  const heights = new Float32Array(m * m).fill(NaN);
  const height = (i, j) => {
    const k = j * m + i;
    if (Number.isNaN(heights[k])) {
      const u = land(i / FINE, j / FINE) - 0.5;
      heights[k] = u >= 0
        ? WATER_LEVEL + (shaped[k] - WATER_LEVEL) * smooth(0, BANK, u)
        : WATER_LEVEL + (BED - WATER_LEVEL) * smooth(0, SHELF, -u);
    }
    return heights[k];
  };

  // Each tile's colors: `dry`, its ground's, and `wet`, its bed's (the sea's
  // bed for the sea and the land just by it).
  const dryColors = [], wetColors = [];
  const sandy = new Uint8Array(size * size);
  const nearSea = new Uint8Array(size * size);
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      if (water[z * size + x] !== WATER.sea) continue;
      for (let dz = -BEACH; dz <= BEACH; dz++) {
        for (let dx = -BEACH; dx <= BEACH; dx++) {
          const sx = x + dx, sz = z + dz;
          if (sx < 0 || sz < 0 || sx >= size || sz >= size) continue;
          nearSea[sz * size + sx] = 1;
          if (!water[sz * size + sx] && !levels[sz * size + sx] && Math.hypot(dx, dz) <= BEACH + 0.5) sandy[sz * size + sx] = 1;
        }
      }
    }
  }
  const slope = new THREE.Color(COLORS.slope);
  const meadowGrass = new THREE.Color(COLORS.meadow);
  const soil = new THREE.Color(COLORS.field);
  const rock = new THREE.Color(COLORS.desertSlope), sandHere = new THREE.Color();
  for (let z = 0; z < size; z++) {
    for (let x = 0; x < size; x++) {
      const i = z * size + x;
      const corners = [ground[z * n + x], ground[z * n + x + 1], ground[(z + 1) * n + x], ground[(z + 1) * n + x + 1]];
      const dryColor = new THREE.Color(sandy[i] ? COLORS.sand : COLORS.tops[Math.min(MAX_LEVEL, levels[i])]);
      const dry = desert?.[i] || 0; // how much of a desert it is
      const sloped = Math.max(...corners) > Math.min(...corners);
      if (!sandy[i] && meadow?.[i]) dryColor.lerp(meadowGrass, 0.4);
      if (!sandy[i] && field?.[i]) dryColor.lerp(soil, 0.8);
      if (!sandy[i] && sloped) dryColor.lerp(slope, 0.15);
      if (dry) {
        sandHere.setHex(COLORS.desert[Math.min(MAX_LEVEL, levels[i])]);
        if (sloped) sandHere.lerp(rock, 0.35);
        dryColor.lerp(sandHere, dry * (sandy[i] ? 0.5 : 1));
      }
      dryColors.push(dryColor);
      wetColors.push(new THREE.Color(water[i] === WATER.sea || (!water[i] && nearSea[i]) ? COLORS.seabed : COLORS.bed));
    }
  }
  // At each tile corner, the tiles round it blended: the dry ones' for the
  // ground, the wet ones' for the bed (or any, if there are none).
  const blend = (x, z, wet) => {
    const out = new THREE.Color(0, 0, 0);
    let count = 0, any = 0;
    const all = new THREE.Color(0, 0, 0);
    for (const [tx, tz] of [[x - 1, z - 1], [x, z - 1], [x - 1, z], [x, z]]) {
      if (tx < 0 || tz < 0 || tx >= size || tz >= size) continue;
      const i = tz * size + tx;
      const c = wet ? wetColors[i] : dryColors[i];
      all.add(c);
      any++;
      if (!wet === !water[i]) { out.add(c); count++; }
    }
    return count ? out.multiplyScalar(1 / count) : all.multiplyScalar(1 / any);
  };
  const cornerDry = [], cornerWet = [];
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) { cornerDry.push(blend(x, z, false)); cornerWet.push(blend(x, z, true)); }
  const sand = new THREE.Color(COLORS.sand);
  const dryC = new THREE.Color(), wetC = new THREE.Color(), bankC = new THREE.Color(), tmp = new THREE.Color();
  const bilinear = (list, tx, tz, fx, fz, out) => {
    out.copy(list[tz * n + tx]).multiplyScalar((1 - fx) * (1 - fz));
    out.add(tmp.copy(list[tz * n + tx + 1]).multiplyScalar(fx * (1 - fz)));
    out.add(tmp.copy(list[(tz + 1) * n + tx]).multiplyScalar((1 - fx) * fz));
    return out.add(tmp.copy(list[(tz + 1) * n + tx + 1]).multiplyScalar(fx * fz));
  };
  // A point's color: its ground's, a wet bank just above the water, its bed's under it.
  const colorAt = (tx, tz, fx, fz, h, out) => {
    bilinear(cornerDry, tx, tz, fx, fz, dryC);
    bilinear(cornerWet, tx, tz, fx, fz, wetC);
    bankC.copy(wetC).lerp(sand, 0.5);
    out.copy(dryC).lerp(bankC, 0.6 * smooth(WATER_LEVEL + 0.07, WATER_LEVEL, h));
    return out.lerp(wetC, smooth(WATER_LEVEL, WATER_LEVEL - 0.05, h));
  };

  const positions = [];
  const colors = [];
  const surface = [];
  const depths = []; // the water's depth at each of its surface's corners
  const color = new THREE.Color();
  // A quad of the ground, its corners at lattice points (i, j) every 1/FINE
  // of a tile, in tile (tx, tz); split along the diagonal whose ends are
  // nearer in height, so a slope folds along its contour.
  const point = (tx, tz, i, j) => {
    const h = height(i, j);
    colorAt(tx, tz, i / FINE - tx, j / FINE - tz, h, color);
    return { p: [i / FINE, h, j / FINE], c: [color.r, color.g, color.b] };
  };
  const quad = (tx, tz, i0, j0, step, wet) => {
    const a = point(tx, tz, i0, j0), b = point(tx, tz, i0 + step, j0);
    const c = point(tx, tz, i0 + step, j0 + step), d = point(tx, tz, i0, j0 + step);
    const tris = Math.abs(a.p[1] - c.p[1]) <= Math.abs(b.p[1] - d.p[1]) ? [a, d, c, a, c, b] : [a, d, b, b, d, c];
    for (const v of tris) {
      positions.push(...v.p);
      colors.push(...v.c);
    }
    // The water over it, where any of it is under.
    if (!wet || Math.min(a.p[1], b.p[1], c.p[1], d.p[1]) >= WATER_LEVEL) return;
    for (const v of [a, d, c, a, c, b]) {
      surface.push(v.p[0], WATER_LEVEL, v.p[2]);
      depths.push(Math.max(0, WATER_LEVEL - v.p[1]));
    }
  };
  for (let tz = 0; tz < size; tz++) {
    for (let tx = 0; tx < size; tx++) {
      const i = tz * size + tx;
      if (fine[i]) {
        for (let j = 0; j < FINE; j++) for (let k = 0; k < FINE; k++) quad(tx, tz, tx * FINE + k, tz * FINE + j, 1, true);
      } else quad(tx, tz, tx * FINE, tz * FINE, FINE, water[i] > 0);
    }
  }
  // Every height, for the floor (most are already worked out).
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) height(i, j);

  // The grid's lines along the tiles' edges, over the ground (finer where it's
  // cut finer, so they follow it), not over the water.
  const lines = [];
  const edge = (i0, j0, di, dj, steps) => {
    const step = FINE / steps;
    for (let s = 0; s < steps; s++) {
      const ia = i0 + di * s * step, ja = j0 + dj * s * step, ib = ia + di * step, jb = ja + dj * step;
      const ha = height(ia, ja), hb = height(ib, jb);
      if (Math.min(ha, hb) > WATER_LEVEL + 0.01) lines.push(ia / FINE, ha, ja / FINE, ib / FINE, hb, jb / FINE);
    }
  };
  const fineAt = (x, z) => x >= 0 && z >= 0 && x < size && z < size && fine[z * size + x];
  for (let z = 0; z <= size; z++) for (let x = 0; x < size; x++) edge(x * FINE, z * FINE, 1, 0, fineAt(x, z) || fineAt(x, z - 1) ? FINE : 1);
  for (let x = 0; x <= size; x++) for (let z = 0; z < size; z++) edge(x * FINE, z * FINE, 0, 1, fineAt(x, z) || fineAt(x - 1, z) ? FINE : 1);

  const group = new THREE.Group();
  group.name = 'terrain';
  group.userData.bed = { heights, n: size, k: FINE };
  /** The ground's height at (px, pz) (for the trees, nature.js). */
  group.userData.heightAt = (px, pz) => {
    const cx = Math.max(0, Math.min(m - 1 - 1e-6, px * FINE)), cz = Math.max(0, Math.min(m - 1 - 1e-6, pz * FINE));
    const i = Math.floor(cx), j = Math.floor(cz), fx = cx - i, fz = cz - j;
    const at = (a, b) => heights[b * m + a];
    return (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fz) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fz;
  };
  /**
   * The ground's height at (px, pz) exactly as its mesh has it: on the
   * triangle of the square it's in (for the roads laid along it, drape.js).
   */
  group.userData.surfaceAt = (px, pz) => {
    const cx = Math.max(0, Math.min(m - 1 - 1e-6, px * FINE)), cz = Math.max(0, Math.min(m - 1 - 1e-6, pz * FINE));
    const tx = Math.floor(cx / FINE), tz = Math.floor(cz / FINE);
    // The square: one of the lattice's, or the whole tile where it isn't cut finer.
    const step = fine[tz * size + tx] ? 1 : FINE;
    const i = step === 1 ? Math.floor(cx) : tx * FINE, j = step === 1 ? Math.floor(cz) : tz * FINE;
    const u = (cx - i) / step, v = (cz - j) / step;
    const a = heights[j * m + i], b = heights[j * m + i + step], c = heights[(j + step) * m + i + step], d = heights[(j + step) * m + i];
    // Split as quad() splits it.
    if (Math.abs(a - c) <= Math.abs(b - d)) return v >= u ? a + (c - d) * u + (d - a) * v : a + (b - a) * u + (c - b) * v;
    return u + v <= 1 ? a + (b - a) * u + (d - a) * v : c + (d - c) * (1 - u) + (b - c) * (1 - v);
  };
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, groundMaterial());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  if (surface.length) {
    const sea = new THREE.BufferGeometry();
    sea.setAttribute('position', new THREE.Float32BufferAttribute(surface, 3));
    sea.setAttribute('depth', new THREE.Float32BufferAttribute(depths, 1));
    sea.computeVertexNormals();
    // See-through over the shallows, with waves and foam (water.js).
    const waterMesh = new THREE.Mesh(sea, waterMaterial());
    waterMesh.name = 'water';
    waterMesh.receiveShadow = true;
    group.add(waterMesh);
  }

  group.add(createOpenSea(size));

  const grid = new THREE.BufferGeometry();
  grid.setAttribute('position', new THREE.Float32BufferAttribute(lines, 3));
  const gridLines = new THREE.LineSegments(grid, new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.12 }));
  gridLines.position.y = 0.002;
  group.add(gridLines);
  return group;
}

// The ground's texture, in tiles: broad patches of lighter and darker,
// warmer and cooler grass (`patch`, `spot`) seen from afar, and up close a
// fine grain (`grain`, `speck`) that fades out as you zoom out, before it
// would shimmer. How much each changes the ground's color: `strength`.
const MOTTLE = { patch: 7, spot: 2.3, grain: 9, speck: 23, strength: { patches: 0.22, tint: 0.08, grain: 0.16 } };
// The sun's glare on the grass, as on the water (water.js): brightest where
// the ground reflects the sun toward the view, fading away from there
// (`spread`, an exponent: lower, wider), and broken up into patches where
// the grass lies flatter (`patch`, in tiles) and, up close, glinting blades
// (`blades`, a tile). How bright, at most: `bright`.
const SHEEN = { spread: 5, bright: 0.2, patch: 5, blades: 23 };

/**
 * The ground's material: its colors (the vertices'), mottled by noise over
 * the world's X and Z, so wide grass isn't one flat color, and the sun's
 * glare on it where it reflects toward the view, as on the water.
 */
function groundMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true });
  const { patch, spot, grain, speck, strength } = MOTTLE;
  const sheen = SHEEN;
  const f = (v) => v.toFixed(4);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, glareUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGroundAt;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvGroundAt = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vGroundAt;
#define vGround vGroundAt.xz
uniform vec3 waterSun;
uniform vec3 waterEye;
uniform vec3 waterGlint;
float groundHash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float groundNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(groundHash(i), groundHash(i + vec2(1.0, 0.0)), u.x), mix(groundHash(i + vec2(0.0, 1.0)), groundHash(i + vec2(1.0, 1.0)), u.x), u.y);
}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{
  float broad = groundNoise(vGround / ${f(patch)}) * 0.6 + groundNoise(vGround / ${f(spot)} + 17.0) * 0.4;
  float fine = groundNoise(vGround * ${f(grain)}) * 0.6 + groundNoise(vGround * ${f(speck)} + 31.0) * 0.4;
  float across = max(fwidth(vGround.x), fwidth(vGround.y)); // tiles a pixel
  float near = 1.0 - smoothstep(0.012, 0.05, across);
  float tint = (groundNoise(vGround / ${f(patch * 1.7)} + 5.0) - 0.5) * ${f(strength.tint * 2)};
  diffuseColor.rgb *= 1.0 + (broad - 0.5) * ${f(strength.patches * 2)} + (fine - 0.5) * ${f(strength.grain * 2)} * near;
  diffuseColor.rgb *= vec3(1.0 + tint, 1.0, 1.0 - tint);
}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
  // The facet's own slope, so a hillside facing it catches the sun more.
  vec3 up = normalize(cross(dFdx(vGroundAt), dFdy(vGroundAt)));
  up *= sign(up.y);
  vec3 toEye = normalize(waterEye - vGroundAt);
  float mirror = max(dot(reflect(-toEye, up), waterSun), 0.0);
  float laid = smoothstep(0.3, 0.85, groundNoise(vGround / ${f(sheen.patch)} + 41.0));
  float across = max(fwidth(vGround.x), fwidth(vGround.y));
  float near = 1.0 - smoothstep(0.012, 0.05, across);
  float blades = smoothstep(0.55, 0.95, groundNoise(vGround * ${f(sheen.blades)} + 7.0));
  float catches = mix(0.25, 1.0, laid) * mix(1.0, 0.4 + 1.2 * blades, near);
  outgoingLight += waterGlint * step(0.0, waterSun.y) * pow(mirror, ${f(sheen.spread)}) * catches * ${f(sheen.bright)};
}
#include <opaque_fragment>`,
      );
    cloudShadows(shader);
  };
  return material;
}

/** Frees the terrain's geometries and materials. */
/**
 * The sea past the edges of the `size` × `size` map, OPEN_SEA tiles out
 * every way, so it goes on to the edge of the view (and the horizon, from
 * behind the car): the same water as the sea round the island (water.js),
 * as deep as it is at the map's edge, over a seabed as deep, so they meet
 * without a seam.
 */
export function createOpenSea(size) {
  const far = OPEN_SEA;
  // Four strips round the map: north and south the whole way across, west and east between them.
  const strips = [[-far, -far, size + far, 0], [-far, size, size + far, size + far], [-far, 0, 0, size], [size, 0, size + far, size]];
  const plane = (y) => {
    const positions = [];
    for (const [x0, z0, x1, z1] of strips) positions.push(x0, y, z0, x0, y, z1, x1, y, z1, x0, y, z0, x1, y, z1, x1, y, z0);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    return geometry;
  };
  const group = new THREE.Group();
  group.name = 'open-sea';
  const bed = new THREE.Mesh(plane(BED), new THREE.MeshStandardMaterial({ color: COLORS.seabed, roughness: 1 }));
  group.add(bed);
  const surface = plane(WATER_LEVEL);
  surface.setAttribute('depth', new THREE.Float32BufferAttribute(new Array(surface.attributes.position.count).fill(WATER_LEVEL - BED), 1));
  const water = new THREE.Mesh(surface, waterMaterial());
  water.name = 'water';
  water.receiveShadow = true;
  group.add(water);
  return group;
}

export function disposeTerrain(group) {
  group.traverse((o) => {
    o.geometry?.dispose();
    if (!o.material?.userData.shared) o.material?.dispose();
  });
}
