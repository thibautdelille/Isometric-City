// (Rodin) A tower crane, for a PR's preview environment (lib/previews.js):
// beside a house, at the back corner of its lot, or on a stack's building's
// roof. In the style of the isometric-city assets (kit.js's flat-shaded
// boxes), but not copied from that project.
//
// A yellow lattice mast on a concrete foot, and on top of it the part that
// turns: the jib reaching out over the house with its trolley and hook, the
// counter-jib with its weights, the operator's cab, and the peak with its
// ties and a beacon. The beacon says how the preview is: green, ready; amber
// and blinking while it deploys, the jib swinging round as if at work; red,
// its deploy failed; off, it's asleep (torn down after a while). Everything
// is one clickable part, 'crane'.
//
// A PR with no preview has an empty 'crane-slot' instead: a see-through
// crane, hidden until the spot is hovered or picked, as a building's
// heliport spot (heliport.js).
//
// Local coordinates: origin at the foot, on the ground (or the roof); the
// jib reaches along +Z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { box, material, mesh } from './kit.js';

const MAST = 0.05; // the mast's width
const POST = 0.007; // a lattice member's thickness
const PANEL = 0.055; // the mast's lattice panels' height
const JIB = { width: 0.026, height: 0.03 };
const PEAK = 0.11; // the peak, above the turntable
const CABLE = 0.003;

const MAT = {
  steel: () => material(0xf2b705),
  dark: () => material(0x2b2f35),
  concrete: () => material(0x9a9a94),
  cab: () => material(0xe9e9e4),
  glass: () => material(0x3a5068, { roughness: 0.15, metalness: 0.35 }),
};

// The beacon's colors (and glow) for each state.
export const BEACON = {
  ready: { color: 0x4cff6a, glow: 1.6 },
  deploying: { color: 0xffb020, glow: 1.8 },
  starting: { color: 0xffb020, glow: 1.8 },
  failed: { color: 0xff3b30, glow: 1.8 },
  asleep: { color: 0x55595e, glow: 0 },
};
// One per state, shared: the deploying cranes' beacons blink together.
const beacons = new Map();
export function beaconMaterial(state) {
  const key = BEACON[state] ? state : 'asleep';
  if (!beacons.has(key)) {
    const b = BEACON[key];
    beacons.set(key, new THREE.MeshStandardMaterial({ color: b.color, emissive: b.color, emissiveIntensity: b.glow, flatShading: true }));
  }
  return beacons.get(key);
}

/** A thin bar from `a` to `b` ([x, y, z]), `t` thick, as a geometry. */
function bar(a, b, t = POST) {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
  const length = from.distanceTo(to);
  const g = new THREE.BoxGeometry(t, length, t);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
  g.applyQuaternion(q);
  g.translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
  return g;
}

/** The mast's lattice, `height` tall: four posts, and a ring and a diagonal on each face every panel. */
function mastGeometry(height) {
  const h = MAST / 2 - POST / 2;
  const parts = [];
  for (const [x, z] of [[h, h], [-h, h], [h, -h], [-h, -h]]) parts.push(bar([x, 0, z], [x, height, z]));
  const faces = [[[h, h], [-h, h]], [[-h, h], [-h, -h]], [[-h, -h], [h, -h]], [[h, -h], [h, h]]];
  const panels = Math.max(1, Math.round(height / PANEL));
  const step = height / panels;
  for (let i = 0; i < panels; i++) {
    const y0 = i * step, y1 = y0 + step;
    for (const [[ax, az], [bx, bz]] of faces) {
      parts.push(bar([ax, y1, az], [bx, y1, bz], POST * 0.8));
      const [p, q] = i % 2 ? [[ax, az], [bx, bz]] : [[bx, bz], [ax, az]];
      parts.push(bar([p[0], y0, p[1]], [q[0], y1, q[1]], POST * 0.7));
    }
  }
  return mergeGeometries(parts);
}

/** A jib's truss along +Z from `z0` to `z1`: two bottom chords, a top chord and a zigzag between. */
function trussGeometry(z0, z1) {
  const w = JIB.width / 2, top = JIB.height;
  const parts = [bar([w, 0, z0], [w, 0, z1]), bar([-w, 0, z0], [-w, 0, z1]), bar([0, top, z0], [0, top * 0.7, z1])];
  const n = Math.max(2, Math.round((z1 - z0) / 0.045));
  for (let i = 0; i < n; i++) {
    const za = z0 + ((z1 - z0) * i) / n, zb = z0 + ((z1 - z0) * (i + 1)) / n;
    const ya = top * (1 - (0.3 * (za - z0)) / (z1 - z0)), yb = top * (1 - (0.3 * (zb - z0)) / (z1 - z0));
    for (const x of [w, -w]) parts.push(bar([x, 0, za], [0, i % 2 ? ya : yb, i % 2 ? za : zb], POST * 0.7));
    parts.push(bar([w, 0, zb], [-w, 0, zb], POST * 0.7));
  }
  return mergeGeometries(parts);
}

