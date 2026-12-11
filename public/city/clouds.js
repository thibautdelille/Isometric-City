// (Rodin) Clouds drifting slowly over the country and out over the open sea
// to the edge of the view, high above the hills and the helicopter's
// ceiling (fly.js), each a cumulus.
//
// A cumulus grows as rising air boils up in turrets, each turret in
// smaller billows and those in smaller ones again, flat underneath where
// the air starts to condense. So each is built that way: one smooth
// surface round big turrets along its body, smaller billows on those and
// smaller again, blended into each other, with a cauliflower grain, cut
// flat below, and finer billows still in its shading. Its creases are shaded darker, its
// top white and its base grey. Six are built, one a frame as the City
// starts, and every cloud is one of them, sized, turned and mirrored, so
// they cost little to make or draw.
//
// Their shadows fall the way the sun's light comes at any hour, on whatever
// is under them: the hills, roofs, trees, cars and the water. Each lit
// surface works its own out, in its shader: it follows the sun's ray up to
// the clouds' height and dims the sun's light by how much cloud is there,
// most under a cloud's middle, fading out toward its lumpy edge. (A cloud in
// the sun's shadow map would be a building's dark, hard shadow.) That's
// added to every lit material through cloudShadows(), which the materials
// with their own onBeforeCompile (terrain.js, water.js) call themselves; the
// others, the copied files' included, get it as the default
// onBeforeCompile, so those files stay unchanged.
//
// From above, the clouds fade away as you zoom in on a town, so they never
// block your view of it; their shadows still pass over it. Behind the car
// you drive (chase.js) they stay, up in the sky.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const CLOUDS = {
  apart: 40, // tiles: one cloud, on average, to a square this wide
  height: [12.5, 15], // tiles above the sea, over the highest hill (4) plus the helicopter's ceiling (7)
  size: [8, 17], // tiles long, about
  shapes: 6, // how many different ones are built; the clouds share them
  detail: 16, // how finely: each has 20 × (detail + 1)² triangles
};
// The billows on a cumulus's turrets, in levels: `count` on each of the
// level before's, `ratio` as big, `out` of the way to its surface.
const BILLOWS = [{ count: 5, ratio: 0.55, out: 0.8 }, { count: 3, ratio: 0.5, out: 0.85 }];
const GRAIN = { scale: 15, depth: 0.005 }; // finer billows in its surface: noise, per cloud length
// And finer still, too small for its triangles: bumps in its shading,
// `scale` per cloud length, and how deep their creases look.
const FINE = { scale: 9, bump: 0.2, crease: 0.18 };
const BUILD_MS = 4; // how long a frame may spend building their shapes
const WIND = { speed: 0.22, angle: 0.6 }; // tiles a second; the direction it blows toward, from +X toward +Z
// Tiles beyond the world's edge the clouds go, out over the open sea, each
// way: past the edge of the view zoomed all the way out, wherever it's
// panned to. A cloud drifting off one side comes back round the other.
const SKY = 320;
// The most clouds casting shadows at once: those whose shadows fall on the
// world or this near it, fading out over that far (past it, only the open
// sea's under them). The shaders work through each, so not many.
const SHADOWS = { most: 48, near: 24 };
// How much of the sun's light a cloud keeps from the ground under its
// middle (0 to 1); `lumps`: how ragged its shadow's edge is.
const SHADE = { strength: 0.6, lumps: 0.3 };
// The view from above, in tiles across: the clouds are all there when it's
// at least `clear` wide, gone when it's `gone` wide or less.
const FADE = { clear: 60, gone: 28 };
// At night they go grey-blue and lose their glow, or they shine like lamps over the dark town.
const NIGHT = { color: new THREE.Color(0x8590a6), glow: 0.1 };
const WHITE = new THREE.Color(0xffffff);
const UNDERSIDE = new THREE.Color(0xbfc7d4); // a cloud's shade toward its base, before the light
const CREVICE = new THREE.Color(0x8995aa); // and deep in a crease between billows

// ---------------------------------------------------------------- the shadows

// Shared by every lit material: each cloud's middle and height (xyz) and
// how much light it keeps (w); its direction (xy, along its length) and half
// its length and width (zw). The sun's direction, toward it; how much the
// shadows show (0 at night, when street lamps and car lights are lit too).
const uniforms = {
  cloudAt: { value: Array.from({ length: SHADOWS.most }, () => new THREE.Vector4()) },
  cloudShape: { value: Array.from({ length: SHADOWS.most }, () => new THREE.Vector4(1, 0, 1, 1)) },
  cloudCount: { value: 0 },
  cloudSun: { value: new THREE.Vector3(0, 1, 0) },
  cloudDay: { value: 0 },
};

