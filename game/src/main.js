// main.js — Karang Courier game loop: screens, cameras, objectives, scoring,
// boats, cargo drops and the deterministic screenshot scenes (?shot=...).
// One job: tie the world, plane, missions, renderer and HUD together.
import { Renderer, modelMatrix, mat4Mul, mat4RotZ } from './render3d.js';
import { buildSeaplane, buildPropeller, buildRing, buildCrate, buildBoat,
         MeshBuilder, hex } from './models.js';
import { Aircraft, clamp } from './aircraft.js';
import { SORTIES, checkStep, gradeFor } from './missions.js';
import { Input } from './input.js';
import { FlightAudio } from './audio.js';
import { drawHud, drawTitle, drawBriefing, drawDebrief } from './hud.js';
import { DOCKS, heightAt } from './world.js';

const glCanvas = document.getElementById('gl');
const hudCanvas = document.getElementById('hud');
const hudCtx = hudCanvas.getContext('2d');
const renderer = new Renderer(glCanvas);
renderer.register('plane', buildSeaplane());
renderer.register('prop', buildPropeller());
renderer.register('ring', buildRing(26));
renderer.register('crate', buildCrate());
renderer.register('boatA', buildBoat(hex('#c2503a')));
renderer.register('boatB', buildBoat(hex('#0e7c86')));
{
  // Objective beacon: a translucent light column over drop / landing zones.
  const b = new MeshBuilder();
  b.cylinder(0, 0, 0, 4, 190, hex('#ffb347'), 12, 2);
  renderer.register('beacon', b.build());
  const smoke = new MeshBuilder();
  for (let i = 0; i < 7; i++) {
    smoke.box((i % 3 - 1) * 16, i * 34, (i % 2) * 12 - 6, 52 + i * 17, 30, 52 + i * 13,
              hex('#eef4f6'), i * 0.4);
  }
  renderer.register('smoke', smoke.build());
}

const input = new Input(glCanvas);
const audio = new FlightAudio();
const plane = new Aircraft();

// Where each sortie begins if picked from the title screen (campaign play
// simply continues from wherever the previous sortie left the Camar).
const STARTS = [
  { x: -1050, z: 1880, heading: 0.85 }, { x: -1050, z: 1880, heading: 0.85 },
  { x: -1050, z: 1880, heading: 0.85 }, { x: 1380, z: 1420, heading: -0.7 },
  { x: 1780, z: -1580, heading: 0.4 }, { x: 330, z: 2380, heading: -0.5 },
];

const game = {
  screen: 'title',           // title | briefing | flying | complete | crashed
  sortieIndex: 0, stepIndex: 0, score: 0, totalScore: 0,
  sortieTime: 0, camera: 'chase', chartOpen: false, paused: false,
  message: '', messageUntil: 0, crate: null, cratesLeft: 2,
  time: 0, alarmAt: 0, shotMode: null,
};

function say(message, seconds = 3.2) {
  game.message = message;
  game.messageUntil = game.time + seconds;
}
function currentStep() {
  const sortie = SORTIES[game.sortieIndex];
  return game.stepIndex < sortie.steps.length ? sortie.steps[game.stepIndex] : null;
}
function startSortie(index, teleport) {
  game.sortieIndex = index;
  game.stepIndex = 0;
  game.sortieTime = 0;
  game.score = 0;
  game.crate = null;
  game.cratesLeft = 2;
  game.paused = false;
  if (teleport) {
    const s = STARTS[index];
    plane.reset(s.x, s.z, s.heading);
  } else {
    plane.throttle = 0; plane.speed = Math.min(plane.speed, 2);
    plane.crashed = false;
  }
  game.screen = 'briefing';
}
function finishSortie() {
  const timeBonus = Math.max(0, 900 - Math.floor(game.sortieTime) * 2);
  const careBonus = Math.round(plane.hull * 3 + plane.fuel * 2);
  game.score += timeBonus + careBonus;
  game.totalScore += game.score;
  game.lastBonus = { timeBonus, careBonus };
  game.screen = 'complete';
  audio.fanfare();
}
function advanceStep(how) {
  const step = currentStep();
  let points = 400;
  if (step && step.type === 'ring') {
    const off = Math.hypot(plane.x - step.x, plane.y - step.y, plane.z - step.z);
    points += Math.max(0, Math.round(220 - off * 4));
    say(off < 16 ? `Dead centre! +${points}` : `Gate cleared +${points}`);
    audio.chime();
  } else if (step && step.type === 'drop') {
    const off = Math.hypot(game.crate.x - step.x, game.crate.z - step.z);
    points += Math.max(0, Math.round(300 - off * 2));
    say(`Cargo delivered, ${Math.round(off)} m from the mark +${points}`);
    audio.chime();
  } else if (step && step.type === 'photo') {
    say(`Photo plate exposed +${points}`); audio.chime();
  } else if (step && (step.type === 'dock' || step.type === 'landWater' || step.type === 'landStrip')) {
    say(step.type === 'dock' ? 'Tied up. Fuel and repairs aboard.' : `Down safe +${points}`);
    audio.splash();
    if (step.type === 'dock') plane.refuelAndRepair();
  }
  game.score += points;
  game.stepIndex++;
  game.crate = null;
  if (game.stepIndex >= SORTIES[game.sortieIndex].steps.length) finishSortie();
}

