// (Rodin) Driving a car round the City: pick a car, click Drive on its card,
// and steer it anywhere with the arrow keys (or WASD), the camera following.
// Esc (or Park), or dragging the view away, puts it back where it was parked.
//
// The car you drive is a copy of the parked one (sharing its geometry and
// materials), which hides while you drive. It's a cannon-es vehicle
// (physics.js's world): a box on four wheels with springs, so it rolls up
// and down the hills, hops off a crest and lands, and shoves whatever it
// hits with its weight. It steers like a toy, though: while its wheels are
// on the ground it turns at the rate you ask and doesn't skid, as the
// scripted cars did, since real tyres made it slide wide and keep turning
// after you let go. It's slower off the roads, and your convertible
// (convertible.js) is faster than the rest; a farm's tractor is slow but no
// slower off the road, and its pickup does better there (tractor.js). Hold Space to drift: the back
// swings out round the front wheels and it takes the corner tighter, its
// back tyres leaving skid marks (skids.js); through a field, all four leave
// muddy ruts. It can drive into the sea, a
// lake or a river: it wades slowly through the shallows, and where it's deep
// it floats and paddles like a boat, leaving rings on the water behind it
// and splashing when it lands in it (water.js). Tipped over, it rights itself
// after a moment. While you drive, the arrow keys, WASD and Space are the
// car's, not the camera's; Q / E still turn the view, C switches to the
// view from behind the car (chase.js) and back, and H turns the high beams
// on and off (lights.js). Its brake lights come on while you brake.
import * as THREE from "three";
import * as CANNON from "cannon-es";
import { Physics, S, GROUP, GRAVITY } from "./physics.js";
import { RUTS, Skids } from "./skids.js";
import { Wake } from "./water.js";
import { Chase } from "./chase.js";

// How the cars drive, in tiles: top speeds (a second), speeding up, braking
// and coasting to a stop (a second, a second), and how fast it turns at
// speed (radians a second). A car's userData.drive can change any of them.
const SPEED = { forward: 2.6, offRoad: 1.7, reverse: 1.1 };
const ACCEL = 3.2;
const BRAKE = 7;
const DRAG = 1.6;
const STEER = 2.6;
const TURNS_FROM = 0.8; // below this speed (tiles a second) it turns slower, standing still not at all
// On the ground: how fast its turning catches up with the keys, and how fast
// it stops sliding sideways (bumped, or landing askew). Per second.
const GRIP = { turn: 25, side: 12 };
// Drifting (Space held): the way it goes turns `tight` times sharper than
// gripping, keeping its speed but for `drag` (tiles a second, a second),
// while its back swings out till its nose points `angle` radians into the
// turn, getting there at `swing` (a second). It pivots on its front wheels,
// so it's the back that slides. Below `from` (tiles a second) there's
// nothing to drift with. Its back tyres leave marks while it slides more
// than `marks` radians off its nose.
const DRIFT = { tight: 1.35, angle: 0.5, swing: 7, drag: 0.6, from: 1, marks: 0.12 };
// In the air, gravity pulls it down this many times harder: flying off a
// crest at full speed, real gravity throws a toy car five times its height.
const AIR_PULL = 3;
// In the water: it floats with `float` of its body's box under water, the
// water damping its bobbing (`bob`) and its rocking (`spin`), per second.
// Afloat (in the water, its wheels off the bed), it paddles: up to `swim` (tiles a second), speeding up at `accel`, turning
// `steer` as fast as on land and held to its way by its `keel` (per second);
// let go, and the water slows it at `drag`. Wading, its wheels on the bed,
// it's no faster than `wade`. A ring spreads behind it every `ring` seconds.
// Near the bank it's kept `clear` (tiles) above the bed, as if on its
// wheels, so it rides up the bank rather than running into it.
const WATER = { float: 0.5, bob: 4, spin: 2.5, clear: 0.05, swim: 0.9, accel: 1.4, steer: 0.6, keel: 4, drag: 1.4, wade: 1, ring: 0.2 };

