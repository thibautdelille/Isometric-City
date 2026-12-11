// (Rodin) Flying a helicopter round the City: pick a heliport with a
// helicopter on it, click Fly on its card, and it lifts off for you to fly
// anywhere, the camera following it. Esc (or Park), or dragging the view
// away, puts it back on its pad.
//
// The keys: W climbs and S comes down; A and D turn it left and right on the
// spot; the arrows tilt it, ↑ nose down, ↓ nose up, ← and → onto its side.
// Tilted, it goes the way it leans, and the further it leans the faster: hold
// an arrow and it leans more and more, up to TILT.max; let go and it levels
// out and slows to a hover. On the ground it can't lean, so it doesn't go
// anywhere till it's off it.
//
// It isn't in the physics world (drive.js's): it flies as a toy would, held
// up by nothing. What's under it is the ground: the hills, the water, the
// roofs, the trees; it lands on whatever it comes down on. What's in its way
// (a building's wall, a tree, a hill) stops it, and it slides along it. Like
// the car you drive, the copy you fly shares the parked one's geometry and
// materials, which hides meanwhile; C switches to the view from behind it
// (chase.js, the Driver's).
import * as THREE from "three";

// How it flies, in tiles and radians, per second. `max` is how far it leans
// (and `rate` how fast it gets there while you hold an arrow; `level` how
// fast it straightens up after); leaning, it's pushed the way it leans by
// `push` × tan(lean) and held back by `drag`, so its top speed is about
// push × tan(max) / drag: 3.5 tiles a second, a little faster than the
// fastest car. It climbs and comes down at up to `climb`, getting there at
// `lift`, and turns at up to `turn`, getting there at `spin`.
const TILT = { max: 0.5, rate: 0.7, level: 2.2 };
const MOVE = { push: 6, drag: 0.9 };
const CLIMB = { climb: 1.3, lift: 3 };
const YAW = { turn: 1.9, spin: 6 };
const CEILING = 7; // tiles above the ground under it, at most
// On the ground: how fast it stops sliding, per second.
const GROUND_GRIP = 8;
// Its size, in tiles (heliport.js's helicopter): how far its middle (where it
// leans round) is above its skids, and how far out from it what's in its way
// stops it (its cabin and tail; its rotor clears a tree's top).
const BODY = { middle: 0.05, reach: 0.11 };
const STEP = 0.04; // what it slides up onto rather than being stopped by (a kerb, a ledge)
const ROTOR = { spin: 28, spinUp: 3 }; // radians a second, and how fast it gets there
const FOLLOW = 6; // how fast the camera catches up, per second
const KEYS = {
  KeyW: "up", KeyS: "down", KeyA: "left", KeyD: "right",
  ArrowUp: "forward", ArrowDown: "back", ArrowLeft: "leanLeft", ArrowRight: "leanRight",
};
const DOWN = new THREE.Vector3(0, -1, 0);

