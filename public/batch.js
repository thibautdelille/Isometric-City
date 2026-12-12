// Draws the City's still parts in batches, for speed. The towns are tens of
// thousands of small meshes (every wall, window, roof tile and kerb), and
// three.js makes a draw call for each, twice with the shadows: far more than
// most machines can send in a frame. This merges the ones that don't move
// into one mesh per material and shadows (cast, received), per square of
// the map, drawn in their place. The cars on the roads, the farms'
// vehicles, the boats and the horses move, but most of their parts move with
// them: those that share a group (a car's body, a boat's hull) are merged in
// the same way, in that group's frame, and ride with it.
//
// The City's own files stay as they are (see AGENTS.md): this wraps it from
// outside. Its meshes stay where they were, moved to a layer the camera
// doesn't draw but its raycasters still see, so clicking, hovering, the
// outlines and the cards find them as before; the batches themselves can't
// be hit. Whatever later moves on its own, hides, changes material or goes
// away (a helicopter's rotor, a car's wheels, a horse's legs, a fence the
// car knocks over, the car you take, a lot built again) leaves its batch and
// is drawn on its own again, and the batch is merged again without it.
//
// That's checked after each frame, for what can change at once: the
// moving things' parts, and the map's near what you drive, fly or sail
// (only that knocks things about). The rest of the map is checked an eighth
// a frame, and all of it after you take something or put it all back (R).
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const HIDDEN = 1; // the layer the batched originals go to: raycast, not drawn
const SQUARE = 64; // world units per square of the map's batches: few draw calls, yet off screen ones are culled
const CELL = 8; // world units per cell the map's meshes are checked by, near what you steer
const NEAR = 12; // how far round what you steer the map is checked every frame
const SLICES = 8; // the rest of the map is checked in this many turns
const LOOK_AGAIN = 1000; // ms between looks for new cars, boats and horses
const plainBeforeRender = THREE.Object3D.prototype.onBeforeRender;
const noHit = () => {};

// A copy of a batched mesh would take its layer, and not be drawn: the car
// you drive and the helicopter you fly are copies of the parked ones
// (drive.js, fly.js). Copies are drawn, on the default layer.
const copy = THREE.Object3D.prototype.copy;
THREE.Object3D.prototype.copy = function (source, recursive) {
  copy.call(this, source, recursive);
  if (this.layers.mask === 1 << HIDDEN) this.layers.set(0);
  return this;
};

