// (Rodin) The boats on the sea round the island: a container ship, a ferry,
// a sailboat and a motorboat, which harbor.js moors and lets you steer. Built
// in the style of the isometric-city assets (kit.js's flat-shaded boxes),
// but not copied from that project.
//
// Local coordinates: origin on the waterline under the boat's middle, bow
// toward +Z, length along Z. Each boat's userData says what it is (`kind`)
// and how big (`length`, `width`, `draft`: how deep its keel goes), and
// where the view from behind it sits (`chase`: `far` times a car's
// distance back, `high` times its height, to see over a ship's bridge).
import * as THREE from 'three';
import { box, material, mesh } from './kit.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createSeatedPerson } from './person.js';

// Each kind's size in tiles (a car is about 0.32 long, a tile 1), and how
// far down under the water its keel goes, which keeps it off the shallows.
export const BOATS = {
  container: { length: 3, width: 0.52, draft: 0.1, chase: { far: 4.2, high: 8 } },
  ferry: { length: 1.6, width: 0.44, draft: 0.07, chase: { far: 2.4, high: 3.5 } },
  sailboat: { length: 0.52, width: 0.16, draft: 0.04, chase: { far: 1.3, high: 1.5 } },
  motorboat: { length: 0.44, width: 0.16, draft: 0.02, chase: { far: 1.1, high: 1.1 } },
};

const MAT = {
  antifoul: () => material(0xa8322c),
  white: () => material(0xf1efe9),
  deck: () => material(0x8a8f93),
  roof: () => material(0xd4d6d3),
  wood: () => material(0xb98a57),
  navy: () => material(0x1f3a5f),
  band: () => material(0x2f6fb5),
  dark: () => material(0x2b2f35),
  funnel: () => material(0xd9a531),
  orange: () => material(0xe8792c),
  glass: () => material(0x3a5068, { roughness: 0.15, metalness: 0.35 }),
  sail: () => material(0xf8f6f0, { side: THREE.DoubleSide }),
  rope: () => material(0x6c7076),
  red: () => material(0xc8352e),
};

// The lights (harbor.js turns them up at night): the red on the port side
// (+X, the left facing the bow), the green on the starboard, the white on the mast or the bridge, and the
// lit windows of the ferry and the ship's bridge. Shared by every boat.
export const BOAT_LAMPS = {
  red: material(0xd0302a, { emissive: 0xff2a1a, emissiveIntensity: 0.2 }),
  green: material(0x2fae4a, { emissive: 0x2aff5a, emissiveIntensity: 0.2 }),
  white: material(0xf4f4ee, { emissive: 0xffffff, emissiveIntensity: 0.2 }),
  window: material(0x3a5068, { emissive: 0xffd89a, emissiveIntensity: 0, roughness: 0.2 }),
};

// The containers' colors, as the big shipping lines paint them.
const CONTAINER_COLORS = [0xc8352e, 0x2f6fb5, 0x2f8f5b, 0xe8792c, 0xd9a531, 0x8a8f93, 0x6b4a8a, 0x1f3a5f, 0xe9e9e4];

/**
 * A hull seen from above: square at the stern (its corners rounded), the
 * sides straight, and narrowing to a point at the bow over `bow` of its
 * length. Returned as a THREE.Shape whose y is the boat's z.
 */
function outline(length, width, bow = 0.25, stern = 0.15) {
  const L = length / 2, W = width / 2, b = length * bow, r = width * stern;
  const shape = new THREE.Shape();
  shape.moveTo(-W + r, -L);
  shape.lineTo(W - r, -L);
  shape.quadraticCurveTo(W, -L, W, -L + r);
  shape.lineTo(W, L - b);
  shape.quadraticCurveTo(W, L - b * 0.25, 0, L);
  shape.quadraticCurveTo(-W, L - b * 0.25, -W, L - b);
  shape.lineTo(-W, -L + r);
  shape.quadraticCurveTo(-W, -L, -W + r, -L);
  return shape;
}

