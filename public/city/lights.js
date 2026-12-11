// (Rodin) The City's lights after dark (sky.js says how dark it is):
// - windows: the houses' and the buildings' glass lights up, window by
//   window (a building's, floor by floor), a few at a time as it gets dark;
//   late at night most go out, and some come back on before dawn;
// - street lamps along the towns' streets, like the station's, each with a
//   pool of light on the ground under it, and pools under the station's;
// - signs: the painted ones (on the roofs, the building sites' boards, the
//   parks', the streets' and the station's) glow, lit from within;
// - cars: the moving cars' headlights and taillights shine (the parked cars'
//   stay off), each headlight with its own beam on the road ahead, and the
//   taillights brighten into brake lights while a car slows or stands; the
//   trains' headlights too. The car you drive has high beams (H in drive.js):
//   longer, brighter beams.
// - helicopters (heliport.js): their navigation lights (red on the left,
//   green on the right, white on the tail) glow, and their red beacons
//   flash; the one you fly (fly.js) shines its searchlight on the ground
//   ahead of it and below.
//
// The pools and beams are flat glows on the ground (added, not real lights),
// so there can be hundreds of them. Only the car you drive lights what's
// ahead for real, with a spotlight per headlight, and the helicopter you fly
// with its searchlight. The street lamps are
// instanced: three meshes for all of them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { material } from './kit.js';
import { CORNER } from './traffic.js';
import { HELI_LAMPS } from './heliport.js';

// The glass that lights up: house.js's windows (kit.js's windowMesh) and building.js's.
const GLASS = [material(0x41566e, { roughness: 0.3, metalness: 0.1 }), material(0x3a5068, { roughness: 0.15, metalness: 0.35 })];
const WINDOW_LIGHT = 0xffc46b;
// Windows come on in GROUPS steps as it gets dark; each group goes to bed at
// its own time and gets up at its own time.
const GROUPS = 5;
const LIT = { house: 0.6, floor: 0.75 }; // the share of windows that are ever lit
const BED = (k) => 22.5 + k * 0.7; // o'clock
const UP = (k) => 4.6 + k * 0.35;

// Car lights: car.js's (and the convertible's and the trains') materials,
// and brighter copies for the cars on the move. Told by their colors, as
// car.js keeps its own materials, not kit.js's.
const lamp = (color, emissive) => (m) => m?.color?.getHex() === color && m.emissive?.getHex() === emissive;
const isHead = lamp(0xfff6d8, 0x555040);
const isTail = lamp(0xd23a2e, 0x401010);
const HEAD_ON = new THREE.MeshStandardMaterial({ color: 0xfff6d8, emissive: 0xfff0c8, flatShading: true, roughness: 0.9 });
const TAIL_ON = new THREE.MeshStandardMaterial({ color: 0xd23a2e, emissive: 0xff2a1a, flatShading: true, roughness: 0.9 });
const HIGH_ON = HEAD_ON.clone(); // the headlights with the high beams on
const BRAKE_ON = TAIL_ON.clone(); // the taillights as brake lights, bright by day too
BRAKE_ON.emissive.set(0xff1e10);
// Each headlight's beam on the ground (tiles): as wide as `width` at its
// far end, `length` ahead, turned out from the car's middle by `toe`
// (radians). The high beams reach twice as far.
const BEAM = { low: { width: 0.3, length: 0.7, toe: 0.07, opacity: 0.45 }, high: { width: 0.42, length: 1.4, toe: 0.035, opacity: 0.6 } };
const TAIL_GLOW = { opacity: 0.3, brake: 0.75 }; // the red on the road behind, at night
// The car you drive: a spotlight from each headlight, aimed at the road
// `aim` tiles ahead, as far as `distance`.
const SPOT = {
  color: 0xfff0d6,
  penumbra: 0.6,
  decay: 1.2,
  low: { intensity: 0.5, distance: 1.6, angle: 0.5, aim: 0.7 },
  high: { intensity: 0.9, distance: 3.4, angle: 0.36, aim: 1.6 },
};

