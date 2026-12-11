// (Rodin) Wild horses: a few herds roaming the open country, out on the
// meadows and the desert away from the towns. They graze, wander a step or
// two and keep together. Drive the car (or fly the helicopter low) near
// one and it bolts: the herd gallops off away from you, the alarm spreading
// through it. Leave them alone and they slow, calm down and graze again,
// and any that were cut off walk back to the others until the herd is
// together again. They keep to the land (no water, towns, forests or
// cornfields), go round trees and cacti, and keep to the map, over the
// hills and across roads and lanes.
//
// Near the car you drive each horse carries a body (physics.js's mover), so
// the car can hit it: knocked over, it tumbles where it's thrown, lies
// there a moment, then gets up (out of the water or a thicket first, if
// it landed in one) and gallops off, and the herd with it.
//
// Each horse is a group facing +X: its body (merged, per coat, cloned), its
// neck and head on a pivot at the shoulder (lowered to graze, stretched out
// at a gallop) and its legs each on a pivot at the hip, swung by its gait.
// In the style of the ranch's horses (ranch.js), but bigger and in pieces.
//
// The animals in a farm's or a ranch's pen (cows, longhorns, horses) are
// herds here too, once the car you drive comes near (pens.js adopts them):
// they keep inside their pen, shying from the car, till the car breaks its
// fence; then out they go through the gap, and roam like the wild ones.
// Cows and longhorns are built as farm.js draws them, in pieces like a horse.
import * as THREE from 'three';
import { material } from './kit.js';
import * as CANNON from 'cannon-es';
import { seeded } from './terrain.js';

const HERDS = 4; // at most
const SIZE = [5, 8]; // horses in a herd
const APART = 22; // tiles between the herds' grounds, at least
const COATS = [
  { body: 0x7a4a2a, mane: 0x2a1d16 }, // bay
  { body: 0x9a5a32, mane: 0x6a3a1e }, // chestnut
  { body: 0x2a2523, mane: 0x1a1614 }, // black
  { body: 0xb8b2aa, mane: 0x6a6560 }, // grey
  { body: 0xd2a868, mane: 0xf0e6cc }, // palomino
  { body: 0x5a3a26, mane: 0x2a1d16, socks: 0xeee6d8 }, // dark bay, white socks
];
// What scares them (tiles from the car): moving, or stopped close by; how
// far the alarm carries from one horse to the next.
const SCARE = { moving: 2.6, still: 1, spread: 1.6 };
const CALM = 7; // seconds, from bolting to calm again once you're gone
// How fast they go (tiles a second): at a gallop, trotting back to the
// herd, walking about; turning (radians a second) and speeding up.
const SPEED = { gallop: 2.1, trot: 0.75, walk: 0.18, turn: 5, accel: 3 };
// A horse with fewer than half the herd within `near` of it, or farther
// than `far` from its middle, is cut off: it goes back till it's within
// `home` of the middle. `apart`: the room they keep between them.
const HERD = { near: 1.3, far: 1.8, home: 0.9, apart: 0.32 };

// Bodies within NEAR tiles of the car you drive, gone past FAR. Knocked
// over: it lies still for `lie` seconds at least, `after` seconds from the
// knock, then takes `rise` seconds to get up.
const NEAR = 3, FAR = 4.5;
const KNOCKED = { lie: 1.2, after: 2.5, rise: 0.9, clear: 1.5 }; // `clear`: seconds up before it has a body again (out from under what fell on it)
const LEGS = 0.085; // hip height
const TREES = 4; // the trees they go round: cells a tile
const HIP = { x: 0.065, z: 0.02 };