/** A slab of hull between heights `bottom` and `top`, `scale` times its outline across. */
function hull(shape, bottom, top, mat, scale = 1) {
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: top - bottom, bevelEnabled: false, curveSegments: 6 });
  geometry.rotateX(Math.PI / 2); // the shape's y along +Z, the extrusion down from 0
  geometry.translate(0, top, 0);
  geometry.scale(scale, 1, 1);
  return mesh(geometry, mat);
}

/** Box spanning x0..x1, y0..y1 and z0..z1. */
function block(x0, x1, y0, y1, z0, z1, mat) {
  return box(x1 - x0, y1 - y0, z1 - z0, mat, (x0 + x1) / 2, y0, (z0 + z1) / 2);
}

/** A small lamp, a cube `size` across, at (x, y, z). */
function lamp(mat, x, y, z, size = 0.016) {
  const m = mesh(new THREE.BoxGeometry(size, size, size), mat);
  m.position.set(x, y, z);
  m.castShadow = false;
  return m;
}

/** The hull: its bottom (antifouling red) up to just above the water, its sides above that, and its deck. */
function hullOf(group, { length, width, draft }, { freeboard, side, bow = 0.25, stern = 0.15, deck = MAT.deck() }) {
  const shape = outline(length, width, bow, stern);
  group.add(hull(shape, -draft, 0.012, MAT.antifoul(), 0.97));
  group.add(hull(shape, 0.012, freeboard, side));
  const top = hull(outline(length * 0.97, width * 0.9, bow, stern), freeboard, freeboard + 0.004, deck);
  top.receiveShadow = true;
  group.add(top);
}

function containerShip(spec, rng) {
  const group = new THREE.Group();
  const { length, width } = spec;
  const freeboard = 0.12;
  hullOf(group, spec, { freeboard, side: MAT.navy(), bow: 0.16, stern: 0.12 });
  // A white line along the hull just above the water.
  group.add(hull(outline(length * 1.002, width * 1.01, 0.16, 0.12), 0.012, 0.024, MAT.white()));

  // The bridge and the crew's quarters, at the stern: a white tower with
  // its windows round the top, wings out either side, and the funnel
  // behind it.
  const Z = -length / 2;
  const tower = { z0: Z + 0.14, z1: Z + 0.42, top: freeboard + 0.3 };
  group.add(block(-width * 0.38, width * 0.38, freeboard, tower.top, tower.z0, tower.z1, MAT.white()));
  group.add(block(-width * 0.5, width * 0.5, tower.top - 0.06, tower.top - 0.025, tower.z1 - 0.1, tower.z1 - 0.02, MAT.white()));
  group.add(block(-width * 0.39, width * 0.39, tower.top - 0.055, tower.top - 0.03, tower.z1 - 0.005, tower.z1 + 0.002, BOAT_LAMPS.window));
  for (let y = freeboard + 0.05; y < tower.top - 0.08; y += 0.05) group.add(block(-width * 0.385, width * 0.385, y, y + 0.014, tower.z0 + 0.03, tower.z1 - 0.03, BOAT_LAMPS.window));
  group.add(block(-width * 0.4, width * 0.4, tower.top, tower.top + 0.012, tower.z0 - 0.01, tower.z1 + 0.01, MAT.dark()));
  group.add(block(-0.05, 0.05, freeboard, tower.top + 0.08, Z + 0.06, Z + 0.15, MAT.funnel()));
  group.add(block(-0.051, 0.051, tower.top + 0.06, tower.top + 0.08, Z + 0.059, Z + 0.151, MAT.dark()));
  group.add(block(-0.004, 0.004, tower.top + 0.012, tower.top + 0.1, tower.z0 + 0.12, tower.z0 + 0.128, MAT.rope()));
  group.add(lamp(BOAT_LAMPS.white, 0, tower.top + 0.104, tower.z0 + 0.124));
  group.add(lamp(BOAT_LAMPS.red, width * 0.5, tower.top - 0.045, tower.z1 - 0.06), lamp(BOAT_LAMPS.green, -width * 0.5, tower.top - 0.045, tower.z1 - 0.06));

  // The containers, in bays from the tower to the bow, five across and
  // stacked two to four high, fewer toward the bow where the hull narrows.
  // One mesh, each box its own color.
  const unit = { w: 0.088, h: 0.07, l: 0.21, gap: 0.012 };
  const boxes = [];
  const across = 5;
  for (let z = tower.z1 + 0.04; z + unit.l < length / 2 - length * 0.16 + 0.12; z += unit.l + unit.gap) {
    const narrow = z + unit.l > length / 2 - length * 0.2;
    for (let i = 0; i < across; i++) {
      if (narrow && (i === 0 || i === across - 1)) continue;
      const x = (i - (across - 1) / 2) * (unit.w + 0.004);
      const tiers = 2 + Math.floor(rng() * 3);
      for (let t = 0; t < tiers; t++) boxes.push({ x, y: freeboard + 0.004 + t * (unit.h + 0.002), z: z + unit.l / 2, color: CONTAINER_COLORS[Math.floor(rng() * CONTAINER_COLORS.length)] });
    }
  }
  const stack = new THREE.InstancedMesh(new THREE.BoxGeometry(unit.w, unit.h, unit.l).translate(0, unit.h / 2, 0), material(0xffffff), boxes.length);
  const m = new THREE.Matrix4(), color = new THREE.Color();
  boxes.forEach((b, i) => {
    stack.setMatrixAt(i, m.makeTranslation(b.x, b.y, b.z));
    stack.setColorAt(i, color.setHex(b.color));
  });
  stack.castShadow = stack.receiveShadow = true;
  group.add(stack);
  // A mast at the bow, with its light.
  group.add(block(-0.006, 0.006, freeboard, freeboard + 0.14, length / 2 - 0.3, length / 2 - 0.288, MAT.funnel()));
  group.add(lamp(BOAT_LAMPS.white, 0, freeboard + 0.144, length / 2 - 0.294));
  return group;
}