// The car in the physics world, in metres (car.js's cars are about 0.3 tiles
// long and 0.14 wide): a box riding 0.6 m up on its springs, its middle 0.9 m
// above the ground under it. Its weight sits low, 0.35 m up (a toy's, not a
// real car's), so it doesn't tip over in every turn.
const CHASSIS = { mass: 1200, half: new CANNON.Vec3(0.65, 0.3, 1.5), middle: 0.9, weight: 0.35 };
// Its springs, from where the wheels hang off the car to their middles:
// 0.33 m with the car standing on them. Stiff and not damped much, so a
// landing bounces it a beat or two (a spring's sway: about 2.7 a second).
// Squashed `travel` short of their rest length they bottom out, and the
// ground stops the car dead (BUMP).
const SPRING = 70;
const WHEEL = {
  radius: 0.27,
  x: 0.6,
  z: 0.95,
  sits: 0.33,
  stiffness: SPRING,
  // Long enough that, squashed by the car's weight (GRAVITY / 4 / stiffness),
  // the springs hold it at its height.
  restLength: 0.33 + GRAVITY / (4 * SPRING),
  travel: 0.2,
  damping: { squash: 2.9, spring: 2.1 },
};
const BUMP = 0.3; // how much of its speed into the ground it bounces back with, bottomed out
// Keeping it on its wheels, as a toy car would: how hard it's turned back
// toward the ground's slope (or upright, in the air), and how fast its
// pitching and rolling die down on the ground. Per second.
const STEADY = { ground: 14, air: 3, damp: 6 };
const ON_ROAD = 0.012; // the asphalt's top (road.js): the car's picture sits this much above its body's ground
const UPRIGHT_AFTER = 1.2; // seconds on its side or roof before it's put back on its wheels
const FOLLOW = 6; // how fast the camera catches up, per second
const KEYS = {
  ArrowUp: "up", KeyW: "up",
  ArrowDown: "down", KeyS: "down",
  ArrowLeft: "left", KeyA: "left",
  ArrowRight: "right", KeyD: "right",
  Space: "drift",
};
const FORWARD = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);

export class Driver {
  /**
   * `town` and `iso` are the City's; the car is driven in `scene`; the help
   * (and the Park button) shows in `container`. `onStop()` is called when
   * you stop driving.
   */
  constructor({ town, iso, scene, container, onStop = () => {} }) {
    this.town = town;
    this.iso = iso;
    this.onStop = onStop;
    this.group = new THREE.Group();
    this.group.name = "driving";
    scene.add(this.group);
    this.physics = new Physics(town, scene);
    this.skids = new Skids(this.group);
    this.ruts = new Skids(this.group, RUTS); // every tyre's, through a field
    this.rutShape = undefined; // the town's shape the ruts are in
    this.wake = new Wake(this.group);
    this.wet = 0; // how much of its body is under water, 0 to 1
    this.rippled = 0; // seconds since its last ring
    this.pick = null; // what was picked: the parked car (Town.pickOf)
    this.parked = null; // the parked car, hidden while you drive
    this.car = null; // the copy you drive
    this.vehicle = null; // its physics
    this.wheels = []; // its wheels' meshes, moved on their springs
    this.tipped = 0; // seconds it's been on its side or roof
    this.held = new Set();
    this.chase = new Chase({ town, scene, solid: town.world.objects }); // the view from behind it
    this.highBeams = false; // kept from one drive to the next

    this.help = document.createElement("div");
    this.help.className = "city-drive-help";
    this.help.hidden = true;
    this.help.innerHTML = `<span><kbd>↑</kbd><kbd>↓</kbd> drive · <kbd>←</kbd><kbd>→</kbd> steer · <kbd>Space</kbd> drift</span><button type="button" class="btn btn-secondary btn-xs" data-drive-beams>High beams <kbd>H</kbd></button><button type="button" class="btn btn-secondary btn-xs" data-drive-view></button><button type="button" class="btn btn-secondary btn-xs" data-drive-park>Park <kbd>Esc</kbd></button>`;
    this.help.querySelector("[data-drive-park]").addEventListener("click", () => this.stop());
    this.viewButton = this.help.querySelector("[data-drive-view]");
    this.viewButton.addEventListener("click", (e) => {
      this.toggleView();
      e.currentTarget.blur(); // Space on a focused button would press it, not drift
    });
    this.#labelView();
    this.beamsButton = this.help.querySelector("[data-drive-beams]");
    this.beamsButton.addEventListener("click", (e) => {
      this.toggleBeams();
      e.currentTarget.blur();
    });
    this.#labelBeams();
    container.appendChild(this.help);

    // In the capture phase, so ahead of the camera's keys and the page's
    // (Esc closes a card): while you drive, the arrows, WASD, Space and Esc
    // are the car's (so Space + drag doesn't pan; a right or middle drag does).
    const typing = (e) => e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input, textarea, select, [contenteditable]");
    window.addEventListener("keydown", (e) => {
      if (!this.car || typing(e)) return;
      if (e.code === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        this.stop();
        return;
      }
      if (e.code === "KeyC") {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) this.toggleView();
        return;
      }
      if (e.code === "KeyH") {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) this.toggleBeams();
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

  get driving() {
    return !!this.car;
  }

  /** Switches between the view from above and the one from behind the car. */
  toggleView() {
    this.chase.toggle();
    this.#labelView();
  }

  /** Turns the high beams on or off. */
  toggleBeams() {
    this.highBeams = !this.highBeams;
    if (this.car) this.car.userData.highBeams = this.highBeams;
    this.#labelBeams();
  }

  #labelBeams() {
    this.beamsButton.setAttribute("aria-pressed", String(this.highBeams));
  }

  /** The help's view button: the view it switches to. */
  #labelView() {
    this.viewButton.innerHTML = `${this.chase.on ? "From above" : "From behind"} <kbd>C</kbd>`;
  }