// Helicopters' lights: how bright the lamps get at night, and the halo round
// each (a glow facing the camera, `size` tiles across). The beacons flash
// twice every `every` seconds, each flash `flash` long, `gap` apart.
const HELI_GLOW = {
  red: { color: 0xff3a2a, size: 0.045, opacity: 0.8 },
  green: { color: 0x3aff6a, size: 0.045, opacity: 0.8 },
  white: { color: 0xffffff, size: 0.04, opacity: 0.7 },
  beacon: { color: 0xff2a18, size: 0.08, opacity: 1 },
};
const BEACON = { every: 1.4, flash: 0.09, gap: 0.22 };
// The searchlight of the helicopter you fly: from under its nose, down and
// `ahead` (radians) forward, its pool on the ground about as bright however
// high it flies (its intensity grows with how far the ground is), and a
// faint shaft of light down to it, `shaft` bright.
const SEARCH = { color: 0xfff4dc, intensity: 1.6, angle: 0.3, penumbra: 0.55, decay: 1.2, ahead: 0.45, shaft: 0.16 };

// The street lamp, as station.js's: a post, the lamp and a cap.
const POST = material(0x3c4650);
const LAMP = material(0xfff1c4, { emissive: 0x6b5a2a }); // station.js's lamps too
const LAMP_HEIGHT = 0.26;
const LAMP_OUT = CORNER; // from the road's middle, on the sidewalk
const POOL = { radius: 0.36, y: 0.024, color: 0xffd9a0 };
const SIGN_GLOW = 0.75; // a sign's glow at night, on top of what it had by day

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
// A number from 0 to 1 that's always the same for the same place.
const hash = (x, y, z) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};

/** A soft white disc on transparent, for the glows. */
function glowTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** A shaft of light on transparent: brightest at the top (the lamp), fading down. */
function shaftTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 4;
  canvas.height = 64;
  const g = canvas.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.04, 'rgba(255,255,255,1)');
  grad.addColorStop(0.5, 'rgba(255,255,255,0.35)');
  grad.addColorStop(1, 'rgba(255,255,255,0.05)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * A headlight's beam on transparent: from a point at the top (the lamp) it
 * widens down to the far end, brightest near the lamp and in its middle,
 * fading out at its edges and its end.
 */
function beamTexture() {
  const w = 64, h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  const image = g.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    const t = y / (h - 1); // 0 at the lamp, 1 at the far end
    const half = 0.12 + 0.88 * t; // its half-width, of the picture's
    const along = smooth(0, 0.06, t) * (1 - t) ** 1.4;
    for (let x = 0; x < w; x++) {
      const edge = Math.abs(((x + 0.5) / w) * 2 - 1) / half;
      const a = edge >= 1 ? 0 : (1 - edge * edge) * along;
      const i = (y * w + x) * 4;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = 255;
      image.data[i + 3] = Math.round(a * 255);
    }
  }
  g.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function glowMaterial(map, color) {
  return new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
}

const DOWN = new THREE.Vector3(0, -1, 0);
// A flat square on the ground, 1 across, its middle at the origin.
const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
// The same from its back edge at the origin, 1 ahead (+Z): a beam's, whose
// picture's top (the lamp) is that back edge.
const ahead = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);

