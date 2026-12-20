// world.js — the Thousand Isles: seeded archipelago heightfield, villages, docks and landmarks.
// One job: describe the place. Rendering (render3d.js) and flight (aircraft.js) both read it.
export const WORLD = 6400;              // metres across, sea level y = 0, north is -z
export const SEA = 0;

export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Island cones: centre, radius, peak height, character. Hand-placed so every
// screenshot composition and every mission leg crosses recognisable ground.
export const ISLANDS = [
  { name: 'Teluk Camar',   x: -1500, z: 1500, r: 980, h: 120, kind: 'home' },
  { name: 'Pulau Karang',  x: -350,  z: 350,  r: 760, h: 210, kind: 'terraces' },
  { name: 'Gunung Layar',  x: 1150,  z: -650, r: 1050, h: 430, kind: 'volcano' },
  { name: 'Desa Ombak',    x: 1650,  z: 1150, r: 620, h: 95,  kind: 'village' },
  { name: 'Bukit Angin',   x: -1900, z: -700, r: 700, h: 260, kind: 'ridge' },
  { name: 'Karang Kecil',  x: 250,   z: -1750, r: 480, h: 80, kind: 'lighthouse' },
  { name: 'Pulau Bintang', x: 2050,  z: -1850, r: 560, h: 150, kind: 'village' },
  { name: 'Tanjung Sepi',  x: -2500, z: 300,  r: 520, h: 140, kind: 'ridge' },
  { name: 'Nusa Pelangi',  x: 600,   z: 2100, r: 640, h: 110, kind: 'terraces' },
  { name: 'Batu Layar',    x: -900,  z: -2150, r: 420, h: 190, kind: 'ridge' },
];

// Home airstrip on Teluk Camar: a grass strip running north-east, plus the
// seaplane dock in the bay. Both are landing targets the missions return to.
export const RUNWAY = { x: -1580, z: 1420, heading: 0.62, length: 560, width: 46 };
export const DOCKS = [
  { name: 'Teluk Camar dock', x: -1050, z: 1880 },
  { name: 'Desa Ombak dock',  x: 1380,  z: 1420 },
  { name: 'Pulau Bintang dock', x: 1780, z: -1580 },
  { name: 'Nusa Pelangi dock', x: 330,  z: 2380 },
];
export const LIGHTHOUSE = { x: 250, z: -1750 };
export const VILLAGES = [
  { name: 'Teluk Camar', x: -1320, z: 1280, houses: 34 },
  { name: 'Desa Ombak', x: 1650, z: 1080, houses: 30 },
  { name: 'Pulau Bintang', x: 2050, z: -1850, houses: 26 },
  { name: 'Karang village', x: -520, z: 520, houses: 22 },
  { name: 'Nusa Pelangi', x: 600, z: 2020, houses: 24 },
];

// Value-noise height detail, seeded once so terrain, collision and the
// minimap always agree about where the ground is.
const noiseGrid = new Float32Array(129 * 129);
{
  const rng = makeRng(20261220);
  for (let i = 0; i < noiseGrid.length; i++) noiseGrid[i] = rng();
}
function noiseAt(x, z) {
  const s = 128 / WORLD;
  const gx = Math.min(127.999, Math.max(0, (x + WORLD / 2) * s));
  const gz = Math.min(127.999, Math.max(0, (z + WORLD / 2) * s));
  const ix = gx | 0, iz = gz | 0, fx = gx - ix, fz = gz - iz;
  const a = noiseGrid[iz * 129 + ix], b = noiseGrid[iz * 129 + ix + 1];
  const c = noiseGrid[(iz + 1) * 129 + ix], d = noiseGrid[(iz + 1) * 129 + ix + 1];
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}

