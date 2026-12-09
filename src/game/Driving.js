import * as THREE from 'three';
import { createCar, CAR_COLOR_NAMES, CAR_LABELS } from '../assets/car.js';
import { prepareShadows } from '../world/World.js';

// Driving a car around the map: Drive on a car's card takes it out of its
// parking spot, and the keys move it instead of the camera, which follows.
//   W / ↑: accelerate (or brake while reversing)   S / ↓: brake, then reverse
//   A / ←, D / →: steer                             Esc: get out
// The car goes anywhere but into buildings: on roads, over rails, across
// grass and through cornfields, where it knocks the corn down (see
// Cornfields). Getting out puts it back where it was parked.

const MAX_SPEED = 2.4; // tiles per second
const MAX_REVERSE = 0.9;
const ACCELERATION = 2.2;
const BRAKING = 4.5;
const DRAG = 1.4; // slowing down with no key held
const TURN_RATE = 2.4; // radians per second at full speed
const CAMERA_FOLLOW = 5; // how quickly the camera catches up

const HALF_LENGTH = 0.15; // the car's, for knocking corn over and bumping into things
const CORN_RADIUS = 0.15; // wider than the car (0.14): it pushes the corn beside it over too
const SOLID = new Set(['house', 'building', 'station']); // tiles the car can't drive into

const KEYS = {
  forward: ['KeyW', 'ArrowUp'],
  back: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
};
const DRIVING_KEYS = new Set([...Object.values(KEYS).flat(), 'Escape']);

export class Driving {
  constructor({ world, scene, iso, cornfields, selection, hint }) {
    Object.assign(this, { world, scene, iso, cornfields, selection, hint });
    this.car = null; // { mesh, heading, speed, original, wasVisible, x, z }
    this.keys = new Set();
    this.#bindKeys();
  }

  get active() {
    return !!this.car;
  }

  /**
   * Starts driving the car `group` (a parked car part on tile (x, z)),
   * a { type, color } car.
   */
  start({ group, spec, x, z }) {
    this.stop();
    group.updateWorldMatrix(true, false);
    const position = new THREE.Vector3().setFromMatrixPosition(group.matrixWorld);
    const forward = new THREE.Vector3(0, 0, 1).transformDirection(group.matrixWorld);

    const mesh = createCar(spec);
    prepareShadows(mesh);
    mesh.traverse((child) => {
      if (child.isMesh) child.castShadow = child.receiveShadow = true;
    });
    mesh.position.set(position.x, 0, position.z);
    this.scene.add(mesh);

    // The parked car leaves its spot while it's being driven.
    this.car = { mesh, spec, heading: Math.atan2(forward.x, forward.z), speed: 0, original: group, wasVisible: group.visible, x, z };
    group.visible = false;
    this.world.refresh(x, z);

    this.selection.clear();
    this.iso.keys.clear();
    this.keys.clear();
    this.hint.textContent = `Driving the ${CAR_COLOR_NAMES[spec.color] ?? ''} ${CAR_LABELS[spec.type]} · W/S or ↑/↓: drive · A/D or ←/→: steer · Esc: get out`;
    this.hint.hidden = false;
  }

  /** Gets out: the car goes back to where it was parked. */
  stop() {
    if (!this.car) return;
    const { mesh, original, wasVisible, x, z } = this.car;
    this.scene.remove(mesh);
    original.visible = wasVisible;
    this.world.refresh(x, z);
    this.car = null;
    this.hint.hidden = true;
  }

  update(dt) {
    const car = this.car;
    if (!car) return;
    const held = (name) => KEYS[name].some((code) => this.keys.has(code));

    // Speed: the forward key speeds up (or brakes a reversing car), the back key
    // brakes then reverses; with neither, the car rolls to a stop.
    const throttle = (held('forward') ? 1 : 0) - (held('back') ? 1 : 0);
    if (throttle !== 0) {
      const braking = car.speed * throttle < 0;
      car.speed += throttle * (braking ? BRAKING : ACCELERATION) * dt;
    } else {
      car.speed -= Math.sign(car.speed) * Math.min(Math.abs(car.speed), DRAG * dt);
    }
    car.speed = THREE.MathUtils.clamp(car.speed, -MAX_REVERSE, MAX_SPEED);

    // Steering turns the car more the faster it goes (and the other way in reverse).
    const steer = (held('left') ? 1 : 0) - (held('right') ? 1 : 0);
    car.heading += steer * TURN_RATE * (car.speed / MAX_SPEED) * dt;

    const fx = Math.sin(car.heading);
    const fz = Math.cos(car.heading);
    const { x, z } = car.mesh.position;
    const nx = x + fx * car.speed * dt;
    const nz = z + fz * car.speed * dt;
    // The end of the car that leads (the back, reversing) must not go into a building or off the map.
    const lead = Math.sign(car.speed) * HALF_LENGTH;
    if (this.#blocked(nx + fx * lead, nz + fz * lead, x, z)) {
      car.speed = 0;
    } else {
      car.mesh.position.set(nx, 0, nz);
    }
    car.mesh.rotation.y = car.heading;

    if (car.speed !== 0) {
      const p = car.mesh.position;
      const back = { x: p.x - fx * HALF_LENGTH, z: p.z - fz * HALF_LENGTH };
      const front = { x: p.x + fx * HALF_LENGTH, z: p.z + fz * HALF_LENGTH };
      // Corn falls the way the car is going.
      this.cornfields.flatten(back, front, CORN_RADIUS, car.speed > 0 ? car.heading : car.heading + Math.PI);
    }

    // The camera follows.
    const t = this.iso.target;
    const k = Math.min(1, dt * CAMERA_FOLLOW);
    this.iso.lookAt(t.x + (car.mesh.position.x - t.x) * k, t.z + (car.mesh.position.z - t.z) * k);
  }

  /**
   * Whether point (px, pz) is off the map or in a building, other than the
   * one the car is in now (a car leaving a driveway starts on the house's tile).
   */
  #blocked(px, pz, x, z) {
    const tile = this.world.getTile(Math.floor(px), Math.floor(pz));
    if (!tile) return true;
    if (!SOLID.has(tile.type)) return false;
    return tile !== this.world.getTile(Math.floor(x), Math.floor(z));
  }

  /** While driving, the driving keys are the car's, not the camera's or the tools'. */
  #bindKeys() {
    const capture = { capture: true };
    window.addEventListener(
      'keydown',
      (e) => {
        if (!this.car || !DRIVING_KEYS.has(e.code)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.code === 'Escape') this.stop();
        else this.keys.add(e.code);
      },
      capture,
    );
    window.addEventListener('keyup', (e) => this.keys.delete(e.code), capture);
    window.addEventListener('blur', () => this.keys.clear());
  }
}
