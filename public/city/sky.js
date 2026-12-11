// (Rodin) The time of day in the City: the sun crossing the sky from dawn to
// dusk, then the moon. Sets the sun's light (Sun.js, which stays unchanged:
// its direction is set here), the hemisphere light and the background, and
// says how dark it is (`night`, for the lights in lights.js) and how foggy
// the morning is (`fog`, for fog.js).
//
// The clock (Settings → City, through configure()) runs one of three ways:
// - 'clock' (the default): your Mac's clock, so it's dark in the City when
//   it's dark here;
// - 'cycle': its own day, `minutes` long (DAY_MINUTES unless you set it),
//   starting at your Mac's time of day;
// - 'fixed': stopped at `hour`.
// `paused` holds it wherever it is, whatever the way (for the docs' screenshots).
//
// The sun rises in the east at 6, is highest at noon (where the City's sun
// always was before it moved: shadows fall the same way at noon) and sets
// in the west at 18. The moon takes the opposite path through the night.
// The colors follow the sun's height, warmer and pinker in the morning,
// more orange in the evening.
import * as THREE from 'three';

export const DAY_MINUTES = 12;
export const TIME_MODES = ['clock', 'cycle', 'fixed'];

/** Your Mac's time of day, in hours (0 to 24). */
const clockHour = () => {
  const now = new Date();
  return now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
};

const UP = new THREE.Vector3(0, 1, 0);
const NOON = new THREE.Vector3(-25, 50, 15).normalize(); // the sun at noon
const SOUTH = new THREE.Vector3(NOON.x, 0, NOON.z).normalize(); // toward the noon sun, level
const EAST = new THREE.Vector3(SOUTH.z, 0, -SOUTH.x);
const MOON_HIGH = 0.75; // the moon's highest, as a share of the sun's
// The light's lowest height (its direction's y): lower, the shadows would
// stretch across the whole map and shimmer.
const LOWEST = 0.27;