  /** Starts driving the car a pick points at. Returns whether it could. */
  drive(pick) {
    this.stop({ quiet: true });
    const parked = this.#parkedCar(pick);
    if (!parked) return false;
    if (this.physics.sync()) this.skids.clear();
    parked.updateWorldMatrix(true, false);
    const position = new THREE.Vector3(), quaternion = new THREE.Quaternion(), scale = new THREE.Vector3();
    parked.matrixWorld.decompose(position, quaternion, scale);
    const car = parked.clone();
    this.wheels = this.#wheelsOf(car);
    car.scale.copy(scale);
    car.userData.highBeams = this.highBeams;
    this.group.add(car);
    this.car = car;
    this.pick = pick;
    this.parked = parked;
    parked.visible = false;
    this.#build(position, quaternion);
    this.held.clear();
    this.iso.keys.clear(); // an arrow held as you start would pan on
    this.help.hidden = false;
    this.#place();
    return true;
  }

  /** Puts the car back where it was parked. */
  stop({ quiet = false } = {}) {
    if (!this.car) return;
    this.vehicle.removeFromWorld(this.physics.world);
    this.vehicle = null;
    this.group.remove(this.car); // its geometry and materials are the parked car's: kept
    this.car = null;
    this.wheels = [];
    this.wet = 0;
    this.splashed = false;
    if (this.parked) this.parked.visible = true;
    this.parked = null;
    this.pick = null;
    this.held.clear();
    this.help.hidden = true;
    if (!quiet) this.onStop();
  }

  /** Drives the car, from the keys held, moves the world on, and the camera after it. Call every frame. */
  update(dt) {
    if (!this.car && !this.physics.busy) return;
    // A rebuilt town clears what was knocked about, and the skid marks (parked, too).
    if (this.physics.sync()) this.skids.clear();
    if (!this.car) {
      if (this.physics.moving) this.physics.step(dt); // what's still tumbling, after you park
      return;
    }
    // Panning the view (Space + drag, or a right or middle drag) parks the
    // car: the camera is yours again, not following it.
    if (this.iso.drag?.moved) {
      this.stop();
      return;
    }
    // The town is rebuilt when its data changes: hide its new parked car.
    const parked = this.#parkedCar(this.pick);
    if (parked !== this.parked) {
      if (parked) parked.visible = false;
      this.parked = parked;
    }

    const drifting = this.#control(dt);
    this.#steady(dt);
    this.#float(dt);
    const p = this.car.position;
    this.physics.step(dt, p);
    this.#ripple(dt);
    this.#bumpStop();
    this.#recover(dt);
    this.#place();
    this.#skid(drifting);
    this.#rut();

    // The camera after it.
    const t = this.iso.target;
    const k = Math.min(1, FOLLOW * dt);
    this.iso.lookAt(t.x + (p.x - t.x) * k, t.z + (p.z - t.z) * k);
  }

