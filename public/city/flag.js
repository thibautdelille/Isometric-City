// (Rodin) A little flag on an angled pole, the kind hung beside a front door:
// for an approved PR, by its house's door or on its floor's balcony. The flag
// is the country you're in, drawn from its flag emoji (macOS draws every
// country's), and a green one with a check mark when the country isn't known.
// In the style of the isometric-city assets, but not copied from that project.
//
// Local coordinates: origin where the pole meets the wall, the pole going
// out (+Z) and up.
import * as THREE from 'three';
import { material } from './kit.js';

const POLE = { length: 0.11, angle: THREE.MathUtils.degToRad(35), thickness: 0.004 };
const FLAG_HEIGHT = 0.04; // its width follows the flag's proportions

// Where you are, from the Mac's time zone (which follows you, unlike the
// language it's set in): the main zones of each country. Others fall back to
// the region of your locale.
const ZONES = {
  US: ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Phoenix', 'America/Anchorage', 'America/Detroit', 'America/Boise', 'America/Indiana/', 'America/Kentucky/', 'America/North_Dakota/', 'America/Juneau', 'America/Adak', 'Pacific/Honolulu', 'America/Menominee', 'America/Sitka', 'America/Nome'],
  CA: ['America/Toronto', 'America/Vancouver', 'America/Montreal', 'America/Edmonton', 'America/Winnipeg', 'America/Halifax', 'America/St_Johns', 'America/Regina', 'America/Moncton', 'America/Whitehorse', 'America/Yellowknife', 'America/Iqaluit', 'America/Glace_Bay', 'America/Goose_Bay', 'America/Swift_Current', 'America/Dawson_Creek', 'America/Fort_Nelson'],
  MX: ['America/Mexico_City', 'America/Monterrey', 'America/Tijuana', 'America/Cancun', 'America/Merida', 'America/Chihuahua', 'America/Hermosillo', 'America/Mazatlan'],
  BR: ['America/Sao_Paulo', 'America/Manaus', 'America/Fortaleza', 'America/Recife', 'America/Bahia', 'America/Belem'],
  AR: ['America/Argentina/', 'America/Buenos_Aires'],
  CL: ['America/Santiago'],
  CO: ['America/Bogota'],
  PE: ['America/Lima'],
  GB: ['Europe/London'],
  IE: ['Europe/Dublin'],
  FR: ['Europe/Paris'],
  DE: ['Europe/Berlin'],
  ES: ['Europe/Madrid', 'Atlantic/Canary'],
  PT: ['Europe/Lisbon'],
  IT: ['Europe/Rome'],
  NL: ['Europe/Amsterdam'],
  BE: ['Europe/Brussels'],
  LU: ['Europe/Luxembourg'],
  CH: ['Europe/Zurich'],
  AT: ['Europe/Vienna'],
  DK: ['Europe/Copenhagen'],
  SE: ['Europe/Stockholm'],
  NO: ['Europe/Oslo'],
  FI: ['Europe/Helsinki'],
  PL: ['Europe/Warsaw'],
  CZ: ['Europe/Prague'],
  HU: ['Europe/Budapest'],
  RO: ['Europe/Bucharest'],
  GR: ['Europe/Athens'],
  UA: ['Europe/Kiev', 'Europe/Kyiv'],
  TR: ['Europe/Istanbul'],
  IL: ['Asia/Jerusalem', 'Asia/Tel_Aviv'],
  AE: ['Asia/Dubai'],
  IN: ['Asia/Kolkata', 'Asia/Calcutta'],
  SG: ['Asia/Singapore'],
  JP: ['Asia/Tokyo'],
  KR: ['Asia/Seoul'],
  CN: ['Asia/Shanghai'],
  HK: ['Asia/Hong_Kong'],
  TW: ['Asia/Taipei'],
  AU: ['Australia/'],
  NZ: ['Pacific/Auckland'],
  ZA: ['Africa/Johannesburg'],
  NG: ['Africa/Lagos'],
  KE: ['Africa/Nairobi'],
  EG: ['Africa/Cairo'],
};

let country;

/** The two-letter code of the country you're in, or null if it can't be told. */
export function localCountry() {
  if (country !== undefined) return country;
  country = null;
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    for (const [code, zones] of Object.entries(ZONES)) {
      if (zones.some((z) => (z.endsWith('/') ? zone.startsWith(z) : zone === z))) return (country = code);
    }
    const region = new Intl.Locale(navigator.language).maximize().region;
    if (/^[A-Z]{2}$/.test(region || '')) country = region;
  } catch {
    // No time zone or locale to go by: the plain flag.
  }
  return country;
}

const textures = new Map();

/** The country's flag emoji, cropped to the flag, or null if it can't be drawn. */
function emojiFlag(code) {
  const emoji = String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
  const size = 160;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.font = `120px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(emoji, size / 2, size / 2);
  // Crop to what was drawn, and make sure it's a flag (in color), not the
  // two letters a font without flags falls back to.
  const { data } = ctx.getImageData(0, 0, size, size);
  let minX = size, minY = size, maxX = -1, maxY = -1, colored = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      if (data[i + 3] < 40) continue;
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (Math.max(r, g, b) - Math.min(r, g, b) > 60) colored++;
    }
  }
  if (maxX < 0 || colored < 200) return null;
  const out = document.createElement('canvas');
  out.width = maxX - minX + 1;
  out.height = maxY - minY + 1;
  out.getContext('2d').drawImage(canvas, minX, minY, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

/** A green flag with a white check mark: approved, wherever you are. */
function plainFlag() {
  const canvas = document.createElement('canvas');
  canvas.width = 120;
  canvas.height = 80;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#2f8f5b';
  ctx.fillRect(0, 0, 120, 80);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(36, 42);
  ctx.lineTo(54, 58);
  ctx.lineTo(86, 24);
  ctx.stroke();
  return canvas;
}

/** The flag's texture and proportions (width / height), made once per country. */
function flagTexture(code) {
  const key = code || '-';
  if (!textures.has(key)) {
    const canvas = (code && emojiFlag(code)) || plainFlag();
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    textures.set(key, { texture, aspect: canvas.width / canvas.height });
  }
  return textures.get(key);
}

/** A flag on its pole, for the country you're in (or `code`). */
export function createFlag(code = localCountry()) {
  const group = new THREE.Group();
  group.name = 'flag';
  const pole = new THREE.Group();
  pole.rotation.x = -POLE.angle; // tilts the pole's +Z up
  group.add(pole);

  const { length, thickness } = POLE;
  const stick = new THREE.Mesh(new THREE.BoxGeometry(thickness, thickness, length), material(0xd9d6cf));
  stick.position.z = length / 2;
  stick.castShadow = true;
  pole.add(stick);
  const knob = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.008, 0.008), material(0xd9b44a));
  knob.position.z = length;
  pole.add(knob);

  // The flag hangs from the pole, its hoist toward the wall, readable from
  // either side (a flag seen from behind is mirrored).
  const { texture, aspect } = flagTexture(code);
  const width = Math.min(FLAG_HEIGHT * aspect, length - 0.012);
  const cloth = new THREE.Mesh(
    new THREE.PlaneGeometry(width, FLAG_HEIGHT),
    new THREE.MeshStandardMaterial({ map: texture, side: THREE.DoubleSide, roughness: 0.8, transparent: true, alphaTest: 0.1 }),
  );
  cloth.rotation.y = Math.PI / 2; // in the plane of the pole, across the wall
  cloth.position.set(0, -FLAG_HEIGHT / 2 - thickness / 2, length - 0.006 - width / 2);
  cloth.castShadow = true;
  pole.add(cloth);
  return group;
}
