// (Rodin) A siding beside a station's track, with a train parked on it: a
// production release waiting on your approval, its title on a board along
// the train's roof. In the style of the isometric-city assets, but not copied
// from that project; the track and the cars are rail.js's and train.js's.
//
// Each end, where there's room, a turnout curves off it to join the station's
// track (createTurnout); where there isn't, a buffer stop ends it.
//
// Local coordinates: origin at the siding's middle on the ground, the track
// `length` tiles along X.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRail, GAUGE } from './rail.js';
import { createTrainCar, TRAIN_CAR } from './train.js';
import { DIRECTIONS } from './road.js';
import { box, material } from './kit.js';

const CARS = 3;
const SPACING = TRAIN_CAR.length + 0.04; // as trains.js couples them
const ROOF = 0.326; // the top of a car's roof (train.js)
const BOARD = { height: 0.19, lift: 0.05, thickness: 0.016 };
const COLOR = {
  stripe: 0xc0392b, // red, not the commuter trains' blue
  board: 0x2b2118,
  text: '#ffd76a',
  buffer: 0xb23a2e,
  bufferBar: 0xf4f1ea,
  post: 0x3c4650,
};

const textureCache = new Map();

/** The title in gold on a dark board, as a texture `aspect` times as wide as high. */
function titleTexture(title, aspect) {
  const key = `${title}:${aspect.toFixed(2)}`;
  if (textureCache.has(key)) return textureCache.get(key);
  const canvas = document.createElement('canvas');
  canvas.height = 160;
  canvas.width = Math.round(canvas.height * aspect);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = `#${COLOR.board.toString(16).padStart(6, '0')}`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = COLOR.text;
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
  ctx.fillStyle = COLOR.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // As large as fits, smaller for long titles; past the smallest, cut short.
  const room = canvas.width - 70;
  let size = Math.round(canvas.height * 0.58);
  const font = () => `600 ${size}px system-ui, -apple-system, sans-serif`;
  ctx.font = font();
  while (ctx.measureText(title).width > room && size > 44) {
    size -= 2;
    ctx.font = font();
  }
  let text = title;
  while (ctx.measureText(text).width > room && text.length > 1) text = `${text.slice(0, -2)}…`;
  ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 3);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  textureCache.set(key, texture);
  return texture;
}

/** A buffer stop at the end of the track, at x, facing the train (toward -sign). */
function bufferStop(group, x) {
  const stop = new THREE.Group();
  stop.userData.buffer = Math.sign(x);
  stop.add(box(0.05, 0.12, 0.2, material(COLOR.buffer), x, 0, 0));
  stop.add(box(0.012, 0.025, 0.22, material(COLOR.bufferBar), x - Math.sign(x) * 0.031, 0.085, 0));
  group.add(stop);
}

/** Takes the buffer stop off a siding's end (`side`: -1 west, 1 east), for a turnout to join it there. */
export function openSiding(siding, side) {
  const stop = siding.children.find((c) => c.userData.buffer === side);
  if (stop) siding.remove(stop);
}

// A turnout, like rail.js's track (its sizes and colors): ballast, sleepers
// and two rails, along an S from a siding's end over to the station's track
// a tile beside it.
const TRACK = {
  ballast: { width: 0.3, height: 0.02, color: 0x8b8178 },
  sleeper: { length: 0.25, width: 0.035, height: 0.01, color: 0x6b5440, perTile: 12 },
  rail: { width: 0.012, height: 0.014, color: 0x8a8d91 },
};
const TURNOUT = 2.5; // tiles along the track it takes to move over one
const LIFT = 0.0005; // over the station's track where they meet, so their tops don't flicker

/** A flat band `width` wide along `points` (x, z), `height` thick, its bottom at y. */
function band(points, width, height, y) {
  const left = [];
  const right = [];
  points.forEach((p, i) => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const nx = -(b.y - a.y) / len, nz = (b.x - a.x) / len;
    left.push(new THREE.Vector2(p.x + (nx * width) / 2, p.y + (nz * width) / 2));
    right.push(new THREE.Vector2(p.x - (nx * width) / 2, p.y - (nz * width) / 2));
  });
  const geometry = new THREE.ExtrudeGeometry(new THREE.Shape([...left, ...right.reverse()]), { depth: height, bevelEnabled: false, curveSegments: 1 });
  geometry.rotateX(Math.PI / 2); // shape (x, y) → ground (x, z); extrusion goes down
  geometry.translate(0, y + height, 0);
  return geometry;
}

