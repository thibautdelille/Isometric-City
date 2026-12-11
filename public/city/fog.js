// (Rodin) Morning fog over the countryside: a few thin layers lying in
// banks along the shores (the sea's, the lakes', the rivers') and in a few
// hollows of the low ground, not everywhere, drifting slowly, kept off the
// hills, out of the towns, and thinning out before the edge of the map, so
// it doesn't stop at it over the open sea beyond. sky.js says how thick it is (it gathers
// before dawn and burns off by mid-morning) and its color.
//
// Each layer is a flat sheet over the whole map, a vertex per corner of the
// terrain's tiles, at the low ground's height (on the water, a little
// lower), with `bank`, how much fog lies there; its shader thins it in
// patches with a drifting noise (turned and warped, so it doesn't repeat in
// rows), fades it out
// where the ground starts to rise (HILLS), so the hills stand clear of it,
// and over the towns with a mask made from the town's plan.
import * as THREE from 'three';
import { valueNoise, WATER_LEVEL } from './terrain.js';

const LAYERS = [
  { above: 0.035, alpha: 0.5 },
  { above: 0.1, alpha: 0.36 },
  { above: 0.18, alpha: 0.24 },
];
const NOISE = 128; // the noise texture's size, in pixels; it repeats
const HILLS = { from: 0.01, to: 0.12 }; // the ground's height where the fog thins, and where it's gone
// Where the banks lie: within SHORE tiles of the water's edge (thinning from
// `near` out to `far`, and broken up by noise every `period` tiles), and in
// the hollows, where a slower noise (every HOLLOWS.period tiles) is over
// `over`, thickening over `fade` more.
const SHORE = { near: 1.5, far: 6, period: 9 };
const HOLLOWS = { period: 26, over: 0.58, fade: 0.2 };
// And none past the map, where the open sea goes on (terrain.js): it thins
// out from `inner` tiles from the map's edge to nothing at `outer`, the
// line wavering by `waver` tiles, so it never stops at the edge.
const EDGE = { inner: 9, outer: 2, waver: 4, period: 11 };

