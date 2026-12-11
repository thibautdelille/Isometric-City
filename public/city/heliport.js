// (Rodin) A heliport for a building's roof, and the helicopter that lands on
// it. Built in the style of the isometric-city assets (kit.js's flat-shaded
// boxes), but not copied from that project.
//
// The pad is a deck raised above the roof's equipment, held up by a column
// and four legs placed clear of the stair housing, the air-conditioning unit
// and the water tank (see roof() in building.js). Everything is one clickable
// part, 'heliport', the helicopter included.
//
// A building with no heliport has an empty 'heliport-slot' instead: a
// see-through heliport, hidden until the spot is hovered or picked, as a
// house's garage spot (see buildGarageSlot() in house.js).
//
// Local coordinates: origin at the roof's center, on its slab; the pad's H
// reads from the street side (+Z).
import * as THREE from 'three';
import { box, material, mesh } from './kit.js';

const DECK_HEIGHT = 0.16; // above the roof: clear of the tank on tall buildings
const DECK = 0.42;
const DECK_THICKNESS = 0.014;

const BODY_COLORS = [0xc8352e, 0xf2c230, 0x2f6fb5, 0xe9e9e4, 0x2f8f5b];

const MAT = {
  deck: () => material(0x3d4147),
  support: () => material(0x6c7076),
  marking: () => material(0xf2efe8),
  h: () => material(0xf2c230),
  lamp: () => material(0x9cff9c, { emissive: 0x4cff6a, emissiveIntensity: 1.5 }),
  glass: () => material(0x3a5068, { roughness: 0.15, metalness: 0.35 }),
  dark: () => material(0x2b2f35),
};

// A helicopter's lights (lights.js turns them up at night): the red
// navigation light on its left, the green on its right and the white on its
// tail; the red beacons on its roof and its belly, which flash; and the
// searchlight under its nose, lit while you fly it (fly.js). Dim by day.
// Shared by every helicopter, so lights.js sets them all at once.
export const HELI_LAMPS = {
  red: material(0xd0302a, { emissive: 0xff2a1a, emissiveIntensity: 0.2 }),
  green: material(0x2fae4a, { emissive: 0x2aff5a, emissiveIntensity: 0.2 }),
  white: material(0xf4f4ee, { emissive: 0xffffff, emissiveIntensity: 0.2 }),
  beacon: material(0xb02a22, { emissive: 0xff2010, emissiveIntensity: 0 }),
  search: material(0xe8e8e0, { emissive: 0xfff4d8, emissiveIntensity: 0 }),
};

