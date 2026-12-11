// (Rodin) What the City shows while it loads, the first time you open it: a
// little street on a slab of grass, three lots on it, and a tower crane
// (crane.js) building a house on each in turn. A house goes up in six steps:
// the foundation, the frame's walls, the roof's frame, the walls over the
// frame, the roof, and then the lawn, the shrubs and a tree (the finished
// house). Each step rises into place from the bottom up while the crane
// swings over the lot, then it pauses. Once a house is done the crane moves
// on to the next lot; when all three are built they clear away and it
// starts again, with new colors, until the City is ready.
//
// house.js (copied, unchanged) has three stages; the steps between them are
// made from those: each step's stage is cut off at a height (a clipping
// plane) that rises, so its frame or walls go up, and drawn over the stage
// before it. Its materials are copies of the shared ones, so the cut doesn't
// reach the City. It has its own renderer, and is thrown away (stop()) once
// the City is ready.
import * as THREE from "three";
import { createHouse } from "./house.js";
import { createCrane } from "./crane.js";

const LOTS = [-1.05, 0, 1.05]; // the lots' middles, along X
const STREET = { z: 0.78, width: 0.5 }; // in front of the lots (their front is +Z)
// The steps: what's drawn ('foundation', 'framing', 'walls' (a finished
// house's house and garage alone, on the frame's dirt) or 'complete'), and
// how high it's shown, from and to (tiles). A step that keeps the step
// before's layer reveals more of it.
const STEPS = [
  { layer: "foundation", from: 0, to: 0.08 },
  { layer: "framing", from: 0.03, to: 0.33 },
  { layer: "framing", from: 0.33, to: 0.52 },
  { layer: "walls", from: 0.03, to: 0.34 },
  { layer: "walls", from: 0.34, to: 0.6 },
  { layer: "complete", from: 0, to: 0.7 },
];
const TIME = { rise: 0.9, pause: 0.35, done: 1.1, move: 0.8, clear: 0.6 }; // seconds
const CRANE = { height: 1.05, reach: 0.62, back: -0.72, side: 0.42, swing: 2.5 };
const VIEW = { width: 4.6, height: 3.3 }; // tiles the view fits, at least

const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

export class CityLoading {
  /** Draws into a canvas it adds to `container`. */
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.localClippingEnabled = true;
    this.renderer.setClearColor(0x000000, 0);
    container.appendChild(this.renderer.domElement);

