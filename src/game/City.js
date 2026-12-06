import { createRoad, DIRECTIONS, N, E, S, W } from '../assets/road.js';
import { createHouse, setHouseFacing, HOUSE_STAGES } from '../assets/house.js';
import { createStation, stationFootprint, stationPlatform } from '../assets/station.js';
import { createRail, PLATFORM_SHIFT } from '../assets/rail.js';
import { randomTownName } from './townName.js';

// createHouse's `facing` is in quarter turns: 0 → front faces +Z, 1 → +X, 2 → -Z, 3 → -X.
const FACING_FOR_ROAD = { [S]: 0, [E]: 1, [N]: 2, [W]: 3 };

// Seconds each construction stage lasts before the next one, before the
// random spread below and City.constructionSpeed are applied.
const STAGE_SECONDS = { foundation: 4, framing: 5 };
const STAGE_SPREAD = [0.75, 1.5];

const jobKey = (x, z, part) => `${x},${z}:${part}`;

/**
 * Building rules on top of the World grid:
 * - roads go on empty tiles and connect to neighboring roads; rails do the same with rails
 * - houses need a road next to them and face it
 * - a house whose road is gone turns to face another adjacent road, either
 *   one that is still there or one built next to it later
 * - new houses start as a foundation and are built up stage by stage
 * - a garage can be added to a house without one; it is built in its own stages
 * - a train station covers 4 tiles in a row and shows the town's name; straight
 *   track along its platform is shifted up against it
 * - bulldozing clears a tile (or a station's 4) and reconnects the roads around it
 */
export class City {
  constructor(world, { rng = Math.random } = {}) {
    this.world = world;
    this.rng = rng;
    this.constructionSpeed = 1; // 0 pauses construction
    this.construction = new Map(); // 'x,z:part' → { x, z, part, duration, remaining }
    this.townName = randomTownName(rng);
  }

  /** Advances construction. Call once per frame with the frame time in seconds. */
  update(dt) {
    for (const job of this.construction.values()) {
      job.remaining -= dt * this.constructionSpeed;
      if (job.remaining <= 0) this.#advanceConstruction(job);
    }
  }

  isRoad(x, z) {
    return this.world.getTile(x, z)?.type === 'road';
  }

  isEmpty(x, z) {
    return this.world.getTile(x, z)?.type === 'grass';
  }

  isRail(x, z) {
    return this.world.getTile(x, z)?.type === 'rail';
  }

  /** Bitmask of the neighboring tiles of a type ('road' by default). */
  roadMask(x, z, type = 'road') {
    let mask = 0;
    for (const { bit, dx, dz } of DIRECTIONS) {
      if (this.world.getTile(x + dx, z + dz)?.type === type) mask |= bit;
    }
    return mask;
  }

  canPlaceRail(x, z) {
    return this.isEmpty(x, z);
  }

  placeRail(x, z) {
    if (!this.canPlaceRail(x, z)) return false;
    this.world.place(x, z, createRail(), 'rail');
    this.#refreshRailsAround(x, z);
    this.#updateRailShifts();
    return true;
  }

