// (Rodin) The cars driving round the roads: in the towns, and along the
// roads between them. They keep to the right-hand lane, round the bends and
// the corners, and take a turning at random at a junction (going on straight
// more often than not), turning back only at a dead end. They keep their
// distance from the car ahead (the one you drive too), stop at red lights
// (traffic.js's, which town.js lists in its junctions), give way to the
// cars coming the other way before turning left, stop at a stop sign and go
// once nothing's coming, and wait at a level crossing while its barriers are
// down. They're slower in the towns than between them.
//
// Near the car you drive, each one has a body in the physics (physics.js's
// movers), so you can hit it: then it's a wreck, knocked about like the
// parked cars, and another car sets off somewhere out of sight a few seconds
// later. Refresh clears the wrecks and fills the roads again.
//
// On the farms' dirt lanes (lane.js), tractors and pickups (tractor.js) do
// the same, slower, a Commuters of their own (LANES): a lane's one track, so
// they keep to its right and pass close; at a lane's end (a farm's gate, or
// where it meets the road) they turn back.
//
// A car's way through a tile is a line of points from where it comes in to
// where it leaves, in the tile's own coordinates (its middle at 0, 0): a
// straight line, a quarter circle round the corner it turns (the same
// corner bend.js curves the road round), or a tight half circle back.
import * as THREE from 'three';
import { createCar, pickCar } from './car.js';
import { DIRECTIONS } from './road.js';
import { lightAt } from './traffic.js';
import { createFarmVehicle } from './tractor.js';

// Where they drive: the tiles' types, from the middle to their lane's,
// how high they drive (on road.js's asphalt, or lane.js's dirt), their top
// speeds (tiles a second, in the towns and between them), a car every so
// many tiles, at most, and what to make one with.
export const ROADS = { types: ['road', 'crossing'], lane: 0.19, top: 0.012, speed: { town: 1, open: 1.8 }, every: 6, most: 40, make: (random) => createCar(pickCar(random)), name: 'commuter' };
export const LANES = {
  types: ['lane'],
  lane: 0.08,
  top: 0.01,
  speed: { town: 1.2, open: 1.2 },
  every: 14,
  most: 14,
  make: (random) => {
    const vehicle = createFarmVehicle(random);
    vehicle.userData.pace = vehicle.name === 'tractor' ? 0.45 : 1; // a tractor's slower
    return vehicle;
  },
  name: 'farmhand',
};
const ACCEL = 1.2; // tiles a second, a second
const BRAKE = { gentle: 2.5, hard: 8 };
const FOLLOW = 0.42; // from a car's middle to the middle of the one ahead, stopped
const LOOK = 1.4; // how far ahead it looks, in tiles
const STOP_SIGN = 0.8; // seconds at a stop sign
const CLEAR = 1.5; // seconds: a car this close to a junction (at its speed), coming to it, has to be let through
const RESPAWN = 4; // seconds after a wreck, a car sets off again
const AWAY = 8; // tiles from the car you drive, at the least, where it sets off
const NEAR = 3, FAR = 4; // tiles: a body near the car you drive; none past FAR

const paths = new Map(); // "in,out,lane" → a way through a tile

/** The right-hand side of going (dx, dz): cars' +X is their left. */
const right = ({ dx, dz }) => ({ x: -dz, z: dx });

