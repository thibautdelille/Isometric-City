import * as THREE from 'three';
import { IsoCamera } from './core/IsoCamera.js';
import { Sun } from './core/Sun.js';
import { World } from './world/World.js';
import { TileCursor } from './world/TileCursor.js';
import { City } from './game/City.js';
import { Tools } from './game/Tools.js';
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

const sun = new Sun();
sun.addTo(scene);

// --- World ------------------------------------------------------------------
const world = new World(WORLD_SIZE);
scene.add(world.group);

const cursor = new TileCursor();
scene.add(cursor);

// --- Camera -----------------------------------------------------------------
const iso = new IsoCamera(renderer.domElement);
iso.setBounds(0, WORLD_SIZE, 0, WORLD_SIZE);
iso.lookAt(WORLD_SIZE / 2, WORLD_SIZE / 2);

// --- City & tools -----------------------------------------------------------
const city = new City(world);
const tools = new Tools({
  dom: renderer.domElement,
  iso,
  world,
  city,
  cursor,
  scene,
  toolbar: document.getElementById('toolbar'),
  tileInfo: document.getElementById('tile-info'),
});

// --- Resize & loop ----------------------------------------------------------
window.addEventListener('resize', () => {
  renderer.setSize(container.clientWidth, container.clientHeight);
  iso.resize();
});

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  // Cap the step so a backgrounded tab doesn't finish all construction at once.
  const dt = Math.min(clock.getDelta(), 0.1);
  iso.update(dt);
  city.update(dt);
  sun.update(iso);
  renderer.render(scene, iso.camera);
});

// Handy for poking at the world from the devtools console.
window.game = { scene, world, city, tools, iso, sun, renderer };
