// (Rodin) A building site's board: a big sign on two tall posts at the back
// of a lot whose house is being built, saying what the work is: an amber
// band with the ticket (or "Work in progress"), then the work's short name
// in bold, on one line or two. Both faces show it.
//
// Local coordinates: origin at the ground between the posts, the board along
// X, its faces toward ±Z. A click on it is a click on the house
// (userData.part). Textures are cached by their text and shared.
import * as THREE from 'three';
import { box, material } from './kit.js';

const BOARD = { width: 0.84, posts: 0.22, thickness: 0.016, frame: 0x2f3439, post: 0x5a4632 };
const PX = { width: 1024, height: 400, band: 92, pad: 40 };
const cache = new Map();

// Wraps `text` into at most two lines at `size`, or null when it doesn't fit.
function lines(ctx, text, size, width) {
  ctx.font = `800 ${size}px system-ui, -apple-system, sans-serif`;
  if (ctx.measureText(text).width <= width) return [text];
  const words = text.split(' ');
  for (let i = words.length - 1; i > 0; i--) {
    const a = words.slice(0, i).join(' '), b = words.slice(i).join(' ');
    if (ctx.measureText(a).width <= width && ctx.measureText(b).width <= width) return [a, b];
  }
  return null;
}

function draw(text, band) {
  const canvas = document.createElement('canvas');
  canvas.width = PX.width;
  canvas.height = PX.height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fbfaf7';
  ctx.fillRect(0, 0, PX.width, PX.height);
  // The band: diagonal hazard stripes at its ends, the ticket in the middle.
  ctx.fillStyle = '#f2b134';
  ctx.fillRect(0, 0, PX.width, PX.band);
  ctx.fillStyle = '#2f3439';
  for (const [from, to] of [[0, 150], [PX.width - 150, PX.width]]) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(from, 0, to - from, PX.band);
    ctx.clip();
    for (let x = from - PX.band; x < to; x += 44) {
      ctx.beginPath();
      ctx.moveTo(x, PX.band);
      ctx.lineTo(x + 22, PX.band);
      ctx.lineTo(x + 22 + PX.band, 0);
      ctx.lineTo(x + PX.band, 0);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.font = `700 ${Math.round(PX.band * 0.56)}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(band, PX.width / 2, PX.band / 2 + 3);
  // The name: as big as fits, on one line or two.
  const room = PX.width - 2 * PX.pad, tall = PX.height - PX.band - PX.pad;
  let size = 150, wrapped = null;
  for (; size >= 40; size -= 6) {
    wrapped = lines(ctx, text, size, room);
    if (wrapped && wrapped.length * size * 1.12 <= tall) break;
  }
  if (!wrapped) wrapped = [text];
  ctx.font = `800 ${size}px system-ui, -apple-system, sans-serif`;
  ctx.fillStyle = '#1f2328';
  const mid = PX.band + (PX.height - PX.band) / 2;
  wrapped.forEach((line, i) => ctx.fillText(line, PX.width / 2, mid + (i - (wrapped.length - 1) / 2) * size * 1.08 + size * 0.04));
  ctx.strokeStyle = '#2f3439';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, PX.width - 10, PX.height - 10);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return new THREE.MeshStandardMaterial({ map: texture, roughness: 0.85 });
}

/** The board for work named `text`, its band saying `band` (a ticket id, say). */
export function createSiteSign({ text, band = 'Work in progress' }) {
  const key = `${band}\u0000${text}`;
  if (!cache.has(key)) cache.set(key, draw(text, band));
  const face = cache.get(key);
  const width = BOARD.width, height = width * (PX.height / PX.width);
  const group = new THREE.Group();
  group.name = 'site-sign';
  group.userData.part = 'house';
  for (const x of [-width * 0.36, width * 0.36]) group.add(box(0.022, BOARD.posts + 0.02, 0.022, material(BOARD.post), x, 0, 0));
  group.add(box(width + 0.014, height + 0.014, BOARD.thickness, material(BOARD.frame), 0, BOARD.posts - 0.007, 0));
  const plane = new THREE.PlaneGeometry(width, height);
  for (const side of [1, -1]) {
    const m = new THREE.Mesh(plane, face);
    m.position.set(0, BOARD.posts + height / 2, side * (BOARD.thickness / 2 + 0.001));
    m.rotation.y = side === 1 ? 0 : Math.PI;
    m.receiveShadow = true;
    group.add(m);
  }
  return group;
}
