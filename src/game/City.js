import { createRoad, DIRECTIONS, N, E, S, W } from '../assets/road.js';
import { createHouse, setHouseFacing } from '../assets/house.js';

// createHouse's `facing` is in quarter turns: 0 → front faces +Z, 1 → +X, 2 → -Z, 3 → -X.
const FACING_FOR_ROAD = { [S]: 0, [E]: 1, [N]: 2, [W]: 3 };

/**
 * Building rules on top of the World grid:
 * - roads go on empty tiles and connect to neighboring roads
 * - houses need a road next to them and face it
 * - a house whose road is gone turns to face another adjacent road, either
 *   one that is still there or one built next to it later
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
    this.#reorientHousesAround(x, z);
    return true;
  }

  canPlaceHouse(x, z) {
    return this.isEmpty(x, z) && this.roadMask(x, z) !== 0;
  }

  /** Places a house facing an adjacent road (a random one if there are several). */
  placeHouse(x, z, options = {}) {
    if (!this.canPlaceHouse(x, z)) return false;
    const facing = this.#pickRoadFacing(x, z);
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
    if (wasRoad) {
      this.#refreshRoadsAround(x, z);
      this.#reorientHousesAround(x, z);
    }
    return true;
  }

  // ---------------------------------------------------------------------------

  /** A facing toward one of the adjacent roads (random if several), or null if none. */
  #pickRoadFacing(x, z) {
    const mask = this.roadMask(x, z);
    const facings = DIRECTIONS.filter(({ bit }) => mask & bit).map(({ bit }) => FACING_FOR_ROAD[bit]);
    return facings.length ? facings[Math.floor(this.rng() * facings.length)] : null;
  }

  /**
   * If the house at (x, z) has no road in front of it (its road was bulldozed),
   * turn it to face an adjacent road, if there is one. Houses that already
   * face a road are left alone.
   */
  #reorientHouse(x, z) {
    const tile = this.world.getTile(x, z);
    if (tile?.type !== 'house') return;
    const { dx, dz } = DIRECTIONS.find(({ bit }) => FACING_FOR_ROAD[bit] === tile.object.userData.facing);
    if (this.isRoad(x + dx, z + dz)) return;
    const facing = this.#pickRoadFacing(x, z);
    if (facing !== null) setHouseFacing(tile.object, facing);
  }

  #reorientHousesAround(x, z) {
    for (const { dx, dz } of DIRECTIONS) this.#reorientHouse(x + dx, z + dz);
  }

  #refreshRoad(x, z) {
    if (this.isRoad(x, z)) this.world.place(x, z, createRoad(this.roadMask(x, z)), 'road');
  }

  #refreshRoadsAround(x, z) {
    this.#refreshRoad(x, z);
    for (const { dx, dz } of DIRECTIONS) this.#refreshRoad(x + dx, z + dz);
  }
}
