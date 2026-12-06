import { createRoad, DIRECTIONS, N, E, S, W } from '../assets/road.js';
import { createHouse } from '../assets/house.js';

// createHouse's `facing` is in quarter turns: 0 → front faces +Z, 1 → +X, 2 → -Z, 3 → -X.
const FACING_FOR_ROAD = { [S]: 0, [E]: 1, [N]: 2, [W]: 3 };

/**
 * Building rules on top of the World grid:
 * - roads go on empty tiles and connect to neighboring roads
 * - houses need a road next to them and face it
 * - bulldozing clears a tile and reconnects the roads around it
 */
export class City {
  constructor(world, { rng = Math.random } = {}) {
    this.world = world;
    this.rng = rng;
  }

  isRoad(x, z) {
    return this.world.getTile(x, z)?.type === 'road';
  }

  isEmpty(x, z) {
    return this.world.getTile(x, z)?.type === 'grass';
  }

  /** Bitmask of the neighboring tiles that are roads. */
  roadMask(x, z) {
    let mask = 0;
    for (const { bit, dx, dz } of DIRECTIONS) {
      if (this.isRoad(x + dx, z + dz)) mask |= bit;
    }
    return mask;
  }

  canPlaceRoad(x, z) {
    return this.isEmpty(x, z);
  }

  placeRoad(x, z) {
    if (!this.canPlaceRoad(x, z)) return false;
    this.world.place(x, z, createRoad(), 'road');
    this.#refreshRoadsAround(x, z);
    return true;
  }

  canPlaceHouse(x, z) {
    return this.isEmpty(x, z) && this.roadMask(x, z) !== 0;
  }

  /** Places a house facing an adjacent road (a random one if there are several). */
  placeHouse(x, z, options = {}) {
    if (!this.canPlaceHouse(x, z)) return false;
    const mask = this.roadMask(x, z);
    const facings = DIRECTIONS.filter(({ bit }) => mask & bit).map(({ bit }) => FACING_FOR_ROAD[bit]);
    const facing = facings[Math.floor(this.rng() * facings.length)];
    this.world.place(x, z, createHouse({ rng: this.rng, ...options, facing }), 'house');
    return true;
  }

  canBulldoze(x, z) {
    const tile = this.world.getTile(x, z);
    return !!tile && tile.type !== 'grass';
  }

  bulldoze(x, z) {
    if (!this.canBulldoze(x, z)) return false;
    const wasRoad = this.isRoad(x, z);
    this.world.remove(x, z);
    if (wasRoad) this.#refreshRoadsAround(x, z);
    return true;
  }

  // ---------------------------------------------------------------------------

  #refreshRoad(x, z) {
    if (this.isRoad(x, z)) this.world.place(x, z, createRoad(this.roadMask(x, z)), 'road');
  }

  #refreshRoadsAround(x, z) {
    this.#refreshRoad(x, z);
    for (const { dx, dz } of DIRECTIONS) this.#refreshRoad(x + dx, z + dz);
  }
}
