// Copied from the isometric-city project (src/game/Trains.js); Rodin's changes are the import paths,
// `city.runsTrain(station)`, which says which stations get a train (one per line, so trains don't
// meet), and that a train turns back at a station with no other station ahead of it before the end
// of the line, and leaves its own station toward the others.
import { DIRECTIONS } from './road.js';
import { createTrainCar, TRAIN_CAR } from './train.js';
import { prepareShadows } from './World.js';

// Trains running on rail tiles.
//
// A train's path is a list of segments, one per rail tile it crosses: from
// the middle of the side it enters by to the middle of the side it leaves
// by, straight across or around a quarter circle (the same shapes rail.js
// draws). `s` is the head's distance from the start of the first segment;
// each car sits a fixed distance behind it. Segments are added a few tiles
// ahead of the head, so the train knows in time where to brake, and dropped
// once the tail has passed them.
//
// Each station with rails along its whole platform gets a train, which
// starts there. Trains stop at every station they pass, with their middle at
// the station's middle, wait, then go on. At the end of a line they stop and
// reverse (both ends of a train are cabs).

const MAX_SPEED = 1.2; // tiles per second
const ACCELERATION = 0.45;
const BRAKING = 0.6;
const DWELL_SECONDS = 4; // at a station
const TURNAROUND_SECONDS = 1.5; // at the end of a line
const LOOKAHEAD = 4; // tiles of path kept ahead of the head
const SYNC_SECONDS = 0.5; // how often stations are checked for new trains
const SCAN = 400; // (Rodin) tiles a train looks ahead for another station, at most

const CARS = 3;
const SPACING = TRAIN_CAR.length + 0.04;
const LENGTH = SPACING * CARS;
const BOGIE_OFFSET = 0.2; // from a car's center to each bogie, along the track

const opposite = (d) => (d + 2) % 4;

/** Middle of one side of tile (x, z), in world coordinates. */
function sideMiddle(x, z, d) {
  const { dx, dz } = DIRECTIONS[d];
  return { x: x + 0.5 + dx * 0.5, z: z + 0.5 + dz * 0.5 };
}

/** Path across tile (x, z) from side `from` to side `to` (direction indices). */
function segment(x, z, from, to) {
  const a = sideMiddle(x, z, from);
  const b = sideMiddle(x, z, to);
  if (to === opposite(from)) {
    return { x, z, from, to, length: 1, at: (t) => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }) };
  }
  // Quarter circle of radius 0.5 around the tile corner between the two sides.
  const f = DIRECTIONS[from];
  const g = DIRECTIONS[to];
  const c = { x: x + 0.5 + (f.dx + g.dx) * 0.5, z: z + 0.5 + (f.dz + g.dz) * 0.5 };
  const t0 = Math.atan2(a.z - c.z, a.x - c.x);
  let t1 = Math.atan2(b.z - c.z, b.x - c.x);
  if (t1 - t0 > Math.PI) t1 -= 2 * Math.PI;
  if (t0 - t1 > Math.PI) t1 += 2 * Math.PI;
  const length = Math.PI / 4;
  return {
    x, z, from, to, length,
    at: (t) => {
      const angle = t0 + ((t1 - t0) * t) / length;
      return { x: c.x + 0.5 * Math.cos(angle), z: c.z + 0.5 * Math.sin(angle) };
    },
  };
}

/** Rounded key of a point, for matching segment ends with station middles. */
const pointKey = (p) => `${Math.round(p.x * 2)},${Math.round(p.z * 2)}`;

export class Trains {
  constructor({ world, city, scene }) {
    Object.assign(this, { world, city, scene });
    this.trains = [];
    this.stations = new Map(); // station key → { key, platform: [{x, z}], forward }
    this.stops = new Map(); // pointKey of a station's middle on its track → station key
    this.syncTimer = 0;
    this.paused = false; // freezes every train (handy from the console: game.trains.paused = true)
  }

  update(dt) {
    if (this.paused) return;
    this.syncTimer -= dt;
    if (this.syncTimer <= 0) {
      this.syncTimer = SYNC_SECONDS;
      this.#sync();
    }
    for (const train of [...this.trains]) this.#step(train, dt);
  }

  // --- Stations ------------------------------------------------------------------