/** A ring on the deck, as a flat mesh just above it. */
function ring(inner, outer, mat, y) {
  const m = mesh(new THREE.RingGeometry(inner, outer, 40), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  m.castShadow = false;
  return m;
}

/**
 * A small helicopter, its skids at y = 0 and its nose toward +X. Its main
 * rotor is returned too, so the caller can spin it. Both are marked in their
 * userData (helicopter, rotor) so a copy's can be found to fly it (fly.js).
 */
export function createHelicopter(rng = Math.random) {
  const group = new THREE.Group();
  group.userData.helicopter = true;
  const body = material(BODY_COLORS[Math.floor(rng() * BODY_COLORS.length)]);
  const dark = MAT.dark();

  // Skids, and the struts up to the cabin.
  for (const z of [-0.042, 0.042]) {
    group.add(box(0.17, 0.007, 0.008, dark, 0.005, 0, z));
    for (const x of [-0.04, 0.045]) group.add(box(0.006, 0.03, 0.006, dark, x, 0.006, z * 0.85));
  }
  group.add(box(0.13, 0.072, 0.078, body, 0, 0.034, 0)); // cabin
  group.add(box(0.042, 0.052, 0.068, MAT.glass(), 0.072, 0.044, 0)); // nose glass
  group.add(box(0.15, 0.018, 0.018, body, -0.135, 0.07, 0)); // tail boom
  group.add(box(0.032, 0.05, 0.006, body, -0.2, 0.07, 0)); // tail fin
  group.add(box(0.006, 0.05, 0.004, dark, -0.2, 0.072, 0.008)); // tail rotor
  group.add(box(0.012, 0.022, 0.012, dark, 0, 0.106, 0)); // mast

  // Its lights (HELI_LAMPS), each marked with its kind for lights.js. Its
  // left is -Z (its nose toward +X).
  const lamp = (kind, w, h, x, y, z) => {
    const m = box(w, h, w, HELI_LAMPS[kind], x, y, z);
    m.castShadow = false;
    m.userData.heliLamp = kind;
    group.add(m);
  };
  lamp('red', 0.01, 0.01, 0.02, 0.07, -0.042);
  lamp('green', 0.01, 0.01, 0.02, 0.07, 0.042);
  lamp('white', 0.008, 0.008, -0.219, 0.09, 0);
  lamp('beacon', 0.012, 0.008, -0.04, 0.106, 0);
  lamp('beacon', 0.01, 0.006, -0.02, 0.028, 0);
  lamp('search', 0.016, 0.007, 0.06, 0.027, 0);

  const rotor = new THREE.Group();
  rotor.userData.rotor = true;
  rotor.position.y = 0.126;
  for (const turn of [0, Math.PI / 2]) {
    const blade = box(0.34, 0.004, 0.018, dark);
    blade.rotation.y = turn;
    rotor.add(blade);
  }
  group.add(rotor);
  return { group, rotor };
}

/**
 * The heliport: { group, rotor }. With `helicopter`, one sits on the pad, and
 * rotor is its main rotor (null without one). `rng` picks its colors.
 */
export function createHeliport({ helicopter = false, rng = Math.random } = {}) {
  const group = new THREE.Group();
  group.userData.part = 'heliport';

  // Supports: a central column and four legs at the deck's edge midpoints.
  group.add(box(0.05, DECK_HEIGHT, 0.05, MAT.support()));
  const leg = DECK / 2 - 0.02;
  for (const [x, z] of [[leg, 0], [-leg, 0], [0, leg], [0, -leg]]) {
    group.add(box(0.014, DECK_HEIGHT, 0.014, MAT.support(), x, 0, z));
  }

  // The deck and its markings: a white ring, a yellow H, lamps at the corners.
  group.add(box(DECK, DECK_THICKNESS, DECK, MAT.deck(), 0, DECK_HEIGHT, 0));
  const top = DECK_HEIGHT + DECK_THICKNESS;
  group.add(ring(0.15, 0.168, MAT.marking(), top + 0.001));
  for (const x of [-0.045, 0.045]) group.add(box(0.024, 0.002, 0.13, MAT.h(), x, top, 0));
  group.add(box(0.07, 0.002, 0.024, MAT.h(), 0, top, 0));
  const corner = DECK / 2 - 0.016;
  for (const [x, z] of [[corner, corner], [-corner, corner], [corner, -corner], [-corner, -corner]]) {
    const lamp = box(0.014, 0.01, 0.014, MAT.lamp(), x, top, z);
    lamp.castShadow = false;
    group.add(lamp);
  }

  let rotor = null;
  if (helicopter) {
    const heli = createHelicopter(rng);
    heli.group.position.y = top + 0.002;
    // Parked along a diagonal, where its tail has the most room.
    heli.group.rotation.y = Math.PI / 4 + Math.floor(rng() * 4) * (Math.PI / 2);
    group.add(heli.group);
    rotor = heli.rotor;
  }
  return { group, rotor };
}

const ghostMaterial = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  transparent: true,
  opacity: 0.35,
  depthWrite: false,
  flatShading: true,
});

/**
 * The spot where a heliport can go: a part, 'heliport-slot', holding a
 * see-through heliport (userData.ghost) that starts hidden. Hidden meshes are
 * still hit by clicks, which is what makes the spot clickable.
 */
export function createHeliportSlot() {
  const part = new THREE.Group();
  part.userData.part = 'heliport-slot';
  const ghost = createHeliport().group;
  ghost.userData.part = undefined;
  ghost.traverse((child) => {
    if (!child.isMesh) return;
    child.material = ghostMaterial;
    child.castShadow = false;
    child.receiveShadow = false;
  });
  ghost.visible = false;
  part.add(ghost);
  part.userData.ghost = ghost;
  return part;
}
