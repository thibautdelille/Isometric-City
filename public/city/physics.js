// (Rodin) The City's physics, on cannon-es: what the car you drive (drive.js)
// runs into, and what everything does after. The hills and the beds of the
// sea, lakes and rivers are a height field (the car can drive into the water:
// drive.js floats it); the bridges' decks, buildings, the station, farm
// buildings and the world's edge are fixed blocks; trees, signs, parked cars, benches and people are bodies
// that tip, tumble, slide and knock into each other.
//
// The physics world is in metres, 10 to a tile (S), so the engine's
// tolerances (tuned for things a metre or so across) fit a 3 metre car; the
// town is in tiles. Gravity is about twice the real thing, so things land
// like toys rather than drift down like balloons.
//
// What counts as what is read off the town when you start driving (and again
// when the town is rebuilt, which also clears what was knocked about):
// - blocks: the parts named house, garage or floor-<n> (taller than a slab: a
//   foundation isn't), anything with userData.solid, the boxes in
//   userData.solids (farm.js's buildings, in the object's coordinates), and
//   each of the station's own pieces (so its car parks stay open)
// - things: userData.knock 'tree', 'sign', 'fence' (a pen's fence panel,
//   pens.js's, added near the car with addThing()) or 'push' (a light thing), and a
//   lot's or the station lot's car ('car', a heavy one); and the forests'
//   trees (nature.js's userData.trees), each pulled out of its InstancedMesh
//   into a tree of its own once it moves
//
// There are thousands of things, so only those near the car get a body, and
// lose it again once they're still and the car is gone. A body starts
// asleep, standing where its thing stands, and wakes when something hits it.
// A thing that moves is moved into this module's own group (keeping where it
// is), so the town's tiles no longer hold it; tidy() puts it all back.
//
// The cars driving round the roads (commuters.js) are movers: near the car
// you drive, each gets a body that it carries along the road, put where the
// car is every frame (follow()). Hit by the car you drive, or by a wreck,
// it's a wreck itself: knocked about like the rest, till tidy() clears it.
// The wild horses (horses.js), and the animals let out of a pen, are movers too, but one knocked over isn't a
// wreck: it tumbles where it is, in its own group, till horses.js lets it
// up again (release()).
import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { WATER_LEVEL } from './terrain.js';
import { DECK as BRIDGE_DECK, KINDS as BRIDGE_KINDS } from './bridge.js';

export const S = 10; // metres a tile
export const GRAVITY = 20; // metres a second, a second
export const STEP = 1 / 60; // the physics' fixed step, in seconds
// Collision groups: the wheels' rays only see the ground and the blocks.
export const GROUP = { BLOCK: 1, CAR: 2, THING: 4 };
// Shapes' groups: a thing's core hits everything; a tree's crown only hits
// the car (cannon-es's default group, 1) and the ground. Forest crowns
// overlap their neighbours, and a yard tree's leans over its house: woken,
// they'd be flung apart.
const SHAPE = { CAR: 1, CORE: 8, CROWN: 16, BLOCK: 32, GROUND: 64 };
// How fast a knocked thing may go: metres a second, radians a second.
const MAX_SPEED = 25, MAX_SPIN = 14;
const ROADS = new Set(['road', 'crossing', 'lane', 'parking']);
const BRIDGE_PARAPET = 0.1; // at least this high, for the car's sake
const NEAR = 3; // tiles: a thing this close to the car gets a body,
const FAR = 4.5; // and loses it past this, once it's still
const MASS = { tree: 260, sign: 35, push: 70, fence: 30, car: 1000, horse: 250, cow: 450 }; // kilograms
const UP = new THREE.Vector3(0, 1, 0);

const crownMaterials = new Map(); // a forest tree's crown color → its material