// Looks by the sun's height (its direction's y, -1 to 1): the light's color
// and strength, the hemisphere light's sky and ground colors and strength,
// and the background. Between two keys they're blended.
const KEYS = [
  { at: -1, light: 0x9db4ff, power: 0.5, sky: 0x36497e, ground: 0x0e1418, hemi: 0.5, bg: 0x070a12 },
  { at: -0.2, light: 0x9db4ff, power: 0.5, sky: 0x36497e, ground: 0x0e1418, hemi: 0.5, bg: 0x070a12 },
  { at: -0.06, light: 0x9db4ff, power: 0.08, sky: 0x6b67a0, ground: 0x1d1a26, hemi: 0.6, bg: 0x141222 },
  { at: -0.01, light: 0xff5a20, power: 0, sky: 0x8a74b0, ground: 0x2a2030, hemi: 0.7, bg: 0x22182a },
  // Golden hour: a warm low sun, and shade that's blue and purple.
  { at: 0.04, light: 0xff8c50, power: 2.8, sky: 0x8a7ab8, ground: 0x2a2030, hemi: 0.85, bg: 0x2e1d24 },
  { at: 0.16, light: 0xffb070, power: 3, sky: 0xb4b2d8, ground: 0x3a3a34, hemi: 0.95, bg: 0x241e28 },
  { at: 0.3, light: 0xffd8a8, power: 2.5, sky: 0xd8e0f6, ground: 0x3b4630, hemi: 1.05, bg: 0x1e1f2a },
  { at: 0.42, light: 0xfff2e2, power: 2, sky: 0xdfe9ff, ground: 0x3b4a2a, hemi: 1.2, bg: 0x1b1f2a },
  { at: 1, light: 0xffffff, power: 2, sky: 0xdfe9ff, ground: 0x3b4a2a, hemi: 1.2, bg: 0x1b1f2a },
];
const PINK = new THREE.Color(0xff8fa6); // the morning's tint, near the horizon
const FOG = { day: new THREE.Color(0xffffff), night: new THREE.Color(0x6a7494) };

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class Sky {
  /** `sun`: Sun.js's; `hemi`: the scene's HemisphereLight; `scene`, for its background. */
  constructor({ sun, hemi, scene }) {
    this.sun = sun;
    this.hemi = hemi;
    this.scene = scene;
    this.hour = clockHour(); // 0 to 24
    this.mode = 'clock';
    this.dayMinutes = DAY_MINUTES;
    this.fixedHour = 12;
    this.paused = false;
    this.night = 0; // 0 in daylight, 1 once it's dark: the lights are on
    this.fog = 0; // how thick the morning fog is, 0 to 1
    this.fogColor = new THREE.Color();
    this.sunDirection = new THREE.Vector3(); // toward the sun, below the horizon at night
    this.#tmp = { a: new THREE.Color(), b: new THREE.Color(), d: new THREE.Vector3() };
    if (!(scene.background instanceof THREE.Color)) scene.background = new THREE.Color();
  }

  #tmp;

  /** Sets the time of day, `hour` from 0 to 24 (12.5 is half past noon). */
  set(hour) {
    this.hour = ((hour % 24) + 24) % 24;
  }

  /**
   * How the clock runs: `mode` 'clock' (your Mac's), 'cycle' (a day
   * `minutes` long) or 'fixed' (at `hour`). Changing the day's length or going back to
   * 'cycle' carries on from the time it is in the City now.
   */
  configure({ mode = 'clock', minutes = DAY_MINUTES, hour = 12 } = {}) {
    this.mode = TIME_MODES.includes(mode) ? mode : 'clock';
    this.dayMinutes = Math.min(24 * 60, Math.max(1, Number(minutes) || DAY_MINUTES));
    this.fixedHour = Number.isFinite(Number(hour)) ? Number(hour) : 12;
    if (this.mode === 'fixed') this.set(this.fixedHour);
    if (this.mode === 'clock') this.set(clockHour());
  }

  /** Moves the clock on by `dt` seconds and lights the scene for it; call every frame with the IsoCamera. */
  update(dt, iso) {
    if (!this.paused) {
      if (this.mode === 'clock') this.set(clockHour());
      else if (this.mode === 'fixed') this.set(this.fixedHour);
      else this.set(this.hour + (dt * 24) / (this.dayMinutes * 60));
    }
    const angle = ((this.hour - 6) / 12) * Math.PI; // 0 at sunrise, π at sunset
    const sun = this.sunDirection.copy(EAST).multiplyScalar(Math.cos(angle)).addScaledVector(NOON, Math.sin(angle)).normalize();
    const height = sun.y;

    // The look for this height: the two keys around it, blended.
    let i = 1;
    while (i < KEYS.length - 1 && KEYS[i].at < height) i++;
    const lo = KEYS[i - 1], hi = KEYS[i];
    const t = Math.min(1, Math.max(0, (height - lo.at) / (hi.at - lo.at)));
    const mix = (key, out) => out.setHex(lo[key]).lerp(this.#tmp.b.setHex(hi[key]), t);
    // Low in the morning sky, a touch of pink.
    const pink = this.hour < 12 ? 0.35 * smooth(0.3, 0.04, height) * smooth(-0.08, 0.02, height) : 0;

    const light = this.sun.light;
    mix('light', light.color).lerp(PINK, pink * 0.6);
    light.intensity = lo.power + (hi.power - lo.power) * t;
    mix('sky', this.hemi.color).lerp(PINK, pink);
    mix('ground', this.hemi.groundColor);
    this.hemi.intensity = lo.hemi + (hi.hemi - lo.hemi) * t;
    mix('bg', this.scene.background);

    // The light comes from the sun by day and the moon by night; it's off at
    // the moment it changes over, so the shadows don't jump.
    const from = this.#tmp.d.copy(sun);
    if (height < -0.01) from.negate().setY(-height * MOON_HIGH).normalize();
    if (from.y < LOWEST) from.setY(0).normalize().multiplyScalar(Math.sqrt(1 - LOWEST * LOWEST)).setY(LOWEST);
    this.#aim(from);
    this.sun.update(iso);

    this.night = smooth(0.06, -0.2, height);
    // Fog gathers before dawn, is thickest just after sunrise and burns off by mid-morning.
    const h = this.hour;
    this.fog = smooth(3.5, 5.5, h) * (1 - smooth(7.5, 10, h));
    this.fogColor.copy(FOG.night).lerp(FOG.day, smooth(-0.1, 0.08, height)).lerp(light.color, 0.12 * smooth(-0.02, 0.06, height)).lerp(PINK, pink * 0.4);
  }

  /** Points Sun.js's light at `direction` (toward the sun), and its shadows' axes with it. */
  #aim(direction) {
    const s = this.sun;
    s.direction.copy(direction);
    s.axisX.crossVectors(UP, s.direction).normalize();
    s.axisY.crossVectors(s.direction, s.axisX).normalize();
  }
}
