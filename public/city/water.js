// (Rodin) The water: how it looks, and what a car does to it.
//
// waterMaterial() is the sea's, lakes' and rivers' surface (terrain.js): see-
// through over the shallows, where the bed shows, bluer and darker where
// it's deep (each corner's `depth`, an attribute); small waves that catch
// the sun (and the moon), moving its light about; foam along the shore.
// The sun's own glare is on the water where it reflects, toward the sun
// (seen from above the middle of the view, so it's on screen at any hour):
// a glitter of sparks on the waves there, thinning out away from it,
// rather than the same sparkle all over. It
// takes the sky's color (sky.js, through setWaterSky()), so it's blue by
// day, warm at sunrise and sunset and dark at night. One material for all
// the water, its waves moved by updateWater().
//
// Wake is what the car you drive leaves on it (drive.js): rings spreading
// out behind it as it goes, and a splash of drops when it lands in it.
import * as THREE from 'three';
import { cloudShadows } from './clouds.js';

const COLORS = { shallow: 0x58c3c0, deep: 0x1b5f96 };
const DEEP = 0.16; // tiles of water before it's as deep a color as it gets
// The waves: [direction x, direction z, wavelength (tiles), height, speed
// (tiles a second)], at odd angles and lengths so they don't line up in a
// grid. Height is on a scale where all of them together reach about 1.
const WAVES = [
  [1, 0.31, 0.53, 0.3, 0.2],
  [-0.37, 1, 0.37, 0.24, 0.16],
  [0.71, -0.62, 0.23, 0.18, 0.13],
  [-0.93, -0.17, 0.17, 0.13, 0.1],
  [0.18, 0.97, 0.13, 0.09, 0.08],
  [-0.6, 0.55, 0.71, 0.2, 0.12],
];
const SLOPE = 0.05; // how much the waves tilt the light (a wave of height 1 at its steepest)
const CRESTS = 0.16; // how bright the crests catch the light
// The sun's reflection. It's worked out as seen from EYE (times the view's
// half width) above the middle of the view: an iso camera sees all the water
// from the same angle, so it would sparkle the same everywhere.
const EYE = 0.5;
const GLINT = {
  spark: 500, // how sharp each spark is (an exponent)
  spread: 3, // how far the glitter spreads around the reflection (an exponent: lower, wider)
  bright: 2.2, // a spark, at most
  sheen: 24, // the soft glow right where it reflects (an exponent)
  glow: 0.3, // and how bright it is
};

const uniforms = {
  waterTime: { value: 0 },
  waterSky: { value: new THREE.Color(0xdfe9ff) },
  waterShallow: { value: new THREE.Color(COLORS.shallow) },
  waterDeep: { value: new THREE.Color(COLORS.deep) },
  waterLight: { value: new THREE.Color(0xffffff) },
  waterSun: { value: new THREE.Vector3(0, 1, 0) }, // toward the sun (or moon)
  waterEye: { value: new THREE.Vector3(0, 10, 0) },
  waterGlint: { value: new THREE.Color(0xffffff) }, // its light, color times strength
};
const sunFrom = new THREE.Vector3();
// The ground's own glare (terrain.js) is placed the same way, so it's lit
// from the same place in the view as the water's.
export const glareUniforms = { waterSun: uniforms.waterSun, waterEye: uniforms.waterEye, waterGlint: uniforms.waterGlint };

let material = null;