    const scene = (this.scene = new THREE.Scene());
    scene.add(new THREE.HemisphereLight(0xdfe9ff, 0x3b4a2a, 1.3));
    const sun = new THREE.DirectionalLight(0xfff4e0, 2.4);
    sun.position.set(-2.5, 5, 1.5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -2.6, right: 2.6, top: 2.6, bottom: -2.6, near: 0.1, far: 12 });
    sun.shadow.bias = -0.0005;
    scene.add(sun, sun.target);

    // The slab of grass, its earth under it, and the street in front.
    const flat = (w, h, d, color, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.95 }));
      m.position.set(x, y - h / 2, z);
      m.receiveShadow = true;
      scene.add(m);
      return m;
    };
    const across = LOTS.length * 1.05 + 0.25;
    flat(across, 0.002, 2.1, 0x7fb35e, 0, 0, -0.05);
    flat(across, 0.16, 2.1, 0x6b4f37, 0, -0.002, -0.05);
    flat(across, 0.004, STREET.width, 0x3d4147, 0, 0.004, STREET.z);
    for (let x = -across / 2 + 0.15; x < across / 2 - 0.1; x += 0.3) flat(0.14, 0.001, 0.025, 0xf2c230, x, 0.005, STREET.z);
    flat(across, 0.012, 0.09, 0xbdbdb5, 0, 0.012, STREET.z - STREET.width / 2 - 0.045);

    const crane = createCrane({ height: CRANE.height, reach: CRANE.reach, state: "deploying" });
    this.crane = crane;
    scene.add(crane.group);

    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 50);
    const at = new THREE.Vector3(0, 0.25, -0.1);
    this.camera.position.copy(at).add(new THREE.Vector3(Math.sin(Math.PI / 4), 0.85, Math.cos(Math.PI / 4)).multiplyScalar(10));
    this.camera.lookAt(at);

    this.lots = LOTS.map((x) => ({ x, layers: [] }));
    this.lot = 0; // the one being built
    this.step = -1;
    this.phase = { name: "start", t: 0 };
    this.craneX = LOTS[0] + CRANE.side;
    this.#placeCrane(LOTS[0]);
    this.clock = new THREE.Clock();
    this.resize();
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.renderer.setAnimationLoop(() => this.#frame());
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    // As big as fits, the diorama in the middle.
    const half = Math.max(VIEW.height, VIEW.width * (h / w)) / 2;
    Object.assign(this.camera, { left: (-half * w) / h, right: (half * w) / h, top: half, bottom: -half });
    this.camera.updateProjectionMatrix();
  }

  /** Draws (and builds) while `on`: off while the City page is hidden. */
  run(on) {
    if (on) this.clock.getDelta(); // no jump for the time it was off
    this.renderer.setAnimationLoop(on ? () => this.#frame() : null);
  }

  /** Stops drawing and lets go of what it drew with. */
  stop() {
    this.renderer.setAnimationLoop(null);
    this.observer.disconnect();
    this.scene.traverse((o) => {
      if (o.isMesh && o.userData.own) o.material.dispose();
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  #frame() {
    const dt = Math.min(this.clock.getDelta(), 0.1);
    this.#advance(dt);
    // The beacon blinks amber, as a crane at work does.
    this.crane.beacon.visible = performance.now() % 1000 < 600;
    this.renderer.render(this.scene, this.camera);
  }

  /** Moves the build on by `dt` seconds. */
  #advance(dt) {
    const p = this.phase;
    p.t += dt;
    const lot = this.lots[this.lot];
    if (p.name === "start") {
      this.plan = null;
      this.#next(lot);
    } else if (p.name === "rise") {
      const k = ease(Math.min(1, p.t / TIME.rise));
      const s = STEPS[this.step];
      p.plane.constant = s.from + (s.to - s.from) * k;
      this.#swing(lot, k);
      if (p.t >= TIME.rise) {
        // The layers under the step's own, now hidden by it, go.
        if (s.layer === "complete" || (s.layer === "framing" && s.from > 0.1)) this.#drop(lot, (l) => l.name !== s.layer && (s.layer === "complete" || l.name === "foundation"));
        this.phase = { name: "pause", t: 0 };
      }
    } else if (p.name === "pause") {
      this.#swing(lot, 1 - Math.min(1, p.t / TIME.pause));
      if (p.t < (this.step === STEPS.length - 1 ? TIME.done : TIME.pause)) return;
      if (this.step < STEPS.length - 1) this.#next(lot);
      else if (this.lot < LOTS.length - 1) this.phase = { name: "move", t: 0, from: this.craneX, to: LOTS[this.lot + 1] + CRANE.side };
      else this.phase = { name: "clear", t: 0 };
    } else if (p.name === "move") {
      const k = ease(Math.min(1, p.t / TIME.move));
      this.craneX = p.from + (p.to - p.from) * k;
      this.#placeCrane(LOTS[this.lot + 1]);
      if (p.t >= TIME.move) {
        this.lot++;
        this.step = -1;
        this.plan = null;
        this.#next(this.lots[this.lot]);
      }
    } else if (p.name === "clear") {
      // The houses sink into the ground, and the crane goes back to the first lot.
      const k = ease(Math.min(1, p.t / TIME.clear));
      for (const l of this.lots) for (const layer of l.layers) layer.plane.constant = layer.top * (1 - k);
      this.craneX = LOTS[LOTS.length - 1] + CRANE.side + (LOTS[0] - LOTS[LOTS.length - 1]) * k;
      this.#placeCrane(LOTS[0]);
      if (p.t >= TIME.clear) {
        for (const l of this.lots) this.#drop(l, () => true);
        this.lot = 0;
        this.step = -1;
        this.phase = { name: "start", t: 0 };
      }
    }
  }

  /** Starts the lot's next step: its layer (new, or the step before's) rising. */
  #next(lot) {
    this.step++;
    const s = STEPS[this.step];
    this.plan ||= createHouse({ facing: 0, car: null }).userData.plan;
    let layer = lot.layers.find((l) => l.name === s.layer);
    if (!layer) {
      layer = this.#layer(lot, s.layer);
      lot.layers.push(layer);
    }
    layer.plane.constant = s.from;
    layer.top = s.to;
    this.phase = { name: "rise", t: 0, plane: layer.plane };
  }

  /**
   * A layer of a lot: one of house.js's stages, with its own copies of its
   * materials, cut off at a height (its plane). Drawn after the layers
   * before it, so it covers the ground they share.
   */
  #layer(lot, name) {
    const stage = name === "walls" ? "framing" : name;
    let group = createHouse({ facing: 0, stage, plan: this.plan });
    if (name === "walls") {
      // A finished house's house and garage, without its lawn and the rest.
      const done = createHouse({ facing: 0, stage: "complete", plan: this.plan });
      group = new THREE.Group();
      for (const part of [...done.children]) if (part.userData.part === "house" || part.userData.part === "garage") group.add(part);
    }
    const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
    const order = ["foundation", "framing", "walls", "complete"].indexOf(name) + 1;
    // A garage spot's see-through garage, hidden: not wanted here.
    const hidden = [];
    group.traverse((o) => { if (!o.visible) hidden.push(o); });
    for (const o of hidden) o.parent.remove(o);
    group.traverse((o) => {
      if (!o.isMesh) return;
      o.material = o.material.clone();
      o.material.clippingPlanes = [plane];
      o.material.clipShadows = true;
      o.userData.own = true;
      o.renderOrder = order;
    });
    group.position.x = lot.x;
    this.scene.add(group);
    return { name, group, plane, top: 0 };
  }

  /** Takes a lot's layers that `which` picks away. */
  #drop(lot, which) {
    lot.layers = lot.layers.filter((layer) => {
      if (!which(layer)) return true;
      this.scene.remove(layer.group);
      layer.group.traverse((o) => {
        if (o.isMesh && o.userData.own) o.material.dispose();
      });
      return false;
    });
  }

  /** The crane behind the lots, at craneX, its jib swung `k` of the way from its rest toward the lot's house. */
  #swing(lot, k) {
    const toward = this.#yawTo(lot.x - 0.13, -0.12);
    const rest = toward + CRANE.swing * 0.35;
    const slew = this.crane.slew;
    slew.rotation.y = rest + (toward - rest) * k;
  }

  #placeCrane(x) {
    this.crane.group.position.set(this.craneX, 0, CRANE.back);
    if (this.phase.name !== "rise") this.crane.slew.rotation.y = this.#yawTo(x - 0.13, -0.12) + CRANE.swing * 0.35;
  }

  /** Which way the jib points (round Y, from +Z) to reach (x, z) from the crane. */
  #yawTo(x, z) {
    return Math.atan2(x - this.craneX, z - CRANE.back);
  }
}
