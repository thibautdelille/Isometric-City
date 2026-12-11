// (Rodin) A level crossing: a road tile with the railway set into it across
// the road, a concrete deck around the rails, and a signal at two opposite
// corners, each a crossbuck, two red lamps and a barrier arm. The arms come
// down and the lamps flash while a train is near (see setClosed). In the
// style of the isometric-city assets (road.js, rail.js), but not copied from
// that project.
//
// Local coordinates: origin at the tile's center on the ground. The road is
// road.js's tile for `roadMask`; the track runs along Z when `trackAlongZ`,
// else along X.
import * as THREE from 'three';
import { box, material } from './kit.js';
import { createRoad } from './road.js';
import { GAUGE } from './rail.js';

const DECK = { width: 0.34, height: 0.024 };
const RAIL = { width: 0.012, height: 0.012 };
const POLE = { height: 0.22, size: 0.012 };
const ARM = { length: 0.4, pivot: 0.075, size: 0.012 };
const CORNER = { x: 0.27, z: 0.44 }; // a signal's place: on the sidewalk, beside the track

const MAT = {
  deck: () => material(0x9a968e, { roughness: 1 }),
  rail: () => material(0x8a8d91, { roughness: 0.4, metalness: 0.6 }),
  pole: () => material(0xd9d6cf),
  white: () => material(0xf4f4ef),
  red: () => material(0xc8352e),
  // Not from kit.js's shared cache: each crossing's lamps flash on their own.
  lamp: () => new THREE.MeshStandardMaterial({ color: 0x4a1c1a, emissive: 0xff2a1a, emissiveIntensity: 0, flatShading: true, roughness: 0.6 }),
  dark: () => material(0x2b2f35),
};

/**
 * One signal, at the origin, for traffic along X: a pole with a crossbuck on
 * top, two lamps under it (lit by `lamps`, two materials), and an arm
 * pivoting at its foot that comes down across the road toward -Z. Returns
 * { group, arm }.
 */
function signal(lamps) {
  const group = new THREE.Group();
  group.add(box(POLE.size, POLE.height, POLE.size, MAT.pole()));
  // The crossbuck: two white boards crossed, facing the road both ways.
  for (const turn of [Math.PI / 4, -Math.PI / 4]) {
    const board = box(0.004, 0.016, 0.1, MAT.white(), 0, -0.008, 0);
    board.rotation.x = turn;
    board.position.y = POLE.height;
    group.add(board);
  }
  // The lamps: a dark backing and two red lenses, on both faces.
  group.add(box(0.008, 0.024, 0.07, MAT.dark(), 0, POLE.height - 0.065, 0));
  [-1, 1].forEach((side, i) => {
    const lamp = box(0.014, 0.016, 0.016, lamps[i], 0, POLE.height - 0.061, side * 0.024);
    lamp.castShadow = false;
    group.add(lamp);
  });
  // The arm: white with red bands, from its pivot toward -Z (up when open).
  const arm = new THREE.Group();
  arm.position.y = ARM.pivot;
  arm.add(box(ARM.size, ARM.size, ARM.length, MAT.white(), 0, -ARM.size / 2, -ARM.length / 2 - 0.01));
  for (let i = 0; i < 3; i++) arm.add(box(ARM.size + 0.002, ARM.size + 0.002, 0.04, MAT.red(), 0, -ARM.size / 2 - 0.001, -0.07 - i * 0.12));
  arm.add(box(0.02, 0.02, 0.03, MAT.dark(), 0, -0.01, 0.012)); // counterweight
  group.add(arm);
  return { group, arm };
}

/**
 * A level crossing tile: { group, setClosed(amount, flash) }. `amount` lowers
 * the arms (0 up, 1 down) and `flash` (0 or 1, which lamp) lights the lamps,
 * or none with null.
 */
export function createCrossing({ roadMask, trackAlongZ }) {
  const group = new THREE.Group();
  group.name = 'crossing';
  const road = createRoad(roadMask);
  // Road tiles share their geometries (road.js caches them): never dispose them.
  road.traverse((o) => (o.userData.sharedGeometry = true));
  group.add(road);

  // The rest is laid out for a track along Z, and turned for one along X.
  const deco = new THREE.Group();
  deco.rotation.y = trackAlongZ ? 0 : Math.PI / 2;
  group.add(deco);
  const deck = box(DECK.width, DECK.height, 1, MAT.deck());
  deck.receiveShadow = true;
  deck.castShadow = false;
  deco.add(deck);
  for (const side of [-1, 1]) {
    const rail = box(RAIL.width, RAIL.height, 1, MAT.rail(), (side * GAUGE) / 2, DECK.height, 0);
    rail.castShadow = false;
    deco.add(rail);
  }

  // Two signals, at opposite corners, their arms each closing half the road.
  const lamps = [MAT.lamp(), MAT.lamp()];
  const signals = [
    { x: -CORNER.x, z: CORNER.z, turn: 0 },
    { x: CORNER.x, z: -CORNER.z, turn: Math.PI },
  ].map(({ x, z, turn }) => {
    const s = signal(lamps);
    s.group.position.set(x, 0, z);
    s.group.rotation.y = turn;
    deco.add(s.group);
    return s;
  });

  let closed = -1;
  let lit = undefined;
  function setClosed(amount, flash) {
    if (amount !== closed) {
      closed = amount;
      for (const s of signals) s.arm.rotation.x = (Math.PI / 2) * (1 - amount);
    }
    if (flash !== lit) {
      lit = flash;
      lamps.forEach((lamp, i) => (lamp.emissiveIntensity = flash === i ? 2.2 : 0));
    }
  }
  setClosed(0, null);
  return { group, setClosed };
}