function dropCrate() {
  const step = currentStep();
  if (!step || step.type !== 'drop' || game.crate || game.cratesLeft <= 0) return;
  if (plane.onWater || plane.onGround) { say('You need to be airborne to drop cargo.'); return; }
  game.cratesLeft--;
  game.crate = {
    x: plane.x, y: plane.y - 3, z: plane.z,
    vx: Math.sin(plane.heading) * plane.speed * 0.82,
    vz: -Math.cos(plane.heading) * plane.speed * 0.82,
    vy: -1, landed: false, sway: 0,
  };
  say('Cargo away!');
}

const boats = [
  { mesh: 'boatA', cx: -500, cz: 1900, r: 620, speed: 0.011, phase: 0.4 },
  { mesh: 'boatB', cx: 900, cz: -900, r: 780, speed: -0.008, phase: 2.2 },
  { mesh: 'boatA', cx: 300, cz: 900, r: 540, speed: 0.013, phase: 4.1 },
  { mesh: 'boatB', cx: -1900, cz: -1400, r: 480, speed: 0.01, phase: 1.2 },
];

function cameraFor() {
  const p = plane;
  if (game.camera === 'cockpit') {
    return {
      x: p.x + Math.sin(p.heading) * 0.4, y: p.y + 2.35,
      z: p.z - Math.cos(p.heading) * 0.4,
      yaw: p.heading, pitch: p.pitch * 0.92, roll: p.bank, fov: 1.12,
    };
  }
  if (game.camera === 'tower') {
    const tx = -1320, ty = 120, tz = 1280;
    const dx = p.x - tx, dy = p.y - ty, dz = p.z - tz;
    return {
      x: tx, y: ty, z: tz,
      yaw: Math.atan2(dx, -dz),
      pitch: Math.atan2(dy, Math.hypot(dx, dz)),
      roll: 0, fov: 0.72,
    };
  }
  // Chase: behind and above, easing with the bank so the horizon stays honest.
  const back = 37, up = 11;
  return {
    x: p.x - Math.sin(p.heading) * back,
    y: Math.max(p.y + up, heightAt(p.x, p.z) + 6),
    z: p.z + Math.cos(p.heading) * back,
    yaw: p.heading, pitch: -0.1 + p.pitch * 0.55, roll: p.bank * 0.38, fov: 1.05,
  };
}

