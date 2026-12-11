// (Rodin) The towns' road signs and markings (town.js decides where):
// - traffic lights where the streets meet a town's main road (or at a
//   crossroads), a stop sign where a street ends at another;
// - a street name sign at each junction, a blade for each road's name;
// - speed limit signs, and a green guide sign where a road leaves a town,
//   naming the towns it leads to;
// - a zebra crosswalk and a stop line across each road coming in to lights
//   or a stop sign.
// In the style of the isometric-city assets, but not copied from that project.
//
// The signs stand on the sidewalk, facing the cars that come up to them
// (they drive on the right). Local coordinates: origin at the foot of the
// post, facing +Z; place() turns one to face an arm of an intersection,
// roadside() the cars going a way along a road. The car you drive knocks
// them over (userData.knock, physics.js).
//
// An intersection's lights take turns, the roads along X and the ones along Z:
// green, amber, red, with a moment of red both ways in between. Each
// intersection is in one of a few phases, so they don't all change at once.
// setTrafficTime() moves them along. The lamps' materials are shared by
// every light in the same phase on the same axis, and the geometries by all
// (userData.sharedGeometry, so nothing disposes them).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { material, mesh } from './kit.js';

export const CORNER = 0.455; // from the tile's middle to a corner sidewalk's (road.js)
const CYCLE = 16; // seconds for both ways to have had their green
const GREEN = 6;
const AMBER = 1.5;
const PHASES = 4;
const LIGHT = { pole: 0.3, head: { w: 0.042, h: 0.108, d: 0.03 }, lamp: 0.025, gap: 0.032 };
const SIGN = { pole: 0.19, face: 0.044, thick: 0.007 };
const LAMP_COLORS = { red: 0xff3b2f, amber: 0xffb020, green: 0x3ddc6a };

const geometries = new Map();
function geometry(key, make) {
  if (!geometries.has(key)) geometries.set(key, make());
  return geometries.get(key);
}
const boxOf = (w, h, d) => geometry(`box:${w}:${h}:${d}`, () => new THREE.BoxGeometry(w, h, d));
function part(geo, mat, x, y, z) {
  const m = mesh(geo, mat);
  m.position.set(x, y, z);
  m.userData.sharedGeometry = true;
  return m;
}

// lamps[phase][axis][color]: a material per lamp color, axis ('x' or 'z') and phase.
const lamps = Array.from({ length: PHASES }, () =>
  Object.fromEntries(['x', 'z'].map((axis) => [axis, Object.fromEntries(Object.entries(LAMP_COLORS).map(([name, color]) => [name, new THREE.MeshStandardMaterial({ color: 0x2a2d31, emissive: color, emissiveIntensity: 0, flatShading: true, roughness: 0.5 })]))])),
);

/** Which lamp is lit for the roads along `axis`, `t` seconds into the cycle. */
function lit(axis, t) {
  const s = (((axis === 'z' ? t : t - CYCLE / 2) % CYCLE) + CYCLE) % CYCLE;
  return s < GREEN ? 'green' : s < GREEN + AMBER ? 'amber' : 'red';
}

/** Which lamp is lit ('green', 'amber' or 'red') for the cars on the roads along `axis` at lights in phase `phase`, at `seconds` on the town's clock. */
export function lightAt(axis, phase, seconds) {
  return lit(axis, seconds + ((phase % PHASES) * CYCLE) / PHASES);
}

/** Moves the lights along: `seconds`, the town's clock. */
export function setTrafficTime(seconds) {
  for (let k = 0; k < PHASES; k++) {
    const t = seconds + (k * CYCLE) / PHASES;
    for (const axis of ['x', 'z']) {
      const on = lit(axis, t);
      for (const [name, m] of Object.entries(lamps[k][axis])) {
        const want = name === on ? 1.8 : 0;
        if (m.emissiveIntensity !== want) {
          m.emissiveIntensity = want;
          m.color.setHex(name === on ? LAMP_COLORS[name] : 0x2a2d31);
        }
      }
    }
  }
}

/** A traffic light for the cars on the roads along `axis`, in phase `phase`. */
export function createTrafficLight(axis, phase) {
  const group = new THREE.Group();
  group.name = 'traffic-light';
  const pole = material(0x3c4650);
  const head = material(0x23272d);
  const { w, h, d } = LIGHT.head;
  group.add(part(boxOf(0.016, LIGHT.pole, 0.016), pole, 0, LIGHT.pole / 2, 0));
  const headTop = LIGHT.pole + 0.014;
  group.add(part(boxOf(w, h, d), head, 0, headTop - h / 2, 0.004));
  const set = lamps[phase % PHASES][axis];
  const front = 0.004 + d / 2;
  ['red', 'amber', 'green'].forEach((name, i) => {
    const y = headTop - h / 2 + (1 - i) * LIGHT.gap;
    group.add(part(boxOf(LIGHT.lamp, LIGHT.lamp, 0.006), set[name], 0, y, front + 0.002));
    // A little visor over each lamp.
    group.add(part(boxOf(LIGHT.lamp + 0.006, 0.003, 0.014), head, 0, y + LIGHT.lamp / 2 + 0.003, front + 0.007));
  });
  group.userData.knock = 'sign';
  return group;
}

