// (Rodin) A neighborhood's park, 2×2 tiles: a lawn inside a low hedge, two
// paths crossing at a plaza with a fountain, trees and benches, and the
// neighborhood's name on a sign at the north and south entrances. And a
// garden, one tile: a lawn with a few trees and bushes, for a lot with
// nothing on it. In the style of the isometric-city assets (kit.js's
// flat-shaded boxes), but not copied from that project.
//
// Local coordinates: origin at the park's (or garden's) center on the ground.
import * as THREE from 'three';
import { box, material, mesh } from './kit.js';

const SIZE = 2;
const HALF = SIZE / 2 - 0.02;
const PATH = 0.2; // path width
const PLAZA = 0.34; // plaza radius
const HEDGE = { width: 0.06, height: 0.05 };
const SIGN = { width: 0.66, height: 0.15, y: 0.06, posts: 0.012 };

const MAT = {
  lawn: () => material(0x7cbf5e, { roughness: 1 }),
  path: () => material(0xd8cdb0, { roughness: 1 }),
  hedge: () => material(0x3f7f3a),
  stone: () => material(0xb9b4a8),
  water: () => material(0x5fa8d8, { roughness: 0.2, metalness: 0.1 }),
  trunk: () => material(0x6b4a2f),
  leaves: [0x4e9a45, 0x5fae4f, 0x3f8a3c],
  wood: () => material(0x8a5a35),
  iron: () => material(0x3a3d42),
  post: () => material(0x3b4a3a),
};

/** A flat disc, `height` thick, its bottom at y. */
function disc(radius, height, mat, y = 0) {
  const m = mesh(new THREE.CylinderGeometry(radius, radius, height, 24), mat);
  m.position.y = y + height / 2;
  return m;
}

function tree(x, z, rng) {
  const group = new THREE.Group();
  const scale = 0.85 + rng() * 0.45;
  group.add(box(0.035, 0.12 * scale, 0.035, MAT.trunk()));
  const canopy = mesh(new THREE.IcosahedronGeometry(0.11 * scale, 0), material(MAT.leaves[Math.floor(rng() * MAT.leaves.length)]));
  canopy.position.y = 0.19 * scale;
  canopy.rotation.y = rng() * Math.PI;
  group.add(canopy);
  group.position.set(x, 0, z);
  group.userData.knock = 'tree'; // a car knocks it over (physics.js)
  return group;
}

/** A bench facing +Z, its seat's middle at the origin. */
function bench() {
  const group = new THREE.Group();
  group.userData.knock = 'push';
  group.add(box(0.16, 0.01, 0.045, MAT.wood(), 0, 0.035, 0));
  group.add(box(0.16, 0.035, 0.008, MAT.wood(), 0, 0.05, -0.024));
  for (const x of [-0.065, 0.065]) group.add(box(0.008, 0.035, 0.04, MAT.iron(), x, 0, 0));
  return group;
}

const signCache = new Map();
/** The name as a painted board: cream letters on park green. */
function signTexture(name) {
  if (signCache.has(name)) return signCache.get(name);
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = Math.round((512 * SIGN.height) / SIGN.width);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#2f5d3a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#e9e1c6';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
  ctx.fillStyle = '#f4ecd2';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = Math.round(canvas.height * 0.62);
  do {
    ctx.font = `700 ${size}px system-ui, -apple-system, sans-serif`;
    size -= 2;
  } while (ctx.measureText(name).width > canvas.width - 48 && size > 10);
  ctx.fillText(name, canvas.width / 2, canvas.height / 2 + 2);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  signCache.set(name, texture);
  return texture;
}

/** The name sign, readable from +Z (and from behind), its foot at the origin. */
function sign(name) {
  const group = new THREE.Group();
  group.userData.knock = 'sign';
  for (const x of [-SIGN.width / 2 + 0.03, SIGN.width / 2 - 0.03]) group.add(box(SIGN.posts, SIGN.y + SIGN.height, SIGN.posts, MAT.post(), x, 0, 0));
  group.add(box(SIGN.width + 0.02, SIGN.height + 0.02, 0.01, MAT.post(), 0, SIGN.y - 0.01, 0));
  // A little lit from within, so the letters read in the shade too.
  const texture = signTexture(name);
  const face = new THREE.MeshStandardMaterial({ map: texture, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.35, roughness: 0.8 });
  for (const side of [1, -1]) {
    const board = new THREE.Mesh(new THREE.PlaneGeometry(SIGN.width, SIGN.height), face);
    board.position.set(0, SIGN.y + SIGN.height / 2, side * 0.0055);
    if (side < 0) board.rotation.y = Math.PI;
    group.add(board);
  }
  return group;
}