export class NightLights {
  constructor({ town, scene }) {
    this.town = town;
    this.group = new THREE.Group();
    this.group.name = 'night-lights';
    scene.add(this.group);
    const glow = glowTexture();
    this.pool = glowMaterial(glow, POOL.color);
    const beam = beamTexture();
    this.beam = { low: glowMaterial(beam, 0xfff2d0), high: glowMaterial(beam, 0xfff6e0) };
    this.tail = { off: glowMaterial(glow, 0xff3020), brake: glowMaterial(glow, 0xff2414) };
    this.cars = new WeakMap(); // a lit car → its lamps (#light)
    // The spotlights stay in the scene, off (intensity 0) when you don't
    // drive: adding or removing a light recompiles every material.
    this.spots = [0, 1].map(() => {
      const spot = new THREE.SpotLight(SPOT.color, 0, SPOT.low.distance, SPOT.low.angle, SPOT.penumbra, SPOT.decay);
      this.group.add(spot, spot.target);
      return spot;
    });
    // The searchlight, the same way.
    this.search = new THREE.SpotLight(SEARCH.color, 0, 4, SEARCH.angle, SEARCH.penumbra, SEARCH.decay);
    this.group.add(this.search, this.search.target);
    // Its shaft: a cone 1 long and 1 across at its base, its tip at the
    // origin, pointing down (-Y).
    this.shaft = new THREE.Mesh(
      new THREE.ConeGeometry(1, 1, 24, 1, true).translate(0, -0.5, 0),
      Object.assign(glowMaterial(shaftTexture(), SEARCH.color), { side: THREE.DoubleSide }),
    );
    this.shaft.renderOrder = 3;
    this.shaft.visible = false;
    this.group.add(this.shaft);
    // The helicopters' halos, one material for each kind of light.
    this.halo = Object.fromEntries(Object.entries(HELI_GLOW).map(([kind, g]) => [kind, new THREE.SpriteMaterial({ map: glow, color: g.color, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })]));
    // A lit copy of each glass for each group of windows.
    this.windows = Array.from({ length: GROUPS }, () =>
      new Map(GLASS.map((m) => [m, Object.assign(m.clone(), { emissive: new THREE.Color(WINDOW_LIGHT), emissiveIntensity: 0 })])),
    );
    this.lampGeometry = {
      post: new THREE.BoxGeometry(0.014, LAMP_HEIGHT, 0.014).translate(0, LAMP_HEIGHT / 2, 0),
      head: mergeGeometries([new THREE.BoxGeometry(0.04, 0.03, 0.04).translate(0, LAMP_HEIGHT + 0.015, 0), new THREE.BoxGeometry(0.05, 0.008, 0.05).translate(0, LAMP_HEIGHT + 0.034, 0)]),
    };
    this.lamps = null;
    this.signs = new Set();
  }

  /** After the town is rebuilt: lights its windows and puts up its street lamps. */
  rebuild() {
    const objects = this.town.world.objects;
    objects.updateMatrixWorld(true);
    const at = new THREE.Vector3();
    const pools = [];
    this.signs = new Set();
    const inFlag = (o) => {
      for (; o; o = o.parent) if (o.name === 'flag') return true;
      return false;
    };
    const helicopters = [];
    objects.traverse((o) => {
      if (o.userData.helicopter) helicopters.push(o);
      if (!o.isMesh) return;
      // A painted sign (a canvas on its face), not a flag: it glows with its own picture.
      const face = o.material;
      if (face?.isMeshStandardMaterial && face.map?.isCanvasTexture && !inFlag(o)) {
        if (!face.userData.glows) {
          face.userData.glows = { by: face.emissiveMap ? face.emissiveIntensity : 0 };
          if (!face.emissiveMap) {
            face.emissive.set(0xffffff);
            face.emissiveMap = face.map;
            face.emissiveIntensity = 0;
            face.needsUpdate = true;
          }
        }
        this.signs.add(face); // a shared face (the station's) is kept from one town to the next
        return;
      }
      // A station's lamp: a pool under it.
      if (o.material === LAMP && !o.userData.streetLamp) {
        o.getWorldPosition(at);
        pools.push([at.x, at.y - 0.22 + POOL.y - 0.02, at.z]);
        return;
      }
      const i = GLASS.indexOf(o.material);
      if (i < 0 || o.parent?.userData.helicopter) return; // a helicopter's windscreen is the same glass, not a window
      o.getWorldPosition(at);
      const r = hash(at.x, at.y, at.z);
      const share = o.parent?.userData.part?.startsWith('floor-') ? LIT.floor : LIT.house;
      if (r >= share) return;
      o.material = this.windows[Math.floor((r / share) * GROUPS)].get(GLASS[i]);
    });
    this.#streetLamps(pools);
    for (const heli of helicopters) this.#lightHelicopter(heli);
  }

