import { stationFootprint } from '../assets/station.js';

// Builds a whole city on an empty map, through the same City methods the
// tools use:
//   - a railway loop around the edge of the map, with a station on its
//     north side (its train runs round the loop)
//   - a grid of roads inside it, a road every BLOCK tiles
//   - a lot on every tile next to a road: tall buildings downtown, getting
//     lower toward the edge, where houses take over
// Tiles in the middle of a block have no road next to them and stay grass.

const BLOCK = 5; // tiles from one road to the next: 4×4 blocks between them
const RAIL_RING = 2; // distance of the railway loop from the map's edge
const EMPTY_LOT_CHANCE = 0.03;
const UNDER_CONSTRUCTION_CHANCE = 0.06; // houses that start as a foundation and build up live

/**
 * What goes on a lot at relative distance d from the center (0 in the middle,
 * about 1 at the middle of an edge): { type: 'building', floors } or { type: 'house' }.
 */
function zoneLot(d, rng) {
  if (d < 0.3) {
    // Downtown: towers, tallest in the middle.
    return { type: 'building', floors: Math.round(8 + ((0.3 - d) / 0.3) * 14 + rng() * 5) };
  }
  if (d < 0.6) {
    // Midtown: mid-rise, a few houses.
    return rng() < 0.85 ? { type: 'building', floors: 3 + Math.floor(rng() * 6) } : { type: 'house' };
  }
  // Suburbs: houses, with the odd small building.
  return rng() < 0.08 ? { type: 'building', floors: 2 + Math.floor(rng() * 3) } : { type: 'house' };
}

/**
 * Fills the map (meant for an empty one: tiles already taken are left alone).
 * Returns how many of each thing it placed.
 */
export function generateCity({ world, city }, { rng = Math.random } = {}) {
  const n = world.size;
  const counts = { roads: 0, rails: 0, houses: 0, buildings: 0, stations: 0 };
  const railMin = RAIL_RING;
  const railMax = n - 1 - RAIL_RING;

  // Railway loop; its corners become curves.
  for (let i = railMin; i <= railMax; i++) {
    for (const [x, z] of [[i, railMin], [i, railMax], [railMin, i], [railMax, i]]) {
      if (city.placeRail(x, z)) counts.rails++;
    }
  }

  // Road grid, one row of lots in from the railway.
  const first = railMin + 2;
  const last = first + Math.floor((railMax - 2 - first) / BLOCK) * BLOCK;
  for (let line = first; line <= last; line += BLOCK) {
    for (let i = first; i <= last; i++) {
      if (city.placeRoad(line, i)) counts.roads++;
      if (city.placeRoad(i, line)) counts.roads++;
    }
  }

  // Station on the row between the railway and the first road, platform on
  // the railway side (facing 0: street side toward +Z, the road).
  const stationX = Math.floor(n / 2) - 1;
  if (city.placeStation(stationX, railMin + 1, 0)) counts.stations++;
  const stationTiles = new Set(stationFootprint(stationX, railMin + 1, 0).map((t) => `${t.x},${t.z}`));

  // Lots.
  const center = (first + last) / 2;
  const radius = (last - first) / 2;
  for (let z = railMin + 1; z < railMax; z++) {
    for (let x = railMin + 1; x < railMax; x++) {
      if (stationTiles.has(`${x},${z}`) || !city.canPlaceHouse(x, z)) continue;
      if (rng() < EMPTY_LOT_CHANCE) continue;
      const d = Math.hypot(x - center, z - center) / radius + (rng() - 0.5) * 0.15;
      const lot = zoneLot(d, rng);
      if (lot.type === 'building') {
        if (city.placeBuilding(x, z, { floors: lot.floors })) counts.buildings++;
      } else {
        const stage = rng() < UNDER_CONSTRUCTION_CHANCE ? undefined : 'complete';
        if (city.placeHouse(x, z, { stage })) counts.houses++;
      }
    }
  }
  return counts;
}
