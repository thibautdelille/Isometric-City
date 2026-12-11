// (Rodin) The pens on the farms and ranches (farm.js's Pen): a paddock of
// cows, a corral of horses, a pasture of longhorns. Each is built merged, its
// fence and its animals a mesh each, standing still. When the car you drive
// comes near one, it comes apart: its fence into panels (a post and the
// rails to the next), each a thing the car can knock flying (physics.js's
// 'fence'), and its animals into a herd that moves (horses.js's adopt()),
// shying from the car inside the fence. Knock a panel out and the pen is
// open: the animals go out through the gap and roam the country like the
// wild horses. home() (Refresh) mends the fences and pens the animals again.
import * as THREE from 'three';
import { material } from './kit.js';
import { FENCE } from './farm.js';

const NEAR = 4; // tiles from a pen's edge: it comes apart
const MARGIN = 0.13; // tiles an animal keeps off its fence (so it doesn't knock it down itself)
const GAP = { in: 0.18, out: 0.45 }; // tiles inside and outside the gap an animal heads for, going out

export class Pens {
  /** Over `town`'s farms (town.js); `physics` (physics.js's) to knock the fences about, `horses` (horses.js's) to move the animals. */
  constructor({ town, physics, horses }) {
    this.town = town;
    this.physics = physics;
    this.horses = horses;
    this.signature = undefined;
    this.pens = [];
    this.post = new THREE.BoxGeometry(FENCE.post.w, FENCE.post.h, FENCE.post.w).translate(0, FENCE.post.h / 2, 0);
    this.post.userData = { shared: true };
  }

  /** Each frame: `car` the car you drive (its position), or null. */
  update(car) {
    if (this.town.signature !== this.signature) this.#rebuild();
    if (!car) return;
    for (const pen of this.pens) {
      if (!pen.open && this.#distance(pen, car) < NEAR) this.#open(pen);
      if (pen.open && !pen.breach) {
        // A panel knocked off the farm (physics.js moves what it knocks into a group of its own): the gap.
        const gone = pen.panels.find((p) => p.object.parent !== pen.farm);
        if (gone) this.#breach(pen, gone, car);
      }
    }
  }

  /** The fences mended and the animals penned again, as they were built (after physics.js's tidy()). */
  home() {
    for (const pen of this.pens) this.#close(pen);
  }

  // ------------------------------------------------------------------------

  #rebuild() {
    this.signature = this.town.signature;
    for (const pen of this.pens) this.#close(pen);
    this.pens = [];
    this.town.world.objects.traverse((o) => {
      // (farm.js's: its panels' and animals' specs, and its fence and herd meshes.)
      for (const p of o.userData.pens || []) this.pens.push({ rect: p.rect, specs: p.panels, animals: p.animals, fence: p.fence, herd: p.herd, farm: o, open: false, panels: [], flock: null, gate: null, breach: null });
    });
  }