  /**
   * Construction progress of a lot's 'house' or 'garage', from 0 (just
   * started) to 1 (complete), counting each stage before 'complete' as an
   * equal share.
   */
  constructionProgress(x, z, part = 'house') {
    const lot = this.world.getTile(x, z)?.object;
    if (!lot?.userData.plan) return 1;
    const { plan, stage, garageStage } = lot.userData;
    const partStage = part === 'garage' ? garageStage : stage;
    if (!partStage || partStage === 'complete') return 1;
    // A garage built along with the house advances with the house's job.
    const jobPart = part === 'garage' && !plan.garageWithHouse ? 'garage' : 'house';
    const job = this.construction.get(jobKey(x, z, jobPart));
    if (!job) return 1;
    const done = HOUSE_STAGES.indexOf(partStage) + (1 - job.remaining / job.duration);
    return Math.min(1, done / (HOUSE_STAGES.length - 1));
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

  /**
   * Places a house facing an adjacent road (a random one if there are several).
   * It starts as a foundation unless `options.stage` says otherwise.
   */
  placeHouse(x, z, options = {}) {
    if (!this.canPlaceHouse(x, z)) return false;
    const facing = this.#pickRoadFacing(x, z);
    const stage = options.stage ?? HOUSE_STAGES[0];
    this.#placeLot(x, z, createHouse({ rng: this.rng, ...options, stage, facing }));
    this.#scheduleNextStage(x, z, 'house', stage);
    return true;
  }

  canBuildGarage(x, z) {
    const lot = this.world.getTile(x, z)?.object;
    return this.world.getTile(x, z)?.type === 'house' && !lot.userData.plan.hasGarage;
  }

  /** Adds a garage to a house that has none. It starts as a foundation. */
  buildGarage(x, z) {
    if (!this.canBuildGarage(x, z)) return false;
    const { plan, stage, facing } = this.world.getTile(x, z).object.userData;
    const newPlan = { ...plan, hasGarage: true, garageWithHouse: false };
    this.#placeLot(x, z, createHouse({ plan: newPlan, stage, garageStage: HOUSE_STAGES[0], facing }));
    this.#scheduleNextStage(x, z, 'garage', HOUSE_STAGES[0]);
    return true;
  }

  /** A station fits if all 4 of its tiles (see stationFootprint) are empty grass. */
  canPlaceStation(x, z, facing) {
    return stationFootprint(x, z, facing).every((t) => this.isEmpty(t.x, t.z));
  }

  /** Places a train station with (x, z) as its second tile; `facing` as for createStation. */
  placeStation(x, z, facing = 0) {
    if (!this.canPlaceStation(x, z, facing)) return false;
    this.world.placeArea(stationFootprint(x, z, facing), createStation({ name: this.townName, facing }), 'station');
    this.#updateRailShifts();
    return true;
  }

  /** Renames the town, and rebuilds every station so its boards show the new name. */
  renameTown(name) {
    name = name.trim();
    if (!name) return false;
    this.townName = name;
    const stations = new Set(this.world.tiles.filter((t) => t.type === 'station').map((t) => t.object));
    for (const station of stations) {
      const area = this.world.tiles.filter((t) => t.object === station).map(({ x, z }) => ({ x, z }));
      this.world.placeArea(area, createStation({ name, facing: station.userData.facing }), 'station');
    }
    return true;
  }

  canBulldoze(x, z) {
    const tile = this.world.getTile(x, z);
    return !!tile && tile.type !== 'grass';
  }

  bulldoze(x, z) {
    if (!this.canBulldoze(x, z)) return false;
    const wasRoad = this.isRoad(x, z);
    const wasRail = this.isRail(x, z);
    const wasStation = this.world.getTile(x, z).type === 'station';
    this.world.remove(x, z);
    this.construction.delete(jobKey(x, z, 'house'));
    this.construction.delete(jobKey(x, z, 'garage'));
    if (wasRoad) {
      this.#refreshRoadsAround(x, z);
      this.#reorientHousesAround(x, z);
    }
    if (wasRail) this.#refreshRailsAround(x, z);
    if (wasRail || wasStation) this.#updateRailShifts();
    return true;
  }

  // ---------------------------------------------------------------------------

  /** Starts the timer for a lot part's current stage (none once complete). */
  #scheduleNextStage(x, z, part, stage) {
    const key = jobKey(x, z, part);
    const seconds = STAGE_SECONDS[stage];
    if (seconds === undefined) {
      this.construction.delete(key); // complete
      return;
    }
    const [lo, hi] = STAGE_SPREAD;
    const duration = seconds * (lo + this.rng() * (hi - lo));
    this.construction.set(key, { x, z, part, duration, remaining: duration });
  }

