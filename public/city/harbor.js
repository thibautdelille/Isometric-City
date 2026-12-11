// (Rodin) The boats on the sea (boat.js), riding the swell. Where the coast
// has its towns (coast.js, town.js's this.coast): the container ship and
// the ferry docked at the port, sailboats and motorboats in the marinas'
// slips, and sailboats at anchor in the cove; and more sailing round the
// island, each kind on a loop of its own (CRUISE), the container ships and
// the ferry far out, the small boats nearer the shore, giving way to the
// boat you steer. With no towns, there's no coast: a boat of each kind,
// moored together off the shore nearest the middle of the map.
//
// Pick one and click Drive on its card to take its helm: the camera follows
// it, from above or from behind (C, chase.js's view, the Driver's). Esc (or
// Anchor), or dragging the view away, lets go of it where it is; the City's
// tidy-up brings them all back where they were, and those that sail round
// the island off again.
//
// The keys: W or ↑ ahead, S or ↓ astern (and to slow down), A and D or ← and
// → steer. Each kind handles its own way (HANDLING): the ship is slow to get
// going and slower to turn, the ferry turns on the spot with its bow
// thrusters, the motorboat's quick and slides round its turns, its bow up,
// and the sailboat goes with the wind (the clouds', clouds.js): fastest
// across it, slow into it, its boom swinging over to the side away from it.
//
// They aren't in the physics world (drive.js's): they float as toys would,
// on the water's flat surface. A boat stays on water deep enough for its keel
// (boat.js's draft) and in the map: the shore, a bridge, a quay, a pontoon or
// another boat stops it, and it slides along. Each leaves rings in the water behind it
// (the Driver's wake, water.js).
import * as THREE from "three";
import { BOATS, BOAT_LAMPS, createBoat, disposeBoat } from "./boat.js";
import { seeded, WATER, WATER_LEVEL } from "./terrain.js";

// How each handles, in tiles and radians, per second: its top speed ahead
// and astern, how fast it gets there (`accel`, a second) and slows when you
// let go (`coast`); how fast it turns at full rudder going flat out (`turn`)
// and at a standstill (`spot`: bow thrusters); how quickly its sideways slide
// dies away (`grip`); and how far it leans into a turn (`lean`) and lifts
// its bow going fast (`lift`).
const HANDLING = {
  container: { top: 1.1, back: 0.35, accel: 0.22, coast: 0.08, turn: 0.2, spot: 0.05, grip: 2, lean: -0.02, lift: 0 },
  ferry: { top: 1.7, back: 0.6, accel: 0.5, coast: 0.2, turn: 0.45, spot: 0.3, grip: 2.5, lean: -0.03, lift: 0 },
  sailboat: { top: 2.2, back: 0.3, accel: 0.9, coast: 0.4, turn: 1.1, spot: 0, grip: 3, lean: 0.12, lift: 0 },
  motorboat: { top: 4.6, back: 1.2, accel: 3.2, coast: 1.2, turn: 2.2, spot: 0, grip: 1.4, lean: 0.25, lift: 0.12 },
};
// The sailboat's speed by its heading off the wind: `irons` of its top
// speed heading straight into it, all of it from `reach` (radians) off it.
const SAIL = { irons: 0.3, reach: 1.4, swing: 1.1 };
// How the boats at their moorings ride the swell: up and down `rise` tiles
// and rocking `rock` radians, a small boat more than the ship, every `period`
// seconds or so.
const SWELL = { rise: 0.012, rock: 0.05, period: 3.2 };
// Where they're moored: the order they're placed in, each in water at least
// `room` tiles from the shore, and APART tiles clear of the others end to end.
const MOORINGS = [
  { kind: "container", room: 3 },
  { kind: "ferry", room: 2 },
  { kind: "sailboat", room: 1.5 },
  { kind: "motorboat", room: 1.5 },
];
const APART = 2;
// The boats sailing round the island: of each kind, `count` on a loop of its
// own `offset` tiles out from the shore (where the sea's narrower than the
// furthest, all of them nearer in, so each keeps its own lane), `room`
// tiles clear of the land either side, going `speed` tiles a second, all the
// same way round (`way`; see #cruise).
const CRUISE = [
  { kind: "container", count: 2, offset: 11, room: 0.9, speed: 0.55, way: 1 },
  { kind: "ferry", count: 1, offset: 8.5, room: 0.7, speed: 0.85, way: 1 },
  { kind: "motorboat", count: 3, offset: 6.5, room: 0.4, speed: 1.5, way: 1 },
  { kind: "sailboat", count: 3, offset: 4.8, room: 0.4, speed: 0.7, way: 1 },
];
const LOOP = { rays: 240, widen: 5, smooth: 6, step: 0.4, margin: 2.5 }; // see #loop
const KEEP_OFF = { along: 2.5, out: 4.5 }; // tiles round a coast site the loops keep off
// What's in the marinas' slips: a sailboat, a motorboat or nothing, by chance.
const SLIPS = { sailboat: 0.45, motorboat: 0.35 };
const SWAY = { angle: 0.14, speed: 0.13 }; // a boat at anchor swinging round it: radians, radians a second
const EDGE = 1; // tiles a boat keeps from the map's edge
const WAKE = { every: 0.12, fast: 0.25 }; // seconds between rings, going faster than `fast` tiles a second
const BUMP = 0.3; // of its speed a boat keeps, back the other way, when it hits something
const FOLLOW = 5; // how fast the camera catches up, per second
const KEYS = {
  ArrowUp: "ahead", KeyW: "ahead",
  ArrowDown: "astern", KeyS: "astern",
  ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right",
};

