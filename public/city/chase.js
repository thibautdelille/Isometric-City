// (Rodin) The view from behind the car you drive (drive.js): a perspective
// camera a little behind and above it, looking past it down the road, as in
// a racing game. Press C (or the button in the help) to switch between it
// and the view from above; the choice is remembered.
//
// The City is made to be seen from above, so from down here it needs a sky
// and a horizon: a dome round the camera, lighter at the horizon (sky.js's
// colors), and distance fog of the same color, which hides the world's edge
// and the cars setting off in the distance. Sun.js fits its shadows to the
// IsoCamera's view, so this lends it a stand-in view (`shadowView`) covering
// the ground ahead of the car instead. Where a house, a building or a hill
// stands between the car and where the camera would be, it comes in closer.
// On a slope it tilts with the ground the car's on, so it sits behind it
// down the hill and looks up the road ahead, not into the hillside; the
// ground's slope, not the car's, so a bump or a crash doesn't tip the view.
import * as THREE from "three";
import { WATER_LEVEL } from "./terrain.js";

// Where it sits, in tiles (a car is about 0.3 long): `back` behind the car
// and `high` above it, looking at a point `ahead` of it, `lift` up. The
// wheel moves it nearer or farther, by `near` to `far` times.
const SEAT = { back: 0.75, high: 0.26, ahead: 0.6, lift: 0.08, near: 0.5, far: 2.5 };
// How fast it swings round behind the car as it turns, catches up with its
// bouncing, and tilts with the hill, per second. The hill's slope is
// measured from `behind` the car to `ahead` of it (tiles), so the view
// starts to tip a little before a crest or a dip; no steeper than `steepest`.
const FOLLOW = { turn: 4, rise: 6, tilt: 3, behind: 0.3, ahead: 0.9, steepest: 0.6 };
// And stands off more on a slope, to see more of the hill and the road over
// it: at the steepest, `back` times farther and `high` tiles higher, less on
// a gentler one.
const SLOPE = { back: 0.6, high: 0.3 };
// Its field of view, in degrees: wider the faster you go, up to `fast` at
// `speed` tiles a second.
const FOV = { slow: 55, fast: 66, speed: 4.5 };
// And farther back: up to `more` times its distance again at that speed,
// easing out at `rate` a second, so it lags a little as you speed up and
// comes back in as you slow down.
const PULL = { more: 0.5, rate: 1.5 };
const CLEAR = 0.06; // tiles it keeps above the ground under it
// In front of what's in the way: `gap` tiles short of it, but no nearer the
// car than `closest`; only things at least `big` across (houses, not trees or
// signs) and standing more than `low` above the ground count, and the hills,
// checked at `samples` points along the way. It comes in at once and goes
// back out at `out` a second.
const BLOCKED = { gap: 0.06, closest: 0.2, big: 0.5, low: 0.1, samples: 8, out: 3 };
const FOG = { near: 6, far: 42 }; // tiles
// The sky's top, by day (at night, sky.js's background).
const ZENITH = new THREE.Color(0x4d7fd1);
// The ground the shadows cover: Sun.js reads a view of this half-size (tiles),
// centred `ahead` tiles in front of the car.
const SHADOWS = { half: 7, ahead: 5 };
const STORE = "rodin.driveView";

const skyShader = {
  uniforms: { horizon: { value: new THREE.Color() }, zenith: { value: new THREE.Color() } },
  vertexShader: /* glsl */ `
    varying vec3 vDir;
    void main() {
      vDir = normalize(position);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 horizon;
    uniform vec3 zenith;
    varying vec3 vDir;
    void main() {
      float up = clamp(vDir.y, 0.0, 1.0);
      gl_FragColor = vec4(mix(horizon, zenith, pow(up, 0.6)), 1.0);
      #include <colorspace_fragment>
    }`,
};