/** The water's surface material, shared by all the water. */
export function waterMaterial() {
  if (material) return material;
  material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0, transparent: true, depthWrite: false });
  material.userData.shared = true; // kept when a terrain is disposed
  const waves = WAVES.map(([dx, dz, length, height, speed]) => {
    const d = new THREE.Vector2(dx, dz).normalize();
    const k = (2 * Math.PI) / length;
    const phase = `dot(vec2(${d.x.toFixed(4)}, ${d.y.toFixed(4)}), p) * ${k.toFixed(4)} - waterTime * ${(k * speed).toFixed(4)}`;
    return `h += ${height.toFixed(4)} * sin(${phase}); g += ${(height * SLOPE * 6).toFixed(4)} * cos(${phase}) * vec2(${d.x.toFixed(4)}, ${d.y.toFixed(4)});`;
  }).join('\n      ');
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
      attribute float depth;
      varying float vDepth;
      varying vec3 vWater;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vDepth = depth;
      vWater = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
      uniform float waterTime;
      uniform vec3 waterSky;
      uniform vec3 waterShallow;
      uniform vec3 waterDeep;
      uniform vec3 waterLight;
      uniform vec3 waterSun;
      uniform vec3 waterEye;
      uniform vec3 waterGlint;
      varying float vDepth;
      varying vec3 vWater;
      // The waves at p: their height (xy: its slope, z: the height).
      vec3 waterWaves(vec2 p) {
        float h = 0.0;
        vec2 g = vec2(0.0);
      ${waves}
        return vec3(g, h);
      }`)
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
      vec3 waves = waterWaves(vWater.xz);
      float deep = smoothstep(0.0, ${DEEP.toFixed(3)}, vDepth);
      vec3 waterColor = mix(waterShallow, waterDeep, deep);
      waterColor = mix(waterColor, waterSky * waterColor * 1.6, 0.35);
      // The crests catch the light: lighter streaks drifting over it.
      waterColor += waterLight * smoothstep(0.5, 1.05, waves.z) * ${CRESTS.toFixed(2)} * (0.4 + 0.6 * deep);
      // Foam where it meets the shore, coming and going.
      float shore = 1.0 - smoothstep(0.0, 0.035, vDepth + waves.z * 0.008);
      float lap = 0.5 + 0.5 * sin(waterTime * 1.3 + (vWater.x * 0.7 + vWater.z) * 9.0 + waves.z * 2.0);
      float foam = shore * smoothstep(0.2, 0.8, lap);
      vec4 diffuseColor = vec4(mix(waterColor, vec3(0.97), foam * 0.85), mix(0.4, 0.9, deep) * (1.0 - shore * 0.3) + foam * 0.45);
      // The sun's reflection: sparks where a wave faces it just right, near
      // where the flat water would reflect it, and a soft glow there.
      vec3 toEye = normalize(waterEye - vWater);
      float mirror = max(dot(reflect(-toEye, vec3(0.0, 1.0, 0.0)), waterSun), 0.0);
      float spark = pow(max(dot(reflect(-toEye, normalize(vec3(-waves.x, 1.0, -waves.y))), waterSun), 0.0), ${GLINT.spark.toFixed(1)});
      vec3 glint = waterGlint * (1.0 - shore) * step(0.0, waterSun.y)
        * (spark * pow(mirror, ${GLINT.spread.toFixed(1)}) * ${GLINT.bright.toFixed(2)} + pow(mirror, ${GLINT.sheen.toFixed(1)}) * ${GLINT.glow.toFixed(2)});`)
      // Its own glare from the sun is the glint above, not the material's,
      // which would be the same all over the water.
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.directSpecular = vec3(0.0);`)
      .replace('#include <opaque_fragment>', `outgoingLight += glint;
      diffuseColor.a = min(1.0, diffuseColor.a + max(glint.r, max(glint.g, glint.b)));
      #include <opaque_fragment>`)
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
      {
        vec2 g = waterWaves(vWater.xz).xy;
        normal = normalize((viewMatrix * vec4(-g.x, 1.0, -g.y, 0.0)).xyz);
      }`);
    cloudShadows(shader);
  };
  return material;
}

/** Moves the waves on by `dt` seconds. Call every frame. */
export function updateWater(dt) {
  uniforms.waterTime.value += dt;
}

/**
 * The sky's color (sky.js's hemisphere light), which the water takes some
 * of, and the sun's (or moon's) light, color times strength, on its crests
 * and in its reflection. `iso` (the IsoCamera) places the reflection in the
 * view; or `eye`, where a perspective camera is (chase.js's).
 */
export function setWaterSky(sky, light, iso, eye = null) {
  uniforms.waterSky.value.copy(sky);
  uniforms.waterLight.value.copy(light.color).multiplyScalar(Math.min(1, light.intensity / 2));
  uniforms.waterGlint.value.copy(light.color).multiplyScalar(light.intensity / 2);
  sunFrom.copy(light.position).sub(light.target.position);
  if (sunFrom.lengthSq() > 0) uniforms.waterSun.value.copy(sunFrom.normalize());
  if (eye) uniforms.waterEye.value.copy(eye);
  else if (iso) {
    const cam = iso.camera;
    uniforms.waterEye.value.copy(iso.target).setY(iso.target.y + (EYE * cam.right) / cam.zoom);
  }
}

// --- What a car does to it -------------------------------------------------

const WATER_SURFACE = -0.08; // terrain.js's WATER_LEVEL (not imported: terrain.js imports this file)
const RINGS = 256; // the car's and every boat's (harbor.js)
const DROPS = 160;
const RING = { grow: 0.7, life: 1.4, bright: 0.45 }; // tiles a second, seconds, at most
const DROP_PULL = 4.5; // tiles a second, a second

/** A white ring on transparent, for the wake. */
function ringTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.8, 'rgba(255,255,255,0)');
  grad.addColorStop(0.9, 'rgba(255,255,255,0.7)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

export class Wake {
  /** Drawn in `parent` (the driving group). */
  constructor(parent) {
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.rings = new THREE.InstancedMesh(flat, new THREE.MeshBasicMaterial({ map: ringTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), RINGS);
    this.rings.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(RINGS * 3), 3);
    this.drops = new THREE.InstancedMesh(new THREE.BoxGeometry(0.012, 0.012, 0.012), new THREE.MeshStandardMaterial({ color: 0xe8f4ff, roughness: 0.3, transparent: true, opacity: 0.85 }), DROPS);
    for (const m of [this.rings, this.drops]) {
      m.count = 0;
      m.frustumCulled = false;
      m.renderOrder = 4;
      parent.add(m);
    }
    this.ringList = []; // { x, y, z, age, size, strength }
    this.dropList = []; // { p, v, age }
    this.brightness = 1;
    this.m = new THREE.Matrix4();
  }

  /** A ring at (x, y, z), in tiles, starting `size` across; `strength` 0 to 1. */
  ring(x, y, z, size = 0.15, strength = 1) {
    if (this.ringList.length >= RINGS) this.ringList.shift();
    this.ringList.push({ x, y, z, age: 0, size, strength });
  }

  /** A splash at (x, y, z): `power` (0 to 1) drops thrown up and out, and a ring or two. */
  splash(x, y, z, power = 1) {
    const count = Math.round(20 + 40 * power);
    for (let i = 0; i < count; i++) {
      if (this.dropList.length >= DROPS) this.dropList.shift();
      const a = Math.random() * Math.PI * 2, out = (0.2 + Math.random() * 0.6) * (0.5 + power);
      this.dropList.push({
        p: new THREE.Vector3(x + Math.cos(a) * 0.08, y, z + Math.sin(a) * 0.08),
        v: new THREE.Vector3(Math.cos(a) * out, (0.6 + Math.random() * 1.1) * (0.5 + power), Math.sin(a) * out),
        age: 0,
      });
    }
    this.ring(x, y, z, 0.25, 1);
    this.ring(x, y, z, 0.1, 0.7);
  }

  /** Moves the rings and drops on. `light` (0 to 1): how bright the day is, so the rings don't glow at night. */
  update(dt, light = 1) {
    const m = this.m;
    this.ringList = this.ringList.filter((r) => (r.age += dt) < RING.life);
    this.ringList.forEach((r, i) => {
      const size = r.size + r.age * RING.grow;
      m.makeScale(size, 1, size).setPosition(r.x, r.y + 0.003, r.z);
      this.rings.setMatrixAt(i, m);
      const fade = RING.bright * r.strength * (1 - r.age / RING.life) ** 2 * (0.3 + 0.7 * light);
      this.rings.instanceColor.setXYZ(i, fade, fade, fade);
    });
    this.rings.count = this.ringList.length;
    this.rings.instanceMatrix.needsUpdate = true;
    this.rings.instanceColor.needsUpdate = true;

    this.dropList = this.dropList.filter((d) => {
      d.age += dt;
      d.v.y -= DROP_PULL * dt;
      d.p.addScaledVector(d.v, dt);
      return d.v.y > 0 || d.p.y > WATER_SURFACE;
    });
    this.dropList.forEach((d, i) => this.drops.setMatrixAt(i, m.makeTranslation(d.p.x, d.p.y, d.p.z)));
    this.drops.count = this.dropList.length;
    this.drops.instanceMatrix.needsUpdate = true;
  }

  clear() {
    this.ringList = [];
    this.dropList = [];
    this.rings.count = this.drops.count = 0;
  }
}