  /**
   * A halo round each of a helicopter's lights but its searchlight (a copy
   * of it, flown, gets them too). Sprites, not meshes: what picks things and
   * what a helicopter or a car bumps into look past them.
   */
  #lightHelicopter(heli) {
    if (heli.userData.lit) return;
    heli.userData.lit = true;
    for (const lamp of [...heli.children]) {
      const kind = lamp.userData.heliLamp;
      if (!kind || !this.halo[kind]) continue;
      const halo = new THREE.Sprite(this.halo[kind]);
      halo.userData.glow = true;
      halo.position.copy(lamp.position);
      halo.scale.setScalar(HELI_GLOW[kind].size);
      halo.renderOrder = 3;
      heli.add(halo);
    }
  }

  /**
   * Every frame: `sky` (sky.js) says how dark it is and what time; `cars`,
   * the cars on the move, `driven` the one you drive. A car's
   * userData.braking turns its brake lights on, and userData.highBeams its
   * high beams.
   */
  update(sky, cars = [], driven = null, flown = null) {
    const night = sky.night;
    const hour = sky.hour;
    this.windows.forEach((byGlass, k) => {
      // On in turn as it gets dark; off at bedtime, back on before dawn.
      const dark = smooth(0.1 + k * 0.15, 0.25 + k * 0.15, night);
      const awake = hour >= 12 ? 1 - smooth(BED(k), BED(k) + 0.3, hour) : smooth(UP(k), UP(k) + 0.3, hour);
      const on = dark * (k === 0 ? Math.max(awake, 0.35) : awake);
      for (const m of byGlass.values()) m.emissiveIntensity = on * 0.9;
    });
    LAMP.emissiveIntensity = 1 + night * 4;
    for (const face of this.signs) face.emissiveIntensity = face.userData.glows.by + night * SIGN_GLOW;
    this.pool.opacity = night * 0.5;
    HEAD_ON.emissiveIntensity = 0.33 + night * 1.2;
    TAIL_ON.emissiveIntensity = 0.25 + night * 1.4;
    HIGH_ON.emissiveIntensity = 0.5 + night * 2;
    BRAKE_ON.emissiveIntensity = 1.6 + night * 1.2;
    this.beam.low.opacity = night * BEAM.low.opacity;
    this.beam.high.opacity = night * BEAM.high.opacity;
    this.tail.off.opacity = night * TAIL_GLOW.opacity;
    this.tail.brake.opacity = night * TAIL_GLOW.brake;
    for (const car of cars) if (car) this.#switch(car, this.cars.get(car) || this.#light(car));
    for (const train of this.town.trains.children) if (!train.userData.lit) this.#lightTrain(train);
    this.#spots(driven && this.cars.get(driven), night);
    this.#helicopters(night, flown);
  }

  /** The helicopters' lights: steady and flashing, and the searchlight of the one you fly (`flown`, or null). */
  #helicopters(night, flown) {
    const t = performance.now() / 1000 % BEACON.every;
    const flash = t < BEACON.flash || (t > BEACON.gap && t < BEACON.gap + BEACON.flash) ? 1 : 0;
    for (const kind of ['red', 'green', 'white']) {
      HELI_LAMPS[kind].emissiveIntensity = 0.2 + night * 2.5;
      this.halo[kind].opacity = night * HELI_GLOW[kind].opacity;
    }
    HELI_LAMPS.beacon.emissiveIntensity = flash * (1 + night * 3);
    this.halo.beacon.opacity = flash * (0.25 + 0.75 * night) * HELI_GLOW.beacon.opacity;

    // The searchlight: its lamp lit (on the copy you fly only) and the light
    // from it, aimed down and ahead the way the helicopter leans.
    let lamp = null;
    flown?.traverse((o) => { if (o.userData.heliLamp === 'search') lamp = o; });
    if (lamp && !lamp.userData.on) {
      lamp.userData.on = true;
      lamp.material = this.searchOn ||= HELI_LAMPS.search.clone();
    }
    if (this.searchOn) this.searchOn.emissiveIntensity = night * 3;
    const spot = this.search;
    if (!lamp || night < 0.01) {
      spot.intensity = 0;
      this.shaft.visible = false;
      return;
    }
    lamp.updateWorldMatrix(true, false);
    spot.position.setFromMatrixPosition(lamp.matrixWorld);
    // Down and forward, in the helicopter's own frame (its nose toward +X).
    const way = new THREE.Vector3(Math.sin(SEARCH.ahead), -Math.cos(SEARCH.ahead), 0).transformDirection(lamp.parent.matrixWorld);
    const p = spot.position;
    const below = Math.max(0.05, p.y - this.town.floorAt(p.x, p.z));
    const reach = way.y < -0.2 ? below / -way.y : below * 5; // along the beam to the ground
    spot.target.position.copy(p).addScaledVector(way, reach);
    spot.target.updateMatrixWorld();
    spot.distance = reach * 1.8 + 0.5;
    spot.intensity = night * SEARCH.intensity * Math.max(1, reach) ** SEARCH.decay;
    // The shaft, from the lamp to the ground, as wide as the pool's bright middle.
    const shaft = this.shaft;
    shaft.visible = true;
    shaft.position.copy(p);
    shaft.quaternion.setFromUnitVectors(DOWN, way);
    const across = reach * Math.tan(SEARCH.angle * 0.75);
    shaft.scale.set(across, reach, across);
    shaft.material.opacity = night * SEARCH.shaft;
  }

  /**
   * Turns a car's lights on: its lamps, a beam ahead of each headlight and
   * the glow behind. Returns its lamps, for #switch.
   */
  #light(car) {
    const heads = [], tails = [];
    car.traverse((o) => {
      if (isHead(o.material)) heads.push(o);
      else if (isTail(o.material)) tails.push(o);
    });
    for (const o of heads) o.material = HEAD_ON;
    for (const o of tails) o.material = TAIL_ON;
    // Where each headlight is on the car (its nose toward +Z, car.js),
    // and its front: its beam starts there.
    car.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const lamps = heads.map((o) => {
      box.setFromObject(o);
      const at = car.worldToLocal(box.getCenter(new THREE.Vector3()));
      at.z = car.worldToLocal(box.max.clone()).z;
      return at;
    });
    const glow = (geometry, material) => {
      const m = new THREE.Mesh(geometry, material);
      m.userData.sharedGeometry = true;
      m.userData.glow = true; // light on the ground, not part of the car: physics.js leaves it out of its body
      m.renderOrder = 2;
      car.add(m);
      return m;
    };
    const beams = lamps.map((at) => {
      const m = glow(ahead, this.beam.low);
      m.position.set(at.x, 0.006, at.z);
      return m;
    });
    const tail = glow(flat, this.tail.off);
    tail.scale.set(0.24, 1, 0.16);
    tail.position.set(0, 0.006, -0.2);
    const state = { heads, tails, lamps, beams, tail, high: null, brake: null };
    this.cars.set(car, state);
    return state;
  }

  /** A car's high beams and brake lights, on or off as its userData says. */
  #switch(car, state) {
    const high = !!car.userData.highBeams;
    if (high !== state.high) {
      state.high = high;
      const beam = high ? BEAM.high : BEAM.low;
      for (const o of state.heads) o.material = high ? HIGH_ON : HEAD_ON;
      state.beams.forEach((m, i) => {
        m.material = high ? this.beam.high : this.beam.low;
        m.scale.set(beam.width, 1, beam.length);
        m.rotation.y = Math.sign(state.lamps[i].x) * beam.toe; // turned out, away from the middle
      });
    }
    const brake = !!car.userData.braking;
    if (brake !== state.brake) {
      state.brake = brake;
      for (const o of state.tails) o.material = brake ? BRAKE_ON : TAIL_ON;
      state.tail.material = brake ? this.tail.brake : this.tail.off;
    }
  }

  /** The car you drive (its lamps, or none): a spotlight from each headlight down the road ahead. */
  #spots(state, night) {
    const spec = state?.high ? SPOT.high : SPOT.low;
    this.spots.forEach((spot, i) => {
      const at = state?.lamps[i];
      spot.intensity = at ? night * spec.intensity : 0;
      if (!at) return;
      const car = state.beams[i].parent;
      spot.distance = spec.distance;
      spot.angle = spec.angle;
      spot.position.copy(at);
      car.localToWorld(spot.position);
      spot.target.position.set(at.x * 2, 0, at.z + spec.aim);
      car.localToWorld(spot.target.position);
      spot.target.updateMatrixWorld();
    });
  }

  /** Turns a train's headlights and taillights on. */
  #lightTrain(train) {
    train.userData.lit = true;
    train.traverse((o) => {
      if (isHead(o.material)) o.material = HEAD_ON;
      else if (isTail(o.material)) o.material = TAIL_ON;
    });
  }

  /**
   * A lamp on the sidewalk of each straight bit of a town's street (taking
   * turns from one side to the other), none where there's a sign, and a pool
   * under each and under `pools` (the station's).
   */
  #streetLamps(pools) {
    if (this.lamps) {
      for (const m of this.lamps) {
        this.group.remove(m);
        m.dispose();
      }
    }
    const town = this.town;
    const world = town.world;
    const isRoad = (x, z) => ['road', 'crossing'].includes(world.getTile(x, z)?.type);
    const signs = town.traffic.children.map((o) => o.position);
    const posts = [];
    for (const tile of world.tiles) {
      if (tile.type !== 'road' || tile.water || !town.inTown?.(tile.x, tile.z)) continue;
      const alongX = isRoad(tile.x - 1, tile.z) && isRoad(tile.x + 1, tile.z);
      const alongZ = isRoad(tile.x, tile.z - 1) && isRoad(tile.x, tile.z + 1);
      if (alongX === alongZ) continue; // a junction, a corner or a dead end
      if (alongX ? isRoad(tile.x, tile.z - 1) || isRoad(tile.x, tile.z + 1) : isRoad(tile.x - 1, tile.z) || isRoad(tile.x + 1, tile.z)) continue;
      const side = (tile.x + tile.z) % 2 ? 1 : -1;
      const cx = tile.x + 0.5, cz = tile.z + 0.5;
      const x = alongX ? cx : cx + side * LAMP_OUT;
      const z = alongX ? cz + side * LAMP_OUT : cz;
      if (signs.some((p) => Math.hypot(p.x - x, p.z - z) < 0.2)) continue;
      const y = (tile.object?.position.y ?? 0) + 0.02; // on the sidewalk
      posts.push([x, y, z]);
      // The pool, toward the road.
      pools.push([alongX ? x : x - side * 0.12, y - 0.02 + POOL.y, alongX ? z - side * 0.12 : z]);
    }
    const m = new THREE.Matrix4();
    const instanced = (geometry, mat, list, scale = 1) => {
      const mesh = new THREE.InstancedMesh(geometry, mat, Math.max(1, list.length));
      mesh.count = list.length;
      list.forEach(([x, y, z], i) => mesh.setMatrixAt(i, m.makeScale(scale, 1, scale).setPosition(x, y, z)));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.frustumCulled = false; // spread over the whole map
      return mesh;
    };
    const post = instanced(this.lampGeometry.post, POST, posts);
    post.castShadow = true;
    const head = instanced(this.lampGeometry.head, LAMP, posts);
    head.userData.streetLamp = true;
    const pool = instanced(flat, this.pool, pools, POOL.radius * 2);
    pool.renderOrder = 2;
    this.lamps = [post, head, pool];
    this.group.add(...this.lamps);
  }
}