/** Batches `city`'s still meshes, now, each time its towns are built again, and as cars come and go. */
export function batchCity(city) {
  const still = new THREE.Group(); // the map's batches
  still.name = "batches";
  city.scene.add(still);
  // What moves: under these groups, each group's meshes are batched in its own frame.
  const movers = [city.commuters?.group, city.farmhands?.group, city.harbor?.group, city.horses?.group].filter(Boolean);
  // The raycasters that look for the City's meshes: picking, the chase view's
  // line of sight, the helicopter's ground.
  for (const ray of [city.iso.raycaster, city.driver?.chase?.ray, city.pilot?.ray]) ray?.layers.enable(HIDDEN);

  const batches = new Map(); // key → { key, home (the group of a mover's meshes, or null for the map), members: Set, mesh, dirty }
  const memberOf = new Map(); // mesh → { batch, matrix (where it is in its batch's frame, as doubles like three's), material, cell }
  const cells = new Map(); // "x,z" → the map's members in that cell
  const evicted = new WeakSet(); // meshes that moved on their own once: they're left alone
  let mapList = []; // the map's members, and the moving things', for checking (made again when they change)
  let moverList = [];
  let listed = false;
  let turn = 0; // where the map's check is up to
  let everyone = false; // check all of the map after the next frame
  let frame = 0;
  let looked = performance.now();
  let checkMs = 0;

  // Shown and in the scene: it and every group it's in visible, up to the
  // scene. Kept on each object for the frame, so a group's chain is walked once.
  const shown = (o) => {
    if (!o) return false;
    if (o === city.scene) return true;
    if (o.batchFrame === frame) return o.batchShown;
    o.batchFrame = frame;
    return (o.batchShown = o.visible && shown(o.parent));
  };

  // Where a mesh is in its batch's frame: the world's, or its group's.
  const placeIn = (m, home) => (home ? m.matrix : m.matrixWorld);

  const signature = (g) =>
    Object.keys(g.attributes)
      .sort()
      .map((n) => `${n}:${g.attributes[n].itemSize}:${g.attributes[n].normalized ? 1 : 0}`)
      .join(",") + (g.index ? "|i" : "");

  const center = new THREE.Vector3();
  const centerOf = (m) => {
    if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
    return center.copy(m.geometry.boundingSphere.center).applyMatrix4(m.matrixWorld);
  };
  const keyOf = (m, home) => {
    let where = `mover:${home?.id}`;
    if (!home) {
      const c = centerOf(m);
      where = `${Math.floor(c.x / SQUARE)},${Math.floor(c.z / SQUARE)}`;
    }
    return `${where}|${m.material.uuid}|${m.castShadow ? 1 : 0}${m.receiveShadow ? 1 : 0}|${signature(m.geometry)}`;
  };

  const canBatch = (o) =>
    o.isMesh &&
    !o.isInstancedMesh &&
    !o.isSkinnedMesh &&
    !evicted.has(o) &&
    !memberOf.has(o) &&
    o.name !== "batch" &&
    o.layers.mask === 1 && // on the default layer, as everything the City makes is
    o.renderOrder === 0 &&
    o.frustumCulled &&
    o.onBeforeRender === plainBeforeRender &&
    o.material &&
    !Array.isArray(o.material) &&
    !o.material.transparent &&
    !o.geometry.morphAttributes?.position &&
    o.geometry.attributes.position && // (geometry groups don't matter with one material: it's drawn in one call)
    o.matrixWorld.determinant() > 0 && // mirrored, its faces would turn inside out once merged
    shown(o);

  const join = (m, batch) => {
    const member = { batch, matrix: Float64Array.from(placeIn(m, batch.home).elements), material: m.material, cell: null };
    if (!batch.home) {
      const c = centerOf(m);
      member.cell = `${Math.floor(c.x / CELL)},${Math.floor(c.z / CELL)}`;
      if (!cells.has(member.cell)) cells.set(member.cell, new Set());
      cells.get(member.cell).add(m);
    }
    memberOf.set(m, member);
    batch.members.add(m);
    batch.dirty = true;
    listed = false;
  };
  const leave = (m, { keep = false } = {}) => {
    const member = memberOf.get(m);
    if (!member) return;
    memberOf.delete(m);
    member.batch.members.delete(m);
    member.batch.dirty = true;
    if (member.cell) {
      const cell = cells.get(member.cell);
      cell.delete(m);
      if (!cell.size) cells.delete(member.cell);
    }
    m.layers.set(0); // drawn on its own again
    if (!keep) evicted.add(m);
    listed = false;
  };

  const merge = (batch) => {
    batch.dirty = false;
    if (batch.mesh) {
      batch.mesh.removeFromParent();
      batch.mesh.geometry.dispose();
      batch.mesh = null;
    }
    // One alone gains nothing, and none is a batch that's gone (a car that left).
    if (batch.members.size < 2 || (batch.home && !shown(batch.home))) {
      for (const m of [...batch.members]) leave(m, { keep: true });
      batches.delete(batch.key);
      return;
    }
    const list = [];
    for (const m of batch.members) {
      const g = m.geometry.clone();
      g.applyMatrix4(placeIn(m, batch.home));
      g.clearGroups();
      list.push(g);
    }
    const geometry = mergeGeometries(list, false);
    for (const g of list) g.dispose();
    if (!geometry) {
      // Couldn't be merged after all: each is drawn on its own.
      for (const m of [...batch.members]) leave(m);
      batches.delete(batch.key);
      return;
    }
    const first = batch.members.values().next().value;
    const mesh = new THREE.Mesh(geometry, first.material);
    mesh.castShadow = first.castShadow;
    mesh.receiveShadow = first.receiveShadow;
    mesh.matrixAutoUpdate = false;
    mesh.raycast = noHit; // clicks and the cameras' rays find the meshes it stands for
    mesh.name = "batch";
    batch.mesh = mesh;
    (batch.home || still).add(mesh);
    mesh.updateMatrixWorld(true);
    for (const m of batch.members) m.layers.set(HIDDEN);
  };
  const mergeChanged = () => {
    for (const batch of [...batches.values()]) if (batch.dirty) merge(batch);
  };

  /** Takes in what's new and still under `roots` (the map's, or the moving things'), and merges every batch that changed. */
  const scan = (roots) => {
    frame++;
    city.scene.updateMatrixWorld();
    const found = new Map(); // key → [home, meshes]
    for (const [root, moves] of roots) {
      root.traverse((o) => {
        if (!canBatch(o)) return;
        const home = moves ? o.parent : null;
        const key = keyOf(o, home);
        if (!found.has(key)) found.set(key, [home, []]);
        found.get(key)[1].push(o);
      });
    }
    for (const [key, [home, meshes]] of found) {
      let batch = batches.get(key);
      if (!batch && meshes.length < 2) continue; // nothing to merge it with
      if (!batch) batches.set(key, (batch = { key, home, members: new Set(), mesh: null, dirty: true }));
      for (const m of meshes) join(m, batch);
    }
    mergeChanged();
  };
  const moving = () => movers.map((g) => [g, true]);
  const everything = () => [[city.world.objects, false], ...moving()];

  // Whether a member moved, hid, changed material or went; if so it leaves its batch.
  let changed = false;
  const test = (m) => {
    const member = memberOf.get(m);
    if (!member) return; // already gone
    let moved = m.material !== member.material || !shown(m);
    if (!moved) {
      const e = placeIn(m, member.batch.home).elements;
      const was = member.matrix;
      for (let i = 0; i < 16 && !moved; i++) moved = e[i] !== was[i];
    }
    if (moved) {
      leave(m);
      changed = true;
    }
  };

  /** After a frame: checks what can change at once, and a turn of the rest (see the top). */
  const check = () => {
    const t0 = performance.now();
    frame++;
    changed = false;
    if (!listed) {
      mapList = [];
      moverList = [];
      for (const [m, member] of memberOf) (member.batch.home ? moverList : mapList).push(m);
      listed = true;
    }
    for (const m of moverList) test(m);
    if (everyone) {
      everyone = false;
      for (const m of mapList) test(m);
    } else {
      const n = Math.ceil(mapList.length / SLICES);
      for (let i = 0; i < n && mapList.length; i++) test(mapList[(turn + i) % mapList.length]);
      turn = mapList.length ? (turn + n) % mapList.length : 0;
      // Near what you steer, where it can knock things over.
      for (const at of [city.driver?.car?.position, city.pilot?.craft?.position, city.harbor?.boat?.position]) {
        if (!at) continue;
        const r = Math.ceil(NEAR / CELL);
        const cx = Math.floor(at.x / CELL);
        const cz = Math.floor(at.z / CELL);
        for (let z = cz - r; z <= cz + r; z++) for (let x = cx - r; x <= cx + r; x++) for (const m of cells.get(`${x},${z}`) || []) test(m);
      }
    }
    if (changed) mergeChanged();
    if (performance.now() - looked > LOOK_AGAIN) {
      looked = performance.now();
      scan(moving());
    }
    checkMs += (performance.now() - t0 - checkMs) * 0.05;
  };

  const render = city.renderer.render.bind(city.renderer);
  city.renderer.render = (scene, camera) => {
    render(scene, camera);
    if (scene === city.scene) check();
  };
  const update = city.update.bind(city);
  city.update = (...args) => {
    const result = update(...args);
    scan(everything());
    return result;
  };
  // Taking something, or putting it all back, changes things anywhere on the map at once.
  for (const name of ["drive", "fly", "sail", "tidy"]) {
    const act = city[name]?.bind(city);
    if (act)
      city[name] = (...args) => {
        everyone = true;
        return act(...args);
      };
  }
  scan(everything());

  return {
    /** How many meshes are batched, into how many batches, and the ms the check after each frame takes. */
    stats: () => ({ meshes: memberOf.size, batches: [...batches.values()].filter((b) => b.mesh).length, checkMs: +checkMs.toFixed(2) }),
  };
}