function ferry(spec) {
  const group = new THREE.Group();
  const { length, width } = spec;
  const freeboard = 0.09;
  hullOf(group, spec, { freeboard, side: MAT.white(), bow: 0.22, stern: 0.25 });
  group.add(hull(outline(length * 1.004, width * 1.01, 0.22, 0.25), 0.03, 0.05, MAT.band()));

  // Two decks of cabins, set back from the bow, their windows all round;
  // the bridge on top, forward; the funnel aft.
  const L = length / 2;
  const decks = [
    { x: width * 0.46, z0: -L + 0.1, z1: L - 0.42, y0: freeboard, y1: freeboard + 0.09 },
    { x: width * 0.4, z0: -L + 0.2, z1: L - 0.5, y0: freeboard + 0.09, y1: freeboard + 0.17 },
    { x: width * 0.3, z0: L - 0.72, z1: L - 0.52, y0: freeboard + 0.17, y1: freeboard + 0.24 },
  ];
  for (const d of decks) {
    group.add(block(-d.x, d.x, d.y0, d.y1, d.z0, d.z1, MAT.white()));
    group.add(block(-d.x - 0.002, d.x + 0.002, d.y0 + 0.03, d.y0 + 0.055, d.z0 + 0.03, d.z1 - 0.03, BOAT_LAMPS.window));
    group.add(block(-d.x + 0.02, d.x - 0.02, d.y0 + 0.03, d.y0 + 0.055, d.z1 - 0.01, d.z1 + 0.002, BOAT_LAMPS.window));
    group.add(block(-d.x - 0.006, d.x + 0.006, d.y1, d.y1 + 0.008, d.z0 - 0.006, d.z1 + 0.006, MAT.roof()));
  }
  const top = decks[2];
  group.add(lamp(BOAT_LAMPS.red, top.x + 0.01, top.y1 - 0.02, top.z1 - 0.04), lamp(BOAT_LAMPS.green, -top.x - 0.01, top.y1 - 0.02, top.z1 - 0.04));
  group.add(block(-0.004, 0.004, top.y1, top.y1 + 0.08, top.z0 + 0.08, top.z0 + 0.088, MAT.rope()));
  group.add(lamp(BOAT_LAMPS.white, 0, top.y1 + 0.084, top.z0 + 0.084));
  // The funnel, aft on the top deck.
  group.add(block(-0.045, 0.045, decks[1].y1, decks[1].y1 + 0.13, -L + 0.36, -L + 0.48, MAT.white()));
  group.add(block(-0.046, 0.046, decks[1].y1 + 0.08, decks[1].y1 + 0.11, -L + 0.359, -L + 0.481, MAT.band()));
  group.add(block(-0.046, 0.046, decks[1].y1 + 0.11, decks[1].y1 + 0.13, -L + 0.359, -L + 0.481, MAT.dark()));
  // The lifeboats, orange, along each side of the upper deck.
  for (const s of [-1, 1]) for (const z of [-0.3, -0.05, 0.2]) group.add(block(s * decks[1].x - 0.02, s * decks[1].x + 0.02, decks[1].y0 + 0.06, decks[1].y0 + 0.085, z - 0.06, z + 0.06, MAT.orange()));
  // The car deck's ramp, up at the bow.
  group.add(block(-width * 0.2, width * 0.2, freeboard, freeboard + 0.05, L - 0.4, L - 0.38, MAT.dark()));
  return group;
}

