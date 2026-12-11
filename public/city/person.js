// (Rodin) A person, standing: a PR's reviewer, in its house's front yard or
// on its floor's balcony. Or sitting: your convertible's driver. In the style of the isometric-city assets (kit.js's
// flat-shaded boxes), but not copied from that project.
//
// About 0.12 tall: cars are about 0.3 long, and a balcony's railing is 0.07.
// Local coordinates: origin on the ground between the feet, facing +Z.
import * as THREE from 'three';
import { box, material } from './kit.js';

const SHIRTS = [0x2f6fb5, 0xc8352e, 0x2f8f5b, 0xf2c230, 0x8a5bb5, 0xe9e9e4, 0xd9773a];
const TROUSERS = [0x2b2f35, 0x3a4a63, 0x6b5440, 0x55595f];
const SKIN = [0xf1c9a5, 0xd9a47c, 0xa8714f, 0x6e4a33];
const HAIR = [0x2b211b, 0x5a3a24, 0xb08a4f, 0x8a8d91, 0x1d1d1f];

const pick = (list, rng) => list[Math.floor(rng() * list.length)];

/** A standing person, its colors picked with `rng`. */
export function createPerson(rng = Math.random) {
  const group = new THREE.Group();
  group.name = 'person';
  const shirt = material(pick(SHIRTS, rng));
  const trousers = material(pick(TROUSERS, rng));
  const skin = material(pick(SKIN, rng));
  const hair = material(pick(HAIR, rng));

  for (const x of [-0.009, 0.009]) group.add(box(0.014, 0.05, 0.016, trousers, x, 0, 0)); // legs
  group.add(box(0.036, 0.044, 0.022, shirt, 0, 0.05, 0)); // body
  for (const x of [-0.023, 0.023]) group.add(box(0.01, 0.04, 0.012, shirt, x, 0.052, 0)); // arms
  group.add(box(0.022, 0.022, 0.022, skin, 0, 0.096, 0)); // head
  group.add(box(0.024, 0.008, 0.024, hair, 0, 0.114, -0.001)); // hair
  return group;
}

/**
 * A person sitting, hands forward on a wheel: your convertible's driver.
 * Origin on the seat between the hips, facing +Z; `hands` is where the hands
 * are, from there (the wheel's rim). `shades` adds sunglasses.
 */
export function createSeatedPerson(rng = Math.random, { hands = { y: 0.026, z: 0.056 }, shades = false } = {}) {
  const group = new THREE.Group();
  group.name = 'seated-person';
  const shirt = material(pick(SHIRTS, rng));
  const trousers = material(pick(TROUSERS, rng));
  const skin = material(pick(SKIN, rng));
  const hair = material(pick(HAIR, rng));

  for (const x of [-0.009, 0.009]) {
    group.add(box(0.014, 0.014, 0.046, trousers, x, 0, 0.018)); // thighs, forward on the seat
    group.add(box(0.014, 0.046, 0.014, trousers, x, -0.04, 0.042)); // shins, down into the footwell
  }
  const body = box(0.036, 0.046, 0.022, shirt, 0, 0.006, -0.006);
  body.rotation.x = -0.1; // leaning back a little
  group.add(body);
  // Arms: from the shoulders to the hands, each a box aimed along its length.
  for (const s of [-1, 1]) {
    const from = new THREE.Vector3(s * 0.023, 0.046, -0.004);
    const to = new THREE.Vector3(s * 0.013, hands.y, hands.z);
    const arm = box(0.01, 0.01, from.distanceTo(to), shirt);
    arm.position.copy(from).add(to).multiplyScalar(0.5);
    arm.lookAt(to);
    group.add(arm);
    group.add(box(0.009, 0.009, 0.009, skin, to.x, to.y - 0.0045, to.z)); // hand
  }
  group.add(box(0.022, 0.022, 0.022, skin, 0, 0.054, -0.01)); // head
  group.add(box(0.024, 0.008, 0.024, hair, 0, 0.072, -0.011)); // hair
  if (shades) group.add(box(0.024, 0.006, 0.003, material(0x16171a, { roughness: 0.3 }), 0, 0.064, 0.0015));
  return group;
}