/** One coat's horse, to clone: { group, neck, legs } (the pivots by name). */
function model(coat) {
  const group = new THREE.Group();
  group.name = 'horse';
  const add = (parent, g, color) => {
    const m = new THREE.Mesh(g, material(color));
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  // The body, its rump a little higher, and the tail hanging off it.
  add(group, box(0.17, 0.072, 0.058).translate(0, LEGS + 0.036, 0), coat.body);
  add(group, box(0.05, 0.012, 0.05).translate(-0.06, LEGS + 0.07, 0), coat.body);
  add(group, box(0.014, 0.07, 0.016).rotateZ(-0.35).translate(-0.096, LEGS + 0.025, 0), coat.mane);
  // The neck and head, on a pivot low at the chest, so it reaches the grass.
  const neck = new THREE.Group();
  neck.name = 'neck';
  neck.position.set(0.075, LEGS + 0.035, 0);
  add(neck, box(0.1, 0.036, 0.03).rotateZ(0.85).translate(0.03, 0.034, 0), coat.body);
  add(neck, box(0.09, 0.012, 0.012).rotateZ(0.85).translate(0.018, 0.048, 0), coat.mane);
  add(neck, box(0.07, 0.03, 0.032).rotateZ(-0.5).translate(0.081, 0.06, 0), coat.body);
  add(neck, box(0.02, 0.022, 0.03).rotateZ(-0.5).translate(0.108, 0.043, 0), 0x2a2523); // its muzzle
  for (const z of [-0.009, 0.009]) add(neck, box(0.009, 0.02, 0.007).translate(0.065, 0.084, z), coat.body);
  group.add(neck);
  // The legs, each on a pivot at its hip.
  for (const x of [-HIP.x, HIP.x]) {
    for (const z of [-HIP.z, HIP.z]) {
      const leg = new THREE.Group();
      leg.name = 'leg';
      leg.position.set(x, LEGS, z);
      add(leg, box(0.014, LEGS - 0.012, 0.014).translate(0, -(LEGS - 0.012) / 2, 0), coat.body);
      add(leg, box(0.016, 0.012, 0.016).translate(0, -LEGS + 0.006, 0), coat.socks ? 0xd8d0c2 : 0x2a2523);
      leg.userData.front = x > 0;
      leg.userData.left = z < 0;
      group.add(leg);
    }
  }
  return group;
}

/** A cow (or a longhorn, with `horns`) of `kind`'s colors, as farm.js's cow() draws it, in pieces: { group } with its neck and legs on pivots. */
function cowModel(kind, horns) {
  const LEG = 0.05, len = 0.15, tall = 0.07, wide = 0.065;
  const group = new THREE.Group();
  group.name = 'cow';
  const add = (parent, g, color) => {
    const m = new THREE.Mesh(g, material(color));
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  add(group, box(len, tall, wide).translate(0, LEG + tall / 2, 0), kind.body);
  if (kind.patch) {
    add(group, box(0.05, tall + 0.004, wide + 0.004).translate(-0.03, LEG + tall / 2, 0), kind.patch);
    add(group, box(0.03, tall * 0.6, wide + 0.006).translate(0.045, LEG + tall * 0.4 + tall * 0.3, 0), kind.patch);
  }
  add(group, box(0.06, 0.006, 0.006).translate(-len / 2 - 0.02, LEG + tall - 0.017, 0), kind.body); // the tail
  // The head, on a pivot at the top of the chest.
  const neck = new THREE.Group();
  neck.name = 'neck';
  neck.position.set(len / 2 - 0.01, LEG + tall * 0.7, 0);
  const hy = -0.012; // the head's middle, from the pivot
  add(neck, box(0.05, 0.045, 0.042).translate(0.03, hy, 0), kind.head);
  add(neck, box(0.02, 0.028, 0.036).translate(0.06, hy + 0.003, 0), 0xd9a0a0); // its muzzle
  add(neck, box(0.012, 0.012, 0.07).translate(0.015, hy + 0.028, 0), 0xe8e0cc); // its horns
  if (horns) {
    add(neck, box(0.012, 0.012, 0.19).translate(0.01, hy + 0.034, 0), 0xeee6d2);
    for (const s of [-1, 1]) add(neck, box(0.01, 0.03, 0.01).translate(0.01, hy + 0.049, s * 0.095), 0xeee6d2);
  }
  group.add(neck);
  for (const x of [-0.055, 0.055]) {
    for (const z of [-0.022, 0.022]) {
      const leg = new THREE.Group();
      leg.name = 'leg';
      leg.position.set(x, LEG, z);
      add(leg, box(0.016, LEG - 0.01, 0.016).translate(0, -(LEG - 0.01) / 2, 0), kind.body);
      add(leg, box(0.018, 0.01, 0.018).translate(0, -LEG + 0.005, 0), 0x3a302a);
      leg.userData.front = x > 0;
      leg.userData.left = z < 0;
      group.add(leg);
    }
  }
  return group;
}

// What each kind of animal is like: its head down grazing and out at a
// gallop (radians), how fast it goes (of a horse's), its weight
// (physics.js's MASS), and its size (a pen's horses are the ranch's, a
// little smaller than the wild ones).
const SPECIES = {
  horse: { graze: -1.75, gallop: -0.5, pace: 1, kind: 'horse', scale: 1 },
  'ranch-horse': { graze: -1.75, gallop: -0.5, pace: 1, kind: 'horse', scale: 0.88 },
  cow: { graze: -1.1, gallop: -0.15, pace: 0.65, kind: 'cow', scale: 1 },
  longhorn: { graze: -1.1, gallop: -0.15, pace: 0.7, kind: 'cow', scale: 1 },
};

const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

export class Horses {
  /** In `scene`, over `town`'s country (town.js); `physics` (physics.js's) for the car to hit them. */
  constructor({ town, scene, physics }) {
    this.town = town;
    this.physics = physics;
    this.group = new THREE.Group();
    this.group.name = 'horses';
    scene.add(this.group);
    this.models = COATS.map(model);
    this.penModels = new Map(); // "species:colors" → a pen animal's model, to clone
    this.herds = []; // { horses: [...] }
    this.signature = undefined;
    this.open = null; // the tiles they can go on (#rebuild)
    this.trees = null; // the cells (TREES a tile) with a tree, cactus or Joshua tree in
  }

  /** Every horse, in every herd. */
  get all() {
    return this.herds.flatMap((h) => h.horses);
  }

  /**
   * Moves them on `dt` seconds; `threats` are what scares them, each
   * { x, z, speed } in tiles (the car you drive, the helicopter flying low);
   * `car` the car you drive (its position), or null. Call after the physics
   * has stepped.
   */
  update(dt, threats = [], car = null) {
    if (this.town.shape !== this.signature) this.#rebuild();
    for (const herd of this.herds) {
      for (const h of herd.horses) if (h.loose || h.rise) this.#knocked(h, dt, car);
      this.#herd(herd, dt, threats);
    }
    // Bodies near the car you drive, so it can hit them.
    for (const h of this.all) {
      if (h.loose || h.rise) continue;
      if (h.clear > 0) {
        h.clear -= dt;
        continue;
      }
      const d = car ? Math.hypot(h.x - car.x, h.z - car.z) : Infinity;
      if (d < NEAR) {
        this.physics.carry(h);
        this.physics.follow(h, h.hx * h.speed, h.hz * h.speed);
      } else if (d > FAR) this.physics.drop(h);
    }
  }

  /**
   * A pen's animals (pens.js), as a herd: each { x, z, hx, hz, species,
   * kind, graze } in the world. `pen` is { contains(x, z), breach }: they
   * keep inside it till its `breach` ({ in, out }, either side of the gap
   * in its fence) is set, then go out through it. Returns the herd, for
   * disown().
   */
  adopt(pen, animals) {
    const horses = animals.map((a, k) => {
      const spec = a.species === 'horse' ? SPECIES['ranch-horse'] : SPECIES[a.species] || SPECIES.cow;
      const key = `${a.species}:${JSON.stringify(a.kind)}`;
      if (!this.penModels.has(key)) this.penModels.set(key, a.species === 'horse' ? model(a.kind) : cowModel(a.kind, a.species === 'longhorn'));
      const object = this.penModels.get(key).clone();
      object.scale.setScalar(spec.scale);
      const h = {
        object,
        neck: object.getObjectByName('neck'),
        legs: object.children.filter((o) => o.name === 'leg'),
        x: a.x, z: a.z, home: { x: a.x, z: a.z },
        hx: a.hx, hz: a.hz, speed: 0,
        fear: 0, back: false, graze: !!a.graze, idle: 1 + Math.random() * 5, stroll: null, phase: Math.random() * Math.PI * 2,
        kind: spec.kind, spec, getsUp: true, down: 0, still: 0, rise: null, clear: 0, escape: null,
        penned: true, // inside its pen: out once it's through the gap
        through: false, // at the gap, on its way out
        k,
      };
      this.group.add(object);
      this.#pose(h, 0);
      h.neck.rotation.z = h.graze ? spec.graze : 0;
      return h;
    });
    const herd = { horses, pen };
    this.herds.push(herd);
    return herd;
  }

  /** Takes a herd adopt() made away again (its pen is put back). */
  disown(herd) {
    const i = this.herds.indexOf(herd);
    if (i < 0) return;
    this.herds.splice(i, 1);
    for (const h of herd.horses) {
      this.physics.release(h);
      this.group.remove(h.object);
    }
  }

  /** Off to their grounds again, standing and calm (when the town's put back). */
  home() {
    for (const herd of this.herds.filter((h) => h.pen)) this.disown(herd);
    for (const h of this.all) {
      this.physics.release(h);
      Object.assign(h, { x: h.home.x, z: h.home.z, speed: 0, fear: 0, back: false, stroll: null, rise: null, down: 0, still: 0, clear: 0, escape: null });
      this.#pose(h, 0);
    }
  }

  // ------------------------------------------------------------------------

  /** The herds on fresh grounds, after the town was laid out again. */
  #rebuild() {
    this.signature = this.town.shape;
    for (const h of this.all) {
      this.physics.release(h);
      this.group.remove(h.object);
    }
    this.herds = [];
    const world = this.town.world;
    const n = world.size;
    if (!this.town.terrain) return;
    // Where they can go: open land, out of the towns and the woods.
    this.open = new Uint8Array(n * n);
    for (const tile of world.tiles) {
      const { x, z, type } = tile;
      if (tile.water || this.town.inTown(x, z) || tile.nature === 'forest') continue;
      if (type === 'grass' ? !tile.object : type === 'road' || type === 'lane') this.open[z * n + x] = 1;
    }
    // And round each tree, cactus and Joshua tree (the cell it stands in).
    const m = n * TREES;
    this.trees = new Uint8Array(m * m);
    for (const t of this.town.nature?.userData.trees || []) {
      const cx = Math.floor(t.x * TREES), cz = Math.floor(t.z * TREES);
      if (cx >= 0 && cz >= 0 && cx < m && cz < m) this.trees[cz * m + cx] = 1;
    }
    // Their grounds: wide open, best out on the meadows or the desert, well apart.
    const random = seeded(`horses:${this.signature}`);
    const roomy = (x, z) => {
      for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) if (!this.#openAt(x + dx + 0.5, z + dz + 0.5)) return false;
      for (let dz = -6; dz <= 6; dz += 3) for (let dx = -6; dx <= 6; dx += 3) if (this.town.inTown(x + dx, z + dz)) return false;
      return true;
    };
    const grounds = [];
    const wild = world.tiles.filter((t) => (t.nature === 'meadow' || t.nature === 'desert') && this.open[t.z * n + t.x]);
    const any = world.tiles.filter((t) => this.open[t.z * n + t.x]);
    for (let tries = 0; grounds.length < HERDS && tries < 400; tries++) {
      const pool = tries < 250 && wild.length ? wild : any;
      if (!pool.length) break;
      const t = pool[Math.floor(random() * pool.length)];
      if (!roomy(t.x, t.z) || grounds.some((g) => Math.hypot(g.x - t.x, g.z - t.z) < APART)) continue;
      grounds.push({ x: t.x + 0.5, z: t.z + 0.5 });
    }
    for (const ground of grounds) {
      const count = SIZE[0] + Math.floor(random() * (SIZE[1] - SIZE[0] + 1));
      const horses = [];
      for (let k = 0, tries = 0; horses.length < count && tries < 80; tries++) {
        const a = random() * Math.PI * 2, r = 0.3 + random() * 1;
        const x = ground.x + Math.cos(a) * r, z = ground.z + Math.sin(a) * r;
        if (!this.#openAt(x, z) || horses.some((h) => Math.hypot(h.x - x, h.z - z) < HERD.apart * 1.4)) continue;
        const object = this.models[Math.floor(random() * this.models.length)].clone();
        const yaw = random() * Math.PI * 2;
        const h = {
          object,
          neck: object.getObjectByName('neck'),
          legs: object.children.filter((o) => o.name === 'leg'),
          x, z, home: { x, z },
          hx: Math.cos(yaw), hz: Math.sin(yaw), speed: 0, // which way it faces, how fast it goes
          fear: 0, // 1 bolting … 0 calm
          back: false, // cut off from the herd, on its way back
          graze: random() < 0.6, // calm: head down, or up looking about
          idle: 1 + random() * 5, // seconds till it next changes its mind
          stroll: null, // calm: a step or two that way { x, z }
          phase: random() * Math.PI * 2, // its gait's
          kind: 'horse', // physics.js's mass for it
          getsUp: true, // knocked over, not a wreck (physics.js)
          down: 0, // seconds since it was knocked over,
          still: 0, // and lying still
          rise: null, // getting up: { t, from, to } (quaternions)
          clear: 0, // seconds till it has a body again, just up
          escape: null, // up somewhere it can't stand (the water, a thicket): the nearest open spot, { x, z }
          k: k++,
        };
        this.group.add(object);
        horses.push(h);
        this.#pose(h, 0);
      }
      if (horses.length) this.herds.push({ horses });
    }
  }

  /** Whether a horse can stand at (x, z): open land on the map. */
  #openAt(x, z) {
    const n = this.town.world.size;
    const tx = Math.floor(x), tz = Math.floor(z);
    if (tx < 1 || tz < 1 || tx >= n - 1 || tz >= n - 1 || this.open[tz * n + tx] !== 1) return false;
    return !this.trees[Math.floor(z * TREES) * n * TREES + Math.floor(x * TREES)];
  }

  /** One herd's step: scared off, or calming, regrouping and grazing. */
  #herd(herd, dt, threats) {
    const horses = herd.horses.filter((h) => !h.loose && !h.rise); // the ones on their feet
    if (!horses.length) return;
    // Its middle: where the strays head back to (so two bunches meet halfway).
    let mx = 0, mz = 0;
    for (const h of horses) {
      mx += h.x;
      mz += h.z;
    }
    mx /= horses.length;
    mz /= horses.length;

    // Scared by what comes near, and by a scared horse beside it.
    for (const h of horses) {
      let near = null, d = Infinity;
      for (const t of threats) {
        const reach = Math.abs(t.speed) > 0.25 ? SCARE.moving : SCARE.still;
        const e = Math.hypot(h.x - t.x, h.z - t.z);
        if (e < reach && e < d) [near, d] = [t, e];
      }
      if (near) {
        h.fear = 1;
        h.from = { x: near.x, z: near.z };
      } else h.fear = Math.max(0, h.fear - dt / CALM);
    }
    for (const h of horses) {
      for (const o of horses) {
        if (o === h || o.fear <= h.fear + 0.05 || Math.hypot(o.x - h.x, o.z - h.z) > SCARE.spread) continue;
        h.fear = o.fear * 0.92;
        h.from = o.from;
      }
    }

    // Where each can stand: inside its pen while it's in, else open land.
    const can = (h) => (h.penned ? (x, z) => herd.pen.contains(x, z) : this.#openAt.bind(this));
    for (const h of horses) {
      let wx = 0, wz = 0, want = 0; // the way it wants to go, and how fast
      if (h.penned && herd.pen.breach) {
        // The fence is down: to the gap, and out through it.
        const b = herd.pen.breach;
        const to = h.through ? b.out : b.in;
        wx = to.x - h.x;
        wz = to.z - h.z;
        if (!h.through && Math.hypot(wx, wz) < 0.08) h.through = true;
        if (h.through && !herd.pen.contains(h.x, h.z)) {
          h.penned = false;
          h.back = false;
          if (!this.#openAt(h.x, h.z)) h.escape = this.#nearestOpen(h.x, h.z);
        }
        this.#move(h, wx, wz, SPEED.gallop * 0.8, dt, true);
        continue;
      }
      if (h.escape) {
        // Out of where it landed, first.
        wx = h.escape.x - h.x;
        wz = h.escape.z - h.z;
        want = SPEED.trot;
        if (this.#openAt(h.x, h.z)) h.escape = null;
        else if (Math.hypot(wx, wz) < 0.05) h.escape = this.#nearestOpen(h.x, h.z);
        this.#move(h, wx, wz, want, dt, true);
        continue;
      } else if (h.fear > 0.12 && h.from) {
        // Away from it, toward the others running with it.
        const ax = h.x - h.from.x, az = h.z - h.from.z, a = Math.hypot(ax, az) || 1;
        wx = ax / a + (mx - h.x) * 0.25;
        wz = az / a + (mz - h.z) * 0.25;
        want = SPEED.trot + (SPEED.gallop - SPEED.trot) * smooth(h.fear * 1.4 - 0.2);
      } else {
        const away = Math.hypot(mx - h.x, mz - h.z);
        let with_ = 0;
        for (const o of horses) if (o !== h && Math.hypot(o.x - h.x, o.z - h.z) < HERD.near) with_++;
        if (with_ < (horses.length - 1) / 2 || away > HERD.far) h.back = true;
        else if (away < HERD.home) h.back = false;
        if (h.back) {
          // Cut off: back to the others, quicker the farther it is.
          wx = mx - h.x;
          wz = mz - h.z;
          want = Math.min(SPEED.trot, SPEED.walk + Math.max(0, away - HERD.home) * 0.35);
          h.stroll = null;
          h.graze = false;
        } else {
          // Calm with the herd: grazing, looking about, a step or two now and then.
          h.idle -= dt;
          if (h.idle <= 0) {
            h.idle = 2 + Math.random() * 6;
            const r = Math.random();
            if (r < 0.35) {
              const a = Math.random() * Math.PI * 2;
              h.stroll = { x: h.x + Math.cos(a) * 0.4, z: h.z + Math.sin(a) * 0.4 };
            } else h.graze = r < 0.8;
          }
          if (h.stroll) {
            wx = h.stroll.x - h.x;
            wz = h.stroll.z - h.z;
            if (Math.hypot(wx, wz) < 0.05) h.stroll = null;
            else want = SPEED.walk;
          }
        }
      }
      // Room from the others.
      for (const o of horses) {
        if (o === h) continue;
        const ox = h.x - o.x, oz = h.z - o.z, e = Math.hypot(ox, oz);
        if (e > 0 && e < HERD.apart) {
          const push = (HERD.apart - e) / HERD.apart;
          wx += (ox / e) * push * 2;
          wz += (oz / e) * push * 2;
          want = Math.max(want, SPEED.walk * push);
        }
      }
      this.#move(h, wx, wz, want, dt, false, can(h));
    }
  }

  /** Turns `h` toward (wx, wz) and moves it on at up to `want`, round where it can't stand (`can`; straight there if `anywhere`). */
  #move(h, wx, wz, want, dt, anywhere = false, can = this.#openAt.bind(this)) {
    want *= h.spec?.pace ?? 1;
    const w = Math.hypot(wx, wz);
    if (w > 1e-4 && want > 0) {
      // The way it wants, or the nearest way that's open, just ahead and a
      // little farther (not over a tree's cell to beyond it).
      let way = Math.atan2(wz, wx);
      const look = 0.25 + h.speed * 0.25;
      const turns = [0, 0.4, -0.4, 0.8, -0.8, 1.3, -1.3, 1.9, -1.9, 2.6, -2.6];
      const clear = (a) => [0.1, look / 2, look].every((d) => can(h.x + Math.cos(a) * d, h.z + Math.sin(a) * d));
      const free = anywhere ? 0 : turns.find((t) => clear(way + t));
      if (free === undefined) want = 0;
      else way += free;
      const now = Math.atan2(h.hz, h.hx);
      let turn = Math.atan2(Math.sin(way - now), Math.cos(way - now));
      const most = SPEED.turn * dt;
      turn = Math.max(-most, Math.min(most, turn));
      h.hx = Math.cos(now + turn);
      h.hz = Math.sin(now + turn);
      // Slower while it's turning hard.
      want *= 0.4 + 0.6 * Math.max(0, Math.cos(way - now));
    } else want = 0;
    h.speed += Math.max(-SPEED.accel * dt * 2, Math.min(SPEED.accel * dt, want - h.speed));
    const x = h.x + h.hx * h.speed * dt, z = h.z + h.hz * h.speed * dt;
    // (Anywhere out of a spot it can't stand on, so it's never stuck there.)
    if (anywhere || can(x, z) || !can(h.x, h.z)) [h.x, h.z] = [x, z];
    else h.speed = 0;
    this.#pose(h, dt);
  }

  /**
   * A horse the car knocked over: tumbling (the physics moves it), lying
   * still a moment, then getting up, upright again facing the way it lies,
   * and off away from the car in a fright.
   */
  #knocked(h, dt, car) {
    const o = h.object;
    if (h.loose) {
      h.down += dt;
      const b = h.body;
      h.still = !b || b.sleepState === CANNON.Body.SLEEPING || b.velocity.length() < 0.3 ? h.still + dt : 0;
      // Limp: its legs every which way, its head hanging.
      h.legs.forEach((leg, i) => (leg.rotation.z = (i % 2 ? 0.5 : -0.4) * (leg.userData.front ? 1 : -1)));
      h.neck.rotation.z = -0.6;
      if (h.down < KNOCKED.after || h.still < KNOCKED.lie) return;
      this.physics.release(h);
      // Upright, facing the way its nose points along the ground.
      const nose = new THREE.Vector3(1, 0, 0).applyQuaternion(o.quaternion);
      nose.y = 0;
      if (nose.lengthSq() < 1e-6) nose.set(1, 0, 0);
      nose.normalize();
      [h.hx, h.hz] = [nose.x, nose.z];
      [h.x, h.z] = [o.position.x, o.position.z];
      const to = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.atan2(-h.hz, h.hx), 0, 'YZX'));
      h.rise = { t: 0, from: o.quaternion.clone(), to, y: o.position.y };
      h.speed = 0;
      return;
    }
    // Getting up.
    const r = h.rise;
    r.t += dt;
    const k = smooth(r.t / KNOCKED.rise);
    o.quaternion.slerpQuaternions(r.from, r.to, k);
    o.position.set(h.x, r.y + (this.town.roadAt(h.x, h.z) - r.y) * k, h.z);
    for (const leg of h.legs) leg.rotation.z *= 1 - Math.min(1, dt * 5);
    h.neck.rotation.z += (0.15 - h.neck.rotation.z) * Math.min(1, dt * 4);
    if (r.t < KNOCKED.rise) return;
    h.rise = null;
    h.down = h.still = 0;
    h.clear = KNOCKED.clear;
    h.fear = 1;
    h.from = car ? { x: car.x, z: car.z } : { x: h.x - h.hx, z: h.z - h.hz };
    // Thrown out of its pen: out it is.
    if (h.penned && !this.#herdOf(h)?.pen.contains(h.x, h.z)) h.penned = false;
    if (!h.penned && !this.#openAt(h.x, h.z)) h.escape = this.#nearestOpen(h.x, h.z);
  }

  #herdOf(h) {
    return this.herds.find((herd) => herd.horses.includes(h));
  }

  /** The nearest spot a horse can stand, round (x, z) (out to 5 tiles), or null. */
  #nearestOpen(x, z) {
    for (let r = 0.25; r <= 5; r += 0.25) {
      for (let a = 0; a < 16; a++) {
        const px = x + Math.cos((a / 16) * Math.PI * 2) * r, pz = z + Math.sin((a / 16) * Math.PI * 2) * r;
        if (this.#openAt(px, pz)) return { x: px, z: pz };
      }
    }
    return null;
  }

  /** Puts its object where it is: on the ground, facing its way, its legs and head in step. */
  #pose(h, dt) {
    const o = h.object;
    const ground = (x, z) => this.town.roadAt(x, z);
    const y = ground(h.x, h.z);
    const e = 0.08;
    const pitch = Math.atan2(ground(h.x + h.hx * e, h.z + h.hz * e) - ground(h.x - h.hx * e, h.z - h.hz * e), 2 * e);
    // Its gait: faster and longer strides the faster it goes.
    const s = h.speed;
    h.phase += dt * (s < 0.01 ? 0 : 6 + s * 7);
    const stride = Math.min(0.75, s * 2.2);
    const gallop = s > SPEED.trot * 1.2;
    for (const leg of h.legs) {
      const { front, left } = leg.userData;
      // A trot's diagonal pairs; at a gallop, fronts then backs, a beat apart.
      const offset = gallop ? (front ? 0 : Math.PI * 0.9) + (left ? 0 : 0.6) : front === left ? 0 : Math.PI;
      leg.rotation.z = Math.sin(h.phase + offset) * stride;
    }
    const bob = gallop ? Math.abs(Math.sin(h.phase)) * 0.012 : 0;
    o.position.set(h.x, y + bob, h.z);
    o.rotation.order = 'YZX';
    o.rotation.x = 0;
    o.rotation.y = Math.atan2(-h.hz, h.hx);
    o.rotation.z = pitch + (gallop ? Math.sin(h.phase) * 0.06 : 0);
    // The head: down to graze, up looking about, out ahead at a gallop.
    const spec = h.spec || SPECIES.horse;
    const head = s > 0.05 ? (gallop ? spec.gallop : -0.2) : h.graze ? spec.graze : h.fear > 0.12 ? 0.15 : 0;
    h.neck.rotation.z += (head - h.neck.rotation.z) * Math.min(1, dt * 4);
  }
}