/** A sail: a triangle, its foot along the boom from `tack` to `clew` and its head at `head` (each [z, y]). */
function sail(tack, clew, head) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, tack[1], tack[0], 0, clew[1], clew[0], 0, head[1], head[0]], 3));
  g.computeVertexNormals();
  const m = mesh(g, MAT.sail());
  return m;
}

function sailboat(spec) {
  const group = new THREE.Group();
  const { length, width } = spec;
  const freeboard = 0.04;
  hullOf(group, spec, { freeboard, side: MAT.white(), bow: 0.4, stern: 0.3, deck: MAT.wood() });
  group.add(hull(outline(length * 1.01, width * 1.02, 0.4, 0.3), 0.02, 0.03, MAT.band()));
  // The cabin, forward of the cockpit, its windows along each side.
  group.add(block(-width * 0.28, width * 0.28, freeboard, freeboard + 0.035, -0.02, 0.12, MAT.white()));
  group.add(block(-width * 0.285, width * 0.285, freeboard + 0.015, freeboard + 0.025, 0, 0.1, MAT.glass()));
  // The mast, and the boom swinging round it (harbor.js turns it with the
  // wind): the mainsail on the boom, the jib forward of the mast.
  const mast = { z: 0.07, top: 0.56 };
  group.add(block(-0.005, 0.005, freeboard, mast.top, mast.z - 0.005, mast.z + 0.005, MAT.white()));
  group.add(lamp(BOAT_LAMPS.white, 0, mast.top + 0.008, mast.z, 0.012));
  const boom = new THREE.Group();
  boom.position.set(0, freeboard + 0.06, mast.z);
  boom.userData.boom = true;
  boom.add(block(-0.004, 0.004, -0.004, 0.004, -0.24, 0, MAT.white()));
  boom.add(sail([0, 0.004], [-0.235, 0.004], [-0.004, mast.top - freeboard - 0.07]));
  group.add(boom);
  const jib = sail([length / 2 - 0.03, freeboard + 0.01], [mast.z + 0.01, freeboard + 0.05], [mast.z + 0.006, mast.top - 0.08]);
  jib.userData.jib = true;
  group.add(jib);
  group.add(lamp(BOAT_LAMPS.red, width * 0.42, freeboard + 0.008, length / 2 - 0.1, 0.01), lamp(BOAT_LAMPS.green, -width * 0.42, freeboard + 0.008, length / 2 - 0.1, 0.01));
  // Someone at the tiller.
  const sailor = createSeatedPerson(() => 0.3, { hands: { y: 0.01, z: -0.05 } });
  sailor.position.set(0, freeboard, -0.15);
  sailor.rotation.y = Math.PI;
  group.add(sailor);
  return group;
}