/** A tiling noise: a few octaves of smoothed random values, 0 to 255. */
function noiseTexture() {
  const data = new Uint8Array(NOISE * NOISE * 4);
  const octaves = [
    { cells: 4, weight: 0.5 },
    { cells: 8, weight: 0.28 },
    { cells: 16, weight: 0.14 },
    { cells: 32, weight: 0.08 },
  ];
  const grids = octaves.map(({ cells }) => Array.from({ length: cells * cells }, () => Math.random()));
  const fade = (t) => t * t * (3 - 2 * t);
  for (let y = 0; y < NOISE; y++) {
    for (let x = 0; x < NOISE; x++) {
      let v = 0;
      octaves.forEach(({ cells, weight }, k) => {
        const g = grids[k];
        const fx = (x / NOISE) * cells, fy = (y / NOISE) * cells;
        const x0 = Math.floor(fx), y0 = Math.floor(fy);
        const tx = fade(fx - x0), ty = fade(fy - y0);
        const at = (a, b) => g[((b % cells) * cells) + (a % cells)];
        const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
        const bottom = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
        v += (top * (1 - ty) + bottom * ty) * weight;
      });
      const i = (y * NOISE + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = Math.round(v * 255);
      data[i + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(data, NOISE, NOISE);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  // Smaller copies for when it's seen from far off, so it doesn't sparkle.
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

const vertexShader = /* glsl */ `
  attribute float ground;
  attribute float bank;
  varying vec2 vWorld;
  varying float vGround;
  varying float vBank;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xz;
    vGround = ground;
    vBank = bank;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader = /* glsl */ `
  uniform sampler2D noise;
  uniform sampler2D mask;
  uniform float size;
  uniform float time;
  uniform float amount;
  uniform float alpha;
  uniform float seed;
  uniform vec3 color;
  varying vec2 vWorld;
  varying float vGround;
  varying float vBank;
  // p turned by angle t, so the noise's grid doesn't line up with the map's.
  vec2 turn(vec2 p, float t) { return mat2(cos(t), sin(t), -sin(t), cos(t)) * p; }
  void main() {
    vec2 p = vWorld;
    // Two scales of noise at odd angles, the larger one pushed about by a
    // third (warped), drifting different ways: wisps, not a repeating weave.
    vec2 warp = vec2(texture2D(noise, turn(p, 2.1 + seed) * 0.013 + time * 0.0007).r, texture2D(noise, turn(p, 0.9 - seed) * 0.017 - time * 0.0005).r) - 0.5;
    float a = texture2D(noise, turn(p, 0.52 + seed) * 0.023 + warp * 0.6 + vec2(time * 0.0035, time * 0.0012) + seed).r;
    float b = texture2D(noise, turn(p, -0.83 + seed) * 0.061 + vec2(-time * 0.006, time * 0.0025) + seed * 1.7).r;
    float n = a * 0.65 + b * 0.35;
    float patches = smoothstep(0.36, 0.72, n) * vBank;
    float country = texture2D(mask, p / size).r;
    float low = 1.0 - smoothstep(${HILLS.from.toFixed(3)}, ${HILLS.to.toFixed(3)}, vGround);
    gl_FragColor = vec4(color, patches * country * low * amount * alpha);
    #include <colorspace_fragment>
  }
`;

export class Fog {
  constructor({ town, scene }) {
    this.town = town;
    this.group = new THREE.Group();
    this.group.name = 'fog';
    this.group.visible = false;
    scene.add(this.group);
    this.time = 0;
    this.noise = noiseTexture();
    this.mask = null;
    this.geometry = null;
    this.color = new THREE.Color();
    this.materials = LAYERS.map(({ alpha }, i) =>
      new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: {
          noise: { value: this.noise },
          mask: { value: null },
          size: { value: 1 },
          time: { value: 0 },
          amount: { value: 0 },
          alpha: { value: alpha },
          seed: { value: i * 0.37 },
          color: { value: this.color },
        },
        transparent: true,
        depthWrite: false,
      }),
    );
  }

  /** After the town is rebuilt: the sheets over its ground, and the mask that keeps them out of the towns. */
  rebuild() {
    const ground = this.town.ground;
    for (const child of [...this.group.children]) this.group.remove(child);
    this.geometry?.dispose();
    this.mask?.dispose();
    this.geometry = this.mask = null;
    if (!ground) return;
    const { heights, n } = ground;

    // The sheet: a vertex per tile corner, flat on the low ground or the
    // water, under the hills (where it's faded out); `ground`, how high the
    // ground is there (the terrain's, its hills smoothed, if it's built).
    const heightAt = this.town.terrain?.userData.heightAt;
    const shore = this.#shoreDistance(n);
    const broken = valueNoise('fog:shore', SHORE.period), hollows = valueNoise('fog:hollows', HOLLOWS.period), waver = valueNoise('fog:edge', EDGE.period);
    const world = this.town.world;
    const wet = (x, z) => !!world.getTile(Math.max(0, Math.min(n - 1, x)), Math.max(0, Math.min(n - 1, z)))?.water;
    const positions = new Float32Array((n + 1) * (n + 1) * 3);
    const grounds = new Float32Array((n + 1) * (n + 1));
    const banks = new Float32Array((n + 1) * (n + 1));
    const smooth = (a, b, t) => {
      const u = Math.max(0, Math.min(1, (t - a) / (b - a)));
      return u * u * (3 - 2 * u);
    };
    for (let z = 0; z <= n; z++) {
      for (let x = 0; x <= n; x++) {
        const i = z * (n + 1) + x;
        const h = heightAt ? heightAt(x, z) : heights[i];
        positions.set([x, Math.max(Math.min(h, 0), WATER_LEVEL), z], i * 3);
        grounds[i] = h;
        const byWater = (1 - smooth(SHORE.near, SHORE.far, shore[i])) * smooth(0.3, 0.6, broken(x, z));
        // The hollows are in the low ground, not out at sea.
        const open = wet(x - 1, z - 1) && wet(x, z - 1) && wet(x - 1, z) && wet(x, z);
        const inHollow = open ? 0 : smooth(HOLLOWS.over, HOLLOWS.over + HOLLOWS.fade, hollows(x, z));
        const fromEdge = Math.min(x, z, n - x, n - z) + (waver(x, z) - 0.5) * EDGE.waver;
        banks[i] = Math.max(byWater, inHollow) * smooth(EDGE.outer, EDGE.inner, fromEdge);
      }
    }
    const index = [];
    for (let z = 0; z < n; z++) {
      for (let x = 0; x < n; x++) {
        const a = z * (n + 1) + x, b = a + 1, c = a + n + 1, d = c + 1;
        index.push(a, c, b, b, c, d);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('ground', new THREE.BufferAttribute(grounds, 1));
    geometry.setAttribute('bank', new THREE.BufferAttribute(banks, 1));
    geometry.setIndex(index);
    this.geometry = geometry;

    // The mask: 1 in the country, 0 in the towns and the tile round them, softened.
    const towns = this.town.townMask;
    let values = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) values[i] = towns?.[i] ? 0 : 1;
    for (let pass = 0; pass < 5; pass++) {
      const next = new Float32Array(n * n);
      for (let z = 0; z < n; z++) {
        for (let x = 0; x < n; x++) {
          let sum = 0, count = 0;
          for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
            const xx = x + dx, zz = z + dz;
            if (xx < 0 || zz < 0 || xx >= n || zz >= n) continue;
            sum += values[zz * n + xx];
            count++;
          }
          next[z * n + x] = Math.min(values[z * n + x], sum / count);
        }
      }
      values = next;
    }
    const data = new Uint8Array(n * n * 4);
    values.forEach((v, i) => {
      data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = Math.round(v * 255);
      data[i * 4 + 3] = 255;
    });
    this.mask = new THREE.DataTexture(data, n, n);
    this.mask.magFilter = this.mask.minFilter = THREE.LinearFilter;
    this.mask.needsUpdate = true;

    LAYERS.forEach(({ above }, i) => {
      const m = this.materials[i];
      m.uniforms.mask.value = this.mask;
      m.uniforms.size.value = n;
      const sheet = new THREE.Mesh(geometry, m);
      sheet.position.y = above;
      sheet.renderOrder = 3 + i; // over the ground's glows, low layer first
      sheet.frustumCulled = false;
      this.group.add(sheet);
    });
  }

  /**
   * How far each tile corner (an (n + 1)² grid) is from the water's edge, in
   * tiles (on either side of it, so out at sea it's far too), up to
   * SHORE.far: a search outward from the corners where land meets water.
   */
  #shoreDistance(n) {
    const world = this.town.world;
    const wet = (x, z) => !!world.getTile(Math.max(0, Math.min(n - 1, x)), Math.max(0, Math.min(n - 1, z)))?.water;
    const N = n + 1;
    const dist = new Float32Array(N * N).fill(SHORE.far);
    let edge = [];
    for (let z = 0; z <= n; z++) {
      for (let x = 0; x <= n; x++) {
        const round = [wet(x - 1, z - 1), wet(x, z - 1), wet(x - 1, z), wet(x, z)];
        if (round.some(Boolean) && !round.every(Boolean)) {
          dist[z * N + x] = 0;
          edge.push([x, z]);
        }
      }
    }
    for (let d = 1; d < SHORE.far && edge.length; d++) {
      const next = [];
      for (const [x, z] of edge) {
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx, nz = z + dz;
          if (nx < 0 || nz < 0 || nx > n || nz > n || dist[nz * N + nx] <= d) continue;
          dist[nz * N + nx] = d;
          next.push([nx, nz]);
        }
      }
      edge = next;
    }
    return dist;
  }

  /** Every frame: `amount` (0 to 1) and `color`, from sky.js. */
  update(dt, amount, color) {
    this.time += dt;
    this.group.visible = amount > 0.002 && !!this.geometry;
    if (!this.group.visible) return;
    this.color.copy(color);
    for (const m of this.materials) {
      m.uniforms.time.value = this.time;
      m.uniforms.amount.value = amount;
    }
  }
}