  /** Finds stations with rails along their platform, and gives each one a train. */
  #sync() {
    this.stations.clear();
    this.stops.clear();
    const seen = new Set();
    for (const tile of this.world.tiles) {
      if (tile.type !== 'station' || seen.has(tile.object)) continue;
      seen.add(tile.object);
      const station = this.#describeStation(tile.area, tile.object.userData.facing);
      if (!station) continue;
      this.stations.set(station.key, station);
      const [, p1, p2] = station.platform;
      this.stops.set(pointKey({ x: (p1.x + p2.x) / 2 + 0.5, z: (p1.z + p2.z) / 2 + 0.5 }), station.key);
    }
    for (const station of this.stations.values()) {
      if (!this.trains.some((t) => t.home === station.key) && (this.city.runsTrain?.(station) ?? true)) this.#spawn(station);
    }
  }

  /**
   * The rail tiles along a station's platform (its back edge), in order along
   * the `forward` direction, or null unless all 4 are rails.
   */
  #describeStation(area, facing) {
    const front = [2, 1, 0, 3][facing]; // direction index the street side faces
    const back = DIRECTIONS[opposite(front)];
    const forward = facing % 2 === 0 ? 1 : 2; // E (+X) or S (+Z): along the strip
    const platform = area
      .map((t) => ({ x: t.x + back.dx, z: t.z + back.dz }))
      .sort((a, b) => (forward === 1 ? a.x - b.x : a.z - b.z));
    if (!platform.every((p) => this.city.isRail(p.x, p.z))) return null;
    const key = `${Math.min(...area.map((t) => t.x))},${Math.min(...area.map((t) => t.z))}`;
    return { key, platform, forward };
  }

  /** A new train standing at a station's platform, about to leave. */
  #spawn(station) {
    const { platform: [p0, p1, p2, p3], forward } = station;
    const back = opposite(forward);
    const segments = [
      segment(p0.x, p0.z, this.#exit(p0.x, p0.z, forward), forward),
      segment(p1.x, p1.z, back, forward),
      segment(p2.x, p2.z, back, forward),
      segment(p3.x, p3.z, back, this.#exit(p3.x, p3.z, back)),
    ];
    const cars = Array.from({ length: CARS }, (_, i) => {
      const car = createTrainCar({ cab: i === 0 || i === CARS - 1 });
      prepareShadows(car);
      car.traverse((child) => { if (child.isMesh) child.castShadow = child.receiveShadow = true; });
      this.scene.add(car);
      return car;
    });
    const train = {
      home: station.key,
      segments,
      s: segments[0].length + 1 + LENGTH / 2, // middle of the train at the station's middle
      speed: 0,
      wait: 2,
      reverseAfterWait: false,
      turnAt: null, // (Rodin) the station it turns back at, while it waits there
      lastStop: station.key,
      deadEnd: false,
      cars,
    };
    this.trains.push(train);
    // (Rodin) The other way along the platform, if there's no other station that way.
    this.#extend(train);
    if (!this.#stationAhead(train)) {
      this.#reverse(train);
      train.lastStop = station.key;
      this.#extend(train);
    }
    this.#place(train);
  }

  /**
   * (Rodin) Whether there's a station other than the one it last stopped at
   * ahead of the train, before the end of the line (or SCAN tiles on, as on
   * a loop). Past a junction it looks one way, picked as the train would.
   */
  #stationAhead(train) {
    let end = 0;
    for (const seg of train.segments) {
      end += seg.length;
      const station = this.stops.get(pointKey(seg.at(seg.length)));
      if (station && station !== train.lastStop && end + LENGTH / 2 > train.s + 1e-4) return true;
    }
    let last = train.segments[train.segments.length - 1];
    for (let k = 0; k < SCAN; k++) {
      last = this.#next(last);
      if (!last) return false;
      const station = this.stops.get(pointKey(last.at(last.length)));
      if (station && station !== train.lastStop) return true;
    }
    return true;
  }

  // --- Routing -----------------------------------------------------------------

  /**
   * Side a train leaves rail tile (x, z) by, having entered by side `from`:
   * around a curve, straight on where it can, otherwise onto one of the other
   * tracks (entering a junction from its branch), or straight to the end of
   * a dead end.
   */
  #exit(x, z, from) {
    const mask = this.city.roadMask(x, z, 'rail');
    const sides = [0, 1, 2, 3].filter((d) => mask & DIRECTIONS[d].bit);
    const others = sides.filter((d) => d !== from);
    const curve = sides.length === 2 && sides[1] !== opposite(sides[0]);
    if (curve && sides.includes(from)) return others[0];
    if (sides.includes(opposite(from)) || sides.length <= 1) return opposite(from);
    return others[Math.floor(Math.random() * others.length)] ?? opposite(from);
  }

  /** The segment after `last`, on the next tile, or null at the end of the line. */
  #next(last) {
    const { dx, dz } = DIRECTIONS[last.to];
    const x = last.x + dx;
    const z = last.z + dz;
    if (!this.city.isRail(x, z)) return null;
    const from = opposite(last.to);
    return segment(x, z, from, this.#exit(x, z, from));
  }

  #length(train) {
    return train.segments.reduce((sum, seg) => sum + seg.length, 0);
  }

  /** Adds segments until there are LOOKAHEAD tiles ahead of the head, or the line ends. */
  #extend(train) {
    train.deadEnd = false;
    let total = this.#length(train);
    while (total - train.s < LOOKAHEAD) {
      const next = this.#next(train.segments[train.segments.length - 1]);
      if (!next) {
        train.deadEnd = true;
        break;
      }
      train.segments.push(next);
      total += next.length;
    }
  }

  /**
   * Drops path ahead of the head that is no longer rail (bulldozed), and
   * returns false if a tile under the train itself is gone.
   */
  #checkTrack(train) {
    let start = 0;
    for (let i = 0; i < train.segments.length; i++) {
      const seg = train.segments[i];
      if (!this.city.isRail(seg.x, seg.z)) {
        if (start <= train.s) return false;
        train.segments.length = i;
        return true;
      }
      start += seg.length;
    }
    return true;
  }

  /** Point at distance d along the train's path (clamped to it). */
  #pointAt(train, d) {
    let rest = Math.max(0, d);
    for (const seg of train.segments) {
      if (rest <= seg.length) return seg.at(rest);
      rest -= seg.length;
    }
    const last = train.segments[train.segments.length - 1];
    return last.at(last.length);
  }

  /** Turns the train round: its tail becomes its head. */
  #reverse(train) {
    const total = this.#length(train);
    const tail = train.s - LENGTH;
    train.segments = train.segments.reverse().map((seg) => segment(seg.x, seg.z, seg.to, seg.from));
    train.s = total - tail;
    train.lastStop = null; // so it stops again at a station it just left
  }

  // --- Movement ------------------------------------------------------------------

  /** The nearest place ahead where the head must stop: { at, station } (station null at a dead end). */
  #nextStop(train) {
    let end = 0;
    let best = null;
    for (const seg of train.segments) {
      end += seg.length;
      const station = this.stops.get(pointKey(seg.at(seg.length)));
      if (!station || station === train.lastStop) continue;
      const at = end + LENGTH / 2; // head position with the train's middle there
      if (at > train.s + 1e-4 && (!best || at < best.at)) best = { at, station };
    }
    if (train.deadEnd) {
      const at = this.#length(train);
      if (!best || at < best.at) best = { at, station: null };
    }
    return best;
  }

  #step(train, dt) {
    if (!this.#checkTrack(train)) {
      this.#remove(train);
      return;
    }
    this.#extend(train);

    if (train.wait > 0) {
      train.wait -= dt;
      if (train.wait <= 0 && train.reverseAfterWait) {
        train.reverseAfterWait = false;
        this.#reverse(train);
        // (Rodin) Turned back at a station: it has stopped there already.
        if (train.turnAt) train.lastStop = train.turnAt;
        train.turnAt = null;
        this.#extend(train);
      }
    } else {
      const stop = this.#nextStop(train);
      const room = stop ? stop.at - train.s : Infinity;
      // Fastest speed that can still brake to a halt in the room left.
      const allowed = Math.sqrt(2 * BRAKING * Math.max(0, room));
      train.speed = Math.min(train.speed + ACCELERATION * dt, MAX_SPEED, allowed);
      train.s += Math.min(train.speed * dt, room);
      if (stop && stop.at - train.s < 0.002) {
        train.s = stop.at;
        train.speed = 0;
        if (stop.station) {
          train.wait = DWELL_SECONDS;
          train.lastStop = stop.station;
          // (Rodin) The last station on the line: back from here.
          if (!this.#stationAhead(train)) {
            train.reverseAfterWait = true;
            train.turnAt = stop.station;
          }
        } else {
          train.wait = TURNAROUND_SECONDS;
          train.reverseAfterWait = true;
        }
      }
    }

    // Forget path the tail has left behind (keeping a little).
    while (train.segments.length > 1 && train.s - LENGTH - train.segments[0].length > 0.5) {
      train.s -= train.segments[0].length;
      train.segments.shift();
    }
    this.#place(train);
  }

  /** Puts each car on the track: centered between its two bogies, facing along the track. */
  #place(train) {
    train.cars.forEach((car, i) => {
      const d = train.s - SPACING * (i + 0.5);
      const front = this.#pointAt(train, d + BOGIE_OFFSET);
      const back = this.#pointAt(train, d - BOGIE_OFFSET);
      car.position.set((front.x + back.x) / 2, 0, (front.z + back.z) / 2);
      // Cab cars face outward: the last one is turned round.
      car.rotation.y = Math.atan2(front.x - back.x, front.z - back.z) + (i === CARS - 1 ? Math.PI : 0);
    });
  }

  #remove(train) {
    for (const car of train.cars) this.scene.remove(car);
    this.trains.splice(this.trains.indexOf(train), 1);
  }
}