export class Physics {
  constructor(town, scene) {
    this.town = town;
    this.loose = new THREE.Group(); // what's been knocked about
    this.loose.name = 'knocked';
    scene.add(this.loose);
    this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -GRAVITY, 0), allowSleep: true });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.solver.iterations = 12;
    this.world.defaultContactMaterial.friction = 0.45;
    this.world.defaultContactMaterial.restitution = 0.15;
    // The car you drive slides along walls rather than sticking to them.
    this.materials = { block: new CANNON.Material('block'), car: new CANNON.Material('car') };
    this.world.addContactMaterial(new CANNON.ContactMaterial(this.materials.block, this.materials.car, { friction: 0.02, restitution: 0.1 }));
    this.signature = undefined; // the town's, when it was read
    this.blocks = []; // the fixed bodies (ground, bridges, buildings, edges)
    this.decks = new Map(); // tile → its bridge's deck, across: { alongZ, middle, half }
    this.things = new Map(); // tile "x,z" → [thing]
    this.bodied = new Set(); // the things with a body now
    this.wrecks = new Set(); // movers that were hit, knocked about now
  }

  /** Whether anything is out of place (or has a body), so a rebuilt town has to be read again. */
  get busy() {
    return this.bodied.size > 0 || this.loose.children.length > 0;
  }

  /** Whether anything is still moving. */
  get moving() {
    for (const t of this.bodied) if (!t.fixed && !(t.mover && !t.loose) && t.body.sleepState !== CANNON.Body.SLEEPING) return true;
    return false;
  }

  /** Reads the town again if it was rebuilt (and puts back what was knocked about). Returns whether it did. */
  sync() {
    if (this.town.signature === this.signature) return false;
    this.signature = this.town.signature;
    // Where only some lots were built again, the rest of the town is as it
    // was: what was knocked off it goes back first.
    this.tidy();
    for (const o of [...this.loose.children]) {
      this.loose.remove(o);
      o.traverse((c) => c.userData.sharedGeometry || c.userData.forest || c.geometry?.dispose());
    }
    for (const b of this.blocks) this.world.removeBody(b);
    for (const t of this.bodied) {
      this.world.removeBody(t.body);
      t.body = null;
    }
    this.blocks = [];
    this.bodied.clear();
    this.wrecks.clear();
    this.things.clear();
    this.#ground();
    this.#edges();
    this.#bridges();
    this.#read();
    return true;
  }

  /** Whether (x, z), in tiles, is on a road (or lane, crossing or parking lot). */
  onRoad(x, z) {
    return ROADS.has(this.town.world.getTile(Math.floor(x), Math.floor(z))?.type);
  }

  /**
   * Moves the world on by `dt` seconds. Near (x, z), in tiles (the car you
   * drive), things get bodies; far from it, still ones lose theirs.
   */
  step(dt, near = null) {
    if (near) this.#embodyNear(near.x, near.z);
    this.world.step(STEP, dt, 4);
    // Movers that were hit: wrecks now.
    for (const t of this.bodied) {
      if (!t.mover || t.loose || !t.crashed) continue;
      t.loose = true;
      t.body.wild = true;
      t.body.allowSleep = true;
      if (t.getsUp) continue; // a horse: knocked over, not a wreck
      this.loose.attach(t.object);
      this.wrecks.add(t);
    }
    for (const t of this.bodied) {
      const b = t.body;
      if (!t.loose || b.sleepState === CANNON.Body.SLEEPING || t.fixed) continue;
      const speed = b.velocity.length(), spin = b.angularVelocity.length();
      if (speed > MAX_SPEED) b.velocity.scale(MAX_SPEED / speed, b.velocity);
      if (spin > MAX_SPIN) b.angularVelocity.scale(MAX_SPIN / spin, b.angularVelocity);
      this.#place(t);
    }
  }

  /**
   * A body for a mover (a car driving round, commuters.js), where its object
   * is: one that the car you drive, or a wreck, can hit (it's a wreck then).
   */
  carry(m) {
    if (m.body || m.loose) return;
    m.mover = true;
    this.#embody(m, { mover: true });
  }

  /** Puts a mover's body where its object is, going `vx`, `vz` tiles a second. */
  follow(m, vx, vz) {
    const b = m.body, o = m.object;
    if (!b || m.loose) return;
    const middle = m.center.clone().multiply(m.scale).applyQuaternion(o.quaternion).add(o.position).multiplyScalar(S);
    b.position.set(middle.x, middle.y, middle.z);
    b.quaternion.set(o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w);
    b.velocity.set(vx * S, 0, vz * S);
    b.angularVelocity.setZero();
  }

  /** Takes a mover's body away (far from the car you drive, or you parked). */
  drop(m) {
    if (m.body && !m.loose) this.#disembody(m);
  }

  /** Lets a mover that `getsUp` (a horse) up again: no body, carried no more till it's near again. */
  release(m) {
    if (m.body) this.#disembody(m);
    m.loose = false;
    m.crashed = false;
  }

  /**
   * Adds a thing to knock about after the town was read: `object`, with its
   * userData.knock (a pen's fence panel). The next read finds it anyway.
   */
  addThing(object) {
    if (this.signature !== this.town.signature) return;
    const at = object.getWorldPosition(new THREE.Vector3());
    this.#add({ kind: object.userData.knock || 'push', object, x: at.x, z: at.z });
  }

  /** Takes a thing addThing() added away again (put back first: see tidy()). */
  removeThing(object) {
    for (const [key, list] of this.things) {
      const i = list.findIndex((t) => t.object === object);
      if (i < 0) continue;
      const t = list[i];
      if (t.body) this.#disembody(t);
      list.splice(i, 1);
      if (!list.length) this.things.delete(key);
      return;
    }
  }

  /** Puts everything knocked about back where it was: on its lot, or in its forest. The wrecks go. */
  tidy() {
    for (const t of [...this.bodied]) this.#disembody(t);
    for (const w of this.wrecks) {
      this.loose.remove(w.object);
      w.object.traverse((c) => c.geometry?.dispose());
    }
    this.wrecks.clear();
    for (const t of [...this.things.values()].flat()) {
      if (!t.loose) continue;
      const home = t.home;
      if (t.tree) {
        for (const [mesh, k] of [t.tree.trunk, t.tree.crown]) {
          mesh.setMatrixAt(k, home.matrices.get(mesh));
          mesh.instanceMatrix.needsUpdate = true;
        }
        this.loose.remove(t.object);
        t.object = null;
      } else {
        home.parent.add(t.object);
        t.object.position.copy(home.position);
        t.object.quaternion.copy(home.quaternion);
        t.object.scale.copy(home.scale);
      }
      Object.assign(t, { x: home.x, z: home.z, loose: false, home: null });
      this.#rebucket(t);
    }
  }

  // --------------------------------------------------------------- the fixed world

  /** A fixed body, in the block group. */
  #block(body) {
    body.collisionFilterGroup = GROUP.BLOCK;
    const ground = body.shapes[0] instanceof CANNON.Heightfield || body.shapes[0] instanceof CANNON.Plane;
    for (const shape of body.shapes) shape.collisionFilterGroup = ground ? SHAPE.GROUND : SHAPE.BLOCK;
    body.material = this.materials.block;
    this.world.addBody(body);
    body.updateAABB();
    this.blocks.push(body);
  }

  /** A fixed box from (x0, y0, z0) to (x1, y1, z1), in tiles. */
  #box(x0, y0, z0, x1, y1, z1) {
    const body = new CANNON.Body({ type: CANNON.Body.STATIC, mass: 0 });
    body.addShape(new CANNON.Box(new CANNON.Vec3(Math.max(0.01, ((x1 - x0) * S) / 2), Math.max(0.01, ((y1 - y0) * S) / 2), Math.max(0.01, ((z1 - z0) * S) / 2))));
    body.position.set(((x0 + x1) * S) / 2, ((y0 + y1) * S) / 2, ((z0 + z1) * S) / 2);
    this.#block(body);
  }

  /**
   * Over water (`x`, `z` in tiles), off its bridges' decks: the water's
   * surface height, in tiles; null on dry land.
   */
  waterAt(x, z) {
    const tx = Math.floor(x), tz = Math.floor(z);
    const tile = this.town.world.getTile(tx, tz);
    if (!tile?.water) return null;
    if (tile.type === 'crossing') return null;
    const deck = this.decks.get(tz * this.town.world.size + tx);
    if (deck && Math.abs((deck.alongZ ? x : z) - deck.middle) <= deck.half) return null;
    return WATER_LEVEL;
  }

  /**
   * The hills and the water's beds: a height field through town.js's floor
   * (a height every 1/k of a tile), or the ground's corners.
   */
  #ground() {
    const body = new CANNON.Body({ type: CANNON.Body.STATIC, mass: 0 });
    const ground = this.town.floor || this.town.ground;
    if (!ground) {
      body.addShape(new CANNON.Plane());
      body.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    } else {
      // The field is in its own x-y plane, heights along its z: turned to lie
      // flat, its y runs toward -z, so row j is the town's z = (m - j) / k.
      const { heights, n, k = 1 } = ground;
      const m = n * k;
      const data = [];
      for (let i = 0; i <= m; i++) {
        const column = new Array(m + 1);
        for (let j = 0; j <= m; j++) column[j] = heights[(m - j) * (m + 1) + i] * S;
        data.push(column);
      }
      body.addShape(new CANNON.Heightfield(data, { elementSize: S / k }));
      body.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
      body.position.set(0, 0, n * S);
    }
    this.#block(body);
  }

  /** Walls just past the world's edge. */
  #edges() {
    const n = this.town.world.size;
    this.#box(-1, -1, -1, 0, 3, n + 1);
    this.#box(n, -1, -1, n + 1, 3, n + 1);
    this.#box(0, -1, -1, n, 3, 0);
    this.#box(0, -1, n, n, 3, n + 1);
  }

  /**
   * The bridges' decks and parapets, each as wide as bridge.js draws it, so
   * you drive on the deck and not on the air beside a narrow one; the
   * parapets a bit taller than they look, so the car doesn't hop them. A
   * level crossing over the water has no bridge drawn: a slab the tile wide.
   */
  #bridges() {
    const world = this.town.world;
    const n = world.size;
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        const tile = world.getTile(x, z);
        if (tile?.water && tile.type === 'crossing') this.#box(x, -BRIDGE_DECK, z, x + 1, 0, z + 1);
      }
    }
    this.decks.clear();
    const at = new THREE.Vector3();
    world.group.updateMatrixWorld(true);
    world.group.traverse((o) => {
      const bridge = o.userData.bridge;
      if (!bridge) return;
      o.getWorldPosition(at);
      const { width, parapet } = BRIDGE_KINDS[bridge.kind];
      this.decks.set(Math.floor(at.z) * n + Math.floor(at.x), { alongZ: bridge.alongZ, middle: bridge.alongZ ? at.x : at.z, half: width / 2 });
      // Across the deck, from its middle; along it, the whole tile.
      const span = (a0, a1, y0, y1) => {
        if (bridge.alongZ) this.#box(at.x + a0, y0, at.z - 0.5, at.x + a1, y1, at.z + 0.5);
        else this.#box(at.x - 0.5, y0, at.z + a0, at.x + 0.5, y1, at.z + a1);
      };
      const high = Math.max(parapet.height, BRIDGE_PARAPET);
      const [a, b] = bridge.ends || [0, 0];
      if (a === b) {
        span(-width / 2, width / 2, a - BRIDGE_DECK, a);
        for (const side of [-1, 1]) span(side * parapet.at - parapet.width / 2, side * parapet.at + parapet.width / 2, a, a + high);
        return;
      }
      // On a hump: each a box tilted up the tile, from one end's height to the other's.
      const tilt = new CANNON.Quaternion();
      if (bridge.alongZ) tilt.setFromEuler(-Math.atan(b - a), 0, 0);
      else tilt.setFromEuler(0, 0, Math.atan(b - a));
      const length = Math.hypot(1, b - a);
      const slab = (c0, c1, y0, y1) => {
        const across = (c0 + c1) / 2, y = (a + b) / 2 + (y0 + y1) / 2;
        const half = [length / 2, (y1 - y0) / 2, (c1 - c0) / 2];
        const body = new CANNON.Body({ type: CANNON.Body.STATIC, mass: 0 });
        body.addShape(new CANNON.Box(new CANNON.Vec3(...(bridge.alongZ ? [half[2], half[1], half[0]] : half).map((h) => Math.max(0.01, h * S)))));
        if (bridge.alongZ) body.position.set((at.x + across) * S, y * S, at.z * S);
        else body.position.set(at.x * S, y * S, (at.z + across) * S);
        body.quaternion.copy(tilt);
        this.#block(body);
      };
      slab(-width / 2, width / 2, -BRIDGE_DECK, 0);
      for (const side of [-1, 1]) slab(side * parapet.at - parapet.width / 2, side * parapet.at + parapet.width / 2, 0, high);
    });
  }

  /** The blocks and the things, off the town. */
  #read() {
    const world = this.town.world;
    world.objects.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const at = new THREE.Vector3();
    const tall = (b) => !b.isEmpty() && b.max.y - b.min.y > 0.06;
    const block = (b) => this.#box(b.min.x, b.min.y - 0.05, b.min.z, b.max.x, b.max.y, b.max.z);
    world.objects.traverse((o) => {
      const { part, solid, solids, knock, ticket, rodin } = o.userData;
      if (part === 'station') {
        // Piece by piece: the building and the platform stop you, but you
        // can drive in and out of its car parks.
        o.traverse((m) => {
          if (!m.isMesh) return;
          box.setFromObject(m);
          if (!box.isEmpty() && box.max.y - box.min.y > 0.004) block(box);
        });
      } else if (solid || /^(house|garage|floor-\d+)$/.test(part || '')) {
        box.setFromObject(o);
        if (tall(box)) block(box);
      }
      if (solids?.length) {
        const top = new THREE.Box3().setFromObject(o).max.y;
        for (const s of solids) {
          box.makeEmpty();
          for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) box.expandByPoint(at.set(s.x + (dx * s.w) / 2, 0, s.z + (dz * s.d) / 2).applyMatrix4(o.matrixWorld));
          box.min.y = this.town.groundAt((box.min.x + box.max.x) / 2, (box.min.z + box.max.z) / 2);
          box.max.y = top;
          block(box);
        }
      }
      const kind = knock || (part === 'car' || (ticket && !rodin) ? 'car' : null);
      if (kind) {
        o.getWorldPosition(at);
        this.#add({ kind, object: o, x: at.x, z: at.z });
      }
    });
    for (const tree of this.town.nature?.userData.trees || []) this.#add({ kind: 'tree', tree, object: null, x: tree.x, z: tree.z });
  }

  // --------------------------------------------------------------- things

  #add(t) {
    Object.assign(t, { body: null, loose: false, home: null, key: null });
    this.#rebucket(t);
  }

  /** Files a thing under the tile it's on. */
  #rebucket(t) {
    const key = `${Math.floor(t.x)},${Math.floor(t.z)}`;
    if (key === t.key) return;
    if (t.key) {
      const list = this.things.get(t.key);
      list.splice(list.indexOf(t), 1);
    }
    if (!this.things.has(key)) this.things.set(key, []);
    this.things.get(key).push(t);
    t.key = key;
  }

  /** Bodies for the things near (x, z); none for still ones far off, or hidden ones (the car you drive). */
  #embodyNear(x, z) {
    for (let tz = Math.floor(z - NEAR); tz <= Math.floor(z + NEAR); tz++) {
      for (let tx = Math.floor(x - NEAR); tx <= Math.floor(x + NEAR); tx++) {
        for (const t of this.things.get(`${tx},${tz}`) || []) {
          if (!t.body && !(t.object && !t.object.visible) && Math.hypot(t.x - x, t.z - z) < NEAR) this.#embody(t);
        }
      }
    }
    for (const t of [...this.bodied]) {
      if (t.mover && !t.loose) continue; // commuters.js carries those
      const hidden = t.object && !t.object.visible;
      const far = Math.hypot(t.x - x, t.z - z) > FAR && (t.fixed || t.body.sleepState === CANNON.Body.SLEEPING);
      if (hidden || far) this.#disembody(t);
    }
  }

  /**
   * A body for a thing, where it stands: a box round it (a tree: one round
   * its trunk, one round its crown), asleep till something hits it.
   */
  #embody(t, { mover = false } = {}) {
    const pos = new THREE.Vector3(), quat = new THREE.Quaternion(), scale = new THREE.Vector3();
    const parts = []; // boxes, in the thing's own coordinates
    if (t.tree && !t.loose) {
      const tree = t.tree;
      pos.set(tree.x, tree.y, tree.z);
      quat.setFromAxisAngle(UP, tree.spin);
      scale.setScalar(tree.scale);
      for (const [mesh] of [tree.trunk, tree.crown]) {
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        parts.push(mesh.geometry.boundingBox.clone());
      }
    } else {
      const o = t.object;
      o.updateWorldMatrix(true, true);
      o.matrixWorld.decompose(pos, quat, scale);
      const inverse = o.matrixWorld.clone().invert();
      const into = new THREE.Matrix4();
      for (const piece of t.kind === 'tree' ? o.children : [o]) {
        const b = new THREE.Box3();
        piece.traverse((m) => {
          // A car's headlight beam (lights.js) reaches two car lengths ahead: not something to hit.
          if (!m.isMesh || m.userData.glow) return;
          if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
          b.union(m.geometry.boundingBox.clone().applyMatrix4(into.multiplyMatrices(inverse, m.matrixWorld)));
        });
        if (!b.isEmpty()) parts.push(b);
      }
    }
    if (!parts.length) return;
    const all = parts.reduce((a, b) => a.union(b), new THREE.Box3());
    const center = all.getCenter(new THREE.Vector3());
    // Inside a block already (a car in its garage, a person on a porch): it
    // stays put, something the car stops at, rather than shot out of it.
    const reach = (t.kind === 'tree' ? parts[0] : all).clone().applyMatrix4(new THREE.Matrix4().compose(pos, quat, scale)).expandByScalar(-0.01);
    const fixed = !mover && this.#inBlock(reach);
    const body = new CANNON.Body({
      mass: fixed ? 0 : MASS[t.kind] || MASS.push,
      type: fixed ? CANNON.Body.STATIC : CANNON.Body.DYNAMIC,
      collisionFilterGroup: GROUP.THING,
      linearDamping: 0.05,
      angularDamping: 0.15,
      sleepSpeedLimit: 0.35,
      sleepTimeLimit: 0.6,
    });
    const size = new THREE.Vector3(), mid = new THREE.Vector3();
    // A little smaller than the thing, and a centimetre off the ground, so
    // neighbours and the ground don't start out pressed into it.
    parts.forEach((b, i) => {
      b.getSize(size).multiply(scale).multiplyScalar((S / 2) * 0.92);
      b.getCenter(mid).sub(center).multiply(scale).multiplyScalar(S);
      size.y -= 0.005;
      mid.y += 0.005;
      const shape = new CANNON.Box(new CANNON.Vec3(Math.max(0.03, size.x), Math.max(0.03, size.y), Math.max(0.03, size.z)));
      const crown = t.kind === 'tree' && i > 0;
      shape.collisionFilterGroup = crown ? SHAPE.CROWN : SHAPE.CORE;
      shape.collisionFilterMask = crown ? SHAPE.CAR | SHAPE.GROUND : -1;
      body.addShape(shape, new CANNON.Vec3(mid.x, mid.y, mid.z));
    });
    const middle = center.clone().multiply(scale).applyQuaternion(quat).add(pos).multiplyScalar(S);
    body.position.set(middle.x, middle.y, middle.z);
    body.quaternion.set(quat.x, quat.y, quat.z, quat.w);
    if (mover) {
      // Driving, it doesn't sleep; hit by the car you drive or a wreck, it's a wreck.
      body.allowSleep = false;
      body.addEventListener('collide', (e) => {
        // (Not by a sign lying still in the road: it shoves that.)
        if (e.body.wild && (e.body.mass >= MASS.tree || e.body.sleepState !== CANNON.Body.SLEEPING)) t.crashed = true;
      });
    } else if (!fixed) body.addEventListener('wakeup', () => this.#loosen(t));
    Object.assign(t, { body, center, scale, fixed });
    this.world.addBody(body);
    if (!fixed && !mover) body.sleep();
    this.bodied.add(t);
  }

  /** Whether a box, in tiles, reaches into one of the blocks (not the ground's). */
  #inBlock(box) {
    const lo = new CANNON.Vec3(box.min.x * S, box.min.y * S, box.min.z * S), hi = new CANNON.Vec3(box.max.x * S, box.max.y * S, box.max.z * S);
    for (const b of this.blocks) {
      if (b.shapes[0] instanceof CANNON.Heightfield || b.shapes[0] instanceof CANNON.Plane) continue;
      const a = b.aabb;
      if (a.lowerBound.x < hi.x && a.upperBound.x > lo.x && a.lowerBound.y < hi.y && a.upperBound.y > lo.y && a.lowerBound.z < hi.z && a.upperBound.z > lo.z) return true;
    }
    return false;
  }

  #disembody(t) {
    this.world.removeBody(t.body);
    t.body = null;
    this.bodied.delete(t);
  }

  /** Takes a thing off its lot (or out of the forest) into the loose group, where it is. */
  #loosen(t) {
    if (t.loose) return;
    t.loose = true;
    t.body.wild = true; // what it hits now is hit
    t.home = { x: t.x, z: t.z }; // for tidy()
    if (t.tree) {
      t.home.matrices = new Map();
      for (const [mesh, k] of [t.tree.trunk, t.tree.crown]) {
        const matrix = new THREE.Matrix4();
        mesh.getMatrixAt(k, matrix);
        t.home.matrices.set(mesh, matrix);
      }
      t.object = this.#pullTree(t.tree);
    } else {
      const o = t.object;
      Object.assign(t.home, { parent: o.parent, position: o.position.clone(), quaternion: o.quaternion.clone(), scale: o.scale.clone() });
      this.loose.attach(o);
    }
  }

  /** Puts a loose thing where its body is. */
  #place(t) {
    const b = t.body, o = t.object;
    o.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    o.position.set(b.position.x / S, b.position.y / S, b.position.z / S).sub(t.center.clone().multiply(t.scale).applyQuaternion(o.quaternion));
    t.x = o.position.x;
    t.z = o.position.z;
    if (!t.mover) this.#rebucket(t);
  }

  /** A forest tree, out of its InstancedMeshes into a tree of its own. */
  #pullTree(tree) {
    const hide = new THREE.Matrix4().makeScale(0, 0, 0);
    const group = new THREE.Group();
    for (const [mesh, k] of [tree.trunk, tree.crown]) {
      mesh.setMatrixAt(k, hide);
      mesh.instanceMatrix.needsUpdate = true;
      const material = mesh.instanceColor ? crownMaterial(tree.color) : mesh.material;
      const copy = new THREE.Mesh(mesh.geometry, material);
      copy.castShadow = true;
      copy.receiveShadow = true;
      copy.userData.forest = true; // the forest's geometry: not ours to free
      group.add(copy);
    }
    group.position.set(tree.x, tree.y, tree.z);
    group.rotation.y = tree.spin;
    group.scale.setScalar(tree.scale);
    this.loose.add(group);
    return group;
  }
}

function crownMaterial(hex) {
  if (!crownMaterials.has(hex)) crownMaterials.set(hex, new THREE.MeshStandardMaterial({ color: hex, roughness: 1, flatShading: true }));
  return crownMaterials.get(hex);
}