/**
 * The turnout off a siding's `side` end (-1 west, 1 east). Its origin is the
 * middle of the two tiles past that end, beside the siding: it starts at the
 * siding's end (x = -side) and curves over to the station's track a tile
 * toward +z, joining it TURNOUT tiles on.
 */
export function createTurnout(side) {
  const group = new THREE.Group();
  group.name = 'turnout';
  const steps = 40;
  const at = (u) => new THREE.Vector2(-side + side * TURNOUT * u, (1 - Math.cos(Math.PI * u)) / 2);
  const center = Array.from({ length: steps + 1 }, (_, i) => at(i / steps));
  // Each rail along its own offset from the middle line.
  const offset = (d) =>
    center.map((p, i) => {
      const a = center[Math.max(0, i - 1)], b = center[Math.min(steps, i + 1)];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      return new THREE.Vector2(p.x - ((b.y - a.y) / len) * d, p.y + ((b.x - a.x) / len) * d);
    });
  const { ballast, sleeper, rail } = TRACK;
  group.add(new THREE.Mesh(band(center, ballast.width, ballast.height + LIFT, 0), material(ballast.color)));

  // Sleepers a twelfth of a tile apart along it, across it.
  const lengths = [0];
  for (let i = 1; i <= steps; i++) lengths.push(lengths[i - 1] + center[i].distanceTo(center[i - 1]));
  const total = lengths[steps];
  const sleepers = [];
  for (let d = 0.5 / sleeper.perTile; d < total; d += 1 / sleeper.perTile) {
    const i = Math.max(1, lengths.findIndex((l) => l >= d));
    const t = (d - lengths[i - 1]) / (lengths[i] - lengths[i - 1]);
    const p = center[i - 1].clone().lerp(center[i], t);
    const angle = Math.atan2(center[i].y - center[i - 1].y, center[i].x - center[i - 1].x);
    const g = new THREE.BoxGeometry(sleeper.width, sleeper.height, sleeper.length);
    g.rotateY(-angle);
    g.translate(p.x, ballast.height + LIFT + sleeper.height / 2, p.y);
    sleepers.push(g);
  }
  group.add(new THREE.Mesh(mergeGeometries(sleepers), material(sleeper.color)));
  const steel = material(rail.color, { roughness: 0.4, metalness: 0.6 });
  for (const s of [-1, 1]) group.add(new THREE.Mesh(band(offset((s * GAUGE) / 2), rail.width, rail.height, ballast.height + sleeper.height + LIFT), steel));
  return group;
}

/**
 * A siding `length` tiles long, its ends stopped, and on it a train whose
 * roof board reads `title`.
 */
export function createSiding({ title, length = 4 }) {
  const group = new THREE.Group();
  group.name = 'siding';

  const through = DIRECTIONS[1].bit | DIRECTIONS[3].bit; // E and W
  for (let i = 0; i < length; i++) {
    const rail = createRail(through);
    rail.position.x = i - (length - 1) / 2;
    group.add(rail);
  }
  for (const end of [-1, 1]) bufferStop(group, end * (length / 2 - 0.12));

  // The train: a cab car at each end (both facing out), red-striped.
  const red = material(COLOR.stripe, { roughness: 0.5 });
  const blue = material(0x1f5fbf, { roughness: 0.5 }); // train.js's stripe
  for (let i = 0; i < CARS; i++) {
    const car = createTrainCar({ cab: i === 0 || i === CARS - 1 });
    car.traverse((o) => { if (o.material === blue) o.material = red; });
    car.position.x = ((CARS - 1) / 2 - i) * SPACING;
    car.rotation.y = Math.PI / 2 + (i === CARS - 1 ? Math.PI : 0);
    group.add(car);
  }

  // The title along the roof, readable from both sides.
  const width = CARS * SPACING - 0.12;
  const bottom = ROOF + BOARD.lift;
  for (const x of [-width / 3, 0, width / 3]) group.add(box(0.016, BOARD.lift + 0.02, 0.016, material(COLOR.post), x, ROOF, 0));
  group.add(box(width, BOARD.height, BOARD.thickness, material(COLOR.board), 0, bottom, 0));
  const text = new THREE.MeshStandardMaterial({ map: titleTexture(title, width / BOARD.height), roughness: 0.7 });
  const face = new THREE.PlaneGeometry(width - 0.01, BOARD.height - 0.01);
  for (const side of [1, -1]) {
    const plane = new THREE.Mesh(face, text);
    plane.position.set(0, bottom + BOARD.height / 2, side * (BOARD.thickness / 2 + 0.001));
    plane.rotation.y = side === 1 ? 0 : Math.PI;
    group.add(plane);
  }
  return group;
}