function motorboat(spec) {
  const group = new THREE.Group();
  const { length, width } = spec;
  const freeboard = 0.05;
  hullOf(group, spec, { freeboard, side: MAT.white(), bow: 0.38, stern: 0.15, deck: material(0xe9dcc2) });
  group.add(hull(outline(length * 1.01, width * 1.02, 0.38, 0.15), 0.025, 0.035, MAT.red()));
  // The windscreen and the console behind it, the seats, and the outboard
  // motor on the transom.
  group.add(block(-width * 0.4, width * 0.4, freeboard, freeboard + 0.03, 0.02, 0.07, MAT.white()));
  const screen = block(-width * 0.42, width * 0.42, freeboard + 0.03, freeboard + 0.055, 0.06, 0.07, material(0x9fc4dc, { roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.55 }));
  screen.rotation.x = -0.4;
  group.add(screen);
  group.add(block(-width * 0.38, width * 0.38, freeboard, freeboard + 0.02, -0.14, -0.08, material(0xe9dcc2)));
  group.add(block(-0.016, 0.016, -0.01, freeboard + 0.022, -length / 2 - 0.024, -length / 2 + 0.004, MAT.dark()));
  group.add(lamp(BOAT_LAMPS.red, width * 0.42, freeboard + 0.006, length / 2 - 0.1, 0.01), lamp(BOAT_LAMPS.green, -width * 0.42, freeboard + 0.006, length / 2 - 0.1, 0.01));
  group.add(block(-0.003, 0.003, freeboard, freeboard + 0.07, -length / 2 + 0.02, -length / 2 + 0.026, MAT.white()));
  group.add(lamp(BOAT_LAMPS.white, 0, freeboard + 0.074, -length / 2 + 0.023, 0.01));
  const driver = createSeatedPerson(() => 0.6, { hands: { y: 0.026, z: 0.05 }, shades: true });
  driver.position.set(-width * 0.18, freeboard + 0.004, -0.02);
  group.add(driver);
  return group;
}

const BUILD = { container: containerShip, ferry, sailboat, motorboat };

/**
 * Merges a boat's meshes into one a material, so it's a few draw calls, not
 * dozens (there are a lot of boats): all but the containers (one mesh
 * already) and the sailboat's boom, which swings.
 */
function bake(group) {
  group.updateMatrixWorld(true);
  const toBoat = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const byMaterial = new Map();
  const baked = [];
  group.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material)) return;
    for (let p = o.parent; p && p !== group; p = p.parent) if (p.userData.boom) return;
    let g = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(toBoat, o.matrixWorld));
    if (g.index) g = g.toNonIndexed();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!byMaterial.has(o.material)) byMaterial.set(o.material, []);
    byMaterial.get(o.material).push(g);
    baked.push(o);
  });
  for (const o of baked) o.removeFromParent();
  for (const [mat, list] of byMaterial) {
    const m = mesh(mergeGeometries(list), mat);
    for (const g of list) g.dispose();
    if (Object.values(BOAT_LAMPS).includes(mat) && mat !== BOAT_LAMPS.window) m.castShadow = false;
    group.add(m);
  }
}

/** Creates a boat of a kind of BOATS (`rng` picks the containers' colors and stacks). Bow toward +Z. */
export function createBoat(kind, rng = Math.random) {
  const spec = BOATS[kind];
  const group = BUILD[kind](spec, rng);
  bake(group);
  group.name = `boat-${kind}`;
  Object.assign(group.userData, { kind, ...spec });
  return group;
}

/** Frees a boat's geometries (its own: baked; the materials are shared). */
export function disposeBoat(group) {
  group.traverse((o) => o.geometry?.dispose());
}
