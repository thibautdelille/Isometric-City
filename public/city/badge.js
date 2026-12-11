// (Rodin) Signs for a roof: a board on two short posts, standing along a
// house's ridge (or a building's roof). A name sign has a person's GitHub
// avatar and login on both faces: over a review's house, who asked you to
// review it. The approved sign is green with a check mark and "Approved":
// over an approved PR's house. A label sign has a few words, what the PR
// is about.
//
// Local coordinates: origin at the bottom middle of the posts, the board
// along X, its faces toward ±Z. The avatar comes from Rodin's own
// /api/avatar (same origin, so the canvas can draw it); the board is drawn at
// once and again when the avatar arrives. Textures and the faces' materials
// are cached (per login) and shared. A sign's userData.height is how tall it
// stands, to stack another on it.
import * as THREE from 'three';
import { box, material } from './kit.js';

const PX = 96; // the canvas's height
const SIGN = { height: 0.16, posts: 0.025, thickness: 0.014 };
const COLOR = { board: 0x2f3439, post: 0x3c4650 };
const cache = new Map(); // login (or APPROVED) → { material, aspect }
const APPROVED = { key: '\u0000approved', text: 'Approved', fill: '#1f883d', board: 0x1a6b32 };

function draw(canvas, login, image) {
  const h = PX, pad = 10, face = h - 2 * pad;
  const font = `600 ${Math.round(h * 0.5)}px system-ui, -apple-system, sans-serif`;
  const ctx = canvas.getContext('2d');
  ctx.font = font;
  canvas.width = Math.ceil(pad + face + 16 + ctx.measureText(login).width + 2 * pad);
  canvas.height = h;
  ctx.font = font; // reset by resizing
  ctx.fillStyle = '#fbfaf7';
  ctx.fillRect(0, 0, canvas.width, h);
  ctx.strokeStyle = '#2f3439';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, canvas.width - 6, h - 6);
  ctx.save();
  ctx.beginPath();
  ctx.arc(pad + face / 2, h / 2, face / 2, 0, Math.PI * 2);
  ctx.clip();
  if (image) ctx.drawImage(image, pad, pad, face, face);
  else {
    ctx.fillStyle = '#d6d3cc';
    ctx.fillRect(pad, pad, face, face);
  }
  ctx.restore();
  ctx.fillStyle = '#1f2328';
  ctx.textBaseline = 'middle';
  ctx.fillText(login, pad + face + 16, h / 2 + 3);
}

/** Dark on white: a few words. */
function drawLabel(canvas, text) {
  const h = PX, pad = 16;
  const font = `700 ${Math.round(h * 0.52)}px system-ui, -apple-system, sans-serif`;
  const ctx = canvas.getContext('2d');
  ctx.font = font;
  canvas.width = Math.ceil(ctx.measureText(text).width + 2 * pad + 8);
  canvas.height = h;
  ctx.font = font;
  ctx.fillStyle = '#fbfaf7';
  ctx.fillRect(0, 0, canvas.width, h);
  ctx.strokeStyle = '#2f3439';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, canvas.width - 6, h - 6);
  ctx.fillStyle = '#1f2328';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, canvas.width / 2, h / 2 + 3);
}

/** White on green: a check mark in a circle, then "Approved". */
function drawApproved(canvas) {
  const h = PX, pad = 10, face = h - 2 * pad;
  const font = `700 ${Math.round(h * 0.5)}px system-ui, -apple-system, sans-serif`;
  const ctx = canvas.getContext('2d');
  ctx.font = font;
  canvas.width = Math.ceil(pad + face + 16 + ctx.measureText(APPROVED.text).width + 2 * pad);
  canvas.height = h;
  ctx.font = font;
  ctx.fillStyle = APPROVED.fill;
  ctx.fillRect(0, 0, canvas.width, h);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 5;
  ctx.strokeRect(6, 6, canvas.width - 12, h - 12);
  const cx = pad + face / 2, cy = h / 2, r = face / 2 - 4;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = APPROVED.fill;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.45, cy + r * 0.02);
  ctx.lineTo(cx - r * 0.1, cy + r * 0.36);
  ctx.lineTo(cx + r * 0.48, cy - r * 0.32);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.fillText(APPROVED.text, pad + face + 16, h / 2 + 3);
}