/** A park with `name` on its signs; `rng` places its trees and picks their colors. */
export function createPark({ name, rng = Math.random }) {
  const group = new THREE.Group();
  group.name = 'park';
  group.add(box(SIZE - 0.04, 0.016, SIZE - 0.04, MAT.lawn()));
  const top = 0.016;

  // Paths crossing at the plaza, out to the middle of each side.
  group.add(box(PATH, 0.006, SIZE - 0.04, MAT.path(), 0, top, 0));
  group.add(box(SIZE - 0.04, 0.006, PATH, MAT.path(), 0, top, 0));
  group.add(disc(PLAZA, 0.006, MAT.path(), top));

  // The fountain (a car stops at it: physics.js).
  group.userData.solids = [{ x: 0, z: 0, w: 0.3, d: 0.3 }];
  group.add(disc(0.17, 0.05, MAT.stone(), top));
  group.add(disc(0.15, 0.004, MAT.water(), top + 0.046));
  group.add(disc(0.025, 0.12, MAT.stone(), top));
  group.add(disc(0.07, 0.015, MAT.stone(), top + 0.11));
  group.add(disc(0.06, 0.003, MAT.water(), top + 0.124));

  // A low hedge round it, open where the paths come in.
  const gap = PATH / 2 + 0.03;
  const run = HALF - gap;
  for (const side of [-1, 1]) {
    for (const half of [-1, 1]) {
      const mid = half * (gap + run / 2);
      group.add(box(run, HEDGE.height, HEDGE.width, MAT.hedge(), mid, top, side * (HALF - HEDGE.width / 2)));
      group.add(box(HEDGE.width, HEDGE.height, run, MAT.hedge(), side * (HALF - HEDGE.width / 2), top, mid));
    }
  }

  // Trees in each quarter, clear of the paths, the plaza and the signs.
  for (const qx of [-1, 1]) {
    for (const qz of [-1, 1]) {
      const n = 2 + Math.floor(rng() * 2);
      for (let i = 0; i < n; i++) {
        const x = qx * (0.36 + rng() * 0.48);
        const z = qz * (0.36 + rng() * 0.36);
        group.add(tree(x, z, rng));
      }
    }
  }

  // Benches round the plaza, between the paths, facing it.
  for (let i = 0; i < 4; i++) {
    const angle = Math.PI / 4 + (i * Math.PI) / 2;
    const b = bench();
    b.position.set(Math.cos(angle) * (PLAZA + 0.03), top, Math.sin(angle) * (PLAZA + 0.03));
    b.rotation.y = -angle - Math.PI / 2; // facing the fountain
    group.add(b);
  }

  // The name at the south (+Z) and north entrances, beside the path.
  const south = sign(name);
  south.position.set(0.5, top, HALF - 0.12);
  group.add(south);
  const north = sign(name);
  north.position.set(-0.5, top, -HALF + 0.12);
  north.rotation.y = Math.PI;
  group.add(north);
  return group;
}

/** A garden: a lawn with two or three trees and a bush or two, placed with `rng`. */
export function createGarden({ rng = Math.random }) {
  const group = new THREE.Group();
  group.name = 'garden';
  group.add(box(0.96, 0.016, 0.96, MAT.lawn()));
  const top = 0.016;
  const spots = [[-0.24, -0.22], [0.22, -0.2], [-0.2, 0.24], [0.24, 0.22], [0, 0]];
  for (let i = spots.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [spots[i], spots[j]] = [spots[j], spots[i]];
  }
  const trees = 2 + Math.floor(rng() * 2);
  spots.forEach(([x, z], i) => {
    const jx = x + (rng() - 0.5) * 0.12;
    const jz = z + (rng() - 0.5) * 0.12;
    if (i < trees) {
      const t = tree(jx, jz, rng);
      t.position.y = top;
      group.add(t);
    } else {
      const bush = mesh(new THREE.IcosahedronGeometry(0.06 + rng() * 0.03, 0), material(MAT.leaves[Math.floor(rng() * MAT.leaves.length)]));
      bush.position.set(jx, top + 0.04, jz);
      bush.scale.y = 0.7;
      group.add(bush);
    }
  });
  return group;
}