/**
 * The crane: { group, slew, beacon }. `height`: the mast's (from the foot to
 * the turntable); `reach`: the jib's length; `foot`: a concrete foot under it
 * (not on a roof); `state`: the beacon's (see BEACON). `slew` is the part
 * that turns, `beacon` the lamp, for town.js to swing and blink.
 */
export function createCrane({ height = 0.7, reach = 0.5, foot = true, state = 'ready' } = {}) {
  const group = new THREE.Group();
  group.userData.part = 'crane';
  const steel = MAT.steel(), dark = MAT.dark();

  if (foot) group.add(box(0.12, 0.03, 0.12, MAT.concrete()));
  else group.add(box(0.08, 0.01, 0.08, dark));
  const base = foot ? 0.03 : 0.01;
  const mast = mesh(mastGeometry(height - base), steel);
  mast.position.y = base;
  group.add(mast);

  // The part that turns, on its turntable at the mast's top.
  const slew = new THREE.Group();
  slew.position.y = height;
  group.add(slew);
  slew.add(box(MAST + 0.012, 0.014, MAST + 0.012, dark));
  const deck = 0.014;
  // The jib out over the house, and the counter-jib behind with its weights.
  const jib = mesh(trussGeometry(MAST / 2, reach), steel);
  jib.position.y = deck;
  slew.add(jib);
  const back = Math.max(0.14, reach * 0.36);
  const counter = mesh(trussGeometry(-MAST / 2, -back).scale(1, 0.7, 1), steel);
  counter.position.y = deck;
  slew.add(counter);
  slew.add(box(JIB.width + 0.01, 0.004, back - 0.02, dark, 0, deck, -back / 2 - 0.01));
  for (let i = 0; i < 3; i++) slew.add(box(JIB.width + 0.016, 0.03, 0.016, MAT.concrete(), 0, deck + 0.004, -back + 0.012 + i * 0.018));
  // The operator's cab, beside the mast at the jib's root, its window toward the jib.
  slew.add(box(0.034, 0.03, 0.036, MAT.cab(), MAST / 2 + 0.018, deck - 0.03, MAST / 2 + 0.006));
  slew.add(box(0.03, 0.018, 0.003, MAT.glass(), MAST / 2 + 0.018, deck - 0.022, MAST / 2 + 0.025));
  // The peak, and its ties out to the jib and the counter-jib.
  slew.add(mesh(mastGeometry(PEAK).scale(0.6, 1, 0.6).translate(0, deck, 0), steel));
  const peak = [0, deck + PEAK, 0];
  slew.add(mesh(mergeGeometries([
    bar(peak, [0, deck + JIB.height * 0.85, reach * 0.55], CABLE),
    bar(peak, [0, deck + JIB.height * 0.75, reach * 0.95], CABLE),
    bar(peak, [0, deck + JIB.height * 0.7, -back], CABLE),
  ]), dark));
  // The beacon on the peak.
  const beacon = box(0.016, 0.014, 0.016, beaconMaterial(state), 0, deck + PEAK, 0);
  beacon.castShadow = false;
  slew.add(beacon);
  // The trolley partway out along the jib, and its hook on a cable.
  const out = reach * 0.62, drop = Math.min(0.34, height * 0.5);
  slew.add(box(0.03, 0.01, 0.03, dark, 0, deck - 0.01, out));
  slew.add(mesh(bar([0, deck - 0.01, out], [0, deck - drop, out], CABLE), dark));
  slew.add(box(0.016, 0.02, 0.012, dark, 0, deck - drop - 0.02, out));

  // An unseen box round the mast that clicks hit (its lattice alone is hard
  // to point at). Hidden meshes are still hit by clicks.
  const hit = new THREE.Mesh(new THREE.BoxGeometry(0.1, height, 0.1), MAT.dark());
  hit.position.y = height / 2;
  hit.visible = false;
  group.add(hit);

  group.userData.state = state;
  return { group, slew, beacon };
}

const ghostMaterial = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.35,
  depthWrite: false,
  flatShading: true,
});

/**
 * The spot where a crane can go: a part, 'crane-slot', holding a see-through
 * crane (userData.ghost) that starts hidden, and the unseen box round its
 * mast that clicks hit. Takes createCrane's sizes, and `yaw`: which way its
 * jib points.
 */
export function createCraneSlot({ yaw = 0, ...options } = {}) {
  const part = new THREE.Group();
  part.userData.part = 'crane-slot';
  const { group: ghost, slew } = createCrane({ ...options, state: 'asleep' });
  slew.rotation.y = yaw;
  ghost.userData.part = undefined;
  let hit = null;
  ghost.traverse((child) => {
    if (!child.isMesh) return;
    if (!child.visible) hit = child;
    child.material = ghostMaterial;
    child.castShadow = false;
    child.receiveShadow = false;
  });
  // The box stays in the part, shown, so the spot can be hovered while the ghost is hidden.
  if (hit) part.add(hit);
  ghost.visible = false;
  part.add(ghost);
  part.userData.ghost = ghost;
  return part;
}