/** A car's way through a tile, going in along direction `i` and out along `o` (DIRECTIONS' indices), `LANE` from the middle. */
function pathFor(i, o, LANE) {
  const key = `${i},${o},${LANE}`;
  if (paths.has(key)) return paths.get(key);
  const a = DIRECTIONS[i], b = DIRECTIONS[o];
  const ra = right(a), rb = right(b);
  const from = new THREE.Vector2(-a.dx * 0.5 + ra.x * LANE, -a.dz * 0.5 + ra.z * LANE);
  const to = new THREE.Vector2(b.dx * 0.5 + rb.x * LANE, b.dz * 0.5 + rb.z * LANE);
  const points = [from];
  if (o === i) {
    // Straight on.
  } else if (o === (i + 2) % 4) {
    // Back the way it came: half a circle round the tile's middle.
    const start = Math.atan2(ra.z, ra.x);
    for (let k = 0; k <= 12; k++) points.push(new THREE.Vector2(Math.cos(start - (Math.PI * k) / 12) * LANE, Math.sin(start - (Math.PI * k) / 12) * LANE));
  } else {
    // Round the corner between the side it comes in and the side it leaves.
    const corner = new THREE.Vector2((b.dx - a.dx) * 0.5, (b.dz - a.dz) * 0.5);
    const r = from.distanceTo(corner);
    const t0 = Math.atan2(from.y - corner.y, from.x - corner.x);
    let turn = Math.atan2(to.y - corner.y, to.x - corner.x) - t0;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn)); // a quarter, one way or the other
    for (let k = 1; k < 10; k++) points.push(new THREE.Vector2(corner.x + Math.cos(t0 + (turn * k) / 10) * r, corner.y + Math.sin(t0 + (turn * k) / 10) * r));
  }
  points.push(to);
  const at = [0];
  for (let k = 1; k < points.length; k++) at.push(at[k - 1] + points[k].distanceTo(points[k - 1]));
  const path = { points, at, length: at.at(-1) };
  paths.set(key, path);
  return path;
}

/** Where along a path `s` is: its point and its way, in the tile's coordinates. */
function along(path, s) {
  const { points, at } = path;
  let k = 1;
  while (k < at.length - 1 && at[k] < s) k++;
  const a = points[k - 1], b = points[k];
  const f = (s - at[k - 1]) / (at[k] - at[k - 1] || 1);
  const way = b.clone().sub(a).normalize();
  return { x: a.x + (b.x - a.x) * f, z: a.y + (b.y - a.y) * f, wx: way.x, wz: way.y };
}

function rng(seed) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

export class Commuters {
  /** The cars on `town`'s roads (or what `on` says: ROADS or LANES), in `scene`; near the car you drive, bodies in `physics`. */
  constructor({ town, scene, physics, on = ROADS }) {
    this.on = on;
    this.town = town;
    this.physics = physics;
    this.group = new THREE.Group();
    this.group.name = `${on.name}s`;
    scene.add(this.group);
    this.cars = [];
    this.signature = undefined;
    this.roads = []; // the road tiles a car can set off from: [x, z]
    this.target = 0; // how many cars
    this.wait = 0; // seconds till the next one sets off, after a wreck
  }

  /** Moves the cars on by `dt` seconds; `driver` is drive.js's (the car you drive). Call every frame, before the physics steps. */
  update(dt, driver) {
    if (this.town.shape !== this.signature) this.#rebuild(); // the roads were laid again
    this.cars = this.cars.filter((c) => !c.loose); // the wrecks are the physics' now
    if (this.cars.length < this.target && (this.wait -= dt) <= 0) {
      this.#spawn(Math.random, AWAY, driver.car?.position);
      this.wait = this.cars.length < this.target ? RESPAWN : 0;
    }
    const you = driver.car?.position || null;
    const wrecks = [...this.physics.wrecks].map((w) => w.object.position);
    for (const c of this.cars) this.#drive(c, dt, you, wrecks);
    // Bodies near the car you drive, so it can hit them.
    for (const c of this.cars) {
      const d = you ? Math.hypot(c.object.position.x - you.x, c.object.position.z - you.z) : Infinity;
      if (d < NEAR) {
        this.physics.carry(c);
        this.physics.follow(c, c.vx, c.vz);
      } else if (d > FAR) this.physics.drop(c);
    }
  }

  /** Fills the roads again (Refresh). */
  refill(driver) {
    while (this.cars.length < this.target && this.#spawn(Math.random, AWAY, driver?.car?.position));
  }

  // ------------------------------------------------------------------------

  #isRoad(x, z) {
    return this.on.types.includes(this.town.world.getTile(x, z)?.type);
  }