function drawWorld() {
  const cam = cameraFor();
  renderer.fogCol = game.shotMode === 'storm' || plane.turbulence > 0.45
    ? hex('#c3dde8') : hex('#bfe6f4');
  renderer.begin(cam);
  const identity = modelMatrix(0, 0, 0, 0, 0, 0);
  renderer.draw('sky', modelMatrix(cam.x, 0, cam.z, 0, 0, 0),
                { fog: 0, noDepthWrite: true, unlit: true, tint: [1.06, 1.06, 1.06] });
  renderer.draw('sea', identity);
  renderer.draw('terrain', identity);
  renderer.draw('props', identity);
  // Volcano smoke column over Gunung Layar's crater.
  const smokeLift = (game.time * 7) % 34;
  renderer.draw('smoke', modelMatrix(1150, 372 + smokeLift, -650, game.time * 0.02, 0, 0),
                { alpha: 0.34 });
  // Drifting cloud deck.
  const drift = (game.time * 6) % 7600;
  renderer.draw('clouds', modelMatrix(drift - 3800, 0, 0, 0, 0, 0), { alpha: 0.96, unlit: true, tint: [1.02, 1.02, 1.02] });
  renderer.draw('clouds', modelMatrix(drift + 3800, 0, 0, 0, 0, 0), { alpha: 0.96, unlit: true, tint: [1.02, 1.02, 1.02] });
  for (const boat of boats) {
    const a = boat.phase + game.time * boat.speed;
    const bx = boat.cx + Math.cos(a) * boat.r, bz = boat.cz + Math.sin(a) * boat.r;
    const heading = Math.atan2(-Math.sin(a) * Math.sign(boat.speed),
                               -Math.cos(a) * Math.sign(boat.speed));
    renderer.draw(boat.mesh, modelMatrix(bx, 0.4 + Math.sin(game.time * 0.9 + a * 3) * 0.35,
                                         bz, heading, 0, Math.sin(game.time * 0.7 + a) * 0.03, 2.6));
  }
  // Objective ring or beacon, pulsing so the eye finds it at a glance.
  const step = currentStep();
  if (step && game.screen !== 'title') {
    const pulse = 1 + Math.sin(game.time * 3.2) * 0.045;
    if (step.type === 'ring') {
      renderer.draw('ring', modelMatrix(step.x, step.y, step.z, plane.heading, 0, 0, pulse));
    } else {
      renderer.draw('beacon', modelMatrix(step.x, Math.max(0, heightAt(step.x, step.z)),
                                          step.z, 0, 0, 0, pulse), { alpha: 0.17 });
      renderer.draw('ring', modelMatrix(step.x, Math.max(step.y, 26), step.z,
                                        plane.heading, Math.PI / 2, 0, pulse * 1.7),
                    { alpha: 0.9 });
    }
  }
  if (game.crate) {
    const c = game.crate;
    renderer.draw('crate', modelMatrix(c.x, c.y, c.z, c.sway, 0, Math.sin(game.time * 1.6) * 0.14, 3.4));
  }
  // The Camar herself (hidden in cockpit view except the spinning prop arc).
  const p = plane;
  if (game.camera !== 'cockpit') {
    renderer.draw('plane', modelMatrix(p.x, p.y, p.z, p.heading, p.pitch, -p.bank, 1.3));
  }
  const noseX = p.x + Math.sin(p.heading) * 4.7, noseZ = p.z - Math.cos(p.heading) * 4.7;
  const propModel = mat4Mul(
    modelMatrix(noseX, p.y, noseZ, p.heading, p.pitch, -p.bank, 1.3),
    mat4RotZ(p.propAngle));
  renderer.draw('prop', propModel, { alpha: game.camera === 'cockpit' ? 0.13 : (p.throttle > 0.04 || game.shotMode ? 0.92 : 1) });
  return cam;
}

function warnings() {
  if (plane.crashed) return '';
  if (plane.stalled) return 'STALL — NOSE DOWN, ADD POWER';
  if (plane.fuel <= 0 && !plane.onWater && !plane.onGround) return 'FUEL EMPTY — GLIDE TO WATER';
  if (plane.fuel < 18) return 'LOW FUEL — FIND A DOCK';
  if (!plane.onWater && !plane.onGround && plane.agl() < 42 && plane.vs < -4) return 'PULL UP';
  if (plane.turbulence > 0.5) return 'STORM GUSTS — HOLD HER STEADY';
  if (plane.hull < 35) return 'HULL BADLY BENT — LAND GENTLY';
  return '';
}