const CHUNK = /* glsl */ `
uniform vec4 cloudAt[${SHADOWS.most}];
uniform vec4 cloudShape[${SHADOWS.most}];
uniform int cloudCount;
uniform vec3 cloudSun;
uniform float cloudDay;
float cloudHash(vec2 p) { p = fract(p * vec2(127.1, 311.7)); p += dot(p, p + 19.19); return fract(p.x * p.y); }
float cloudNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p), u = f * f * (3.0 - 2.0 * f);
  return mix(mix(cloudHash(i), cloudHash(i + vec2(1.0, 0.0)), u.x), mix(cloudHash(i + vec2(0.0, 1.0)), cloudHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
// The share of the sun's light that reaches world point p past the clouds.
float cloudLight(vec3 p) {
  if (cloudDay <= 0.0 || cloudSun.y <= 0.05) return 1.0;
  float light = 1.0;
  for (int i = 0; i < ${SHADOWS.most}; i++) {
    if (i >= cloudCount) break;
    vec4 at = cloudAt[i];
    vec4 shape = cloudShape[i];
    vec2 q = p.xz + cloudSun.xz * ((at.y - p.y) / cloudSun.y) - at.xz;
    vec2 local = vec2(dot(q, shape.xy), dot(q, vec2(-shape.y, shape.x))) / shape.zw;
    float e = length(local);
    if (e > 1.6) continue;
    e += (cloudNoise(q * 0.45 + float(i) * 7.3) - 0.5) * ${SHADE.lumps.toFixed(3)};
    light *= 1.0 - at.w * (1.0 - smoothstep(0.6, 1.0, e));
  }
  return mix(1.0, light, cloudDay);
}
`;

/**
 * Adds the clouds' shadows to a lit material's shader (in its
 * onBeforeCompile): its direct light is dimmed where they are. Shaders
 * without lights are left as they are.
 */