export class Pilot {
  /**
   * `town` and `iso` are the City's; it flies in `scene`, `chase` is the
   * view from behind (the Driver's); `waterAt(x, z)` is the water's level
   * there, or null (physics.js's); the help shows in `container`.
   * `onStop()` is called when you stop flying.
   */
  constructor({ town, iso, scene, chase, waterAt = () => null, container, onStop = () => {} }) {
    this.town = town;
    this.waterAt = waterAt;
    this.iso = iso;
    this.chase = chase;
    this.onStop = onStop;
    this.group = new THREE.Group();
    this.group.name = "flying";
    scene.add(this.group);
    this.ray = new THREE.Raycaster();
    this.ray.camera = iso.camera; // for the sprites (badges), which need one
    this.pick = null; // what was picked: the heliport (Town.pickOf)
    this.parked = null; // the helicopter on its pad, hidden while you fly
    this.craft = null; // the copy you fly: its middle at `at` + BODY.middle
    this.rotor = null;
    this.at = new THREE.Vector3(); // its skids' middle
    this.velocity = new THREE.Vector3(); // tiles a second
    this.yaw = 0; // which way its nose points, round the vertical, from +Z
    this.turning = 0; // radians a second
    this.pitch = 0; // its lean, nose down (radians)
    this.roll = 0; // and to the right
    this.spin = 0; // its rotor's, radians a second
    this.grounded = true;
    this.held = new Set();

    this.help = document.createElement("div");
    this.help.className = "city-drive-help";
    this.help.hidden = true;
    this.help.innerHTML = `<span><kbd>W</kbd><kbd>S</kbd> up, down · <kbd>A</kbd><kbd>D</kbd> turn · <kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> lean</span><button type="button" class="btn btn-secondary btn-xs" data-fly-view></button><button type="button" class="btn btn-secondary btn-xs" data-fly-park>Park <kbd>Esc</kbd></button>`;
    this.help.querySelector("[data-fly-park]").addEventListener("click", () => this.stop());
    this.viewButton = this.help.querySelector("[data-fly-view]");
    this.viewButton.addEventListener("click", (e) => {
      this.toggleView();
      e.currentTarget.blur();
    });
    this.#labelView();
    container.appendChild(this.help);

    // In the capture phase, ahead of the camera's keys and the page's, as
    // the Driver's: while you fly, WASD, the arrows and Esc are the helicopter's.
    const typing = (e) => e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.("input, textarea, select, [contenteditable]");
    window.addEventListener("keydown", (e) => {
      if (!this.craft || typing(e)) return;
      if (e.code === "Escape" || e.code === "KeyC") {
        e.preventDefault();
        e.stopPropagation();
        if (e.code === "Escape") this.stop();
        else if (!e.repeat) this.toggleView();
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

  get flying() {
    return !!this.craft;
  }

  /** How fast it's going, across the ground, in tiles a second. */
  get speed() {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  /** Switches between the view from above and the one from behind it. */
  toggleView() {
    this.chase.toggle();
    this.#labelView();
  }

  #labelView() {
    this.viewButton.innerHTML = `${this.chase.on ? "From above" : "From behind"} <kbd>C</kbd>`;
  }

  /** Starts flying the helicopter on the heliport a pick points at. Returns whether it could. */
  fly(pick) {
    this.stop({ quiet: true });
    const parked = this.#parked(pick);
    if (!parked) return false;
    parked.updateWorldMatrix(true, false);
    const position = new THREE.Vector3(), quaternion = new THREE.Quaternion(), scale = new THREE.Vector3();
    parked.matrixWorld.decompose(position, quaternion, scale);
    // The copy: its nose (+X) turned to +Z, the way the chase camera and
    // the car you drive have theirs, and its middle at the craft's origin.
    const copy = parked.clone();
    copy.position.set(0, -BODY.middle, 0);
    copy.rotation.set(0, -Math.PI / 2, 0);
    copy.scale.copy(scale);
    copy.visible = true;
    this.rotor = null;
    copy.traverse((o) => { if (o.userData.rotor) this.rotor = o; });
    this.craft = new THREE.Group();
    this.craft.add(copy);
    this.group.add(this.craft);
    const nose = new THREE.Vector3(1, 0, 0).applyQuaternion(quaternion);
    this.yaw = Math.atan2(nose.x, nose.z);
    this.at.copy(position);
    this.velocity.set(0, 0, 0);
    this.turning = this.pitch = this.roll = 0;
    this.spin = ROTOR.spin; // its rotor's already turning on the pad
    this.grounded = true;
    this.pick = pick;
    this.parked = parked;
    parked.visible = false;
    this.held.clear();
    this.iso.keys.clear(); // a key held as you start would pan on
    this.help.hidden = false;
    this.#place();
    return true;
  }

  /** Puts it back on its pad. */
  stop({ quiet = false } = {}) {
    if (!this.craft) return;
    this.group.remove(this.craft); // its geometry and materials are the parked one's: kept
    this.craft = null;
    this.rotor = null;
    if (this.parked) this.parked.visible = true;
    this.parked = null;
    this.pick = null;
    this.held.clear();
    this.help.hidden = true;
    if (!quiet) this.onStop();
  }

  /** Flies it from the keys held, and the camera after it. Call every frame. */
  update(dt) {
    if (!this.craft) return;
    // Panning the view parks it: the camera is yours again.
    if (this.iso.drag?.moved) {
      this.stop();
      return;
    }
    // The town is rebuilt when its data changes: hide its new parked
    // helicopter; and if it's gone (its dev server stopped), keep flying.
    const parked = this.#parked(this.pick);
    if (parked && parked !== this.parked) {
      parked.visible = false;
      this.parked = parked;
    }

    const k = this.held;
    const ease = (rate) => 1 - Math.exp(-rate * dt);
    // Leaning: more and more while an arrow's held, back to level when not.
    // On the ground it can't.
    const lean = (now, toward) => {
      if (this.grounded || !toward) return now - Math.sign(now) * Math.min(Math.abs(now), TILT.level * dt);
      const rate = Math.sign(toward) === Math.sign(now) || !now ? TILT.rate : TILT.level; // the other way: back through level quickly
      return THREE.MathUtils.clamp(now + toward * rate * dt, -TILT.max, TILT.max);
    };
    this.pitch = lean(this.pitch, (k.has("forward") ? 1 : 0) - (k.has("back") ? 1 : 0));
    this.roll = lean(this.roll, (k.has("leanRight") ? 1 : 0) - (k.has("leanLeft") ? 1 : 0));
    const turn = (k.has("left") ? 1 : 0) - (k.has("right") ? 1 : 0);
    this.turning += (turn * YAW.turn - this.turning) * ease(YAW.spin);
    this.yaw += this.turning * dt;

    // Pushed the way it leans, the more the further; held back by the air.
    const ahead = new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const right = new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw));
    const v = this.velocity;
    if (this.grounded) {
      const slow = Math.exp(-GROUND_GRIP * dt);
      v.x *= slow;
      v.z *= slow;
    } else {
      v.addScaledVector(ahead, MOVE.push * Math.tan(this.pitch) * dt).addScaledVector(right, MOVE.push * Math.tan(this.roll) * dt);
      const slow = Math.exp(-MOVE.drag * dt);
      v.x *= slow;
      v.z *= slow;
    }
    const climb = (k.has("up") ? 1 : 0) - (k.has("down") ? 1 : 0);
    v.y += (climb * CLIMB.climb - v.y) * ease(CLIMB.lift);

    // Across: stopped by what's in the way, sliding along it.
    const step = new THREE.Vector3(v.x * dt, 0, v.z * dt);
    if (step.lengthSq() > 0) {
      const wall = this.#wall(step);
      if (wall) {
        const into = step.dot(wall);
        if (into < 0) {
          step.addScaledVector(wall, -into);
          v.addScaledVector(wall, -v.dot(wall));
        }
      }
      this.at.add(step);
    }
    const b = this.iso.bounds;
    if (b) {
      this.at.x = THREE.MathUtils.clamp(this.at.x, b.minX, b.maxX);
      this.at.z = THREE.MathUtils.clamp(this.at.z, b.minZ, b.maxZ);
    }
    // Up and down: never below what's under it, nor too far above it.
    const ground = this.#groundAt(this.at);
    this.at.y = Math.min(this.at.y + v.y * dt, ground + CEILING);
    if (this.at.y <= ground) {
      this.at.y = ground;
      if (v.y < 0) v.y = 0;
    }
    this.grounded = this.at.y <= ground + 1e-3 && climb <= 0;

    this.spin += (ROTOR.spin - this.spin) * ease(ROTOR.spinUp);
    if (this.rotor) this.rotor.rotation.y += this.spin * dt;
    this.#place();

    // The camera after it: the point on the ground it's over, as the camera
    // sees it (straight under it, it'd be off the middle of the view, the
    // higher it flew).
    const look = this.iso.camera.getWorldDirection(new THREE.Vector3());
    const p = this.craft.position.clone().addScaledVector(look, p0(this.craft.position.y, look.y));
    const t = this.iso.target;
    const f = ease(FOLLOW);
    this.iso.lookAt(t.x + (p.x - t.x) * f, t.z + (p.z - t.z) * f);
  }

  /** The craft where it is, leaning. */
  #place() {
    this.craft.position.set(this.at.x, this.at.y + BODY.middle, this.at.z);
    this.craft.rotation.set(this.pitch, this.yaw, this.roll, "YXZ");
  }

  /** The helicopter on the heliport a pick points at, or null. */
  #parked(pick) {
    const heliport = pick && this.town.partObject(pick);
    let found = null;
    heliport?.traverse((o) => { if (o.userData.helicopter && o !== this.craft) found = o; });
    return found;
  }

