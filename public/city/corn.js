// (Rodin) The big fields beside the farms: corn, wheat, cabbages or bare
// ploughed furrows, row on row over the soil. Drive through one and what's
// under the car goes down: corn stalks fall flat the way it went (those along
// its sides lean away), the wheat and the cabbages are crushed, and they
// stay that way: your trail through the field, kept until you tidy up (or
// the countryside changes). The tyres leave muddy ruts there too (drive.js).
// In the style of the isometric-city assets (flat-shaded, low-poly), but not
// copied from that project.
//
// town.js lays the fields out beside the farms, each with a dirt lane round
// it and its crop; createCorn() plants them, each field one InstancedMesh
// standing on the ground (hills included): a stalk each for the corn, a
// short piece of a row each for the rest. trample() lays down what the car
// you drive runs over.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { seeded } from './terrain.js';

const PLANT = { rows: 6, along: 8, jitter: 0.02, margin: 0.12 }; // rows a tile, stalks a tile along a row
// The car's footprint, half its width and length (tiles): what's under it
// goes flat; what's within `brush` of its sides leans away.
const CAR = { width: 0.09, length: 0.16, brush: 0.05, above: 0.12 };
const DOWN = { flat: 1.42, lean: 0.5, sink: 0.006 }; // radians off upright, and how far into the ground

// The crops in rows: rows a tile across them, pieces a tile along them, each
// piece `w` wide and `h` tall; crushed, it's `crushed` as tall, and its color
// goes toward `flat`.
const ROWS = {
  wheat: { rows: 9, along: 8, w: 0.075, h: 0.05, color: 0xdcb64a, flat: 0xa8925a, crushed: 0.2 },
  green: { rows: 10, along: 8, w: 0.058, h: 0.03, color: 0x7fb24a, flat: 0x5f5a34, crushed: 0.3 },
  plowed: { rows: 12, along: 4, w: 0.045, h: 0.012, color: 0x5e4329, flat: 0x4a3422, crushed: 0.4 },
};
// The crops a field can have, the oftener the more often: ploughed soil's the dullest.
export const CROPS = ['corn', 'corn', 'wheat', 'wheat', 'green', 'green', 'plowed'];

const COLORS = {
  stalk: 0x6f9a3a,
  leaf: 0x4f8a35,
  husk: 0xb8c26a,
  tassel: 0xd9bd68,
  flat: 0xc7b46a, // the green of a stalk lying down, faded toward straw
};

/** One stalk, upright at the origin: its stem, four leaves, an ear and the tassel on top. */
function stalkGeometry() {
  const painted = (geometry, hex) => {
    const c = new THREE.Color(hex);
    const count = geometry.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colors.set([c.r, c.g, c.b], i * 3);
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geometry;
  };
  const parts = [painted(new THREE.CylinderGeometry(0.004, 0.007, 0.21, 3, 1, true).translate(0, 0.105, 0), COLORS.stalk)];
  [[0.05, 0], [0.09, 2.3], [0.13, 4.4], [0.165, 1.2]].forEach(([y, turn], k) => {
    const blade = new THREE.PlaneGeometry(0.09 - k * 0.01, 0.022).translate(0.04 - k * 0.005, 0, 0);
    blade.rotateX(Math.PI / 2).rotateZ(0.45).rotateY(turn).translate(0, y, 0);
    parts.push(painted(blade, COLORS.leaf));
  });
  parts.push(painted(new THREE.BoxGeometry(0.014, 0.04, 0.014).rotateZ(-0.3).translate(0.012, 0.115, 0), COLORS.husk));
  parts.push(painted(new THREE.ConeGeometry(0.011, 0.04, 4).translate(0, 0.228, 0), COLORS.tassel));
  return mergeGeometries(parts);
}

/**
 * Plants `fields` ([{ x, z, w, d, along, crop }], town.js's #cornfields; `crop` one of CROPS) on the ground at `ground(x, z)`'s
 * height. Returns a Corn. With `before` (the Corn it replaces), a field
 * that's still where it was keeps its trail.
 */
export function createCorn(fields, ground, { seed = 'corn', before = null } = {}) {
  return new Corn(fields, ground, seed, before);
}