function update(dt) {
  game.time += dt;
  if (game.screen === 'title') {
    if (input.tapped('arrowdown')) game.sortieIndex = Math.min(SORTIES.length - 1, game.sortieIndex + 1);
    if (input.tapped('arrowup')) game.sortieIndex = Math.max(0, game.sortieIndex - 1);
    // Idle orbit over the home bay behind the title panel.
    const a = game.time * 0.045;
    plane.x = -900 + Math.cos(a) * 60; plane.z = 1500 + Math.sin(a) * 60;
    plane.y = 150; plane.heading = 0.72; plane.bank = 0.16; plane.pitch = 0.02;
    plane.speed = 42; plane.throttle = 0.62; plane.propAngle += dt * 30;
    if (input.tapped('enter')) { audio.start(); startSortie(game.sortieIndex, true); }
    return;
  }
  if (game.screen === 'briefing') {
    if (input.tapped('enter')) { audio.start(); game.screen = 'flying'; say('Engine running. The isles are yours.', 3); }
    return;
  }
  if (game.screen === 'complete') {
    if (input.tapped('enter')) {
      const next = game.sortieIndex + 1;
      if (next < SORTIES.length) startSortie(next, false);
      else { game.screen = 'title'; game.sortieIndex = 0; }
    }
    return;
  }
  if (game.screen === 'crashed') {
    if (input.tapped('enter') || input.tapped('r')) startSortie(game.sortieIndex, true);
    return;
  }
  // Flying.
  if (input.tapped('p')) game.paused = !game.paused;
  if (game.paused) return;
  if (input.tapped('c')) {
    game.camera = game.camera === 'chase' ? 'cockpit' : game.camera === 'cockpit' ? 'tower' : 'chase';
    say(`Camera: ${game.camera}`, 1.6);
  }
  if (input.tapped('m')) game.chartOpen = !game.chartOpen;
  if (input.tapped('f')) {
    plane.flaps = (plane.flaps + 1) % 3;
    say(['Flaps up', 'Flaps take-off', 'Flaps landing'][plane.flaps], 1.6);
  }
  if (input.tapped('b')) dropCrate();
  if (input.tapped('r')) { startSortie(game.sortieIndex, true); return; }
  if (input.tapped('n')) { audio.muted = !audio.muted; say(audio.muted ? 'Sound off' : 'Sound on', 1.4); }

  const controls = input.controls();
  const wasOnWater = plane.onWater;
  plane.step(dt, controls, game.time);
  game.sortieTime += dt;
  if (!wasOnWater && plane.onWater && plane.splash > 0) audio.splash();
  if (plane.crashed) {
    game.screen = 'crashed';
    audio.thud();
    return;
  }
  // Crate under its parachute.
  if (game.crate && !game.crate.landed) {
    const c = game.crate;
    c.vy = Math.max(c.vy - dt * 7, -6.5);
    c.vx *= (1 - dt * 0.5); c.vz *= (1 - dt * 0.5);
    c.x += (c.vx + plane.windX * 0.4) * dt;
    c.z += (c.vz + plane.windZ * 0.4) * dt;
    c.y += c.vy * dt;
    c.sway += dt * 0.6;
    const ground = Math.max(0, heightAt(c.x, c.z));
    if (c.y <= ground + 1.4) { c.y = ground + 1.4; c.landed = true; }
  }
  // Refuel whenever tied up slow beside any dock.
  if (plane.onWater && plane.speedKt < 6) {
    for (const dock of DOCKS) {
      if (Math.hypot(plane.x - dock.x, plane.z - dock.z) < 150 && plane.fuel < 99) {
        plane.refuelAndRepair();
        say('Fuel and repairs aboard at the dock.');
      }
    }
  }
  const step = currentStep();
  if (step) {
    const result = checkStep(plane, step, game.crate);
    if (result === 'done') advanceStep(result);
    else if (result === 'dropped-miss') {
      game.crate = null;
      say(game.cratesLeft > 0
        ? 'That crate missed the mark — one spare aboard. Line up again.'
        : 'Both crates gone. Press R to restart the sortie.', 4.5);
      audio.thud();
    }
  }
  if (plane.stalled && game.time > game.alarmAt) {
    audio.alarm(); game.alarmAt = game.time + 0.55;
  }
  audio.update(plane.throttle, plane.speedKt, plane.stalled);
}

// Deterministic screenshot scenes: real renders of the game's own code with
// the plane posed mid-sortie, used for the entry screenshots.
function setupShot(name) {
  game.shotMode = name;
  game.screen = 'flying';
  game.time = 40;
  const pose = (x, y, z, heading, pitch, bank, speedKt, throttle) => {
    plane.reset(x, z, heading);
    plane.y = y; plane.pitch = pitch; plane.bank = bank;
    plane.speed = speedKt / 1.94384; plane.throttle = throttle;
    plane.onWater = false; plane.onGround = false;
    plane.fuel = 78; plane.hull = 96; plane.flaps = 0;
    plane.vs = Math.sin(pitch) * plane.speed;
    plane.propAngle = 0.7;
  };
  if (name === 'cover') {
    game.sortieIndex = 0; game.stepIndex = 0; game.score = 0; game.sortieTime = 42;
    pose(-935, 152, 1755, 0.92, 0.03, 0.14, 96, 0.72);
    game.camera = 'chase';
    say('Harbour gate ahead — thread it clean', 99);
  } else if (name === 'cockpit') {
    game.sortieIndex = 5; game.stepIndex = 4; game.score = 1840; game.sortieTime = 402;
    pose(-1777, 52, 1696, 0.62, -0.04, 0.02, 74, 0.42);
    plane.flaps = 2;
    game.camera = 'cockpit';
    say('Final approach · flaps landing', 99);
  } else if (name === 'cargo') {
    game.sortieIndex = 1; game.stepIndex = 1; game.score = 540; game.sortieTime = 188;
    pose(-640, 165, 700, 0.55, -0.02, -0.14, 68, 0.5);
    game.crate = { x: -572, y: 110, z: 638, vx: 0, vz: 0, vy: -6, landed: false, sway: 0.4 };
    game.camera = 'chase';
    say('Cargo away!', 99);
  } else if (name === 'storm') {
    game.sortieIndex = 4; game.stepIndex = 0; game.score = 0; game.sortieTime = 74;
    pose(1215, 325, -1185, 1.17, 0.02, -0.18, 104, 0.84);
    plane.turbulence = 0.8; plane.windX = 12; plane.windZ = 6; plane.fuel = 54;
    game.camera = 'chase';
    say('Storm gate ahead · expect gusts', 99);
  } else if (name === 'title') {
    game.screen = 'title';
  }
}