  /** Clears the cars and sets off new ones over the town's roads. */
  #rebuild() {
    this.signature = this.town.shape;
    for (const c of this.cars) {
      this.physics.drop(c);
      this.#remove(c);
    }
    this.cars = [];
    this.roads = [];
    for (const tile of this.town.world.tiles) {
      if (tile.type === this.on.types[0] && !this.town.junctions.has(`${tile.x},${tile.z}`)) this.roads.push([tile.x, tile.z]);
    }
    this.target = Math.min(this.on.most, Math.round(this.roads.length / this.on.every));
    const random = rng(String(this.signature));
    for (let tries = 0; this.cars.length < this.target && tries < this.target * 4; tries++) this.#spawn(random, 0, null);
  }

  #remove(c) {
    this.group.remove(c.object);
    c.object.traverse((o) => o.geometry?.dispose()); // car.js makes each car's; its materials are shared
  }

  /** A car on a road tile, going a way the road goes, at least `away` tiles from `you`. Returns whether it could. */
  #spawn(random, away, you) {
    if (!this.roads.length) return false;
    for (let tries = 0; tries < 20; tries++) {
      const [x, z] = this.roads[Math.floor(random() * this.roads.length)];
      if (you && Math.hypot(x + 0.5 - you.x, z + 0.5 - you.z) < away) continue;
      const arms = [0, 1, 2, 3].filter((k) => this.#isRoad(x + DIRECTIONS[k].dx, z + DIRECTIONS[k].dz));
      if (!arms.length) continue;
      const o = arms[Math.floor(random() * arms.length)];
      const back = arms.find((k) => k !== o);
      const i = back === undefined ? o : (back + 2) % 4;
      const path = pathFor(i, o, this.on.lane);
      const s = random() * path.length;
      const p = along(path, s);
      if (this.cars.some((c) => Math.hypot(c.object.position.x - (x + 0.5 + p.x), c.object.position.z - (z + 0.5 + p.z)) < 0.7)) continue;
      const object = this.on.make(random);
      object.name = this.on.name;
      this.group.add(object);
      const c = { kind: 'car', object, x, z, i, o, path, s, v: 0, vx: 0, vz: 0, halt: 0, halted: false, body: null, loose: false };
      c.next = this.#choose(x + DIRECTIONS[o].dx, z + DIRECTIONS[o].dz, o);
      this.cars.push(c);
      this.#pose(c);
      return true;
    }
    return false;
  }

  /** Which way to leave tile (x, z), coming in along `i`: straight on more often than a turn; back only at a dead end. */
  #choose(x, z, i) {
    const ways = [0, 1, 2, 3].filter((k) => k !== (i + 2) % 4 && this.#isRoad(x + DIRECTIONS[k].dx, z + DIRECTIONS[k].dz));
    if (!ways.length) return (i + 2) % 4;
    const weights = ways.map((k) => (k === i ? 3 : 1));
    let pick = Math.random() * weights.reduce((a, b) => a + b, 0);
    for (let k = 0; k < ways.length; k++) if ((pick -= weights[k]) < 0) return ways[k];
    return ways[0];
  }

  /** One car's frame: how fast it may go, then on along its way. */
  #drive(c, dt, you, wrecks) {
    const town = this.town;
    const p = c.object.position;
    const hx = c.hx ?? 0, hz = c.hz ?? 1;
    let room = Infinity; // how far it can go before it has to have stopped
    const ahead = (q, wide, sameWay = true, wx = 0, wz = 0) => {
      const dx = q.x - p.x, dz = q.z - p.z;
      const fore = dx * hx + dz * hz, side = Math.abs(dx * hz - dz * hx);
      if (fore <= 0 || fore > LOOK || side > wide) return;
      if (sameWay && wx * hx + wz * hz < 0.3) return; // coming the other way, or across: not in its lane
      room = Math.min(room, fore - FOLLOW);
    };
    for (const o of this.cars) if (o !== c) ahead(o.object.position, 0.13, true, o.hx ?? 0, o.hz ?? 1);
    if (you) ahead(you, 0.17, false);
    for (const w of wrecks) ahead(w, 0.17, false);

    // What's at the end of this tile: lights, a stop sign, a crossing.
    const left = c.path.length - c.s;
    const out = DIRECTIONS[c.o];
    const nx = c.x + out.dx, nz = c.z + out.dz;
    const junction = town.junctions.get(`${nx},${nz}`);
    const line = left - 0.04; // stop just short of it
    if (junction?.lights !== undefined) {
      const lamp = lightAt(out.dx ? 'x' : 'z', junction.lights, town.clock);
      // Amber: stop if it still can, comfortably.
      if (lamp === 'red' || (lamp === 'amber' && line > (c.v * c.v) / (2 * BRAKE.gentle))) room = Math.min(room, line);
    } else if (junction?.stop && junction.stop.dx === -out.dx && junction.stop.dz === -out.dz && !c.halted) {
      room = Math.min(room, line);
      if (c.v < 0.05 && line < 0.08) {
        c.halt += dt;
        if (c.halt > STOP_SIGN && !this.#coming(c, nx, nz, () => true)) c.halted = true;
      }
    }
    // Turning left at a junction: across the other lane, once nothing's coming the other way.
    if (junction && c.next === (c.o + 3) % 4 && line > -0.02) {
      if (this.#coming(c, nx, nz, (o) => o.hx * out.dx + o.hz * out.dz < -0.7)) room = Math.min(room, line);
    }
    const crossing = town.crossings.find((k) => k.x === nx && k.z === nz);
    if (crossing && crossing.closed > 0.02) room = Math.min(room, line);

    const limit = (town.streetNames.has(`${c.x},${c.z}`) ? this.on.speed.town : this.on.speed.open) * (c.object.userData.pace ?? 1);
    const want = Math.min(limit, Math.sqrt(2 * BRAKE.gentle * Math.max(0, room)));
    const before = c.v;
    c.v = c.v < want ? Math.min(want, c.v + ACCEL * dt) : Math.max(want, c.v - BRAKE.hard * dt);
    // Its brake lights (lights.js): on while it slows down and while it stands.
    c.object.userData.braking = c.v < before - 1e-4 || (c.v < 0.03 && want < 0.03);

    c.s += c.v * dt;
    while (c.s >= c.path.length) {
      c.s -= c.path.length;
      c.x = nx;
      c.z = nz;
      if (!this.#isRoad(c.x, c.z)) {
        // The road's gone (the town changed): it goes too, and another sets off.
        c.loose = true;
        this.physics.drop(c);
        this.#remove(c);
        return;
      }
      c.i = c.o;
      c.o = c.next;
      c.next = this.#choose(c.x + DIRECTIONS[c.o].dx, c.z + DIRECTIONS[c.o].dz, c.o);
      c.path = pathFor(c.i, c.o, this.on.lane);
      c.halt = 0;
      c.halted = false;
    }
    this.#pose(c);
  }

  /** Whether another car that `which` picks is in the junction at (jx, jz), or coming to it and close. */
  #coming(c, jx, jz, which) {
    const mx = jx + 0.5, mz = jz + 0.5;
    return this.cars.some((o) => {
      if (o === c || !which(o)) return false;
      const dx = mx - o.object.position.x, dz = mz - o.object.position.z;
      const d = Math.hypot(dx, dz);
      // In it, or on its way, moving, and there soon (one waiting at the line
      // isn't coming: two waiting to turn would wait for ever).
      return d < 0.5 || (dx * o.hx + dz * o.hz > 0 && o.v > 0.05 && d < 0.5 + o.v * CLEAR);
    });
  }

  /** Puts a car where it is along its way, on the road, tilted with the ground. */
  #pose(c) {
    const at = along(c.path, Math.min(c.s, c.path.length));
    const x = c.x + 0.5 + at.x, z = c.z + 0.5 + at.z;
    const g = (gx, gz) => this.town.roadAt(gx, gz);
    const e = 0.08;
    const up = new THREE.Vector3(g(x - e, z) - g(x + e, z), 2 * e, g(x, z - e) - g(x, z + e)).normalize();
    const way = new THREE.Vector3(at.wx, 0, at.wz);
    const nose = way.clone().addScaledVector(up, -way.dot(up)).normalize();
    const side = new THREE.Vector3().crossVectors(up, nose);
    c.object.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, up, nose));
    c.object.position.set(x, g(x, z) + this.on.top, z);
    c.hx = at.wx;
    c.hz = at.wz;
    c.vx = at.wx * c.v;
    c.vz = at.wz * c.v;
  }
}