  /** The car's speed along its nose, in tiles a second (negative backing up). */
  get speed() {
    if (!this.vehicle) return 0;
    const b = this.vehicle.chassisBody;
    const nose = b.quaternion.vmult(new CANNON.Vec3(0, 0, 1));
    return b.velocity.dot(nose) / S;
  }

  /** The keys held, as the engine's push, the brakes and its turning. Returns whether it's drifting. */
  #control(dt) {
    const { up, down, left, right, drift } = Object.fromEntries([...this.held].map((k) => [k, true]));
    const go = { ...SPEED, accel: ACCEL, steer: STEER, ...this.car.userData.drive };
    const b = this.vehicle.chassisBody;
    const nose = b.quaternion.vmult(new CANNON.Vec3(0, 0, 1));
    const side = b.quaternion.vmult(new CANNON.Vec3(1, 0, 0));
    const roof = b.quaternion.vmult(new CANNON.Vec3(0, 1, 0));
    const v = this.speed;
    const across = b.velocity.dot(side) / S; // sliding sideways, tiles a second
    const grounded = this.vehicle.wheelInfos.filter((w) => w.isInContact).length >= 2;
    // Drifting while Space is held and it's going forward fast enough.
    const drifting = !!drift && grounded && v > 0 && Math.hypot(v, across) > DRIFT.from;
    const pace = drifting ? Math.hypot(v, across) : v; // how fast it's going, for its top speed
    const afloat = !grounded && this.wet > 0;
    let top = this.physics.onRoad(this.car.position.x, this.car.position.z) ? go.forward : go.offRoad;
    if (this.wet > 0) top = Math.min(top, afloat ? WATER.swim : WATER.wade);
    const accel = afloat ? WATER.accel : go.accel;
    let push = 0, brake = 0; // tiles a second, a second
    if (up && !down) {
      if (v < -0.05) brake = BRAKE;
      else if (pace < top) push = accel;
      else brake = this.wet > 0 ? WATER.drag : DRAG; // faster than it may go here (just off the road, or in the water)
    } else if (down && !up) {
      if (v > 0.05) brake = afloat ? WATER.drag : BRAKE;
      else if (v > -Math.min(go.reverse, top)) push = -accel;
    } else brake = this.wet > 0 ? WATER.drag : DRAG;
    if (drifting) brake = Math.max(brake, DRIFT.drag);
    // Its brake lights: on while you press against the way it's going.
    this.car.userData.braking = (up && !down && v < -0.05) || (down && !up && v > 0.05);
    // The engine and the brakes push the car at its middle, along its nose,
    // while its wheels are on the ground: pushed at the tyres, as cannon-es
    // does, a toy car this quick would pull wheelies and stand on its nose.
    // The wheels are only springs (no grip of their own, see #build).
    if (!this.vehicle.wheelInfos.some((w) => w.isInContact) && !this.wet) b.velocity.y -= (AIR_PULL - 1) * GRAVITY * dt;
    if (afloat) {
      this.#paddle(dt, push, brake, (left ? 1 : 0) - (right ? 1 : 0), go.steer);
      return false;
    }
    if (!grounded) return false; // in the air, it flies
    // Braking stops it, no further: never past standing still. Drifting,
    // it's pushed the way it's going, not the way it points.
    const ahead = drifting ? b.velocity.unit() : nose;
    const dv = push * dt - Math.sign(pace) * Math.min(Math.abs(pace), brake * dt); // tiles a second
    b.applyImpulse(ahead.scale(dv * S * CHASSIS.mass));
    const turn = (left ? 1 : 0) - (right ? 1 : 0);
    const w = b.angularVelocity;
    const yaw = (rate) => w.vadd(roof.scale((rate - w.dot(roof)) * (1 - Math.exp(-GRIP.turn * dt))), w);
    if (drifting) {
      // Its way turns sharper than gripping would, speed kept; its nose
      // turns in past it, as far as DRIFT.angle while you steer, and back
      // in line when you don't (the other way at once, if you steer the
      // other way).
      const path = turn * go.steer * DRIFT.tight;
      const slip = -Math.atan2(across, v); // how far its nose is turned in from its way
      yaw(path + DRIFT.swing * (turn * DRIFT.angle - slip));
      new CANNON.Quaternion().setFromAxisAngle(roof, path * dt).vmult(b.velocity, b.velocity);
      // It swings round its front wheels, not its middle: the back slides out.
      b.position.vsub(side.scale((w.dot(roof) - path) * WHEEL.z * dt), b.position);
    } else {
      // Turning: at the rate the keys ask, more the faster it goes up to
      // TURNS_FROM, and the other way backing up. Let go and it goes straight.
      yaw(turn * go.steer * Math.min(1, Math.abs(v) / TURNS_FROM) * Math.sign(v));
      // Its way swings round with its nose (it doesn't drift wide in a turn),
      // and what's left sliding sideways (a knock, a skewed landing, the end
      // of a drift) dies away.
      new CANNON.Quaternion().setFromAxisAngle(roof, w.dot(roof) * dt).vmult(b.velocity, b.velocity);
      b.velocity.vsub(side.scale(b.velocity.dot(side) * (1 - Math.exp(-GRIP.side * dt))), b.velocity);
    }
    // Across a slope, the tyres hold it against gravity: it doesn't creep downhill.
    b.velocity.vadd(side.scale(GRAVITY * side.y * dt), b.velocity);
    return drifting;
  }

  /**
   * Afloat: pushed along its nose (level), turning slower than on land,
   * held to its way by the water as a keel would, and slowed by it.
   */
  #paddle(dt, push, brake, turn, steer) {
    const b = this.vehicle.chassisBody;
    const nose = b.quaternion.vmult(new CANNON.Vec3(0, 0, 1));
    const ahead = new CANNON.Vec3(nose.x, 0, nose.z);
    if (ahead.length() < 0.2) return; // nose up or down: nothing to paddle with
    ahead.normalize();
    const side = new CANNON.Vec3(ahead.z, 0, -ahead.x);
    const v = b.velocity.dot(ahead) / S;
    const dv = push * dt - Math.sign(v) * Math.min(Math.abs(v), brake * dt);
    b.velocity.vadd(ahead.scale(dv * S), b.velocity);
    const w = b.angularVelocity;
    const rate = turn * steer * WATER.steer * Math.min(1, Math.abs(v) / TURNS_FROM + 0.3) * (v < -0.05 ? -1 : 1);
    w.y += (rate - w.y) * (1 - Math.exp(-GRIP.turn * 0.4 * dt));
    b.velocity.vsub(side.scale(b.velocity.dot(side) * (1 - Math.exp(-WATER.keel * dt))), b.velocity);
  }

  /**
   * Holds it up in the water: each corner of its body's box under the
   * surface is pushed up by how deep it is (so it rights itself and rocks
   * with the corners), its bobbing and rocking damped. Sets `wet`.
   */
  #float(dt) {
    const b = this.vehicle.chassisBody;
    const x = b.position.x / S, z = b.position.z / S;
    const level = this.physics.waterAt(x, z);
    if (level === null) {
      this.wet = 0;
      return;
    }
    const surface = level * S;
    const { half } = CHASSIS;
    const bottom = CHASSIS.middle - CHASSIS.weight - half.y, height = 2 * half.y;
    // Enough to hold its weight with `float` of the box under.
    const lift = (CHASSIS.mass * GRAVITY) / (4 * WATER.float * height);
    let under = 0;
    for (const [cx, cz] of [[half.x, half.z], [-half.x, half.z], [half.x, -half.z], [-half.x, -half.z]]) {
      const r = b.quaternion.vmult(new CANNON.Vec3(cx, bottom, cz));
      const depth = Math.min(height, Math.max(0, surface - (b.position.y + r.y)));
      if (!depth) continue;
      under += depth / height / 4;
      const pointV = b.velocity.vadd(b.angularVelocity.cross(r));
      const up = lift * depth - (CHASSIS.mass / 4) * WATER.bob * pointV.y * (depth / height);
      b.applyImpulse(new CANNON.Vec3(0, up * dt, 0), r);
    }
    this.wet = under;
    if (under) b.angularVelocity.scale(Math.exp(-WATER.spin * under * dt), b.angularVelocity);
    // Up the bank: never lower than its wheels would hold it over the bed
    // under its middle, nose or tail.
    const nose = b.quaternion.vmult(new CANNON.Vec3(0, 0, 1));
    const reach = half.z / S;
    const bed = Math.max(this.town.floorAt(x, z), this.town.floorAt(x + nose.x * reach, z + nose.z * reach), this.town.floorAt(x - nose.x * reach, z - nose.z * reach));
    const low = b.position.y / S + bottom / S - (bed + WATER.clear); // tiles above where it should be at least
    if (low < 0) b.velocity.y = Math.max(b.velocity.y, -low * S * 8);
  }

  /** Rings on the water behind it as it goes (and now and then as it bobs), and a splash as it lands in it. */
  #ripple(dt) {
    const b = this.vehicle.chassisBody;
    const was = this.splashed;
    this.splashed = this.wet > 0;
    if (!this.wet) return;
    const level = this.physics.waterAt(b.position.x / S, b.position.z / S);
    const x = b.position.x / S, z = b.position.z / S;
    if (!was && b.velocity.y < -2) this.wake.splash(x, level, z, Math.min(1, -b.velocity.y / 14));
    const speed = Math.hypot(b.velocity.x, b.velocity.z) / S;
    this.rippled += dt;
    if (this.rippled < (speed > 0.15 ? WATER.ring : 0.9)) return;
    this.rippled = 0;
    const nose = b.quaternion.vmult(new CANNON.Vec3(0, 0, 1));
    this.wake.ring(x - (nose.x * 0.12), level, z - (nose.z * 0.12), 0.18, Math.min(1, 0.35 + speed / 1.5));
  }

  /** The back tyres' skid marks, while it slides sideways on the ground. */
  #skid(drifting) {
    const b = this.vehicle.chassisBody;
    const side = b.quaternion.vmult(new CANNON.Vec3(1, 0, 0));
    const across = b.velocity.dot(side) / S, v = this.speed;
    const sliding = Math.hypot(v, across) > DRIFT.from / 2 && Math.abs(Math.atan2(across, Math.abs(v))) > DRIFT.marks;
    for (const i of [2, 3]) {
      const wheel = this.vehicle.wheelInfos[i];
      if (!(drifting || sliding) || !wheel.isInContact) {
        this.skids.mark(i, null);
        continue;
      }
      const hit = wheel.raycastResult;
      const at = new THREE.Vector3(hit.hitPointWorld.x, hit.hitPointWorld.y, hit.hitPointWorld.z).divideScalar(S);
      if (this.physics.onRoad(at.x, at.z)) at.y += ON_ROAD;
      this.skids.mark(i, at, new THREE.Vector3(hit.hitNormalWorld.x, hit.hitNormalWorld.y, hit.hitNormalWorld.z));
    }
  }

  /**
   * Its tyres' muddy ruts through a field (corn.js's), kept as long as the
   * fields are: till you tidy up, or the countryside changes.
   */
  #rut() {
    if (this.town.shape !== this.rutShape) {
      this.rutShape = this.town.shape;
      this.ruts.clear();
    }
    const moving = Math.abs(this.speed) > 0.05;
    this.vehicle.wheelInfos.forEach((wheel, i) => {
      const hit = wheel.raycastResult;
      const at = wheel.isInContact && moving && new THREE.Vector3(hit.hitPointWorld.x, hit.hitPointWorld.y, hit.hitPointWorld.z).divideScalar(S);
      if (!at || this.town.world.getTile(Math.floor(at.x), Math.floor(at.z))?.type !== "cornfield") return void this.ruts.mark(i, null);
      at.y += this.town.corn?.crushedAt(at.x, at.z) || 0; // over the crop it crushed
      this.ruts.mark(i, at, new THREE.Vector3(hit.hitNormalWorld.x, hit.hitNormalWorld.y, hit.hitNormalWorld.z));
    });
  }

  /**
   * Leans the car back toward the ground's slope under its wheels (upright,
   * in the air), and damps its pitching and rolling while it's on the ground,
   * so a hill or a kerb doesn't flip it. A hard enough knock still can.
   */
  #steady(dt) {
    const b = this.vehicle.chassisBody;
    const up = b.quaternion.vmult(new CANNON.Vec3(0, 1, 0));
    const touching = this.vehicle.wheelInfos.filter((w) => w.isInContact);
    const target = new CANNON.Vec3(0, 0, 0);
    if (touching.length >= 2) for (const w of touching) target.vadd(w.raycastResult.hitNormalWorld, target);
    else target.set(0, 1, 0);
    target.normalize();
    const w = b.angularVelocity;
    // Toward the target: about the axis between the two, by the angle's sine.
    const axis = up.cross(target);
    w.vadd(axis.scale((touching.length >= 2 ? STEADY.ground : STEADY.air) * dt), w);
    // On the ground, all but its turning (about its own up) dies down.
    if (touching.length >= 2) {
      const yaw = up.scale(w.dot(up));
      const tilt = w.vsub(yaw);
      w.vsub(tilt.scale(1 - Math.exp(-STEADY.damp * dt)), w);
    }
  }

  /** On its side or roof for a moment, or fallen out of the world: back on its wheels. */
  #recover(dt) {
    const b = this.vehicle.chassisBody;
    const q = new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    const up = UP.clone().applyQuaternion(q);
    const x = b.position.x / S, z = b.position.z / S;
    const lost = b.position.y / S < this.town.floorAt(x, z) - 0.5;
    this.tipped = up.y < 0.3 ? this.tipped + dt : 0;
    if (this.tipped < UPRIGHT_AFTER && !lost) return;
    this.tipped = 0;
    const nose = FORWARD.clone().applyQuaternion(q);
    const heading = Math.atan2(nose.x, nose.z);
    b.quaternion.setFromAxisAngle(new CANNON.Vec3(0, 1, 0), heading);
    b.position.y = (this.town.floorAt(x, z) + 0.03) * S + CHASSIS.weight;
    b.velocity.setZero();
    b.angularVelocity.setZero();
  }

  /** The car's vehicle, standing where the parked car is. */
  #build(position, quaternion) {
    const chassis = new CANNON.Body({
      mass: CHASSIS.mass,
      material: this.physics.materials.car,
      collisionFilterGroup: GROUP.CAR,
      angularDamping: 0.4,
      allowSleep: false,
    });
    chassis.wild = true; // what it hits is hit (physics.js: a car driving round is a wreck)
    // The body's origin is its weight's middle; the box sits above it.
    chassis.addShape(new CANNON.Box(CHASSIS.half), new CANNON.Vec3(0, CHASSIS.middle - CHASSIS.weight, 0));
    const middle = UP.clone().applyQuaternion(quaternion).multiplyScalar(CHASSIS.weight / S + 0.01).add(position).multiplyScalar(S);
    chassis.position.set(middle.x, middle.y, middle.z);
    chassis.quaternion.set(quaternion.x, quaternion.y, quaternion.z, quaternion.w);

    const vehicle = new CANNON.RaycastVehicle({ chassisBody: chassis, indexRightAxis: 0, indexUpAxis: 1, indexForwardAxis: 2 });
    for (const [x, z] of [[WHEEL.x, WHEEL.z], [-WHEEL.x, WHEEL.z], [WHEEL.x, -WHEEL.z], [-WHEEL.x, -WHEEL.z]]) {
      vehicle.addWheel({
        radius: WHEEL.radius,
        directionLocal: new CANNON.Vec3(0, -1, 0),
        axleLocal: new CANNON.Vec3(-1, 0, 0),
        chassisConnectionPointLocal: new CANNON.Vec3(x, CHASSIS.middle - CHASSIS.half.y - CHASSIS.weight, z),
        suspensionStiffness: WHEEL.stiffness,
        suspensionRestLength: WHEEL.restLength,
        maxSuspensionTravel: WHEEL.travel,
        maxSuspensionForce: 1e6,
        dampingRelaxation: WHEEL.damping.spring,
        dampingCompression: WHEEL.damping.squash,
        // No grip: the tyres would make it skid and slew (see the top);
        // #control steers it and holds it to the road instead.
        frictionSlip: 0,
      });
    }
    const world = this.physics.world;
    vehicle.addToWorld(world);
    // The wheels ride on the ground and the blocks, not over the things
    // they hit (those, the car's body shoves).
    vehicle.world = {
      rayTest: (from, to, result) => world.raycastClosest(from, to, { skipBackfaces: true, collisionFilterMask: GROUP.BLOCK }, result),
    };
    this.vehicle = vehicle;
    this.tipped = 0;
  }

  /** The parked car a pick points at, or null (not the house, if the car's gone). */
  #parkedCar(pick) {
    const o = pick && this.town.partObject(pick);
    return o && (o.userData.part === "car" || o.userData.part === "convertible" || o.userData.farmVehicle || o.userData.ticket) ? o : null;
  }

  /** The car where its body is: the body's origin CHASSIS.weight above the ground under it. */
  #place() {
    const b = this.vehicle.chassisBody;
    const q = new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    this.car.quaternion.copy(q);
    this.car.position.set(b.position.x / S, b.position.y / S + ON_ROAD, b.position.z / S).sub(UP.clone().applyQuaternion(q).multiplyScalar(CHASSIS.weight / S));
    // Its wheels where its springs hold them: on the ground as the car
    // bounces on them, hanging down in the air.
    for (const { mesh, y, wheel } of this.wheels) {
      const length = this.vehicle.wheelInfos[wheel].suspensionLength || WHEEL.sits; // 0 till the first step
      mesh.position.y = y + (WHEEL.sits - length) / S / this.car.scale.y;
    }
  }

  /** A car's wheels (tyres and hubs: car.js's, convertible.js's and tractor.js's), each with its spring's number in #build. */
  #wheelsOf(car) {
    return car.children
      .filter((o) => o.isMesh && o.geometry?.type === "CylinderGeometry" && (o.userData.wheel || o.position.y < 0.04) && Math.abs(o.position.z) > 0.05)
      .map((mesh) => ({ mesh, y: mesh.position.y, wheel: (mesh.position.x > 0 ? 0 : 1) + (mesh.position.z > 0 ? 0 : 2) }));
  }

  /**
   * Its springs bottomed out (a hard landing): the ground stops it rather
   * than letting it sink in. It pushes back at each wheel that hit, straight
   * up off the ground, and only enough to stop that wheel going down (and a
   * little bounce): landing on its back wheels tips its nose down onto the
   * front ones, and it keeps going forward.
   */
  #bumpStop() {
    const b = this.vehicle.chassisBody;
    const down = b.vectorToWorldFrame(new CANNON.Vec3(0, -1, 0));
    let lift = 0, normal = null;
    for (const w of this.vehicle.wheelInfos) {
      const from = b.pointToWorldFrame(w.chassisConnectionPointLocal);
      const reach = w.suspensionRestLength - w.maxSuspensionTravel + w.radius; // its spring squashed flat, and the tyre
      const hit = new CANNON.RaycastResult();
      this.physics.world.raycastClosest(from, from.vadd(down.scale(reach)), { skipBackfaces: true, collisionFilterMask: GROUP.BLOCK }, hit);
      if (!hit.hasHit) continue;
      const n = hit.hitNormalWorld.clone();
      if (reach - hit.distance > lift) [lift, normal] = [reach - hit.distance, n];
      // How fast that wheel's hub is going into the ground, and the push
      // there that stops it (for the car's weight and its turning there).
      const r = hit.hitPointWorld.vsub(b.position);
      const into = -b.velocity.vadd(b.angularVelocity.cross(r)).dot(n);
      if (into <= 0) continue;
      const give = b.invMass + n.dot(b.invInertiaWorld.vmult(r.cross(n)).cross(r));
      b.applyImpulse(n.scale((into * (1 + BUMP)) / give), r);
    }
    // And out of the ground, if it's in.
    if (lift) b.position.vadd(normal.scale(lift), b.position);
  }


}