class Corn {
  constructor(fields, ground, seed, before) {
    this.group = new THREE.Group();
    this.group.name = 'corn';
    this.ground = ground;
    this.cells = new Map(); // tile "x,z" -> [field, stalk index, …]
    this.fields = [];
    const rng = seeded(seed);
    const geometry = stalkGeometry();
    this.geometry = geometry;
    // A piece of a row: a box standing on the ground, its length along Z, white (its instance color is the crop's).
    this.piece = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0).toNonIndexed();
    this.piece.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.piece.attributes.position.count * 3).fill(1), 3));
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, flatShading: true, side: THREE.DoubleSide });
    const matrix = new THREE.Matrix4(), color = new THREE.Color(), q = new THREE.Quaternion(), at = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    const up = new THREE.Vector3(0, 1, 0);
    for (const f of fields) {
      // Rows across the field's short side, stalks along its long one.
      const [len, wide] = f.along === 'x' ? [f.w, f.d] : [f.d, f.w];
      const look = ROWS[f.crop] || null; // null: corn
      const plant = look || PLANT;
      const rows = Math.round(wide * plant.rows), per = Math.round(len * plant.along);
      const count = rows * per;
      const stalks = { x: new Float32Array(count), y: new Float32Array(count), z: new Float32Array(count), spin: new Float32Array(count), size: new Float32Array(count), state: new Uint8Array(count) };
      const mesh = new THREE.InstancedMesh(look ? this.piece : geometry, this.material, count);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      let k = 0;
      const base = look && new THREE.Color(look.color);
      for (let r = 0; r < rows; r++) {
        // A row's height and shade, the same along it, so it reads as one row.
        const tall = look && look.h * (0.92 + rng() * 0.16), shade = 0.95 + rng() * 0.1;
        for (let s = 0; s < per; s++, k++) {
          if (look) {
            // A piece of a row: in line with the rest of its row, end to end.
            const a = PLANT.margin / 2 + (s + 0.5) * (len - PLANT.margin) / per;
            const b = PLANT.margin / 2 + (r + 0.5) * (wide - PLANT.margin) / rows;
            const x = f.x + (f.along === 'x' ? a : b), z = f.z + (f.along === 'x' ? b : a);
            stalks.x[k] = x;
            stalks.z[k] = z;
            stalks.y[k] = ground(x, z) - 0.002;
            stalks.spin[k] = f.along === 'x' ? Math.PI / 2 : 0;
            stalks.size[k] = (len - PLANT.margin) / per + 0.002; // end to end, no gap
            mesh.setMatrixAt(k, matrix.compose(at.set(x, stalks.y[k], z), q.setFromAxisAngle(up, stalks.spin[k]), one.set(look.w, tall, stalks.size[k])));
            mesh.setColorAt(k, color.copy(base).multiplyScalar(shade * (0.985 + rng() * 0.03)));
            this.#file(x, z, k);
            continue;
          }
          const a = PLANT.margin + (s + 0.5) * (len - 2 * PLANT.margin) / per + (rng() - 0.5) * PLANT.jitter;
          const b = PLANT.margin + (r + 0.5) * (wide - 2 * PLANT.margin) / rows + (rng() - 0.5) * PLANT.jitter;
          const x = f.x + (f.along === 'x' ? a : b), z = f.z + (f.along === 'x' ? b : a);
          stalks.x[k] = x;
          stalks.z[k] = z;
          stalks.y[k] = ground(x, z) - 0.004;
          stalks.spin[k] = rng() * Math.PI * 2;
          stalks.size[k] = 0.85 + rng() * 0.3;
          mesh.setMatrixAt(k, matrix.compose(at.set(x, stalks.y[k], z), q.setFromAxisAngle(up, stalks.spin[k]), one.setScalar(stalks.size[k])));
          mesh.setColorAt(k, color.setRGB(0.9 + rng() * 0.15, 0.92 + rng() * 0.12, 0.85 + rng() * 0.1));
          this.#file(x, z, k);
        }
      }
      mesh.computeBoundingSphere?.();
      this.group.add(mesh);
      const field = { ...f, look, key: `${f.x},${f.z},${f.w},${f.d},${f.along},${f.crop}`, mesh, stalks, ways: new Float32Array(count * 2) };
      this.fields.push(field);
      // The same field as before: lay its trail down again.
      const old = before?.fields.find((o) => o.key === field.key && o.stalks.state.length === count);
      if (old) {
        for (let i = 0; i < count; i++) {
          if (!old.stalks.state[i]) continue;
          if (look) this.#crush(field, i);
          else this.#lay(field, i, old.stalks.state[i], old.ways[i * 2], old.ways[i * 2 + 1]);
        }
      }
    }
  }

  /** Files the field being planted's stalk (or row piece) `k`, at (x, z), under its tile, for trample(). */
  #file(x, z, k) {
    const key = `${Math.floor(x)},${Math.floor(z)}`;
    if (!this.cells.has(key)) this.cells.set(key, []);
    this.cells.get(key).push(this.fields.length, k);
  }

  /** How high a crushed crop lies at (x, z), on a field of rows (0 elsewhere): what a rut there goes over. */
  crushedAt(x, z) {
    const f = this.fields.find((f) => f.look && x >= f.x && x < f.x + f.w && z >= f.z && z < f.z + f.d);
    return f ? f.look.h * f.look.crushed : 0;
  }

  /** Whether any stalk is down. */
  get trodden() {
    return this.fields.some((f) => f.stalks.state.some(Boolean));
  }

  /**
   * Lays down the corn under `car` (the car you drive, nose along its +Z)
   * going `speed` (tiles a second, negative backing up): flat under it, the
   * way it's going, and leaning away along its sides. Call every frame.
   */
  trample(car, speed = 1) {
    if (!car) return;
    const p = car.position;
    const nose = new THREE.Vector3(0, 0, 1).applyQuaternion(car.quaternion);
    const fx = nose.x, fz = nose.z, flat = Math.hypot(fx, fz);
    if (flat < 0.3) return; // standing on its nose or tail
    this.trampleAt(p.x, p.y, p.z, fx / flat, fz / flat, speed < 0 ? -1 : 1);
  }

  /** As trample(), for a car at (x, y, z) pointing (fx, fz), going `sign` (1 forward, -1 back). */
  trampleAt(x, y, z, fx, fz, sign = 1) {
    const reach = Math.hypot(CAR.length, CAR.width + CAR.brush);
    const changed = new Set();
    for (let tz = Math.floor(z - reach); tz <= Math.floor(z + reach); tz++) {
      for (let tx = Math.floor(x - reach); tx <= Math.floor(x + reach); tx++) {
        const cell = this.cells.get(`${tx},${tz}`);
        if (!cell) continue;
        for (let c = 0; c < cell.length; c += 2) {
          const field = this.fields[cell[c]], i = cell[c + 1], st = field.stalks;
          if (st.state[i] === 2) continue;
          const dx = st.x[i] - x, dz = st.z[i] - z;
          const along = dx * fx + dz * fz, side = dx * fz - dz * fx; // side > 0: on its left
          if (y - st.y[i] > CAR.above) continue;
          if (field.look) {
            // A piece of a row, crushed if any of it is under the car: it's
            // long, so as far again as its half along the car and across it.
            const half = st.size[i] / 2, [rx, rz] = field.along === 'x' ? [1, 0] : [0, 1];
            if (Math.abs(along) > CAR.length + half * Math.abs(rx * fx + rz * fz) || Math.abs(side) > CAR.width + half * Math.abs(rx * fz - rz * fx)) continue;
            this.#crush(field, i);
            changed.add(field);
            continue;
          }
          if (Math.abs(along) > CAR.length) continue;
          if (Math.abs(side) < CAR.width) this.#lay(field, i, 2, fx * sign, fz * sign);
          else if (Math.abs(side) < CAR.width + CAR.brush && !st.state[i]) {
            const s = Math.sign(side); // away from the car, a little the way it's going
            this.#lay(field, i, 1, fz * s + fx * sign * 0.4, -fx * s + fz * sign * 0.4);
          } else continue;
          changed.add(field);
        }
      }
    }
    for (const f of changed) {
      f.mesh.instanceMatrix.needsUpdate = true;
      if (f.mesh.instanceColor) f.mesh.instanceColor.needsUpdate = true;
    }
  }

  /** Stands every stalk back up. */
  standUp() {
    const matrix = new THREE.Matrix4(), q = new THREE.Quaternion(), at = new THREE.Vector3(), size = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    for (const f of this.fields) {
      const st = f.stalks;
      let any = false;
      for (let i = 0; i < st.state.length; i++) {
        if (!st.state[i]) continue;
        any = true;
        st.state[i] = 0;
        if (f.look) size.set(f.look.w, f.heights[i], st.size[i]);
        else size.setScalar(st.size[i]);
        f.mesh.setMatrixAt(i, matrix.compose(at.set(st.x[i], st.y[i], st.z[i]), q.setFromAxisAngle(up, st.spin[i]), size));
        if (f.colorUp?.[i]) f.mesh.setColorAt(i, f.colorUp[i]);
      }
      if (!any) continue;
      f.mesh.instanceMatrix.needsUpdate = true;
      if (f.mesh.instanceColor) f.mesh.instanceColor.needsUpdate = true;
    }
  }

  /** Crushes piece `i` of a field of rows: flat on the ground, a little wider, its color toward the crop's `flat`. */
  #crush(field, i) {
    const st = field.stalks, look = field.look;
    field.mesh.getMatrixAt(i, LAY.m);
    LAY.m.decompose(LAY.at, LAY.q, LAY.size);
    if (!field.heights) field.heights = new Float32Array(st.state.length);
    field.heights[i] = LAY.size.y; // as tall as it stood, to stand it back up
    LAY.size.set(look.w * 1.25, LAY.size.y * look.crushed, st.size[i]);
    field.mesh.setMatrixAt(i, LAY.m.compose(LAY.at.set(st.x[i], st.y[i], st.z[i]), LAY.q, LAY.size));
    if (!field.colorUp) field.colorUp = [];
    if (!field.colorUp[i]) {
      field.mesh.getColorAt(i, COLOR);
      field.colorUp[i] = COLOR.clone();
    }
    field.mesh.setColorAt(i, COLOR.copy(field.colorUp[i]).lerp(LAY.flat.set(look.flat), 0.65));
    st.state[i] = 2;
  }

  /** Puts stalk `i` of `field` down: `state` 1 leaning, 2 flat, toward (wx, wz). */
  #lay(field, i, state, wx, wz) {
    const st = field.stalks;
    const len = Math.hypot(wx, wz) || 1;
    wx /= len;
    wz /= len;
    // Its own turn first, then tipped over toward the way: about up × way.
    LAY.spin.setFromAxisAngle(UP, st.spin[i]);
    LAY.tip.setFromAxisAngle(LAY.axis.set(wz, 0, -wx), state === 2 ? DOWN.flat : DOWN.lean);
    LAY.q.multiplyQuaternions(LAY.tip, LAY.spin);
    const sink = state === 2 ? DOWN.sink : 0;
    field.mesh.setMatrixAt(i, LAY.m.compose(LAY.at.set(st.x[i], st.y[i] - sink, st.z[i]), LAY.q, LAY.size.setScalar(st.size[i])));
    // Its color as it stood, kept to stand it back up; flat, it fades toward straw.
    if (!field.colorUp) field.colorUp = [];
    if (!field.colorUp[i]) {
      field.mesh.getColorAt(i, COLOR);
      field.colorUp[i] = COLOR.clone();
    }
    if (state === 2) field.mesh.setColorAt(i, COLOR.copy(field.colorUp[i]).lerp(FLAT, 0.45));
    st.state[i] = state;
    field.ways[i * 2] = wx;
    field.ways[i * 2 + 1] = wz;
  }

  /** Frees the corn's geometry and material. */
  dispose() {
    this.geometry.dispose();
    this.piece.dispose();
    this.material.dispose();
    for (const f of this.fields) f.mesh.dispose();
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const COLOR = new THREE.Color();
const FLAT = new THREE.Color(COLORS.flat);
const LAY = { flat: new THREE.Color(), spin: new THREE.Quaternion(), tip: new THREE.Quaternion(), q: new THREE.Quaternion(), axis: new THREE.Vector3(), at: new THREE.Vector3(), size: new THREE.Vector3(), m: new THREE.Matrix4() };