export function cloudShadows(shader) {
  if (!shader.fragmentShader.includes('#include <lights_fragment_end>') || !shader.fragmentShader.includes('vViewPosition')) return;
  Object.assign(shader.uniforms, uniforms);
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${CHUNK}`).replace(
    '#include <lights_fragment_end>',
    `#include <lights_fragment_end>
{
  // Where this is in the world, from where it is in the view.
  vec3 cloudWorld = transpose(mat3(viewMatrix)) * (-vViewPosition - viewMatrix[3].xyz);
  float cloudLit = cloudLight(cloudWorld);
  reflectedLight.directDiffuse *= cloudLit;
  reflectedLight.directSpecular *= cloudLit;
}`,
  );
}
// Every other material's default: a material with its own onBeforeCompile
// replaces this, and calls cloudShadows() itself if it wants them.
THREE.Material.prototype.onBeforeCompile = cloudShadows;

// ---------------------------------------------------------------- the clouds

/** A seeded random number generator (mulberry32), so the clouds are the same each time. */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Value noise in 3D, 0 to 1. */
function hash3(x, y, z) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy), uz = fz * fz * (3 - 2 * fz);
  const lerp = (a, b, t) => a + (b - a) * t;
  const plane = (k) => lerp(lerp(hash3(ix, iy, k), hash3(ix + 1, iy, k), ux), lerp(hash3(ix, iy + 1, k), hash3(ix + 1, iy + 1, k), ux), uy);
  return lerp(plane(iz), plane(iz + 1), uz);
}
// Round bumps with creases between: cauliflower.
const billow = (x, y, z) => Math.abs(noise3(x, y, z) * 2 - 1);

/** Smooth minimum and maximum: blend two shapes' surfaces over `k`. */
function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
const smax = (a, b, k) => -smin(-a, -b, k);

/** A cumulus's puffs, one cloud length long, its base at 0: turrets along its body, billows on them. */
function cumulus(rand) {
  const puffs = [];
  const n = 3 + Math.floor(rand() * 2);
  for (let i = 0; i < n; i++) {
    const along = i / (n - 1) - 0.5;
    const middle = 1 - Math.abs(along) * 2; // 1 in the middle, 0 at its ends: tallest there
    const r = 0.14 + 0.09 * middle + rand() * 0.03;
    puffs.push({ x: along * 0.6 + (rand() - 0.5) * 0.06, y: r * (0.1 + 0.4 * middle), z: (rand() - 0.5) * 0.16, r });
  }
  let level = puffs.slice();
  for (const { count, ratio, out } of BILLOWS) {
    const next = [];
    for (const p of level) {
      for (let j = 0; j < count; j++) {
        // Out from it and up more than down: it boils upward from a flat base.
        const a = rand() * Math.PI * 2;
        const up = -0.15 + rand() * 0.85;
        const side = Math.sqrt(1 - up * up) * p.r * out;
        next.push({ x: p.x + Math.cos(a) * side, y: p.y + up * p.r * out, z: p.z + Math.sin(a) * side, r: p.r * ratio * (0.8 + rand() * 0.4) });
      }
    }
    puffs.push(...next);
    level = next;
  }
  // Blend each into the rest over a quarter of its size or so: soft, but with creases.
  for (const p of puffs) p.k = p.r * 0.28;
  return puffs;
}

/** How far a point is outside a cumulus's surface (negative inside), about. */
function field(puffs, x, y, z) {
  let d = Infinity;
  for (const p of puffs) {
    const dx = x - p.x, dy = y - p.y, dz = z - p.z;
    const e = Math.sqrt(dx * dx + dy * dy + dz * dz) - p.r;
    d = d === Infinity ? e : smin(d, e, p.k);
  }
  const g = GRAIN.scale;
  d -= GRAIN.depth * (billow(x * g, y * g, z * g) + 0.5 * billow(x * g * 2.1 + 5.2, y * g * 2.1, z * g * 2.1));
  return smax(d, -y, 0.04); // flat underneath, its edge rounded
}

/**
 * One cumulus's geometry, a cloud length long: a sphere shrunk onto its
 * surface, point by point, each shaded by its height and how deep in a
 * crease it is. It yields now and then, so it can be built a little each
 * frame; it returns the geometry.
 */
function* cloudGeometry(rand) {
  const puffs = cumulus(rand);
  const sphere = new THREE.IcosahedronGeometry(1, CLOUDS.detail);
  sphere.deleteAttribute('normal');
  sphere.deleteAttribute('uv');
  const geometry = mergeVertices(sphere);
  sphere.dispose();
  const pos = geometry.attributes.position;
  const normals = new Float32Array(pos.count * 3);
  const colors = new Float32Array(pos.count * 3);
  const center = new THREE.Vector3(0, 0.06, 0);
  const p = new THREE.Vector3(), dir = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color();
  const f = (v) => field(puffs, v.x, v.y, v.z);
  let top = 0;
  for (let i = 0; i < pos.count; i++) {
    // From a point on a shell round it all, in toward its middle till the surface.
    p.fromBufferAttribute(pos, i);
    p.set(p.x * 0.95, p.y > 0 ? p.y * 0.8 : p.y * 0.2, p.z * 0.6).add(center);
    dir.subVectors(center, p);
    const reach = dir.length();
    dir.divideScalar(reach);
    let t = 0;
    for (let step = 0; step < 64; step++) {
      const d = f(p);
      if (d < 5e-4 || t >= reach) break;
      t += d * 0.9;
      p.addScaledVector(dir, d * 0.9);
    }
    pos.setXYZ(i, p.x, p.y, p.z);
    top = Math.max(top, p.y);
    if (i % 64 === 63) yield;
  }
  const e = 0.002, q = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    const at = (dx, dy, dz) => f(q.set(p.x + dx, p.y + dy, p.z + dz));
    n.set(at(e, 0, 0) - at(-e, 0, 0), at(0, e, 0) - at(0, -e, 0), at(0, 0, e) - at(0, 0, -e)).normalize();
    normals.set([n.x, n.y, n.z], i * 3);
    // Deep in a crease: little room out from it before more cloud.
    let open = 0;
    for (const h of [0.03, 0.09]) open += THREE.MathUtils.clamp(f(q.copy(p).addScaledVector(n, h)) / h, 0, 1) / 2;
    c.copy(UNDERSIDE).lerp(WHITE, THREE.MathUtils.smoothstep(p.y / top, 0, 0.55));
    c.lerp(CREVICE, Math.min(1, (1 - open) * 1.1));
    colors.set([c.r, c.g, c.b], i * 3);
    if (i % 128 === 127) yield;
  }
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeBoundingBox();
  return geometry;
}

// The finest billows, in the shader: round domes on the cloud's
// own surface (where it is on the cloud, so they drift with it) bumps its
// shading and darkens the creases between. They fade out where they'd be
// smaller than a pixel, so a far cloud doesn't shimmer.
const FINE_CHUNK = /* glsl */ `
varying vec3 vCloud;
vec3 fineHash(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}
// Round domes packed together (cellular noise): 1 on a dome's top, 0 in
// the crease where it meets the next.
float fineDomes(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  float near = 1.0, next = 1.0;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
    vec3 cell = vec3(x, y, z);
    vec3 d = cell + fineHash(i + cell) * 0.8 + 0.1 - f;
    float dd = dot(d, d);
    if (dd < near) { next = near; near = dd; } else if (dd < next) next = dd;
  }
  return clamp((sqrt(next) - sqrt(near)) * 1.6, 0.0, 1.0) * (1.0 - 0.5 * near);
}
float fineBillows(vec3 p) {
  return 0.7 * fineDomes(p) + 0.3 * fineDomes(p * 2.2 + 3.7);
}
`;
function fineBillows(shader) {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vCloud;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCloud = position;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${FINE_CHUNK}`)
    .replace(
      '#include <color_fragment>',
      `#include <color_fragment>
vec3 fineAt = vCloud * ${FINE.scale.toFixed(1)};
float fineStep = length(fwidth(fineAt)); // how far across the noise a pixel is
float fineShown = 1.0 - smoothstep(0.25, 0.6, fineStep);
float fineH = fineBillows(fineAt);
diffuseColor.rgb *= 1.0 - ${FINE.crease.toFixed(2)} * fineShown * (1.0 - smoothstep(0.0, 0.35, fineH));`,
    )
    .replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
{
  // Its slope across the noise, the same at any zoom.
  vec2 dh = vec2(dFdx(fineH), dFdy(fineH)) / max(fineStep, 1e-3) * ${FINE.bump.toFixed(2)} * fineShown;
  vec3 sx = normalize(dFdx(-vViewPosition)), sy = normalize(dFdy(-vViewPosition));
  vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1) * faceDirection;
  normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2));
}`,
    );
}

export class Clouds {
  /** Over a world `size` tiles across, in `scene`. */
  constructor({ scene, size, seed = 7 }) {
    this.size = size;
    this.group = new THREE.Group();
    this.group.name = 'clouds';
    this.material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, vertexColors: true, transparent: true, emissive: 0xffffff, emissiveIntensity: NIGHT.glow });
    this.material.onBeforeCompile = fineBillows; // and no cloud shadows on the clouds themselves
    this.material.depthFunc = THREE.LessEqualDepth;
    // As they fade, each cloud's depth first, so only its nearest billows
    // show, not the ones behind them through them.
    this.depth = new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true });
    this.depth.onBeforeCompile = () => {};
    this.wind = new THREE.Vector3(Math.cos(WIND.angle), 0, Math.sin(WIND.angle)).multiplyScalar(WIND.speed);
    const rand = random(seed);
    // The shapes take a while to build, so a few milliseconds' worth a
    // frame (in update()); a cloud shows once its shape is there.
    this.seed = seed;
    this.shapes = [];
    const span = size + SKY * 2;
    const count = Math.round((span / CLOUDS.apart) ** 2);
    for (let i = 0; i < count; i++) {
      const across = CLOUDS.size[0] + rand() * (CLOUDS.size[1] - CLOUDS.size[0]);
      const mesh = new THREE.Mesh(undefined, this.material);
      mesh.visible = false;
      mesh.scale.set(across, across, rand() < 0.5 ? -across : across); // some mirrored
      mesh.renderOrder = 10; // after the town's see-through things (the water)
      const depth = new THREE.Mesh(undefined, this.depth);
      depth.renderOrder = 9;
      mesh.add(depth);
      mesh.position.set(-SKY + rand() * span, CLOUDS.height[0] + rand() * (CLOUDS.height[1] - CLOUDS.height[0]), -SKY + rand() * span);
      mesh.rotation.y = -(WIND.angle + (rand() - 0.5) * 0.5); // long along the wind
      this.group.add(mesh);
    }
    scene.add(this.group);
  }

  /**
   * Moves them on by `dt` seconds; fades them by the view, `iso` (the
   * IsoCamera) from above, or full in the view from behind (`chase`); and
   * casts their shadows from `sun` (its light), less as `night` (0 to 1) falls.
   */
  update(dt, { iso, chase = false, sun, night = 0 }) {
    if (this.shapes.length < CLOUDS.shapes) this.#build(BUILD_MS);
    if (sun) {
      uniforms.cloudSun.value.copy(sun.position).sub(sun.target.position).normalize();
      uniforms.cloudDay.value = 1 - night;
    }
    const lo = -SKY;
    const span = this.size + SKY * 2;
    const middle = this.size / 2;
    // Where a cloud's shadow falls on the ground: away from the sun, the farther the lower it is.
    const toSun = uniforms.cloudSun.value;
    const reach = toSun.y > 0.05 ? 1 / toSun.y : 0;
    const shading = []; // the clouds near enough the world to cast a shadow on it, with how near
    this.group.children.forEach((c) => {
      c.position.addScaledVector(this.wind, dt);
      c.position.x = lo + ((((c.position.x - lo) % span) + span) % span);
      c.position.z = lo + ((((c.position.z - lo) % span) + span) % span);
      const h = c.userData.half;
      if (!h) return; // not built yet: no shadow
      const sx = c.position.x - toSun.x * c.position.y * reach, sz = c.position.z - toSun.z * c.position.y * reach;
      const out = Math.max(Math.abs(sx - middle), Math.abs(sz - middle)) - middle - h.length;
      if (out < SHADOWS.near) shading.push({ c, out });
    });
    shading.sort((a, b) => a.out - b.out);
    shading.length = Math.min(shading.length, SHADOWS.most);
    shading.forEach(({ c, out }, i) => {
      const h = c.userData.half;
      const cos = Math.cos(c.rotation.y);
      const sin = Math.sin(c.rotation.y);
      // The mesh's local X axis, turned by rotation.y, points along (cos, -sin) in X and Z.
      const x = c.position.x + h.x * cos + h.z * sin;
      const z = c.position.z - h.x * sin + h.z * cos;
      uniforms.cloudAt.value[i].set(x, c.position.y, z, SHADE.strength * (1 - THREE.MathUtils.smoothstep(out, 0, SHADOWS.near)));
      uniforms.cloudShape.value[i].set(cos, -sin, h.length, h.width);
    });
    uniforms.cloudCount.value = shading.length;
    this.material.color.copy(WHITE).lerp(NIGHT.color, night);
    this.material.emissiveIntensity = NIGHT.glow * (1 - night);
    let shown = 1;
    if (!chase) {
      const cam = iso.camera;
      const across = (cam.right - cam.left) / cam.zoom;
      shown = THREE.MathUtils.smoothstep(across, FADE.gone, FADE.clear);
    }
    // Solid when they're all there; the depth pass only while they fade.
    const fading = shown < 0.999;
    this.material.opacity = shown;
    this.material.depthWrite = !fading;
    this.depth.visible = fading;
    this.group.visible = shown > 0.001;
  }

  /** Builds shapes for up to `ms` milliseconds, and shows the clouds that are one once it's done. */
  #build(ms) {
    const end = performance.now() + ms;
    while (this.shapes.length < CLOUDS.shapes && performance.now() < end) {
      const k = this.shapes.length;
      this.building ??= cloudGeometry(random(this.seed * 31 + k));
      const { done, value: shape } = this.building.next();
      if (!done) continue;
      this.building = null;
      this.shapes.push(shape);
      const box = shape.boundingBox;
      this.group.children.forEach((mesh, i) => {
        if (i % CLOUDS.shapes !== k) return;
        mesh.geometry = shape;
        mesh.children[0].geometry = shape;
        mesh.visible = true;
        // Its shadow: an ellipse as long and wide as it reaches.
        const sx = mesh.scale.x, sz = mesh.scale.z;
        mesh.userData.half = { length: ((box.max.x - box.min.x) / 2) * sx, width: ((box.max.z - box.min.z) / 2) * sx, x: ((box.max.x + box.min.x) / 2) * sx, z: ((box.max.z + box.min.z) / 2) * sz };
      });
    }
  }

  dispose() {
    this.group.removeFromParent();
    for (const g of this.shapes) g.dispose();
    this.material.dispose();
    this.depth.dispose();
  }
}