export class Harbor {
  /**
   * The boats, in `scene`, on `town`'s water; `iso` is the City's camera,
   * `chase` the view from behind (the Driver's) and `wake` its rings
   * (water.js); `waterAt(x, z)` is the water's level there, or null on land
   * or a bridge (physics.js's); `wind` (a vector, tiles a second) is the
   * clouds'. The help shows in `container`.
   */
  constructor({ town, iso, scene, chase, wake, waterAt, wind, container }) {
    this.town = town;
    this.iso = iso;
    this.chase = chase;
    this.wake = wake;
    this.waterAt = waterAt;
    this.wind = wind;
    this.group = new THREE.Group();
    this.group.name = "boats";
    scene.add(this.group);
    this.boats = []; // { object, kind, spec, handling, home: { x, z, yaw }, at, yaw, velocity, turning, phase, rippled, anchored, cruise }
    this.moored = null; // what they were moored for: the coast's sites
    this.boat = null; // the one you steer: its object
    this.steered = null; // and its state
    this.clock = 0;
    this.held = new Set();

    this.help = document.createElement("div");
    this.help.className = "city-drive-help";
    this.help.hidden = true;
    this.help.innerHTML = `<span><kbd>↑</kbd><kbd>↓</kbd> ahead, astern · <kbd>←</kbd><kbd>→</kbd> steer</span><button type="button" class="btn btn-secondary btn-xs" data-sail-view></button><button type="button" class="btn btn-secondary btn-xs" data-sail-anchor>Anchor <kbd>Esc</kbd></button>`;
    this.help.querySelector("[data-sail-anchor]").addEventListener("click", () => this.stop());
    this.viewButton = this.help.querySelector("[data-sail-view]");
    this.viewButton.addEventListener("click", (e) => {
      this.chase.toggle();
      this.#labelView();
      e.currentTarget.blur();
    });
    this.#labelView();
    container.appendChild(this.help);

    // In the capture phase, ahead of the camera's keys and the page's, as
    // the Driver's: while you steer, the arrows, WASD and Esc are the boat's.
    const typing = (e) => e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input, textarea, select, [contenteditable]");
    window.addEventListener("keydown", (e) => {
      if (!this.boat || typing(e)) return;
      if (e.code === "Escape" || e.code === "KeyC") {
        e.preventDefault();
        e.stopPropagation();
        if (e.code === "Escape") this.stop();
        else if (!e.repeat) {
          this.chase.toggle();
          this.#labelView();
        }
        return;
      }
      const key = KEYS[e.code];
      if (!key) return;
      e.preventDefault();
      e.stopPropagation();
      this.held.add(key);
    }, true);
    window.addEventListener("keyup", (e) => {
      const key = KEYS[e.code];
      if (key) this.held.delete(key);
    }, true);
    window.addEventListener("blur", () => this.held.clear());
  }