export class Chase {
  /** The view behind the car, in `scene`; `town` for the ground under it, `solid` (a group) for what's in the way. */
  constructor({ town, scene, solid }) {
    this.town = town;
    this.solid = solid;
    this.ray = new THREE.Raycaster();
    this.reach = 1; // how much of its distance is clear, 0 to 1
    this.scene = scene;
    this.on = localStorage.getItem(STORE) === "behind"; // the view you chose
    this.active = false; // on, and driving: this camera is the one shown
    this.camera = new THREE.PerspectiveCamera(FOV.slow, 1, 0.02, 160);
    this.zoom = 1; // the wheel's: times SEAT's distance
    this.pull = 0; // how far back the speed has pulled it, 0 to 1
    this.yaw = 0;
    this.pitch = 0; // how far it's tilted up the hill, radians
    this.bounce = 0; // how high the car is above the ground under it, eased
    this.height = 0;
    this.fog = new THREE.Fog(0xffffff, FOG.near, FOG.far);
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(120, 32, 16), new THREE.ShaderMaterial({ ...skyShader, side: THREE.BackSide, depthWrite: false, depthTest: false }));
    this.sky.renderOrder = -1;
    this.sky.frustumCulled = false;
    this.sky.visible = false;
    scene.add(this.sky);
    // Sun.js's view of the ground, while this one is shown (see the top).
    this.shadowView = {
      camera: { right: SHADOWS.half, top: 0, zoom: 1 },
      elevation: Math.PI / 4,
      target: new THREE.Vector3(),
    };
    this.shadowView.camera.top = SHADOWS.half * Math.sin(this.shadowView.elevation);
  }

  /** Switches between this view and the one from above; remembered. */
  toggle() {
    this.on = !this.on;
    localStorage.setItem(STORE, this.on ? "behind" : "above");
  }

  resize(width, height) {
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  /** The wheel, while this view is shown: nearer or farther from the car. */
  wheel(deltaY) {
    this.zoom = THREE.MathUtils.clamp(this.zoom * Math.exp(deltaY * 0.0015), SEAT.near, SEAT.far);
  }

  /** Puts it straight behind `car`, at once (when you start driving, or switch to it). */
  snap(car, tilt = true) {
    this.yaw = headingOf(car, 0);
    this.pitch = tilt ? this.#slope(car.position, this.yaw) : 0;
    this.bounce = car.position.y - (tilt ? this.#surface(car.position.x, car.position.z) : 0);
    this.height = car.position.y;
    this.reach = 1;
    this.pull = 0;
  }

  /**
   * Follows `car` (null when you're not driving), going `speed` tiles a
   * second; tilting with the hills under it if `tilt` (not for the
   * helicopter, up in the air). Call every frame, after the car
   * has moved.
   */
  update(dt, car, speed = 0, tilt = true) {
    const active = !!car && this.on;
    if (active && !this.active) this.snap(car, tilt);
    this.active = active;
    this.sky.visible = active;
    if (this.scene.fog === this.fog && !active) this.scene.fog = null;
    if (!active) return;
    this.scene.fog = this.fog;

    const ease = (rate) => 1 - Math.exp(-rate * dt);
    let turn = headingOf(car, this.yaw) - this.yaw;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn)); // the short way round
    this.yaw += turn * ease(FOLLOW.turn);
    // A car's bouncing eased, not its climbing: up a hill the camera would
    // lag below the road and look into it. (The helicopter's height, all of
    // it: the ground under it doesn't carry it.)
    const under = tilt ? this.#surface(car.position.x, car.position.z) : 0;
    this.bounce += (car.position.y - under - this.bounce) * ease(FOLLOW.rise);
    this.height = under + this.bounce;
    this.pitch += ((tilt ? this.#slope(car.position, this.yaw) : 0) - this.pitch) * ease(FOLLOW.tilt);

    const p = car.position;
    const { far = 1, high: higher = 1 } = car.userData.chase || {}; // a boat's (boat.js): farther back and higher, the bigger it is
    // Which way it looks: the car's way round, and up or down the hill as it is.
    const level = Math.cos(this.pitch), rise = Math.sin(this.pitch);
    const dx = Math.sin(this.yaw), dz = Math.cos(this.yaw);
    const cam = this.camera;
    const fast = Math.min(1, Math.abs(speed) / FOV.speed);
    this.pull += (fast - this.pull) * ease(PULL.rate);
    const lift = SEAT.lift * far;
    const from = new THREE.Vector3(p.x, this.height + lift, p.z);
    const steep = Math.abs(this.pitch) / FOLLOW.steepest; // 0 on the flat, 1 at the steepest
    const back = SEAT.back * far * (1 + SLOPE.back * steep), high = SEAT.high * higher + SLOPE.high * steep;
    const seat = new THREE.Vector3(-dx * level * back, high - lift - rise * back, -dz * level * back).multiplyScalar(this.zoom * (1 + PULL.more * this.pull));
    // Kept above the ground first (at a hill's foot, the slope behind is
    // flatter than the car's), then checked for what's in the way of that.
    seat.add(from);
    seat.y = Math.max(seat.y, this.town.floorAt(seat.x, seat.z) + CLEAR);
    seat.sub(from);
    const clear = this.#clear(from, seat);
    this.reach = clear < this.reach ? clear : this.reach + (clear - this.reach) * ease(BLOCKED.out);
    cam.position.copy(from).addScaledVector(seat, this.reach);
    cam.position.y = Math.max(cam.position.y, this.town.floorAt(cam.position.x, cam.position.z) + CLEAR);
    const ahead = SEAT.ahead * far;
    cam.lookAt(p.x + dx * level * ahead, this.height + lift + rise * ahead, p.z + dz * level * ahead);
    const fov = FOV.slow + (FOV.fast - FOV.slow) * fast;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov += (fov - cam.fov) * ease(3);
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
    this.sky.position.copy(cam.position);
    this.shadowView.target.set(p.x + dx * SHADOWS.ahead, 0, p.z + dz * SHADOWS.ahead);
  }

  /** How steeply the ground at `p` rises heading `yaw` (radians, down is negative). */
  #slope(p, yaw) {
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const { behind, ahead, steepest } = FOLLOW;
    const back = this.#surface(p.x - dx * behind, p.z - dz * behind);
    const front = this.#surface(p.x + dx * ahead, p.z + dz * ahead);
    return THREE.MathUtils.clamp(Math.atan2(front - back, behind + ahead), -steepest, steepest);
  }

  /** The ground's height at (x, z), a bridge's deck, or the water's (not its bed: you float on it). */
  #surface(x, z) {
    const deck = this.town.deckAt(x, z);
    if (deck !== null) return deck;
    const floor = this.town.floorAt(x, z);
    return this.town.world.getTile(Math.floor(x), Math.floor(z))?.water ? Math.max(floor, WATER_LEVEL) : floor;
  }

  /** How much of `seat` (from `from`) is clear of houses, buildings and hills, 0 to 1. */
  #clear(from, seat) {
    const length = seat.length();
    let near = length + BLOCKED.gap; // how far along it the first thing in the way is
    this.ray.set(from, seat.clone().divideScalar(length));
    this.ray.far = near;
    this.ray.camera = this.camera; // for the sprites (badges)
    for (const hit of this.ray.intersectObject(this.solid, true)) {
      const o = hit.object;
      if (!o.isMesh || o.material?.transparent || !shown(o)) continue;
      // Lying on the ground (the roads, the fields): not in the way. The
      // hills are checked below, by their height.
      if (hit.point.y < this.town.floorAt(hit.point.x, hit.point.z) + BLOCKED.low) continue;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const across = 2 * o.geometry.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis();
      if (across < BLOCKED.big) continue;
      near = hit.distance;
      break;
    }
    // A hill: the ground above the line somewhere along it.
    for (let i = 1; i <= BLOCKED.samples; i++) {
      const at = (i / BLOCKED.samples) * length;
      if (at >= near) break;
      const f = at / length;
      if (from.y + seat.y * f < this.town.floorAt(from.x + seat.x * f, from.z + seat.z * f)) {
        near = at;
        break;
      }
    }
    if (near > length) return 1;
    return Math.max(BLOCKED.closest / length, Math.min(1, (near - BLOCKED.gap) / length));
  }

  /** Colors the sky and the fog from sky.js's (call after it's updated). */
  paint(sky) {
    if (!this.active) return;
    const { horizon, zenith } = this.sky.material.uniforms;
    horizon.value.copy(sky.hemi.color).multiplyScalar(1 - 0.55 * sky.night);
    zenith.value.copy(ZENITH).lerp(sky.scene.background, sky.night).lerp(horizon.value, 0.15);
    this.fog.color.copy(horizon.value);
  }
}

/** Whether `o` and everything it's in are shown. */
function shown(o) {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}

/** Which way `car` points, round the vertical (radians from +Z); `was` if it's on its nose or tail. */
function headingOf(car, was) {
  const nose = new THREE.Vector3(0, 0, 1).applyQuaternion(car.quaternion);
  return Math.hypot(nose.x, nose.z) < 0.2 ? was : Math.atan2(nose.x, nose.z);
}