  /** The top of what's under its skids: a roof, a tree, the hills or the water. */
  #groundAt(at) {
    let ground = this.town.floorAt(at.x, at.z);
    const water = this.waterAt(at.x, at.z);
    if (water != null) ground = Math.max(ground, water);
    // Down from a little above its skids: so it lands on a ledge it's just
    // dropped onto, not on the roof of a building it's flying under.
    this.ray.set(new THREE.Vector3(at.x, at.y + STEP, at.z), DOWN);
    this.ray.far = STEP + Math.max(0, at.y - ground) + 0.01;
    const hit = this.#solid(this.ray);
    return hit ? Math.max(ground, hit.point.y) : ground;
  }

  /** What's in its way going `step` (across), as the way out of it (a unit vector, level), or null. */
  #wall(step) {
    const length = step.length();
    const way = step.clone().divideScalar(length);
    // At its middle's height, and at its skids' (just above a ledge it can step onto).
    for (const y of [BODY.middle, STEP]) {
      this.ray.set(new THREE.Vector3(this.at.x, this.at.y + y, this.at.z), way);
      this.ray.far = length + BODY.reach;
      const hit = this.#solid(this.ray);
      if (!hit) continue;
      const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : way.clone().negate();
      if (n.y > 0.6) continue; // a slope it can rise over (#groundAt), not a wall
      n.y = 0;
      if (n.lengthSq() < 1e-6) n.copy(way).negate();
      return n.normalize();
    }
    return null;
  }

  /** The nearest thing a ray hits that's there: shown, and not see-through (a spot's ghost). */
  #solid(ray) {
    for (const hit of ray.intersectObject(this.town.world.objects, true)) {
      const o = hit.object;
      if (!o.isMesh || o.material?.transparent || !shown(o)) continue;
      return hit;
    }
    return null;
  }
}

/** How far along a ray going `down` (its y, negative) a point `height` above the ground is from it. */
function p0(height, down) {
  return down < -1e-3 ? height / -down : 0;
}

/** Whether `o` and everything it's in are shown. */
function shown(o) {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}
