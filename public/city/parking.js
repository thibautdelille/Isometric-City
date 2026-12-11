// (Rodin) The station's parking lot, where Linear tickets with no PR or
// worktree park: one section per team and cycle, its team's and cycle's names
// painted on the asphalt in front of its stalls. In the style of the
// isometric-city assets (station.js's lots), but not copied from that project.
//
// A section is one tile deep and as many tiles wide as its cars need. Each
// tile has two rows of PER_ROW stalls, the cars nose toward the back (-Z, the
// station) and the names in a strip along the front (+Z):
//
//   -Z ┌─┬─┬─┬─┬─┐┌─┬─┬─┬─┬─┐
//      │▄│▄│ │ │ ││ │ │ │ │ │   back row
//      ├─┼─┼─┼─┼─┤├─┼─┼─┼─┼─┤
//      │▄│▄│▄│▄│▄││▄│▄│ │ │ │   front row
//   +Z │ PLATFORM · Cycle 12  │   names
//
// Local coordinates: origin at the section's center on the ground.
import * as THREE from 'three';
import { box, material } from './kit.js';
import { createCar } from './car.js';

export const PER_ROW = 5; // stalls per row on one tile
export const PER_TILE = PER_ROW * 2;

const ASPHALT = 0.012; // its top, level with the station's paving
const BACK = -0.47;
const MIDDLE = -0.1;
const FRONT = 0.27; // front of the stalls; the names are in front of it
const EDGE = 0.49;

const MAT = {
  asphalt: () => material(0x4d5157, { roughness: 1 }),
  line: () => material(0xf2f2ee),
  divider: () => material(0xf2c94c),
};

/** How many tiles wide a section with this many cars is. */
export function sectionWidth(cars) {
  return Math.max(1, Math.ceil(cars / PER_TILE));
}

const labelCache = new Map();

/**
 * The names as paint: the team bold on top, the cycle under it, white on
 * transparent, drawn to the strip's proportions.
 */
function labelTexture(team, cycle, width, depth) {
  const key = `${team}\n${cycle}\n${width}`;
  if (labelCache.has(key)) return labelCache.get(key);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(512 * width);
  canvas.height = Math.round((canvas.width * depth) / width);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(244, 244, 238, 0.92)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fit = (text, weight, size) => {
    do {
      ctx.font = `${weight} ${size}px system-ui, -apple-system, sans-serif`;
      size -= 2;
    } while (ctx.measureText(text).width > canvas.width * 0.92 && size > 10);
  };
  const h = canvas.height;
  fit(team.toUpperCase(), 800, Math.round(h * 0.5));
  ctx.fillText(team.toUpperCase(), canvas.width / 2, h * 0.34);
  fit(cycle, 500, Math.round(h * 0.34));
  ctx.fillText(cycle, canvas.width / 2, h * 0.76);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  labelCache.set(key, texture);
  return texture;
}

/**
 * A section: `width` tiles, `team` and `cycle` the names painted on it, and
 * `cars` [{ ticket, spec }] parked in order, front row first, left to right.
 * Returns { group, cars: [car objects, in the same order] }; each car has
 * userData.ticket.
 */
export function createParkingSection({ width = 1, team, cycle, cars = [] }) {
  const group = new THREE.Group();
  group.name = 'parking-section';
  group.add(box(width - 0.02, ASPHALT, 0.98, MAT.asphalt()));
  const top = ASPHALT;

  // Stall lines, and the line between the two rows.
  const stalls = width * PER_ROW;
  const stall = (width - 0.06) / stalls;
  const left = -stall * stalls / 2;
  for (let i = 0; i <= stalls; i++) {
    group.add(box(0.008, 0.002, FRONT - BACK, MAT.line(), left + i * stall, top, (FRONT + BACK) / 2));
  }
  group.add(box(stall * stalls, 0.002, 0.008, MAT.line(), 0, top, MIDDLE));
  group.add(box(stall * stalls, 0.002, 0.008, MAT.line(), 0, top, FRONT));
  // Yellow lines at the ends, between this section and the next.
  for (const side of [-1, 1]) group.add(box(0.012, 0.002, 0.96, MAT.divider(), side * (width / 2 - 0.016), top, 0));

  // The names, in the strip in front of the stalls.
  const depth = EDGE - FRONT - 0.03;
  const paint = new THREE.Mesh(
    new THREE.PlaneGeometry(width - 0.08, depth),
    new THREE.MeshStandardMaterial({ map: labelTexture(team, cycle, width - 0.08, depth), transparent: true, depthWrite: false, roughness: 1 }),
  );
  paint.rotation.x = -Math.PI / 2;
  paint.position.set(0, top + 0.003, (FRONT + EDGE) / 2 + 0.005);
  paint.receiveShadow = true;
  group.add(paint);

  // Cars: the front row fills first (nearest the names), then the back row.
  const placed = cars.slice(0, width * PER_TILE).map(({ ticket, spec }, i) => {
    const row = Math.floor(i / stalls); // 0 front, 1 back
    const col = i % stalls;
    const car = createCar(spec);
    car.userData.ticket = ticket;
    car.rotation.y = Math.PI; // nose toward the back
    const z = row === 0 ? (MIDDLE + FRONT) / 2 : (BACK + MIDDLE) / 2;
    car.position.set(left + (col + 0.5) * stall, top, z);
    group.add(car);
    return car;
  });
  return { group, cars: placed };
}
