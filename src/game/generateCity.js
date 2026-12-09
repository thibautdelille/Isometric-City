import { stationFootprint } from '../assets/station.js';

// Builds a whole city on an empty map, through the same City methods the
// tools use. The city takes a CITY_SIZE square in the middle of the map:
//   - a railway loop around its edge, with a station on its north side (its
//     train runs round the loop)
//   - a grid of roads inside it, a road every BLOCK tiles
//   - a lot on every tile next to a road: tall buildings downtown, getting
//     lower toward the edge, where houses take over
// Tiles in the middle of a block have no road next to them and stay grass.
//
// Around it, if the map is bigger, is the countryside: a country road round
// the city with a road out to each edge of the map, a few farmhouses along
// them, and large cornfields, with grass lanes and the odd meadow between.

const CITY_SIZE = 64;
const BLOCK = 5; // tiles from one road to the next: 4×4 blocks between them
const RAIL_RING = 2; // distance of the railway loop from the city's edge
const EMPTY_LOT_CHANCE = 0.03;
const UNDER_CONSTRUCTION_CHANCE = 0.06; // houses that start as a foundation and build up live

const FIELD_SIZE = 9; // fields are laid out on a grid of this size, a grass lane round each
const MEADOW_CHANCE = 0.2; // grid squares left as grass
const FARMHOUSE_CHANCE = 0.05; // per tile along a country road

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
  const counts = { roads: 0, rails: 0, houses: 0, buildings: 0, stations: 0, fields: 0 };
  const size = Math.min(CITY_SIZE, n);
  const offset = Math.floor((n - size) / 2);
  const railMin = offset + RAIL_RING;
  const railMax = offset + size - 1 - RAIL_RING;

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

  if (offset >= 6) countryside({ world, city }, offset, size, rng, counts);
  return counts;
}

/** The countryside round a city that starts `offset` tiles in from the map's edge. */
function countryside({ world, city }, offset, size, rng, counts) {
  const n = world.size;
  const ringMin = offset - 2;
  const ringMax = offset + size + 1;
  const inCountry = (x, z) => x < ringMin || x > ringMax || z < ringMin || z > ringMax;

  // A road round the city, and one from the middle of each side out to the edge.
  const road = (x, z) => { if (city.placeRoad(x, z)) counts.roads++; };
  for (let i = ringMin; i <= ringMax; i++) {
    road(i, ringMin);
    road(i, ringMax);
    road(ringMin, i);
    road(ringMax, i);
  }
  const mid = Math.floor(n / 2);
  for (let i = 0; i < ringMin; i++) {
    road(mid, i);
    road(i, mid);
  }
  for (let i = ringMax + 1; i < n; i++) {
    road(mid, i);
    road(i, mid);
  }

  // Farmhouses along the country roads.
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      if (!inCountry(x, z) || !city.canPlaceHouse(x, z) || rng() >= FARMHOUSE_CHANCE) continue;
      if (city.placeHouse(x, z, { stage: 'complete' })) counts.houses++;
    }
  }

  // Fields: a grid of squares, each planted except for a lane on two sides
  // (so fields have grass between them) and a tile's gap along the roads.
  const meadow = new Map();
  for (let z = 0; z < n; z++) {
    for (let x = 0; x < n; x++) {
      if (!inCountry(x, z) || x % FIELD_SIZE === 0 || z % FIELD_SIZE === 0) continue;
      const square = `${Math.floor(x / FIELD_SIZE)},${Math.floor(z / FIELD_SIZE)}`;
      if (!meadow.has(square)) meadow.set(square, rng() < MEADOW_CHANCE);
      if (meadow.get(square) || city.roadMask(x, z) !== 0 || nextToLot(world, x, z)) continue;
      if (city.placeField(x, z)) counts.fields++;
    }
  }
}

/** Whether a house is next to (x, z), so its yard isn't planted right up to. */
function nextToLot(world, x, z) {
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (world.getTile(x + dx, z + dz)?.type === 'house') return true;
    }
  }
  return false;
}