  #labelView() {
    this.viewButton.innerHTML = `${this.chase.on ? "From above" : "From behind"} <kbd>C</kbd>`;
  }

  /** How fast the boat you steer is going, in tiles a second. */
  get speed() {
    return this.steered ? this.steered.velocity.length() : 0;
  }

  /**
   * Moors the boats, once the town's water is there (call after each
   * update: it does nothing once they're moored, and the sea doesn't move).
   */
  moor() {
    if (!this.town.floor) return;
    const coast = this.town.coast;
    const key = coast ? JSON.stringify(coast.sites.map((s) => [s.kind, s.origin, s.yaw])) : "open";
    if (key === this.moored) return;
    // The coast moved (the towns did): moored again.
    this.stop();
    for (const b of this.boats) {
      this.group.remove(b.object);
      disposeBoat(b.object);
    }
    this.boats = [];
    this.moored = key;
    const rng = seeded("boats");
    const spots = coast ? this.#coastMoorings(coast, rng) : this.#moorings();
    for (const spot of spots) this.#launch(spot, rng);
    if (coast) this.#cruisers(rng);
    this.home();
  }

  /** A boat for `spot` ({ kind, x, z, yaw, anchored, cruise }). */
  #launch({ kind, x, z, yaw, anchored = false, cruise = null }, rng) {
    const object = createBoat(kind, rng);
    object.userData.part = "boat";
    object.userData.boat = this.boats.length;
    this.group.add(object);
    this.boats.push({
      object, kind, spec: BOATS[kind], handling: HANDLING[kind],
      home: { x, z, yaw }, anchored, cruise, cruising: false, s: 0, cruiseSpeed: 0,
      at: new THREE.Vector3(x, 0, z), yaw, velocity: new THREE.Vector3(), turning: 0,
      phase: rng() * Math.PI * 2, rippled: 0, pitch: 0, roll: 0,
    });
  }

  /** Brings every boat back where it was, at rest; those that sail round the island, off again. */
  home() {
    for (const b of this.boats) {
      b.velocity.set(0, 0, 0);
      b.turning = b.pitch = b.roll = 0;
      b.cruising = !!b.cruise;
      if (b.cruise) {
        b.s = b.cruise.start;
        b.cruiseSpeed = b.cruise.speed;
        const p = sample(b.cruise.path, b.s), q = sample(b.cruise.path, b.s + b.cruise.way);
        b.at.set(p.x, 0, p.z);
        b.yaw = Math.atan2(q.x - p.x, q.z - p.z);
      } else {
        b.at.set(b.home.x, 0, b.home.z);
        b.yaw = b.home.yaw;
      }
      this.#place(b, 0);
    }
  }

  /** Where the coast's boats go: docked at the port, in the marinas' slips (some empty), at anchor in the cove. */
  #coastMoorings(coast, rng) {
    const spots = coast.berths.map(({ kind, x, z, yaw }) => ({ kind, x, z, yaw }));
    for (const slip of coast.slips) {
      const r = rng();
      const kind = r < SLIPS.sailboat ? "sailboat" : r < SLIPS.sailboat + SLIPS.motorboat ? "motorboat" : null;
      if (!kind) continue;
      // The slip's point is where its bow goes, against the pontoon.
      const half = BOATS[kind].length / 2;
      spots.push({ kind, x: slip.x - Math.sin(slip.yaw) * half, z: slip.z - Math.cos(slip.yaw) * half, yaw: slip.yaw });
    }
    const wind = this.wind?.lengthSq() ? this.#windFrom() : 0;
    for (const a of coast.anchorages) spots.push({ kind: "sailboat", x: a.x, z: a.z, yaw: wind + (rng() - 0.5) * 0.4, anchored: true });
    return spots;
  }

  /** The boats sailing round the island (CRUISE), spread out along their loops. */
  #cruisers(rng) {
    for (const { kind, count, offset, room, speed, way } of CRUISE) {
      const path = this.#loop(offset, room, BOATS[kind].draft);
      if (!path) continue;
      for (let k = 0; k < count; k++) {
        const start = ((k + rng() * 0.3) / count) * path.length;
        const p = sample(path, start);
        this.#launch({ kind, x: p.x, z: p.z, yaw: 0, cruise: { path, start, speed, way } }, rng);
      }
    }
  }

  /**
   * A loop round the island `offset` tiles out from its shore: out along
   * LOOP.rays rays from the middle of the map, past the last land on each
   * (the furthest of the rays' round it, `widen` either side, and smoothed:
   * so it sails round a headland rather than into it), then on out wherever
   * that's too near land or the coast's towns and cove, or too shallow (each
   * point with `room` tiles of water round it deep enough for `draft`); but
   * no nearer the map's edge than LOOP.margin. Where the sea's too narrow for
   * the furthest loop, every loop comes in by the same share, so they stay
   * apart rather than all running along the edge. Returns { points, cum, length }.
   */
  #loop(offset, room, draft) {
    const world = this.town.world, n = world.size, c = n / 2, N = LOOP.rays;
    const shore = new Float32Array(N);
    const dirs = Array.from({ length: N }, (_, k) => [Math.cos((2 * Math.PI * k) / N), Math.sin((2 * Math.PI * k) / N)]);
    dirs.forEach(([dx, dz], k) => {
      for (let r = 0; ; r += 0.5) {
        const x = c + dx * r, z = c + dz * r;
        if (x < 0 || z < 0 || x >= n || z >= n) break;
        if (world.getTile(Math.floor(x), Math.floor(z))?.water !== WATER.sea) shore[k] = r;
      }
    });
    const around = (list, w, f) => Float32Array.from(list, (_, k) => f(Array.from({ length: 2 * w + 1 }, (_, j) => list[(k + j - w + N) % N])));
    const reach = around(around(shore, LOOP.widen, (a) => Math.max(...a)), LOOP.smooth, (a) => a.reduce((s, v) => s + v, 0) / a.length);
    const m = LOOP.margin;
    const clampIn = (v) => Math.max(m, Math.min(n - m, v));
    const furthest = Math.max(...CRUISE.map((c) => c.offset));
    let points = dirs.map(([dx, dz], k) => {
      // How far there is from the shore to the margin, along this ray.
      const edge = Math.min(...[dx, dz].map((d) => (d > 0 ? (n - m - c) / d : d < 0 ? (m - c) / d : Infinity)));
      let r = reach[k] + offset * Math.max(0, Math.min(1, (edge - reach[k]) / furthest));
      let x = clampIn(c + dx * r), z = clampIn(c + dz * r);
      while (!this.#open(x, z, room, draft)) {
        r += 0.25;
        const nx = clampIn(c + dx * r), nz = clampIn(c + dz * r);
        if (nx === x && nz === z) break; // at the map's edge
        x = nx;
        z = nz;
      }
      return { x, z };
    });
    // Smoothed, and spaced evenly.
    points = points.map((_, k) => {
      let x = 0, z = 0;
      for (let j = -3; j <= 3; j++) {
        const p = points[(k + j + N) % N];
        x += p.x;
        z += p.z;
      }
      return { x: x / 7, z: z / 7 };
    });
    const cum = [0];
    for (let k = 1; k <= N; k++) cum.push(cum[k - 1] + Math.hypot(points[k % N].x - points[k - 1].x, points[k % N].z - points[k - 1].z));
    return { points, cum, length: cum[N] };
  }

  /** Whether there's open water at (x, z), `room` tiles round it, deep enough for `draft`, away from the coast's towns and cove. */
  #open(x, z, room, draft) {
    const n = this.town.world.size;
    const deep = WATER_LEVEL - draft;
    for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) {
      const px = x + dx * room, pz = z + dz * room;
      if (px < 1 || pz < 1 || px > n - 1 || pz > n - 1) return false;
      if (this.town.world.getTile(Math.floor(px), Math.floor(pz))?.water !== WATER.sea) return false;
      if (this.waterAt(px, pz) == null || this.town.floorAt(px, pz) > deep) return false;
    }
    for (const s of this.town.coast?.sites || []) {
      const ox = x - s.origin.x, oz = z - s.origin.z;
      const u = ox * s.along.x + oz * s.along.z, v = ox * s.inland.x + oz * s.inland.z;
      if (u > -KEEP_OFF.along && u < s.length + KEEP_OFF.along && v > -KEEP_OFF.out) return false;
    }
    return true;
  }

  /** The boat a pick (Town.pickOf's { part: 'boat', boat }) points at, or null. */
  boatOf(pick) {
    return pick?.part === "boat" ? this.boats[pick.boat]?.object || null : null;
  }

  /** Takes the helm of the boat a pick points at. Returns whether it could. */
  sail(pick) {
    this.stop({ quiet: true });
    const b = this.boats[pick?.boat];
    if (pick?.part !== "boat" || !b) return false;
    b.cruising = false; // yours now, till the tidy-up sends it off again
    this.steered = b;
    this.boat = b.object;
    this.held.clear();
    this.iso.keys.clear(); // a key held as you start would pan on
    this.help.hidden = false;
    return true;
  }

  /** Lets go of the helm: the boat drifts to a stop where it is. */
  stop() {
    if (!this.boat) return;
    this.boat = this.steered = null;
    this.held.clear();
    this.help.hidden = true;
  }

  /** Moves the boats: the one you steer from the keys held, the others drifting to rest; all riding the swell. `night` (0 to 1) lights their lamps. */
  update(dt, night = 0) {
    this.clock += dt;
    BOAT_LAMPS.red.emissiveIntensity = BOAT_LAMPS.green.emissiveIntensity = BOAT_LAMPS.white.emissiveIntensity = 0.2 + night * 2.5;
    BOAT_LAMPS.window.emissiveIntensity = night * 1.2;
    if (!this.boats.length) return;
    // Panning the view lets go: the camera is yours again.
    if (this.boat && this.iso.drag?.moved) this.stop();
    for (const b of this.boats) {
      if (b === this.steered) this.#steer(b, dt, this.held);
      else if (b.cruising) this.#cruise(b, dt);
      else this.#steer(b, dt, null);
    }
    if (!this.steered) return;
    // The camera after it.
    const t = this.iso.target, p = this.steered.at;
    const f = 1 - Math.exp(-FOLLOW * dt);
    this.iso.lookAt(t.x + (p.x - t.x) * f, t.z + (p.z - t.z) * f);
  }

  /** Steers boat `b` from the keys `held` (null: nobody's at its helm), moves it, and places it. */
  #steer(b, dt, held) {
    const h = b.handling;
    const k = held || new Set();
    const throttle = (k.has("ahead") ? 1 : 0) - (k.has("astern") ? 1 : 0);
    const rudder = (k.has("left") ? 1 : 0) - (k.has("right") ? 1 : 0);
    const v = b.velocity;
    const resting = !held && v.lengthSq() < 1e-6 && Math.abs(b.turning) < 1e-4;
    if (!resting) {
      const ease = (rate) => 1 - Math.exp(-rate * dt);
      // Turning: with the rudder, the more the faster it's going (none at a
      // standstill, but for the bow thrusters'), the other way going astern.
      let along = v.x * Math.sin(b.yaw) + v.z * Math.cos(b.yaw);
      const way = Math.min(1, Math.abs(along) / (0.4 * h.top));
      const want = rudder * (h.spot + (h.turn - h.spot) * way) * (along < -0.02 ? -1 : 1);
      b.turning += (want - b.turning) * ease(3);
      const yaw = b.yaw + b.turning * dt;
      if (this.#fits(b, b.at.x, b.at.z, yaw)) b.yaw = yaw;
      else b.turning = 0;

      // Pushed along its heading, sliding less and less sideways.
      const ahead = new THREE.Vector3(Math.sin(b.yaw), 0, Math.cos(b.yaw));
      const right = new THREE.Vector3(-Math.cos(b.yaw), 0, Math.sin(b.yaw));
      along = v.dot(ahead);
      let across = v.dot(right);
      const top = h.top * this.#sailing(b);
      if (throttle > 0) along = along < top ? Math.min(top, along + h.accel * dt) : Math.max(top, along - h.coast * dt);
      else if (throttle < 0) along = Math.max(-h.back, along - h.accel * (along > 0 ? 1.5 : 1) * dt);
      else along -= Math.sign(along) * Math.min(Math.abs(along), h.coast * dt);
      across *= Math.exp(-h.grip * dt);
      v.copy(ahead).multiplyScalar(along).addScaledVector(right, across);
      if (v.lengthSq() < 1e-8) v.set(0, 0, 0);

      // Moving: stopped by the shore, a bridge or another boat, sliding along it.
      const dx = v.x * dt, dz = v.z * dt;
      if (dx || dz) {
        if (this.#fits(b, b.at.x + dx, b.at.z + dz, b.yaw)) b.at.x += dx, b.at.z += dz;
        else if (dx && this.#fits(b, b.at.x + dx, b.at.z, b.yaw)) b.at.x += dx, v.z = 0;
        else if (dz && this.#fits(b, b.at.x, b.at.z + dz, b.yaw)) b.at.z += dz, v.x = 0;
        else {
          if (v.length() > 0.4) this.#bump(b, Math.sign(along));
          v.multiplyScalar(-BUMP);
        }
      }
      this.#ripple(b, dt);
    }
    this.#place(b, dt);
  }

  /** Sails boat `b` on along its loop, slowing to give way to the boat you steer if it's ahead. */
  #cruise(b, dt) {
    const { path, speed, way } = b.cruise;
    let want = speed;
    // It stops for any boat just ahead: the one you're steering, or another
    // sailing round where the sea's too narrow for their loops to keep apart
    // (they all go the same way round, so one waits behind another).
    for (const o of this.boats) {
      if (o === b || !(o === this.steered || o.cruising)) continue;
      const dx = o.at.x - b.at.x, dz = o.at.z - b.at.z;
      const ahead = dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw);
      const side = Math.abs(dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw));
      if (ahead > 0 && ahead < (b.spec.length + o.spec.length) / 2 + 1.2 && side < (b.spec.width + o.spec.length) / 2 + 0.3) want = 0;
    }
    const accel = b.handling.accel;
    b.cruiseSpeed += THREE.MathUtils.clamp(want - b.cruiseSpeed, -2 * accel * dt, accel * dt);
    b.s = (((b.s + way * b.cruiseSpeed * dt) % path.length) + path.length) % path.length;
    const p = sample(path, b.s), q = sample(path, b.s + way * Math.max(0.8, b.spec.length * 0.6));
    const turn = angleOff(Math.atan2(q.x - p.x, q.z - p.z), b.yaw) * (1 - Math.exp(-3 * dt));
    b.turning = dt ? turn / dt : 0;
    b.yaw += turn;
    b.at.set(p.x, 0, p.z);
    b.velocity.set(Math.sin(b.yaw), 0, Math.cos(b.yaw)).multiplyScalar(b.cruiseSpeed);
    this.#ripple(b, dt);
    this.#place(b, dt);
  }

  /** How much of its top speed it makes on its heading: the sailboat's by the wind, the others all of it. */
  #sailing(b) {
    if (b.kind !== "sailboat" || !this.wind?.lengthSq()) return 1;
    const off = Math.abs(angleOff(b.yaw, this.#windFrom()));
    return SAIL.irons + (1 - SAIL.irons) * THREE.MathUtils.smoothstep(off, 0.4, SAIL.reach);
  }

  /** The way the wind comes from, as a heading (radians from +Z). */
  #windFrom() {
    return Math.atan2(-this.wind.x, -this.wind.z);
  }

  /** Puts boat `b` where it is, riding the swell, leaning into its turn, its bow up with its speed; the sailboat's boom swung away from the wind. */
  #place(b, dt) {
    const { object, spec, handling: h } = b;
    const small = Math.min(1, 0.6 / spec.length); // the ship hardly rocks
    const w = (2 * Math.PI) / SWELL.period, t = this.clock + b.phase;
    const along = b.velocity.x * Math.sin(b.yaw) + b.velocity.z * Math.cos(b.yaw);
    const fast = Math.min(1, Math.max(0, along) / h.top);
    const ease = 1 - Math.exp(-3 * dt);
    b.pitch += (-h.lift * fast - b.pitch) * ease;
    b.roll += (h.lean * b.turning * Math.min(1, Math.abs(along) / h.top) - b.roll) * ease;
    object.position.set(b.at.x, WATER_LEVEL + Math.sin(t * w) * SWELL.rise * (0.4 + small), b.at.z);
    // At anchor, swinging slowly round it.
    const sway = b.anchored && b !== this.steered ? Math.sin(this.clock * SWAY.speed + b.phase) * SWAY.angle : 0;
    object.rotation.set(b.pitch + Math.sin(t * w * 0.8 + 1) * SWELL.rock * small * 0.5, b.yaw + sway, b.roll + Math.sin(t * w * 1.1) * SWELL.rock * small, "YXZ");
    if (b.kind === "sailboat" && this.wind?.lengthSq()) {
      // The boom out on the side away from the wind, further the more it's behind.
      const off = angleOff(b.yaw, this.#windFrom()); // + when the wind's on its right (it's heading left of it)
      const swing = -Math.sign(off || 1) * Math.min(SAIL.swing, Math.max(0.15, Math.abs(off) * 0.6));
      object.traverse((o) => {
        if (o.userData.boom) o.rotation.y += (swing - o.rotation.y) * (dt ? 1 - Math.exp(-2 * dt) : 1);
      });
    }
  }

  /** A splash at its bow, where it hit something. */
  #bump(b, way) {
    const L = b.spec.length / 2 * (way < 0 ? -1 : 1);
    this.wake.splash(b.at.x + Math.sin(b.yaw) * L, WATER_LEVEL, b.at.z + Math.cos(b.yaw) * L, Math.min(1, b.velocity.length() / 3));
  }

  /** Rings spreading out behind it as it goes, bigger behind a bigger boat. */
  #ripple(b, dt) {
    const speed = b.velocity.length();
    if (speed < 0.05) return;
    b.rippled += dt;
    const every = WAKE.every * Math.max(1, b.spec.length / 0.5); // a big boat's further apart, as big as they are
    if (b.rippled < (speed > WAKE.fast ? every : 0.6)) return;
    b.rippled = 0;
    const back = b.spec.length * 0.48;
    const size = b.spec.width * 1.1;
    this.wake.ring(b.at.x - Math.sin(b.yaw) * back, WATER_LEVEL, b.at.z - Math.cos(b.yaw) * back, size, Math.min(1, 0.3 + speed / 2));
  }

  /** Points round boat `b`'s hull at (x, z), heading `yaw`: along each side and at its bow and stern. */
  #hull(b, x, z, yaw, out = []) {
    const { length, width } = b.spec;
    const s = Math.sin(yaw), c = Math.cos(yaw);
    const n = Math.max(2, Math.ceil(length / 0.25));
    out.length = 0;
    const add = (lx, lz) => out.push([x + lx * c + lz * s, z - lx * s + lz * c]);
    for (let i = 0; i <= n; i++) {
      const lz = -length / 2 + (i / n) * length * 0.85;
      add(-width / 2, lz);
      add(width / 2, lz);
    }
    add(0, length / 2);
    add(0, -length / 2);
    return out;
  }

  /** Whether boat `b` fits at (x, z) heading `yaw`: all of it on water deep enough, in the map, and clear of the other boats. */
  #fits(b, x, z, yaw) {
    const n = this.town.world.size;
    const deep = WATER_LEVEL - b.spec.draft;
    const points = this.#hull(b, x, z, yaw);
    for (const [px, pz] of points) {
      if (px < EDGE || pz < EDGE || px > n - EDGE || pz > n - EDGE) return false;
      if (this.waterAt(px, pz) == null || this.town.floorAt(px, pz) > deep) return false;
    }
    // The quays and pontoons.
    for (const q of this.town.coast?.solids || []) {
      if (Math.hypot(q.x - x, q.z - z) > b.spec.length / 2 + q.hx + q.hz) continue;
      for (const [px, pz] of points) {
        const dx = px - q.x, dz = pz - q.z;
        if (Math.abs(dx * q.ax.x + dz * q.ax.z) < q.hx + 0.02 && Math.abs(dx * q.az.x + dz * q.az.z) < q.hz + 0.02) return false;
      }
    }
    for (const o of this.boats) {
      if (o === b || Math.hypot(o.at.x - x, o.at.z - z) > (o.spec.length + b.spec.length) / 2 + 0.2) continue;
      if (points.some(([px, pz]) => inside(o.at.x, o.at.z, o.yaw, o.spec, px, pz))) return false;
      if (this.#hull(o, o.at.x, o.at.z, o.yaw).some(([px, pz]) => inside(x, z, yaw, b.spec, px, pz))) return false;
    }
    return true;
  }

  /**
   * Where to moor them: in the sea off the coast nearest the towns' middle
   * (the map's, with no town), each with room round it (MOORINGS) and apart
   * from the others, lying along the coast.
   */
  #moorings() {
    const world = this.town.world, n = world.size;
    // How far each tile is from anything that isn't sea (or the map's edge).
    const far = new Float32Array(n * n).fill(Infinity);
    const queue = [];
    for (const tile of world.tiles) {
      const i = tile.z * n + tile.x;
      const edge = tile.x === 0 || tile.z === 0 || tile.x === n - 1 || tile.z === n - 1;
      if (tile.water !== WATER.sea || edge) {
        far[i] = 0;
        queue.push(i);
      }
    }
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q], x = i % n, z = (i - x) / n;
      for (const [dx, dz, d] of [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.41], [1, -1, 1.41], [-1, 1, 1.41], [-1, -1, 1.41]]) {
        const a = x + dx, c = z + dz;
        if (a < 0 || c < 0 || a >= n || c >= n) continue;
        const j = c * n + a;
        if (far[j] > far[i] + d) {
          far[j] = far[i] + d;
          queue.push(j);
        }
      }
    }
    const middle = this.town.center || { x: n / 2, z: n / 2 };
    const spots = [];
    const tiles = [...far.keys()].filter((i) => far[i] >= 1.5).sort((a, b) => dist(a) - dist(b));
    function dist(i) {
      const x = i % n;
      return Math.hypot(x + 0.5 - middle.x, (i - x) / n + 0.5 - middle.z);
    }
    for (const { kind, room } of MOORINGS) {
      const spec = BOATS[kind];
      const probe = { spec, at: new THREE.Vector3() };
      for (const i of tiles) {
        if (far[i] < room) continue;
        const x = (i % n) + 0.5, z = Math.floor(i / n) + 0.5;
        if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < APART + (BOATS[s.kind].length + spec.length) / 2)) continue;
        // Side by side along the coast, their bows out to sea (away from the
        // island's middle), ready to head out; along the coast if there's no room.
        const out = Math.atan2(x - n / 2, z - n / 2);
        const yaw = [0, Math.PI / 2, -Math.PI / 2].map((turn) => out + turn).find((y) => this.#fitsAlone(probe, x, z, y));
        if (yaw === undefined) continue;
        spots.push({ kind, x, z, yaw });
        break;
      }
    }
    return spots;
  }

  /** Whether a boat would fit there, before the others are moored. */
  #fitsAlone(b, x, z, yaw) {
    const boats = this.boats;
    this.boats = [];
    const fits = this.#fits(b, x, z, yaw);
    this.boats = boats;
    return fits;
  }
}

/** Whether (px, pz) is inside the hull of a boat of `spec` at (x, z) heading `yaw` (as a box round it, a little larger). */
function inside(x, z, yaw, spec, px, pz) {
  const dx = px - x, dz = pz - z, s = Math.sin(yaw), c = Math.cos(yaw);
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  return Math.abs(lx) < spec.width / 2 + 0.03 && Math.abs(lz) < spec.length / 2 + 0.03;
}

/** The point `s` tiles along a loop (#loop's), round and round. */
function sample({ points, cum, length }, s) {
  s = ((s % length) + length) % length;
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= s) lo = mid;
    else hi = mid;
  }
  const a = points[lo % points.length], b = points[hi % points.length];
  const f = (s - cum[lo]) / Math.max(1e-6, cum[hi] - cum[lo]);
  return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f };
}

/** How far heading `yaw` is from heading `from`, -π to π (+ turning left of it). */
function angleOff(yaw, from) {
  const d = yaw - from;
  return Math.atan2(Math.sin(d), Math.cos(d));
}