function islandHeight(isl, x, z) {
  const dx = x - isl.x, dz = z - isl.z;
  const d = Math.sqrt(dx * dx + dz * dz) / isl.r;
  if (d >= 1.25) return -14;
  // Cone with a soft shoulder: beaches at the rim, a real peak in the middle.
  const cone = Math.pow(Math.max(0, 1 - d), 1.55);
  const detail = (noiseAt(x * 1.7 + isl.x, z * 1.7) - 0.5) * 0.34
               + (noiseAt(x * 4.3, z * 4.3 + isl.z) - 0.5) * 0.12;
  let h = isl.h * cone * (1 + detail) - 10 * Math.max(0, d - 0.82) / 0.43;
  if (isl.kind === 'volcano') {
    // Crater bowl at the summit of Gunung Layar.
    const crater = Math.exp(-(d * d) / 0.012);
    h -= isl.h * 0.22 * crater;
  }
  if (isl.kind === 'terraces') {
    // Stepped rice terraces on the flanks: quantise the mid slopes.
    if (h > 14 && h < isl.h * 0.72) h = Math.round(h / 9) * 9 + (h % 9) * 0.18;
  }
  return h;
}

// Distance from a point to the runway centreline segment, for flattening.
export function runwayDistance(x, z) {
  const dx = Math.sin(RUNWAY.heading), dz = -Math.cos(RUNWAY.heading);
  const px = x - RUNWAY.x, pz = z - RUNWAY.z;
  const along = Math.max(-RUNWAY.length / 2, Math.min(RUNWAY.length / 2, px * dx + pz * dz));
  const cx = RUNWAY.x + dx * along, cz = RUNWAY.z + dz * along;
  return { dist: Math.hypot(x - cx, z - cz), along };
}
export const RUNWAY_ALT = 26;

export function heightAt(x, z) {
  let h = -16; // open-sea floor
  for (const isl of ISLANDS) {
    const ih = islandHeight(isl, x, z);
    if (ih > h) h = ih;
  }
  // Docks sit in dredged bays: depress the ground to open water around them.
  for (const dock of DOCKS) {
    const dd = Math.hypot(x - dock.x, z - dock.z);
    if (dd < 300) {
      const t = Math.min(1, Math.max(0, (dd - 130) / 170));
      const bay = -5 + (h + 5) * (t * t * (3 - 2 * t));
      if (bay < h) h = bay;
    }
  }
  // Approach corridor: cap the terrain along the strip axis so a sane
  // glidepath exists from both ends.
  {
    const dx = Math.sin(RUNWAY.heading), dz = -Math.cos(RUNWAY.heading);
    const px = x - RUNWAY.x, pz = z - RUNWAY.z;
    const along = px * dx + pz * dz;
    const side = Math.abs(px * dz - pz * dx);
    if (along > -1050 && along < 750 && side < 210) {
      const cap = RUNWAY_ALT + Math.max(0, Math.abs(along) - 300) * 0.045;
      const t = Math.min(1, Math.max(0, (side - 70) / 140));
      const capped = Math.min(h, cap);
      h = capped + (h - capped) * (t * t * (3 - 2 * t));
    }
  }
  const rd = runwayDistance(x, z).dist;
  if (rd < 190) {
    const t = Math.min(1, Math.max(0, (rd - RUNWAY.width) / 140));
    h = RUNWAY_ALT + (h - RUNWAY_ALT) * (t * t * (3 - 2 * t));
  }
  return h;
}

// Surface character for colouring: sand, grass, jungle, rock, terrace, ash.
export function surfaceAt(x, z, h, slope) {
  if (h < 2.2) return 'sand';
  if (slope > 0.85) return h > 300 ? 'ash' : 'rock';
  if (h > 330) return 'ash';
  if (h > 230) return 'rock';
  const n = noiseAt(x * 3.1, z * 3.1);
  for (const isl of ISLANDS) {
    if (isl.kind === 'terraces' && h > 16 && h < isl.h * 0.72
        && Math.hypot(x - isl.x, z - isl.z) < isl.r * 0.95) {
      return n > 0.45 ? 'terrace' : 'paddy';
    }
  }
  return n > 0.62 ? 'jungle' : 'grass';
}

// Storm front that drifts across the north-east in the later sorties.
export const STORM = { x: 1500, z: -1300, r: 1150 };
export function stormFactor(x, z) {
  const d = Math.hypot(x - STORM.x, z - STORM.z) / STORM.r;
  return Math.max(0, Math.min(1, 1.15 - d));
}
