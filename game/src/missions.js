// missions.js — the courier campaign: six sorties across the Thousand Isles,
// each a chain of gates, drops, photo passes and landings with its own goal.
// One job: what to do next, and what it is worth.
export const SORTIES = [
  {
    title: 'Sortie 1 · Morning Post',
    brief: 'Thread the three harbour gates, then set her down on the water by the home dock.',
    cargo: 'Mail sacks for Teluk Camar',
    steps: [
      { type: 'ring', x: -760, y: 120, z: 1620, r: 46, label: 'Harbour gate 1' },
      { type: 'ring', x: -420, y: 170, z: 1280, r: 46, label: 'Harbour gate 2' },
      { type: 'ring', x: -700, y: 150, z: 980, r: 46, label: 'Harbour gate 3' },
      { type: 'landWater', x: -1050, y: 0, z: 1880, r: 260, label: 'Land by the home dock' },
    ],
  },
  {
    title: 'Sortie 2 · Terrace Medicine',
    brief: 'Carry medicine to Karang village: press B over the drop zone, low and slow, then come home.',
    cargo: 'Medicine crate, keep it dry',
    steps: [
      { type: 'ring', x: -880, y: 220, z: 1150, r: 48, label: 'Climb gate' },
      { type: 'drop', x: -520, y: 165, z: 520, r: 130, label: 'Drop zone · Karang village (B)' },
      { type: 'ring', x: -950, y: 200, z: 1050, r: 48, label: 'Homeward gate' },
      { type: 'dock', x: -1050, y: 0, z: 1880, r: 170, label: 'Taxi to the home dock · refuel' },
    ],
  },
  {
    title: 'Sortie 3 · Lighthouse Keeper',
    brief: 'Oil for the keeper at Karang Kecil. Circle the light for a photo pass, then on to Desa Ombak.',
    cargo: 'Lamp oil and letters',
    steps: [
      { type: 'ring', x: -150, y: 260, z: -250, r: 50, label: 'North gate' },
      { type: 'photo', x: 250, y: 130, z: -1750, r: 300, label: 'Photo pass · the lighthouse, below 600 ft' },
      { type: 'ring', x: 900, y: 240, z: -350, r: 50, label: 'Volcano shoulder gate' },
      { type: 'dock', x: 1380, y: 0, z: 1420, r: 180, label: 'Land and taxi · Desa Ombak dock' },
    ],
  },
  {
    title: 'Sortie 4 · Volcano Survey',
    brief: 'The survey office wants the crater of Gunung Layar photographed from inside the rim.',
    cargo: 'Survey camera, glass plates',
    steps: [
      { type: 'ring', x: 1050, y: 330, z: 350, r: 52, label: 'Climb gate · mind the ridge' },
      { type: 'photo', x: 1150, y: 470, z: -650, r: 340, label: 'Photo pass · the crater rim' },
      { type: 'ring', x: 1650, y: 380, z: -1250, r: 52, label: 'Descent gate' },
      { type: 'dock', x: 1780, y: 0, z: -1580, r: 180, label: 'Land and taxi · Pulau Bintang dock' },
    ],
  },
  {
    title: 'Sortie 5 · Storm Run',
    brief: 'A front is sitting over the north-east and Bintang village needs its generator part tonight.',
    cargo: 'Generator part, heavy',
    steps: [
      { type: 'ring', x: 1500, y: 300, z: -1300, r: 54, label: 'Storm gate 1 · expect gusts' },
      { type: 'ring', x: 1950, y: 260, z: -900, r: 54, label: 'Storm gate 2' },
      { type: 'drop', x: 2050, y: 215, z: -1850, r: 140, label: 'Drop zone · Pulau Bintang (B)' },
      { type: 'dock', x: 330, y: 0, z: 2380, r: 190, label: 'Run south · Nusa Pelangi dock' },
    ],
  },
  {
    title: 'Sortie 6 · The Long Circuit',
    brief: 'Every island on the chart, one tank of fuel, and a grass-strip landing to finish the season.',
    cargo: 'The season trophy, wrapped in cloth',
    steps: [
      { type: 'ring', x: 600, y: 240, z: 1500, r: 50, label: 'Pelangi gate' },
      { type: 'ring', x: -350, y: 320, z: 350, r: 50, label: 'Terrace gate' },
      { type: 'ring', x: -1900, y: 380, z: -700, r: 50, label: 'Bukit Angin gate' },
      { type: 'ring', x: -1500, y: 260, z: 700, r: 50, label: 'Final approach gate' },
      { type: 'landStrip', x: -1580, y: 26, z: 1420, r: 300, label: 'Land on the Teluk Camar strip' },
    ],
  },
];

export function bearingTo(plane, step) {
  const dx = step.x - plane.x, dz = step.z - plane.z;
  return ((Math.atan2(dx, -dz) * 180 / Math.PI) + 360) % 360;
}
export function distanceTo(plane, step) {
  return Math.hypot(step.x - plane.x, step.z - plane.z);
}

// Checks the current step against the plane; returns 'done', 'dropped-miss' or null.
export function checkStep(plane, step, crate) {
  const d = distanceTo(plane, step);
  switch (step.type) {
    case 'ring': {
      const dy = Math.abs(plane.y - step.y);
      return d < step.r && dy < step.r * 1.15 ? 'done' : null;
    }
    case 'photo': {
      const lowEnough = step.y > 400 ? plane.y < step.y + 190 : plane.y < 185;
      return d < step.r && lowEnough && !plane.onWater && !plane.onGround ? 'done' : null;
    }
    case 'drop':
      if (crate && crate.landed) {
        return Math.hypot(crate.x - step.x, crate.z - step.z) < step.r ? 'done' : 'dropped-miss';
      }
      return null;
    case 'landWater':
      return plane.onWater && plane.speedKt < 14 && d < step.r ? 'done' : null;
    case 'dock':
      return plane.onWater && plane.speedKt < 9 && d < step.r ? 'done' : null;
    case 'landStrip':
      return plane.onGround && plane.speedKt < 16 && d < step.r ? 'done' : null;
    default:
      return null;
  }
}

export function gradeFor(score, hull, fuel) {
  const total = score + hull * 4 + fuel * 2;
  if (total >= 5200) return 'S — Postmaster of the Isles';
  if (total >= 4200) return 'A — Trusted courier';
  if (total >= 3200) return 'B — Steady hand';
  if (total >= 2000) return 'C — Still learning the winds';
  return 'D — The sea kept the mail';
}