// The stop sign's face: white STOP on red, drawn once.
let stopFace = null;
function faceMaterial() {
  if (stopFace) return stopFace;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#c62b25';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 38px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('STOP', 64, 67);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  stopFace = new THREE.MeshStandardMaterial({ map: texture, roughness: 0.7 });
  return stopFace;
}

/** A stop sign. */
export function createStopSign() {
  const group = new THREE.Group();
  group.name = 'stop-sign';
  group.add(part(boxOf(0.009, SIGN.pole, 0.009), material(0xb8bcc2), 0, SIGN.pole / 2, 0));
  // An octagon, a flat edge on top: a red board of 8 sides (grey at the
  // back) and, just in front of it, the face, the right way up.
  const y = SIGN.pole + SIGN.face - 0.014;
  const board = geometry('stop:board', () => new THREE.CylinderGeometry(SIGN.face, SIGN.face, SIGN.thick, 8, 1, false, Math.PI / 8).rotateX(Math.PI / 2));
  group.add(part(board, [material(0xc62b25), material(0x9aa0a6), material(0x9aa0a6)], 0, y, 0.008));
  const face = geometry('stop:face', () => new THREE.CircleGeometry(SIGN.face * 0.97, 8, Math.PI / 8));
  group.add(part(face, faceMaterial(), 0, y, 0.008 + SIGN.thick / 2 + 0.0006));
  group.userData.knock = 'sign';
  return group;
}

// ---------------------------------------------------------------- signs with words

const GREEN_SIGN = '#1d6b45';
const FONT = 'system-ui, -apple-system, sans-serif';
const faces = new Map(); // what's drawn → { material, aspect }