  /**
   * Rebuilds the lot with one part at its next stage, keeping its plan and
   * facing. A garage built along with the house moves with the house.
   */
  #advanceConstruction({ x, z, part }) {
    const lot = this.world.getTile(x, z)?.object;
    if (!lot?.userData.plan) {
      this.construction.delete(jobKey(x, z, part));
      return;
    }
    const { plan, stage, garageStage, facing } = lot.userData;
    const after = (s) => HOUSE_STAGES[HOUSE_STAGES.indexOf(s) + 1];
    let next;
    if (part === 'house') {
      next = after(stage);
      const nextGarage = plan.garageWithHouse ? next : garageStage;
      this.#placeLot(x, z, createHouse({ plan, stage: next, garageStage: nextGarage, facing }));
    } else {
      next = after(garageStage);
      this.#placeLot(x, z, createHouse({ plan, stage, garageStage: next, facing }));
    }
    this.#scheduleNextStage(x, z, part, next);
  }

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
    if (!this.isRoad(x + dx, z + dz)) {
      const facing = this.#pickRoadFacing(x, z);
      if (facing !== null) setHouseFacing(tile.object, facing);
    }
    this.#updateStreetCar(x, z);
  }

  /** Places a house lot and parks its street car only if there's a road to park on. */
  #placeLot(x, z, lot) {
    this.world.place(x, z, lot, 'house');
    this.#updateStreetCar(x, z);
  }

  /** Shows the car parked in front of the house at (x, z) only if a road is there. */
  #updateStreetCar(x, z) {
    const { streetCar, facing } = this.world.getTile(x, z).object.userData;
    if (!streetCar) return;
    const { dx, dz } = DIRECTIONS.find(({ bit }) => FACING_FOR_ROAD[bit] === facing);
    streetCar.visible = this.isRoad(x + dx, z + dz);
  }

  #reorientHousesAround(x, z) {
    for (const { dx, dz } of DIRECTIONS) this.#reorientHouse(x + dx, z + dz);
  }

  #refreshRoad(x, z) {
    if (this.isRoad(x, z)) this.world.place(x, z, createRoad(this.roadMask(x, z)), 'road');
  }

  /**
   * Shifts the track beside each station toward its platform (see
   * PLATFORM_SHIFT): fully along the middle two platform tiles, easing in and
   * out over the end two. Only when all 4 are straight track along the
   * platform; otherwise the track stays centered. Rebuilds rail tiles whose
   * shift changed.
   */
  #updateRailShifts() {
    const wanted = new Map(); // 'x,z' → shift
    const seen = new Set();
    for (const tile of this.world.tiles) {
      if (tile.type !== 'station' || seen.has(tile.object)) continue;
      seen.add(tile.object);
      const { tiles, forward, normal } = stationPlatform(tile.area, tile.object.userData.facing);
      const perpendicular = DIRECTIONS[(forward + 1) % 4].bit | DIRECTIONS[(forward + 3) % 4].bit;
      const straight = ({ x, z }) => this.isRail(x, z) && !(this.roadMask(x, z, 'rail') & perpendicular);
      if (!tiles.every(straight)) continue;
      // Offsets at each tile's low and high end along the platform.
      const profile = [[0, PLATFORM_SHIFT], [PLATFORM_SHIFT, PLATFORM_SHIFT], [PLATFORM_SHIFT, PLATFORM_SHIFT], [PLATFORM_SHIFT, 0]];
      tiles.forEach(({ x, z }, i) => {
        const key = `${x},${z}`;
        if (!wanted.has(key)) wanted.set(key, { normal, from: profile[i][0], to: profile[i][1] });
      });
    }
    const same = (a, b) => (!a && !b) || (a && b && a.normal.dx === b.normal.dx && a.normal.dz === b.normal.dz && a.from === b.from && a.to === b.to);
    for (const tile of this.world.tiles) {
      if (tile.type !== 'rail') continue;
      const shift = wanted.get(`${tile.x},${tile.z}`) ?? null;
      if (same(tile.object.userData.shift, shift)) continue;
      this.world.place(tile.x, tile.z, createRail(this.roadMask(tile.x, tile.z, 'rail'), shift), 'rail');
    }
  }

  #refreshRailsAround(x, z) {
    for (const { dx, dz } of [{ dx: 0, dz: 0 }, ...DIRECTIONS]) {
      if (this.isRail(x + dx, z + dz)) this.world.place(x + dx, z + dz, createRail(this.roadMask(x + dx, z + dz, 'rail')), 'rail');
    }
  }

  #refreshRoadsAround(x, z) {
    this.#refreshRoad(x, z);
    for (const { dx, dz } of DIRECTIONS) this.#refreshRoad(x + dx, z + dz);
  }
}
