import * as THREE from 'three';
import { IsoCamera } from './core/IsoCamera.js';
import { World } from './world/World.js';
import { TileCursor } from './world/TileCursor.js';
import './style.css';

const WORLD_SIZE = 64;

// --- Renderer ---------------------------------------------------------------
const container = document.getElementById('app');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(container.clientWidth, container.clientHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
container.appendChild(renderer.domElement);

// --- Scene ------------------------------------------------------------------
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1b1f2a);

const hemi = new THREE.HemisphereLight(0xdfe9ff, 0x3b4a2a, 1.2);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.position.set(WORLD_SIZE * 0.75, 60, WORLD_SIZE * 0.25);
sun.target.position.set(WORLD_SIZE / 2, 0, WORLD_SIZE / 2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const s = WORLD_SIZE * 0.75;
Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 200 });
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);

// --- World ------------------------------------------------------------------
const world = new World(WORLD_SIZE);
scene.add(world.group);

const cursor = new TileCursor();
scene.add(cursor);

// --- Camera -----------------------------------------------------------------
const iso = new IsoCamera(renderer.domElement);
iso.setBounds(0, WORLD_SIZE, 0, WORLD_SIZE);
iso.lookAt(WORLD_SIZE / 2, WORLD_SIZE / 2);

// --- Tile picking -----------------------------------------------------------
const tileInfo = document.getElementById('tile-info');

renderer.domElement.addEventListener('pointermove', (e) => {
  const point = iso.screenToGround(e.clientX, e.clientY);
  const tile = point && world.worldToTile(point);
  if (tile && world.inBounds(tile.x, tile.z)) {
    cursor.moveTo(tile.x, tile.z);
    tileInfo.textContent = `Tile: ${tile.x}, ${tile.z}`;
  } else {
    cursor.hide();
    tileInfo.textContent = 'Tile: —';
  }
});

renderer.domElement.addEventListener('pointerleave', () => {
  cursor.hide();
});

// Temporary: click a tile to place / remove a placeholder block.
// Replace with real assets once they exist.
const placeholderGeometry = new THREE.BoxGeometry(0.8, 1, 0.8).translate(0, 0.5, 0);
const placeholderMaterial = new THREE.MeshStandardMaterial({ color: 0xb8bcc6 });

renderer.domElement.addEventListener('pointerup', (e) => {
  if (e.button !== 0 || iso.lastDragMoved) return;
  const point = iso.screenToGround(e.clientX, e.clientY);
  if (!point) return;
  const { x, z } = world.worldToTile(point);
  if (!world.inBounds(x, z)) return;
  if (world.getTile(x, z).object) {
    world.remove(x, z);
  } else {
    const block = new THREE.Mesh(placeholderGeometry, placeholderMaterial);
    block.castShadow = true;
    block.receiveShadow = true;
    world.place(x, z, block);
  }
});

// --- Resize & loop ----------------------------------------------------------
window.addEventListener('resize', () => {
  renderer.setSize(container.clientWidth, container.clientHeight);
  iso.resize();
});

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  iso.update(clock.getDelta());
  renderer.render(scene, iso.camera);
});

// Handy for poking at the world from the devtools console.
window.city = { scene, world, iso, renderer };