/** A face drawn once on a canvas `h` pixels high (as wide as `width(ctx)`), cached by `key`. */
function drawn(key, h, width, paint) {
  if (faces.has(key)) return faces.get(key);
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  canvas.width = Math.ceil(width(ctx));
  canvas.height = h;
  paint(ctx, canvas.width, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const face = { material: new THREE.MeshStandardMaterial({ map: texture, roughness: 0.7 }), aspect: canvas.width / h };
  faces.set(key, face);
  return face;
}

/** A board `w` × `h` with `face` on its front (+Z) and back, its bottom at `y`. */
function board(face, w, h, y, edge, back = face) {
  const group = new THREE.Group();
  group.add(part(boxOf(w + 0.004, h + 0.004, 0.004), edge, 0, y + h / 2, 0));
  const plane = geometry(`plane:${w}:${h}`, () => new THREE.PlaneGeometry(w, h));
  for (const [side, f] of [[1, face], [-1, back]]) {
    if (!f) continue;
    const m = part(plane, f.material, 0, y + h / 2, side * 0.0025);
    m.rotation.y = side === 1 ? 0 : Math.PI;
    group.add(m);
  }
  return group;
}

/** A street's name, white on green, as wide as it needs. */
function nameFace(name) {
  const font = `600 40px ${FONT}`;
  return drawn(`street:${name}`, 56, (ctx) => ((ctx.font = font), ctx.measureText(name).width + 28), (ctx, w, h) => {
    ctx.fillStyle = GREEN_SIGN;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.font = font;
    ctx.fillStyle = '#ffffff';
    ctx.textBaseline = 'middle';
    ctx.fillText(name, 14, h / 2 + 2);
  });
}

/**
 * A street name sign: a post with a blade for each road's name, along the
 * road it names: the road along X's above the road along Z's. Either can be
 * null. It stands on the corner toward (sx, sz) of the intersection (not
 * turned), the blades reaching out over the road.
 */
export function createStreetSign({ x, z, sx, sz }) {
  const group = new THREE.Group();
  group.name = 'street-sign';
  const POST = 0.27, H = 0.042;
  group.add(part(boxOf(0.008, POST, 0.008), material(0x6f7780), 0, POST / 2, 0));
  [x, z].forEach((name, i) => {
    if (!name) return;
    const face = nameFace(name);
    const w = Math.min(0.34, H * face.aspect);
    const blade = board(face, w, w / face.aspect, POST - (i + 1) * (H + 0.004), material(0x1d6b45));
    if (i) {
      blade.rotation.y = -Math.PI / 2;
      blade.position.z = -sz * (w / 2 - 0.01);
    } else blade.position.x = -sx * (w / 2 - 0.01);
    group.add(blade);
  });
  group.userData.knock = 'sign';
  return group;
}

/** A speed limit sign: SPEED LIMIT and the number, black on white. */
export function createSpeedSign(limit) {
  const group = new THREE.Group();
  group.name = 'speed-sign';
  const POST = 0.19, W = 0.07, H = 0.09;
  group.add(part(boxOf(0.008, POST, 0.008), material(0xb8bcc2), 0, POST / 2, 0));
  const face = drawn(`speed:${limit}`, 128, () => 100, (ctx, w, h) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#111111';
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = '#111111';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 15px ${FONT}`;
    ctx.fillText('SPEED', w / 2, 28);
    ctx.fillText('LIMIT', w / 2, 46);
    ctx.font = `800 50px ${FONT}`;
    ctx.fillText(String(limit), w / 2, 88);
  });
  group.add(board(face, W, H, POST - 0.01, material(0x9aa0a6), null));
  group.userData.knock = 'sign';
  return group;
}

/** A green guide sign on two posts: a line for each place, with an arrow ahead. */
export function createGuideSign(places) {
  const group = new THREE.Group();
  group.name = 'guide-sign';
  const lines = places.slice(0, 3);
  const font = `700 44px ${FONT}`;
  const face = drawn(`guide:${lines.join('\n')}`, 20 + lines.length * 60, (ctx) => ((ctx.font = font), Math.max(...lines.map((l) => ctx.measureText(l).width)) + 110), (ctx, w, h) => {
    ctx.fillStyle = GREEN_SIGN;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    ctx.fillStyle = '#ffffff';
    ctx.font = font;
    ctx.textBaseline = 'middle';
    lines.forEach((line, i) => {
      const y = 40 + i * 60;
      ctx.fillText(line, 24, y + 2);
      // An arrow, straight on.
      ctx.beginPath();
      ctx.moveTo(w - 44, y - 20);
      ctx.lineTo(w - 26, y);
      ctx.lineTo(w - 37, y);
      ctx.lineTo(w - 37, y + 20);
      ctx.lineTo(w - 51, y + 20);
      ctx.lineTo(w - 51, y);
      ctx.lineTo(w - 62, y);
      ctx.closePath();
      ctx.fill();
    });
  });
  const H = 0.07 * lines.length + 0.03;
  const W = Math.min(0.6, H * face.aspect);
  const POST = 0.24;
  // Its origin is the board's edge nearest the road (local +X is away from it), so it's as far off the road however wide it is.
  const body = new THREE.Group();
  body.position.x = W / 2;
  for (const x of [-W / 3, W / 3]) body.add(part(boxOf(0.012, POST + H * 0.6, 0.012), material(0x8a9097), x, (POST + H * 0.6) / 2, -0.006));
  body.add(board(face, W, W / face.aspect, POST, material(0x165536), null));
  group.add(body);
  group.userData.knock = 'sign';
  return group;
}

// ---------------------------------------------------------------- markings

const PAINT = 0.002;
const ROAD_TOP = 0.012; // the asphalt's (road.js)

/**
 * The markings across the road coming in to an intersection from +Z: a
 * zebra crosswalk from curb to curb at its mouth, and a stop line across
 * the lane coming in (the cars drive on the right: +X side, heading -Z).
 */
function markingsGeometry() {
  return geometry('markings', () => {
    const parts = [];
    const STRIPE = 0.034, CURB = 0.4;
    for (let x = -CURB + STRIPE / 2; x <= CURB - STRIPE / 2 + 1e-6; x += STRIPE * 2) parts.push(new THREE.BoxGeometry(STRIPE, PAINT, 0.1).translate(x, ROAD_TOP + PAINT / 2, 0.39));
    parts.push(new THREE.BoxGeometry(CURB - 0.03, PAINT, 0.02).translate(0.03 + (CURB - 0.03) / 2, ROAD_TOP + PAINT / 2, 0.468));
    return mergeGeometries(parts);
  });
}

/** The crosswalk and stop line on the road coming in along the arm toward (dx, dz) of the intersection at (cx, y, cz). */
export function createMarkings(cx, y, cz, dx, dz) {
  const m = new THREE.Mesh(markingsGeometry(), material(0xf4f4ef, { roughness: 0.8 }));
  m.name = 'markings';
  m.receiveShadow = true;
  m.userData.sharedGeometry = true;
  m.position.set(cx, y, cz);
  m.rotation.y = Math.atan2(dx, dz);
  return m;
}

// ---------------------------------------------------------------- placing

/**
 * Turns `object` to face the cars going (fx, fz) along the road through
 * the tile centred at (cx, y, cz), on their right: `out` from the road's
 * middle (the sidewalk's, by default; more for a sign beside the road), and
 * `along` ahead.
 */
export function roadside(object, cx, y, cz, fx, fz, { out = CORNER, along = 0 } = {}) {
  // Their right is (-fz, fx).
  object.position.set(cx - fz * out + fx * along, y, cz + fx * out + fz * along);
  object.rotation.y = Math.atan2(-fx, -fz);
  return object;
}

/**
 * Turns `object` to face the cars coming in along the arm toward (dx, dz)
 * of the intersection centred at (cx, y, cz), on the corner to their right.
 */
export function place(object, cx, y, cz, dx, dz) {
  // Coming in, they head (-dx, -dz); their right is (dz, -dx).
  object.position.set(cx + (dx + dz) * CORNER, y, cz + (dz - dx) * CORNER);
  object.rotation.y = Math.atan2(dx, dz);
  return object;
}
