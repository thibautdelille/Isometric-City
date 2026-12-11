// The City view: the isometric-city canvas (ground, grid, camera, sun and the time of day), with
// Rodin's Focus built on it as a town (see town.js). It only renders while it
// is on screen.
import * as THREE from "three";
import { IsoCamera } from "./IsoCamera.js";
import { Sun } from "./Sun.js";
import { World } from "./World.js";
import { shownBox, Town } from "./town.js";
import { partOf } from "./house.js";
import { Driver } from "./drive.js";
import { Pilot } from "./fly.js";
import { Harbor } from "./harbor.js";
import { Commuters, LANES } from "./commuters.js";
import { Horses } from "./horses.js";
import { Pens } from "./pens.js";
import { Sky } from "./sky.js";
import { NightLights } from "./lights.js";
import { Fog } from "./fog.js";
import { Clouds } from "./clouds.js";
import { setWaterSky, updateWater } from "./water.js";

const WORLD_SIZE = 160; // room for a grid of towns

/**
 * Mounts the canvas in `container`. `onPick(pick)` is called on a click: on a
 * lot's house, garage (or garage spot) or car, or a car in the station's lot, with what
 * Town.pickOf() says it is; on anything else, with null.
 */
export function mountCityCanvas(container, { onPick = () => {} } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth, container.clientHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x1b1f2a);
  const hemi = new THREE.HemisphereLight(0xdfe9ff, 0x3b4a2a, 1.2);
  scene.add(hemi);

  // The sun, which sky.js moves across the sky through the day (and makes
  // the moon at night).
  const sun = new Sun({ direction: new THREE.Vector3(-25, 50, 15) });
  sun.addTo(scene);
  const sky = new Sky({ sun, hemi, scene });

  const world = new World(WORLD_SIZE);
  scene.add(world.group);

  const town = new Town(world);

  const iso = new IsoCamera(renderer.domElement, { minZoom: 0.12 });
  iso.setBounds(0, WORLD_SIZE, 0, WORLD_SIZE);
  iso.lookAt(WORLD_SIZE / 2, WORLD_SIZE / 2);

  // The view is hidden while another page is shown, so follow the
  // container's size rather than the window's.
  new ResizeObserver(() => {
    if (!container.clientWidth || !container.clientHeight) return;
    renderer.setSize(container.clientWidth, container.clientHeight);
    iso.resize();
    driver.chase.resize(container.clientWidth, container.clientHeight);
  }).observe(container);

  // Centers the camera on an area and zooms so all of it fits, with a margin.
  const frameArea = ({ minX, maxX, minZ, maxZ }) => {
    iso.lookAt((minX + maxX) / 2, (minZ + maxZ) / 2);
    iso.camera.zoom = 1;
    iso.camera.updateProjectionMatrix();
    iso.update(0);
    const corners = [[minX, minZ], [minX, maxZ], [maxX, minZ], [maxX, maxZ]].map(([x, z]) => new THREE.Vector3(x, 0, z).project(iso.camera));
    const reach = Math.max(...corners.map((v) => Math.max(Math.abs(v.x), Math.abs(v.y))));
    iso.camera.zoom = THREE.MathUtils.clamp(0.85 / reach, iso.minZoom, 2);
    iso.camera.updateProjectionMatrix();
    framed = view();
  };
  // Where the camera is, to tell whether you moved it since it was framed.
  const view = () => [iso.target.x, iso.target.z, iso.camera.zoom, iso.targetAzimuth].map((n) => n.toFixed(4)).join();
  let framed = null;

  // Clicking a house, a garage or a car picks it; a drag (panning) doesn't.
  // Hovering one shows a pointer. Hidden meshes don't count, unless their
  // part is shown: a house's garage spot, a building's heliport spot or a
  // crane's spot, whose see-through garage, heliport or crane is hidden until
  // it's hovered or picked.
  const dom = renderer.domElement;
  const shown = (o) => {
    for (; o; o = o.parent) if (!o.visible) return false;
    return true;
  };
  const pickAt = (e) => {
    if (driver.chase.active) return null; // the view from behind the car you drive: nothing to pick
    for (const hit of iso.raycast(e.clientX, e.clientY, [world.objects, harbor.group])) {
      if (!shown(partOf(hit.object)?.group || hit.object)) continue;
      const pick = town.pickOf(hit.object);
      if (pick) return pick;
    }
    return null;
  };
  // A house you press on and drag goes with the pointer, held up a little,
  // to another lot of its neighborhood (town.move), where it stays; it
  // swaps with the house there, if there's one. The lot under it is
  // outlined: green where it can go, red if it's another neighborhood's.
  // Anywhere else, or let go there, it goes back; so does Esc.
  let press = null;
  let carried = null; // { id, object, home (its position), x, z (the tile under the pointer), ok, pointer }
  const CARRY = { lift: 0.15, drag: 4 }; // tiles it's held up; pixels the pointer moves before it's a drag
  const putBack = () => {
    if (!carried) return;
    carried.object.position.copy(carried.home);
    dropBox.visible = false;
    if (dom.hasPointerCapture(carried.pointer)) dom.releasePointerCapture(carried.pointer);
    carried = null;
    dom.style.cursor = "";
  };
  dom.addEventListener("pointerdown", (e) => {
    press = e.button === 0 && !iso.isPanButton(e) ? { x: e.clientX, y: e.clientY } : null;
    if (!press || driver.car || pilot.craft || harbor.boat) return;
    const pick = pickAt(e);
    if (pick?.id && town.lotSlot.has(pick.id)) press.lot = pick.id;
  });
  dom.addEventListener("pointerup", (e) => {
    if (carried) {
      const { id, x, z, ok } = carried;
      putBack();
      press = null;
      if (ok && town.move(id, x, z)) lights.rebuild();
      return;
    }
    if (!press || Math.hypot(e.clientX - press.x, e.clientY - press.y) > CARRY.drag) return;
    press = null;
    onPick(pickAt(e));
  });
  let hovered = null;
  dom.addEventListener("pointermove", (e) => {
    if (e.buttons) {
      if (!carried && press?.lot && Math.hypot(e.clientX - press.x, e.clientY - press.y) > CARRY.drag) {
        const object = town.lots.get(press.lot);
        if (object) {
          carried = { id: press.lot, object, home: object.position.clone(), x: null, z: null, ok: false, pointer: e.pointerId };
          dom.setPointerCapture(e.pointerId);
          hovered = null;
          dom.style.cursor = "grabbing";
        }
      }
      if (carried) carry(e);
      return;
    }
    hovered = pickAt(e);
    dom.style.cursor = hovered ? "pointer" : "";
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && carried) {
      putBack();
      press = null;
    }
  });
  const ground = new THREE.Vector3();
  const carry = (e) => {
    const at = iso.screenToGround(e.clientX, e.clientY, ground);
    if (!at) return;
    const { object, home, id } = carried;
    object.position.set(at.x, home.y + CARRY.lift, at.z);
    const x = Math.floor(at.x), z = Math.floor(at.z);
    Object.assign(carried, { x, z, ok: town.canMove(id, x, z) });
    // Its own lot, or anywhere that isn't one: no outline.
    const lot = town.slotAt.get(`${x},${z}`);
    dropBox.visible = !!lot && lot !== town.lotSlot.get(id);
    if (!dropBox.visible) return;
    const y = town.groundAt(x + 0.5, z + 0.5);
    dropBox.box.set(new THREE.Vector3(x + 0.02, y, z + 0.02), new THREE.Vector3(x + 0.98, y + 0.06, z + 0.98));
    const color = carried.ok ? 0x4ade80 : 0xf87171;
    dropBox.material.color.setHex(color);
    dropBox.children[0].material.color.setHex(color);
    dropBox.children[0].visible = true;
  };
  dom.addEventListener("pointerleave", () => (hovered = null));

  // Outline boxes, as in the isometric-city project: white around what's
  // under the pointer, yellow around what's picked (the part whose card is
  // open). A little larger than the part, so their edges stand clear of it.
  const OUTLINE_MARGIN = 0.012;
  // A building's floors (userData.fill) are also tinted, as an outline alone
  // is hard to see on a thin slice of a building. A Box3Helper's lines are a
  // cube from -1 to 1 scaled to its box, so a 2×2×2 child fills it.
  const outlineBox = (color, opacity, fillOpacity) => {
    const helper = new THREE.Box3Helper(new THREE.Box3(), color);
    helper.material.transparent = true;
    helper.material.opacity = opacity;
    helper.visible = false;
    const fill = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: fillOpacity, depthWrite: false }));
    fill.visible = false;
    helper.add(fill);
    scene.add(helper);
    return helper;
  };
  const hoverBox = outlineBox(0xffffff, 0.6, 0.22);
  const pickedBox = outlineBox(0xffd54a, 0.9, 0.3);
  const dropBox = outlineBox(0x4ade80, 0.9, 0.3); // the lot a house you carry would go to
  const samePick = (a, b) => !!a && !!b && a.id === b.id && a.part === b.part && a.ticket === b.ticket && a.boat === b.boat;
  const outline = (helper, pick) => {
    const target = town.partObject(pick);
    helper.visible = !!target;
    if (!target) return;
    shownBox(target, helper.box).expandByScalar(OUTLINE_MARGIN);
    helper.children[0].visible = !!target.userData.fill;
  };
  // A garage spot's see-through garage shows while it's hovered or picked,
  // as in the isometric-city project, and so do a building's heliport spot and a crane's.
  // Shown before the outlines, which go round what's shown.
  let shownGhosts = new Set();
  const ghostOf = (pick) => (/^(garage|heliport|crane)-slot$/.test(pick?.part || "") ? town.partObject(pick)?.userData.ghost : null);
  const placeOutlines = () => {
    const picked = pinned?.pick || null;
    const ghosts = new Set([ghostOf(hovered), ghostOf(picked)].filter(Boolean));
    for (const ghost of shownGhosts) if (!ghosts.has(ghost)) ghost.visible = false;
    for (const ghost of ghosts) ghost.visible = true;
    shownGhosts = ghosts;
    outline(pickedBox, picked);
    outline(hoverBox, samePick(hovered, picked) ? null : hovered);
  };

  // An element pinned beside what was picked (right of it, or left when
  // there's no room), kept inside the view, following it as the camera moves.
  let pinned = null; // { pick, el }
  const pinPoint = new THREE.Vector3();
  const placePin = () => {
    if (!pinned) return;
    const at = town.anchorOf(pinned.pick, pinPoint);
    pinned.el.style.visibility = at ? "" : "hidden";
    if (!at) return;
    const p = iso.worldToScreen(at);
    const box = container.getBoundingClientRect();
    const { offsetWidth: w, offsetHeight: h } = pinned.el;
    const gap = 16 + 30 * iso.camera.zoom; // clear of the part at any zoom
    const x = p.x - box.left;
    const y = p.y - box.top;
    const left = Math.min(Math.max(8, x + gap + w <= box.width - 8 ? x + gap : x - gap - w), box.width - w - 8);
    const top = Math.min(Math.max(8, y - 60), box.height - h - 8);
    pinned.el.style.left = `${Math.round(left)}px`;
    pinned.el.style.top = `${Math.round(top)}px`;
  };

  // Driving a picked car (drive.js), the camera following it, from above
  // or from behind it (chase.js). From behind, the wheel moves the camera
  // nearer or farther, not the view from above (in the capture phase, ahead
  // of IsoCamera's).
  const driver = new Driver({ town, iso, scene, container });
  // Flying a picked heliport's helicopter (fly.js), in the same views.
  const pilot = new Pilot({ town, iso, scene, container, chase: driver.chase, waterAt: (x, z) => driver.physics.waterAt(x, z) });
  // The boats on the sea (harbor.js), which you can steer, in the same views;
  // sailing with the clouds' wind.
  const clouds = new Clouds({ scene, size: WORLD_SIZE });
  const harbor = new Harbor({ town, iso, scene, container, chase: driver.chase, wake: driver.wake, waterAt: (x, z) => driver.physics.waterAt(x, z), wind: clouds.wind });
  town.harbor = harbor;
  container.addEventListener("wheel", (e) => {
    if (!driver.chase.active) return;
    e.preventDefault();
    e.stopPropagation();
    driver.chase.wheel(e.deltaY);
  }, { capture: true, passive: false });
  // The cars driving round the roads (commuters.js): moved before the
  // physics steps, so the car you drive meets them where they are.
  const commuters = new Commuters({ town, scene, physics: driver.physics });
  // And the tractors and pickups up and down the farms' dirt lanes.
  const farmhands = new Commuters({ town, scene, physics: driver.physics, on: LANES });
  // The wild horses out in the country (horses.js): they bolt from the car
  // you drive, or the helicopter flying low, and the car can knock them over.
  const horses = new Horses({ town, scene, physics: driver.physics });
  // The farms' and ranches' pens: their fences break, and their animals get out (pens.js).
  const pens = new Pens({ town, physics: driver.physics, horses });
  const threats = [];
  // After dark: windows, street lamps and car lights; and the morning's fog.
  const lights = new NightLights({ town, scene });
  const fog = new Fog({ town, scene });
  // (And the clouds drifting over it all, and their shadows: clouds.js, above.)
  const moving = [];

  // The camera gliding to what Find picked (city.show), zooming in if it's far
  // out. A press on the canvas stops it, so it doesn't fight a pan.
  const GLIDE = { time: 0.5, zoom: 2.5 };
  let glide = null;
  dom.addEventListener("pointerdown", () => (glide = null));
  const glideStep = (dt) => {
    glide.t = Math.min(1, glide.t + dt / GLIDE.time);
    const k = glide.t < 0.5 ? 4 * glide.t ** 3 : 1 - (-2 * glide.t + 2) ** 3 / 2;
    iso.lookAt(THREE.MathUtils.lerp(glide.x0, glide.x1, k), THREE.MathUtils.lerp(glide.z0, glide.z1, k));
    iso.camera.zoom = THREE.MathUtils.lerp(glide.zoom0, glide.zoom1, k);
    iso.camera.updateProjectionMatrix();
    if (glide.t === 1) glide = null;
  };

  const clock = new THREE.Clock();
  const frame = () => {
    const dt = Math.min(clock.getDelta(), 0.1);
    commuters.update(dt, driver);
    farmhands.update(dt, driver);
    driver.update(dt);
    if (driver.car) town.corn?.trample(driver.car, driver.speed);
    pilot.update(dt);
    harbor.update(dt, sky.night);
    threats.length = 0;
    if (driver.car) threats.push({ x: driver.car.position.x, z: driver.car.position.z, speed: driver.speed });
    if (pilot.craft && pilot.craft.position.y - town.groundAt(pilot.craft.position.x, pilot.craft.position.z) < 1.5) threats.push({ x: pilot.craft.position.x, z: pilot.craft.position.z, speed: pilot.speed });
    pens.update(driver.car?.position || null);
    horses.update(dt, threats, driver.car?.position || null);
    const chase = driver.chase;
    chase.update(dt, driver.car || pilot.craft || harbor.boat, driver.car ? driver.speed : pilot.craft ? pilot.speed : harbor.speed, !pilot.craft);
    if (glide) glideStep(dt);
    iso.update(dt);
    town.animate(dt);
    sky.update(dt, chase.active ? chase.shadowView : iso);
    chase.paint(sky);
    moving.length = 0;
    for (const c of commuters.cars) moving.push(c.object);
    for (const c of farmhands.cars) moving.push(c.object);
    if (driver.car) moving.push(driver.car);
    lights.update(sky, moving, driver.car, pilot.craft);
    fog.update(dt, sky.fog, sky.fogColor);
    clouds.update(dt, { iso, chase: chase.active, sun: sun.light, night: sky.night });
    updateWater(dt);
    setWaterSky(hemi.color, sun.light, iso, chase.active ? chase.camera.position : null);
    driver.wake.update(dt, 1 - sky.night);
    placePin();
    placeOutlines();
    renderer.render(scene, chase.active ? chase.camera : iso.camera);
  };

  const city = {
    scene,
    world,
    iso,
    sun,
    sky,
    lights,
    fog,
    clouds,
    renderer,
    town,
    driver,
    pilot,
    harbor,
    commuters,
    farmhands,
    horses,
    pens,
    /**
     * Builds the towns from cityModel(), and frames them: the first time,
     * after a change as long as you haven't moved the camera since, and with
     * `frame` (a town was just shown or hidden).
     */
    update(model, { frame = false } = {}) {
      const untouched = framed === null || framed === view();
      if (!town.update(model)) return;
      harbor.moor();
      lights.rebuild();
      fog.rebuild();
      if ((untouched || frame) && town.bounds) frameArea(town.bounds);
    },
    /** Pins `el` beside what a pick (from onPick) points at; pin(null) stops. */
    pin(pick, el) {
      pinned = pick ? { pick, el } : null;
      placePin();
    },
    /**
     * Glides the camera to what a pick (from onPick, or one Find made) points
     * at, zooming in if it's far out. False if it isn't there, or you're
     * looking from behind something you drive.
     */
    show(pick) {
      const at = town.anchorOf(pick, new THREE.Vector3());
      if (!at || driver.chase.active) return false;
      const zoom = iso.camera.zoom;
      glide = { x0: iso.target.x, z0: iso.target.z, x1: at.x, z1: at.z, zoom0: zoom, zoom1: Math.max(zoom, GLIDE.zoom), t: 0 };
      return true;
    },
    /** Parks the car you drive and puts back everything it knocked about. */
    tidy() {
      driver.stop();
      pilot.stop();
      harbor.stop();
      harbor.home();
      driver.physics.tidy();
      pens.home();
      driver.skids.clear();
      driver.ruts.clear();
      town.corn?.standUp();
      commuters.refill(driver);
      farmhands.refill(driver);
      horses.home();
    },
    /** Drives the car a pick (a car's, from onPick) points at; returns whether it could. */
    drive(pick) {
      pilot.stop({ quiet: true });
      harbor.stop();
      return driver.drive(pick);
    },
    /** Flies the helicopter on the heliport a pick (from onPick) points at; returns whether it could. */
    fly(pick) {
      driver.stop({ quiet: true });
      harbor.stop();
      return pilot.fly(pick);
    },
    /** Takes the helm of the boat a pick (from onPick) points at; returns whether it could. */
    sail(pick) {
      driver.stop({ quiet: true });
      pilot.stop({ quiet: true });
      return harbor.sail(pick);
    },
    start() {
      clock.getDelta();
      renderer.setAnimationLoop(frame);
    },
    stop() {
      renderer.setAnimationLoop(null);
      driver.stop();
      pilot.stop();
      harbor.stop();
      hovered = null;
      iso.keys.clear();
    },
  };
  // Handy for poking at the world from the devtools console.
  window.city = city;
  return city;
}
