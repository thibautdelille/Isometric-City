import * as THREE from 'three';
import { IsoCamera } from './core/IsoCamera.js';
import { Sun } from './core/Sun.js';
import { World } from './world/World.js';
import { TileCursor } from './world/TileCursor.js';
import { City } from './game/City.js';
import { Tools } from './game/Tools.js';
import { Selection } from './game/Selection.js';
import { Trains } from './game/Trains.js';
import { generateCity } from './game/generateCity.js';
import { Cornfields } from './game/Cornfields.js';
import { Driving } from './game/Driving.js';
import { Card } from './ui/Card.js';
import './style.css';

const WORLD_SIZE = 96; // a 64-tile city fits in the middle with countryside round it (see generateCity)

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
const card = new Card(document.getElementById('card'), { onClose: () => selection.clear() });
const selection = new Selection({ world, city, iso, scene, card });
const trains = new Trains({ world, city, scene });
const cornfields = new Cornfields({ world, scene });
const driving = new Driving({ world, scene, iso, cornfields, selection, hint: document.getElementById('drive-hint') });
selection.onDrive = (car) => driving.start(car);
const tools = new Tools({
  dom: renderer.domElement,
  iso,
  world,
  city,
  selection,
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
  world.update();
  cornfields.update();
  trains.update(dt);
  driving.update(dt);
  selection.update();
  sun.update(iso);
  renderer.render(scene, iso.camera);
});

// Handy for poking at the world from the devtools console.
window.game = {
  scene, world, city, tools, selection, trains, cornfields, driving, iso, sun, renderer,
  generateCity: (options) => generateCity({ world, city }, options),
};

// Open the page with ?city to start from a whole generated city instead of an empty map.
if (new URLSearchParams(location.search).has('city')) window.game.generateCity();