function textured(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return { texture, material: new THREE.MeshStandardMaterial({ map: texture, roughness: 0.8 }), aspect: canvas.width / canvas.height };
}

function entry(login) {
  if (cache.has(login)) return cache.get(login);
  const canvas = document.createElement('canvas');
  draw(canvas, login, null);
  const item = textured(canvas);
  const texture = item.texture;
  const image = new Image();
  image.onload = () => {
    draw(canvas, login, image);
    texture.needsUpdate = true;
  };
  image.src = `/api/avatar?login=${encodeURIComponent(login)}`;
  cache.set(login, item);
  return item;
}

/** A board on posts with `face` on both sides, no wider than `maxWidth`. */
function sign({ material: face, aspect }, { maxWidth, board, name }) {
  const height = Math.min(SIGN.height, maxWidth / aspect);
  const width = height * aspect;
  const group = new THREE.Group();
  group.name = name;
  group.userData.height = SIGN.posts + height + 0.005;
  for (const x of [-width / 3, width / 3]) group.add(box(0.014, SIGN.posts + 0.01, 0.014, material(COLOR.post), x, 0, 0));
  group.add(box(width + 0.01, height + 0.01, SIGN.thickness, material(board), 0, SIGN.posts - 0.005, 0));
  const plane = new THREE.PlaneGeometry(width, height);
  for (const side of [1, -1]) {
    const m = new THREE.Mesh(plane, face);
    m.position.set(0, SIGN.posts + height / 2, side * (SIGN.thickness / 2 + 0.001));
    m.rotation.y = side === 1 ? 0 : Math.PI;
    m.receiveShadow = true;
    group.add(m);
  }
  return group;
}

/** A roof sign for `login`, no wider than `maxWidth` (smaller, if need be, to fit). */
export function createNameSign(login, { maxWidth = 0.5 } = {}) {
  return sign(entry(login), { maxWidth, board: COLOR.board, name: 'name-sign' });
}

/** The green "Approved" roof sign, no wider than `maxWidth`. */
export function createApprovedSign({ maxWidth = 0.5 } = {}) {
  if (!cache.has(APPROVED.key)) {
    const canvas = document.createElement('canvas');
    drawApproved(canvas);
    cache.set(APPROVED.key, textured(canvas));
  }
  return sign(cache.get(APPROVED.key), { maxWidth, board: APPROVED.board, name: 'approved-sign' });
}

/** A roof sign with `text` (what the PR is about), no wider than `maxWidth`. */
export function createLabelSign(text, { maxWidth = 0.5 } = {}) {
  const key = `\u0000label:${text}`;
  if (!cache.has(key)) {
    const canvas = document.createElement('canvas');
    drawLabel(canvas, text);
    cache.set(key, textured(canvas));
  }
  return sign(cache.get(key), { maxWidth, board: COLOR.board, name: 'label-sign' });
}

/**
 * A speech bubble with a "?", floating over a lot whose worktree has a
 * Claude session waiting on your answer. A sprite, so it faces the camera
 * however it turns; `size` is its height. Its texture is shared.
 */
let askTexture = null;
export function createAskBubble({ size = 0.24 } = {}) {
  if (!askTexture) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const r = 50, cx = 64, cy = 56;
    ctx.fillStyle = '#d97757';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0.62 * Math.PI, 0.38 * Math.PI);
    ctx.lineTo(cx + 6, 124); // the tail, down toward the lot
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 72px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', cx, cy + 4);
    askTexture = new THREE.CanvasTexture(canvas);
    askTexture.colorSpace = THREE.SRGBColorSpace;
  }
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: askTexture, depthTest: true }));
  sprite.scale.set(size, size, 1);
  sprite.center.set(0.5, 0); // its tail's tip at its position
  sprite.name = 'ask-bubble';
  return sprite;
}