function resize() {
  const dpr = Math.min(1.5, window.devicePixelRatio || 1);
  const w = Math.floor(window.innerWidth * dpr), h = Math.floor(window.innerHeight * dpr);
  renderer.resize(w, h);
  hudCanvas.width = w; hudCanvas.height = h;
}
window.addEventListener('resize', resize);
resize();

const shotParam = new URLSearchParams(window.location.search).get('shot');
if (shotParam) setupShot(shotParam);
window.addEventListener('pointerdown', () => audio.start(), { once: true });
window.addEventListener('keydown', () => audio.start(), { once: true });

let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!game.shotMode) update(dt);
  else game.time += dt * 0.25; // gentle prop and cloud motion in shot scenes
  const cam = drawWorld();
  const w = hudCanvas.width, h = hudCanvas.height;
  if (game.screen === 'title') {
    drawTitle(hudCtx, w, h, SORTIES, game.sortieIndex);
  } else if (game.screen === 'briefing') {
    drawHud(hudCtx, w, h, hudState(cam));
    drawBriefing(hudCtx, w, h, SORTIES[game.sortieIndex], game.sortieIndex);
  } else if (game.screen === 'complete') {
    drawHud(hudCtx, w, h, hudState(cam));
    const lastSortie = game.sortieIndex >= SORTIES.length - 1;
    drawDebrief(hudCtx, w, h, [
      ['Sortie score', String(game.score)],
      ['Time bonus', `+${game.lastBonus.timeBonus}`],
      ['Care of aircraft bonus', `+${game.lastBonus.careBonus}`],
      ['Hull / fuel remaining', `${Math.round(plane.hull)}% / ${Math.round(plane.fuel)}%`],
      ['Campaign total', String(game.totalScore)],
      ...(lastSortie ? [['Season grade', gradeFor(game.totalScore, plane.hull, plane.fuel)]] : []),
    ], lastSortie ? 'SEASON COMPLETE' : 'SORTIE COMPLETE',
    lastSortie ? 'Press ENTER for the title screen' : 'Press ENTER for the next sortie');
  } else if (game.screen === 'crashed') {
    drawHud(hudCtx, w, h, hudState(cam));
    drawDebrief(hudCtx, w, h, [
      [plane.crashReason || 'The Camar is down.', ''],
      ['Score kept', String(game.score)],
      ['Hull', `${Math.round(plane.hull)}%`],
    ], 'DOWN IN THE ISLES', 'Press ENTER to fly the sortie again');
  } else {
    drawHud(hudCtx, w, h, hudState(cam));
    if (game.paused) {
      drawDebrief(hudCtx, w, h, [['The mail waits. So does the tide.', '']],
                  'PAUSED', 'Press P to fly on');
    }
  }
  input.endFrame();
}
function hudState(cam) {
  return {
    plane, sortie: SORTIES[game.sortieIndex], step: currentStep(),
    stepIndex: game.stepIndex, score: game.score, sortieTime: game.sortieTime,
    camera: game.camera, chartOpen: game.chartOpen,
    message: game.time < game.messageUntil ? game.message : '',
    warning: game.screen === 'flying' ? warnings() : '',
    project: (x, y, z) => renderer.project(x, y, z, hudCanvas.width, hudCanvas.height),
  };
}
requestAnimationFrame(frame);