  /** How far (x, z) is from a pen's edge (0 inside it), in tiles. */
  #distance(pen, { x, z }) {
    const l = pen.farm.worldToLocal(new THREE.Vector3(x, pen.farm.getWorldPosition(new THREE.Vector3()).y, z));
    const { x0, x1, z0, z1 } = pen.rect;
    return Math.hypot(Math.max(x0 - l.x, 0, l.x - x1), Math.max(z0 - l.z, 0, l.z - z1));
  }

  /** The pen in pieces: its fence's panels to knock about, its animals a herd. */
  #open(pen) {
    pen.open = true;
    pen.farm.updateWorldMatrix(true, false);
    const mat = material(FENCE.color);
    pen.panels = this.#panels(pen).map((spec) => {
      const object = new THREE.Group();
      object.name = 'fence-panel';
      object.userData.knock = 'fence';
      object.position.set(spec.x, 0, spec.z);
      const post = new THREE.Mesh(this.post, mat);
      post.castShadow = true;
      object.add(post);
      for (const [a, b] of spec.rails) {
        const length = Math.hypot(b.x - a.x, b.z - a.z);
        const rail = new THREE.BoxGeometry(length, FENCE.rail.h, FENCE.rail.d).rotateY(-Math.atan2(b.z - a.z, b.x - a.x));
        for (const y of FENCE.rail.ys) {
          const m = new THREE.Mesh(rail, mat);
          m.position.set((a.x + b.x) / 2 - spec.x, y + FENCE.rail.h / 2, (a.z + b.z) / 2 - spec.z);
          m.castShadow = true;
          object.add(m);
        }
      }
      pen.farm.add(object);
      this.physics.addThing(object);
      return { object, spec };
    });
    pen.fence.visible = false;
    pen.herd.visible = false;
    // Its animals, where they stand, in the world.
    const yaw = new THREE.Vector3();
    const animals = pen.animals.map((a) => {
      const at = pen.farm.localToWorld(new THREE.Vector3(a.x, 0, a.z));
      yaw.set(Math.cos(a.yaw), 0, -Math.sin(a.yaw)).transformDirection(pen.farm.matrixWorld);
      return { x: at.x, z: at.z, hx: yaw.x, hz: yaw.z, species: a.species, kind: a.kind, graze: a.graze };
    });
    const inside = new THREE.Vector3();
    const { x0, x1, z0, z1 } = pen.rect;
    pen.gate = {
      contains: (x, z) => {
        pen.farm.worldToLocal(inside.set(x, 0, z));
        return inside.x > x0 + MARGIN && inside.x < x1 - MARGIN && inside.z > z0 + MARGIN && inside.z < z1 - MARGIN;
      },
      breach: null,
    };
    pen.flock = this.horses.adopt(pen.gate, animals);
  }

  /**
   * Its panels: a post each, at farm.js's posts, with the rails to the next
   * post (round the gate's gap), as { x, z, rails: [[a, b]], out } in the
   * farm's coordinates.
   */
  #panels(pen) {
    return pen.specs.map((p) => {
      const rails = [];
      if (p.to) {
        const along = Math.abs(p.to.x - p.x) > Math.abs(p.to.z - p.z);
        const lo = along ? Math.min(p.x, p.to.x) : Math.min(p.z, p.to.z), hi = along ? Math.max(p.x, p.to.x) : Math.max(p.z, p.to.z);
        const at = (v) => (along ? { x: v, z: p.z } : { x: p.x, z: v });
        const spans = p.skip ? [[lo, Math.min(hi, p.skip[0])], [Math.max(lo, p.skip[1]), hi]] : [[lo, hi]];
        for (const [a, b] of spans) if (b - a > 0.01) rails.push([at(a), at(b)]);
      }
      return { x: p.x, z: p.z, rails, out: p.out, to: p.to };
    });
  }

  /** The panel `gone` was knocked out: the gap the animals go out by, and a fright. */
  #breach(pen, gone, car) {
    const { spec } = gone;
    const mid = spec.to ? { x: (spec.x + spec.to.x) / 2, z: (spec.z + spec.to.z) / 2 } : { x: spec.x, z: spec.z };
    const point = (k) => pen.farm.localToWorld(new THREE.Vector3(mid.x + spec.out.x * k, 0, mid.z + spec.out.z * k));
    const [a, b] = [point(-GAP.in), point(GAP.out)];
    pen.breach = { in: { x: a.x, z: a.z }, out: { x: b.x, z: b.z } };
    pen.gate.breach = pen.breach;
    for (const h of pen.flock?.horses || []) {
      h.fear = 1;
      h.from = { x: car.x, z: car.z };
    }
  }

  /** The pen whole again: its panels gone (physics.js put any it knocked back first), its animals merged and still. */
  #close(pen) {
    if (!pen.open) return;
    for (const { object } of pen.panels) {
      this.physics.removeThing(object);
      object.parent?.remove(object);
      for (const m of object.children) if (m.geometry !== this.post) m.geometry.dispose();
    }
    pen.panels = [];
    if (pen.flock) this.horses.disown(pen.flock);
    pen.flock = null;
    pen.fence.visible = true;
    pen.herd.visible = true;
    Object.assign(pen, { open: false, breach: null, gate: null });
  }
}
