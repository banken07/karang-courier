// hud.js — flight instruments and screens drawn on the 2D overlay canvas:
// compass tape, speed and altitude tapes, artificial horizon, minimap,
// mission card, cockpit dashboard, title and debrief panels.
// One job: everything the pilot reads.
import { ISLANDS, VILLAGES, DOCKS, RUNWAY, WORLD } from './world.js';
import { HELP_LINES } from './input.js';
import { bearingTo, distanceTo } from './missions.js';

const CREAM = '#fff6e8', CORAL = '#ff5a3c', TEAL = '#0e7c86', BRASS = '#e8a33d';
const PANEL = 'rgba(8, 42, 54, 0.78)', PANEL_EDGE = 'rgba(255, 246, 232, 0.35)';

function panel(ctx, x, y, w, h, r = 12) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = PANEL; ctx.fill();
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 1.4; ctx.stroke();
}
function text(ctx, s, x, y, size, color = CREAM, align = 'left', weight = 700) {
  ctx.font = `${weight} ${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillStyle = color; ctx.fillText(s, x, y);
}
function fmtTime(sec) {
  const m = Math.floor(sec / 60), s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function compassTape(ctx, w, headingDeg) {
  const cw = Math.min(520, w * 0.44), x = w / 2 - cw / 2, y = 14;
  panel(ctx, x, y, cw, 46, 10);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 4, y + 4, cw - 8, 38, 8); ctx.clip();
  const pxPerDeg = cw / 110;
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -60; d <= 60; d += 5) {
    let deg = Math.round((headingDeg + d) / 5) * 5;
    const off = (deg - headingDeg) * pxPerDeg;
    deg = ((deg % 360) + 360) % 360;
    const tx = w / 2 + off;
    ctx.strokeStyle = 'rgba(255,246,232,0.75)'; ctx.lineWidth = deg % 45 === 0 ? 2.4 : 1.2;
    ctx.beginPath(); ctx.moveTo(tx, y + 34); ctx.lineTo(tx, y + (deg % 45 === 0 ? 20 : 27)); ctx.stroke();
    if (names[deg]) text(ctx, names[deg], tx, y + 13, 15, deg === 0 ? CORAL : CREAM, 'center', 800);
    else if (deg % 30 === 0) text(ctx, String(deg / 10), tx, y + 13, 12, 'rgba(255,246,232,0.8)', 'center', 600);
  }
  ctx.restore();
  ctx.fillStyle = CORAL;
  ctx.beginPath();
  ctx.moveTo(w / 2 - 8, y + 46); ctx.lineTo(w / 2 + 8, y + 46); ctx.lineTo(w / 2, y + 57);
  ctx.closePath(); ctx.fill();
  panel(ctx, w / 2 - 42, y + 58, 84, 30, 8);
  text(ctx, `HDG ${String(Math.round(headingDeg)).padStart(3, '0')}°`, w / 2, y + 74, 16, CREAM, 'center', 800);
}

function tape(ctx, x, y, h, value, step, label, unit, color) {
  panel(ctx, x, y, 86, h, 10);
  text(ctx, label, x + 43, y + 16, 12, BRASS, 'center', 800);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x + 4, y + 26, 78, h - 52, 7); ctx.clip();
  const pxPer = (h - 60) / (step * 6);
  const base = Math.round(value / step) * step;
  for (let v = base - step * 4; v <= base + step * 4; v += step) {
    if (v < 0) continue;
    const ty = y + h / 2 - (v - value) * pxPer;
    ctx.strokeStyle = 'rgba(255,246,232,0.7)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x + 58, ty); ctx.lineTo(x + 76, ty); ctx.stroke();
    text(ctx, String(v), x + 52, ty, 14, 'rgba(255,246,232,0.92)', 'right', 700);
  }
  ctx.restore();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.roundRect(x + 8, y + h / 2 - 17, 70, 34, 7); ctx.fill();
  text(ctx, `${Math.round(value)}`, x + 43, y + h / 2 - 2, 21, '#fff', 'center', 900);
  text(ctx, unit, x + 43, y + h - 14, 11, 'rgba(255,246,232,0.85)', 'center', 700);
}

function horizon(ctx, x, y, r, pitch, bank) {
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(x, y); ctx.rotate(-bank);
  const off = pitch * r * 1.5;
  ctx.fillStyle = '#57b6e8'; ctx.fillRect(-r * 1.6, -r * 1.6 + off, r * 3.2, r * 1.6);
  ctx.fillStyle = '#b97e46'; ctx.fillRect(-r * 1.6, off, r * 3.2, r * 1.6);
  ctx.strokeStyle = CREAM; ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, off); ctx.lineTo(r * 1.6, off); ctx.stroke();
  ctx.lineWidth = 1.6;
  for (const d of [-20, -10, 10, 20]) {
    const ly = off - d * r / 38, lw = d % 20 === 0 ? r * 0.42 : r * 0.26;
    ctx.beginPath(); ctx.moveTo(-lw, ly); ctx.lineTo(lw, ly); ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = PANEL_EDGE; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = BRASS; ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.moveTo(x - r * 0.62, y); ctx.lineTo(x - r * 0.2, y); ctx.lineTo(x - r * 0.2, y + r * 0.16);
  ctx.moveTo(x + r * 0.62, y); ctx.lineTo(x + r * 0.2, y); ctx.lineTo(x + r * 0.2, y + r * 0.16);
  ctx.stroke();
  ctx.fillStyle = BRASS; ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
}

function bar(ctx, x, y, w, frac, color, label, valueText) {
  text(ctx, label, x, y, 11.5, 'rgba(255,246,232,0.9)', 'left', 800);
  ctx.fillStyle = 'rgba(255,246,232,0.18)';
  ctx.beginPath(); ctx.roundRect(x + 52, y - 7, w, 14, 7); ctx.fill();
  ctx.fillStyle = color;
  if (frac > 0.01) {
    ctx.beginPath(); ctx.roundRect(x + 52, y - 7, Math.max(12, w * Math.min(1, frac)), 14, 7); ctx.fill();
  }
  text(ctx, valueText, x + 60 + w, y, 12.5, CREAM, 'left', 800);
}

function minimap(ctx, x, y, size, plane, step) {
  panel(ctx, x, y, size, size + 26, 12);
  text(ctx, 'CHART · THOUSAND ISLES', x + size / 2, y + 14, 11.5, BRASS, 'center', 800);
  const mx = x + 8, my = y + 26, ms = size - 16;
  ctx.save();
  ctx.beginPath(); ctx.roundRect(mx, my, ms, ms, 8); ctx.clip();
  ctx.fillStyle = '#176f9e'; ctx.fillRect(mx, my, ms, ms);
  const toMap = (wx, wz) => [mx + (wx / WORLD + 0.5) * ms, my + (wz / WORLD + 0.5) * ms];
  for (const isl of ISLANDS) {
    const [ix, iy] = toMap(isl.x, isl.z);
    const r = isl.r / WORLD * ms;
    ctx.fillStyle = '#3f9e57';
    ctx.beginPath(); ctx.ellipse(ix, iy, r, r * 0.88, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f2ddae';
    ctx.beginPath(); ctx.ellipse(ix, iy, r * 1.04, r * 0.92, 0.4, 0, Math.PI * 2);
    ctx.globalAlpha = 0.35; ctx.fill(); ctx.globalAlpha = 1;
  }
  for (const d of DOCKS) {
    const [dx, dy] = toMap(d.x, d.z);
    ctx.fillStyle = BRASS; ctx.beginPath(); ctx.arc(dx, dy, 3.4, 0, Math.PI * 2); ctx.fill();
  }
  if (step) {
    const [tx, ty] = toMap(step.x, step.z);
    ctx.strokeStyle = CORAL; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.arc(tx, ty, 8 + Math.sin(performance.now() / 240) * 2.4, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = CORAL; ctx.beginPath(); ctx.arc(tx, ty, 3.6, 0, Math.PI * 2); ctx.fill();
  }
  const [px, py] = toMap(plane.x, plane.z);
  ctx.save(); ctx.translate(px, py); ctx.rotate(plane.heading);
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3.4); ctx.lineTo(-6, 7);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = CORAL; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.restore();
  ctx.restore();
}

function missionCard(ctx, state) {
  const { sortie, step, stepIndex, score, sortieTime } = state;
  panel(ctx, 16, 16, 348, 118, 12);
  text(ctx, sortie.title.toUpperCase(), 32, 38, 15, BRASS, 'left', 900);
  text(ctx, `Objective ${stepIndex + 1}/${sortie.steps.length}`, 348, 38, 12.5,
       'rgba(255,246,232,0.85)', 'right', 700);
  const label = step ? step.label : 'Sortie complete';
  ctx.font = '800 19px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = CREAM; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const words = label.split(' '); let line = '', ly = 66;
  for (const word of words) {
    if (ctx.measureText(line + word).width > 312 && line) {
      ctx.fillText(line, 32, ly); line = ''; ly += 23;
    }
    line += word + ' ';
  }
  ctx.fillText(line.trim(), 32, ly);
  if (step) {
    const d = distanceTo(state.plane, step);
    const brg = Math.round(bearingTo(state.plane, step));
    text(ctx, `${(d / 1000).toFixed(2)} km · steer ${String(brg).padStart(3, '0')}°`,
         32, 118, 14.5, '#9fe3f2', 'left', 800);
  }
  text(ctx, `SCORE ${score}   ${fmtTime(sortieTime)}`, 348, 118, 14, CREAM, 'right', 900);
}

function gauge(ctx, x, y, r, frac, label, value, color = BRASS) {
  ctx.fillStyle = '#10262f';
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,246,232,0.55)'; ctx.lineWidth = 2.2; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = i >= 9 ? CORAL : 'rgba(255,246,232,0.8)';
    ctx.lineWidth = i % 5 === 0 ? 2.6 : 1.4;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78);
    ctx.lineTo(x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92);
    ctx.stroke();
  }
  const a = Math.PI * 0.75 + Math.max(0, Math.min(1, frac)) * Math.PI * 1.5;
  ctx.strokeStyle = color; ctx.lineWidth = 3.6;
  ctx.beginPath(); ctx.moveTo(x, y);
  ctx.lineTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8); ctx.stroke();
  ctx.fillStyle = CREAM; ctx.beginPath(); ctx.arc(x, y, 4.4, 0, Math.PI * 2); ctx.fill();
  text(ctx, label, x, y + r * 0.52, 11, 'rgba(255,246,232,0.9)', 'center', 800);
  text(ctx, value, x, y - r * 0.42, 15, '#ffe9a3', 'center', 900);
}

// Cockpit dashboard: glareshield, six lit gauges, yoke and throttle quadrant.
function cockpitPanel(ctx, w, h, plane) {
  const top = h * 0.66;
  const grad = ctx.createLinearGradient(0, top, 0, h);
  grad.addColorStop(0, '#1d3a44'); grad.addColorStop(0.14, '#122b34'); grad.addColorStop(1, '#0a1e26');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(0, h); ctx.lineTo(0, top + 44);
  ctx.quadraticCurveTo(w * 0.5, top - 58, w, top + 44);
  ctx.lineTo(w, h); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(232,163,61,0.65)'; ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(0, top + 44); ctx.quadraticCurveTo(w * 0.5, top - 58, w, top + 44); ctx.stroke();
  // Windscreen pillars and centre post.
  ctx.fillStyle = 'rgba(10,30,38,0.92)';
  for (const fx of [0.035, 0.5, 0.965]) {
    ctx.save(); ctx.translate(w * fx, 0); ctx.rotate(fx < 0.5 ? 0.1 : fx > 0.5 ? -0.1 : 0);
    ctx.fillRect(-5, -20, 10, top + 90); ctx.restore();
  }
  const gy = top + (h - top) * 0.52, r = Math.min(62, w * 0.048);
  const xs = [0.3, 0.395, 0.49, 0.585, 0.68, 0.775];
  gauge(ctx, w * xs[0], gy, r, plane.speedKt / 180, 'KNOTS', String(Math.round(plane.speedKt)));
  gauge(ctx, w * xs[1], gy, r, (plane.altFt % 1000) / 1000, 'ALT ×1000 FT', String(Math.round(plane.altFt)));
  // Attitude ball in the middle of the six-pack.
  horizon(ctx, w * xs[2], gy, r, plane.pitch, plane.bank);
  text(ctx, 'ATTITUDE', w * xs[2], gy + r * 0.72, 11, 'rgba(255,246,232,0.9)', 'center', 800);
  gauge(ctx, w * xs[3], gy, r, plane.headingDeg / 360, 'HEADING', `${String(Math.round(plane.headingDeg)).padStart(3, '0')}°`, '#9fe3f2');
  gauge(ctx, w * xs[4], gy, r, 0.5 + plane.vs / 22, 'VERT SPEED', `${Math.round(plane.vs * 197)}`);
  gauge(ctx, w * xs[5], gy, r, plane.fuel / 100, 'FUEL', `${Math.round(plane.fuel)}%`,
        plane.fuel < 22 ? CORAL : BRASS);
  // Yoke, turned with the bank, and the throttle lever.
  const yx = w * 0.49, yy = h - 34;
  ctx.save(); ctx.translate(yx, yy); ctx.rotate(plane.bank * 0.75);
  ctx.strokeStyle = '#26343c'; ctx.lineWidth = 13;
  ctx.beginPath(); ctx.arc(0, 6, 52, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  ctx.fillStyle = '#26343c'; ctx.fillRect(-8, -6, 16, 44);
  ctx.fillStyle = CORAL; ctx.beginPath(); ctx.arc(0, 8, 11, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  const tx = w * 0.86, ty = top + (h - top) * 0.3;
  panel(ctx, tx - 30, ty - 16, 86, (h - top) * 0.58, 10);
  text(ctx, 'THR', tx + 13, ty + 2, 12, BRASS, 'center', 900);
  ctx.strokeStyle = 'rgba(255,246,232,0.5)'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(tx + 13, ty + 24); ctx.lineTo(tx + 13, h - 42); ctx.stroke();
  const leverY = (h - 42) - plane.throttle * ((h - 42) - (ty + 24));
  ctx.fillStyle = CORAL;
  ctx.beginPath(); ctx.roundRect(tx - 8, leverY - 11, 42, 22, 9); ctx.fill();
  text(ctx, `${Math.round(plane.throttle * 100)}%`, tx + 13, leverY, 13, '#fff', 'center', 900);
}

export function drawHud(ctx, w, h, state) {
  const { plane, step, camera, message, warning, project } = state;
  ctx.clearRect(0, 0, w, h);
  if (camera === 'cockpit') cockpitPanel(ctx, w, h, plane);
  compassTape(ctx, w, plane.headingDeg);
  missionCard(ctx, state);
  minimap(ctx, w - 196, 16, 180, plane, step);
  const tapeY = h * 0.3, tapeH = Math.min(300, h * 0.42);
  tape(ctx, 16, tapeY, tapeH, plane.speedKt, 20, 'AIRSPEED', 'KNOTS',
       plane.speedKt < 50 ? CORAL : TEAL);
  tape(ctx, w - 102, tapeY, tapeH, plane.altFt, 200, 'ALTITUDE', 'FEET', TEAL);
  if (camera !== 'cockpit') {
    horizon(ctx, 96, h - 104, 62, plane.pitch, plane.bank);
    text(ctx, `VSI ${plane.vs >= 0 ? '+' : ''}${Math.round(plane.vs * 197)} ft/min`,
         96, h - 26, 13, CREAM, 'center', 800);
    const bx = w / 2 - 215, by = h - 96;
    panel(ctx, bx, by, 430, 80, 12);
    bar(ctx, bx + 20, by + 22, 178, plane.throttle, CORAL, 'THR', `${Math.round(plane.throttle * 100)}%`);
    bar(ctx, bx + 20, by + 46, 178, plane.fuel / 100, plane.fuel < 22 ? CORAL : BRASS,
        'FUEL', `${Math.round(plane.fuel)}%`);
    bar(ctx, bx + 20, by + 68, 178, plane.hull / 100, plane.hull < 40 ? CORAL : '#43bd6e',
        'HULL', `${Math.round(plane.hull)}%`);
    text(ctx, ['FLAPS UP', 'FLAPS T/O', 'FLAPS LAND'][plane.flaps], bx + 408, by + 22, 12.5,
         plane.flaps ? BRASS : 'rgba(255,246,232,0.65)', 'right', 900);
    text(ctx, plane.onWater ? 'ON THE WATER' : plane.onGround ? 'ON THE STRIP' : 'AIRBORNE',
         bx + 408, by + 46, 12.5, '#9fe3f2', 'right', 900);
    text(ctx, `WIND ${Math.round(Math.hypot(plane.windX, plane.windZ) * 1.94)} KT`,
         bx + 408, by + 68, 12.5, 'rgba(255,246,232,0.85)', 'right', 800);
  }
  // Centre reticle and the projected objective marker.
  const cx = w / 2, cy = h * 0.46;
  ctx.strokeStyle = 'rgba(255,246,232,0.9)'; ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(cx - 26, cy); ctx.lineTo(cx - 9, cy);
  ctx.moveTo(cx + 9, cy); ctx.lineTo(cx + 26, cy);
  ctx.moveTo(cx, cy - 20); ctx.lineTo(cx, cy - 8);
  ctx.stroke();
  ctx.fillStyle = BRASS; ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2); ctx.fill();
  if (step && project) {
    const p = project(step.x, Math.max(step.y, 14), step.z);
    if (p) {
      const d = distanceTo(plane, step);
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = CORAL; ctx.lineWidth = 3;
      ctx.strokeRect(-13, -13, 26, 26);
      ctx.restore();
      text(ctx, `${(d / 1000).toFixed(2)} km`, p.x, p.y + 34, 14, '#fff', 'center', 900);
    }
  }
  if (warning) {
    const flash = Math.sin(performance.now() / 130) > -0.25;
    if (flash) {
      panel(ctx, w / 2 - 250, 118, 500, 44, 10);
      text(ctx, warning, w / 2, 141, 20, CORAL, 'center', 900);
    }
  }
  if (message) {
    ctx.font = '800 24px "Segoe UI", system-ui, sans-serif';
    const mw = ctx.measureText(message).width + 56;
    const my = camera === 'cockpit' ? h * 0.585 : h - 172;
    panel(ctx, w / 2 - mw / 2, my, mw, 52, 12);
    text(ctx, message, w / 2, my + 27, 24, '#ffe9a3', 'center', 800);
  }
  if (state.chartOpen) drawChart(ctx, w, h, plane, step);
}

function drawChart(ctx, w, h, plane, step) {
  const size = Math.min(w, h) * 0.78, x = w / 2 - size / 2, y = h / 2 - size / 2;
  panel(ctx, x - 14, y - 44, size + 28, size + 62, 16);
  text(ctx, 'CHART OF THE THOUSAND ISLES', w / 2, y - 22, 19, BRASS, 'center', 900);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(x, y, size, size, 10); ctx.clip();
  ctx.fillStyle = '#176f9e'; ctx.fillRect(x, y, size, size);
  const toMap = (wx, wz) => [x + (wx / WORLD + 0.5) * size, y + (wz / WORLD + 0.5) * size];
  for (const isl of ISLANDS) {
    const [ix, iy] = toMap(isl.x, isl.z), r = isl.r / WORLD * size;
    ctx.fillStyle = '#f2ddae';
    ctx.beginPath(); ctx.ellipse(ix, iy, r * 1.05, r * 0.93, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#3f9e57';
    ctx.beginPath(); ctx.ellipse(ix, iy, r, r * 0.88, 0.4, 0, Math.PI * 2); ctx.fill();
    text(ctx, isl.name, ix, iy, 13, '#08303e', 'center', 800);
  }
  const [rx, ry] = toMap(RUNWAY.x, RUNWAY.z);
  text(ctx, '✈ strip', rx + 26, ry, 12.5, '#fff', 'left', 800);
  for (const v of VILLAGES) {
    const [vx, vy] = toMap(v.x, v.z);
    ctx.fillStyle = CORAL; ctx.beginPath(); ctx.arc(vx, vy, 4, 0, Math.PI * 2); ctx.fill();
  }
  if (step) {
    const [tx, ty] = toMap(step.x, step.z);
    ctx.strokeStyle = CORAL; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(tx, ty, 13, 0, Math.PI * 2); ctx.stroke();
  }
  const [px, py] = toMap(plane.x, plane.z);
  ctx.save(); ctx.translate(px, py); ctx.rotate(plane.heading);
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(9, 10); ctx.lineTo(0, 5); ctx.lineTo(-9, 10);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.restore();
  text(ctx, 'M closes the chart', w / 2, y + size + 16, 13, 'rgba(255,246,232,0.85)', 'center', 700);
}

export function drawTitle(ctx, w, h, sorties, selected) {
  ctx.clearRect(0, 0, w, h);
  const x = Math.max(28, w * 0.045), y = h * 0.07, pw = Math.min(560, w * 0.46);
  panel(ctx, x, y, pw, h * 0.86, 18);
  text(ctx, 'KARANG COURIER', x + 34, y + 52, 46, CREAM, 'left', 900);
  text(ctx, 'Seaplane of the Thousand Isles', x + 36, y + 92, 21, BRASS, 'left', 700);
  text(ctx, 'Fly the mail between emerald islands in the K-7 Camar:', x + 36, y + 130, 16.5,
       'rgba(255,246,232,0.92)', 'left', 600);
  text(ctx, 'gates, cargo drops, photo passes, storm runs, water landings.', x + 36, y + 154, 16.5,
       'rgba(255,246,232,0.92)', 'left', 600);
  let ly = y + 188;
  sorties.forEach((s, i) => {
    const active = i === selected;
    if (active) {
      ctx.fillStyle = 'rgba(255,90,60,0.24)';
      ctx.beginPath(); ctx.roundRect(x + 22, ly - 17, pw - 44, 36, 9); ctx.fill();
    }
    text(ctx, `${i + 1}.  ${s.title.split('· ')[1] || s.title}`, x + 38, ly, 17.5,
         active ? '#ffe9a3' : CREAM, 'left', active ? 900 : 700);
    ly += 36;
  });
  ly += 4;
  text(ctx, 'CONTROLS', x + 36, ly, 13, BRASS, 'left', 900); ly += 24;
  for (const [key, what] of HELP_LINES.slice(0, 6)) {
    text(ctx, key, x + 36, ly, 14.5, '#9fe3f2', 'left', 800);
    text(ctx, what, x + 196, ly, 14.5, 'rgba(255,246,232,0.92)', 'left', 600);
    ly += 22;
  }
  const blink = Math.sin(performance.now() / 380) > -0.4;
  if (blink) {
    text(ctx, 'Press ENTER to fly · ↑↓ choose sortie', x + pw / 2, y + h * 0.86 - 34, 19,
         CORAL, 'center', 900);
  }
}

export function drawBriefing(ctx, w, h, sortie, index) {
  ctx.clearRect(0, 0, w, h);
  const pw = Math.min(640, w * 0.62), ph = 330, x = w / 2 - pw / 2, y = h * 0.2;
  panel(ctx, x, y, pw, ph, 18);
  text(ctx, sortie.title.toUpperCase(), w / 2, y + 48, 27, BRASS, 'center', 900);
  ctx.font = '600 18px "Segoe UI", system-ui, sans-serif';
  ctx.fillStyle = CREAM; ctx.textAlign = 'center';
  const words = sortie.brief.split(' '); let line = '', ly = y + 96;
  for (const word of words) {
    if (ctx.measureText(line + word).width > pw - 90 && line) {
      ctx.fillText(line.trim(), w / 2, ly); line = ''; ly += 27;
    }
    line += word + ' ';
  }
  ctx.fillText(line.trim(), w / 2, ly);
  text(ctx, `Cargo: ${sortie.cargo}`, w / 2, ly + 44, 16.5, '#9fe3f2', 'center', 800);
  text(ctx, `Objectives: ${sortie.steps.map((s) => s.label.split('·')[0].trim()).join('  →  ')}`,
       w / 2, ly + 78, 14, 'rgba(255,246,232,0.88)', 'center', 600);
  text(ctx, index === 0
    ? 'You are floating at the Teluk Camar dock. Shift for throttle, pull S to lift off.'
    : 'The Camar is fuelled and waiting where you left her.',
       w / 2, ly + 112, 15, 'rgba(255,246,232,0.92)', 'center', 600);
  const blink = Math.sin(performance.now() / 380) > -0.4;
  if (blink) text(ctx, 'Press ENTER to start the engine', w / 2, y + ph - 36, 20, CORAL, 'center', 900);
}

export function drawDebrief(ctx, w, h, lines, title, footer) {
  ctx.clearRect(0, 0, w, h);
  const pw = Math.min(620, w * 0.6), ph = 150 + lines.length * 36;
  const x = w / 2 - pw / 2, y = h / 2 - ph / 2;
  panel(ctx, x, y, pw, ph, 18);
  text(ctx, title, w / 2, y + 52, 30, BRASS, 'center', 900);
  let ly = y + 108;
  for (const [label, value] of lines) {
    text(ctx, label, x + 48, ly, 18, 'rgba(255,246,232,0.92)', 'left', 600);
    text(ctx, value, x + pw - 48, ly, 18, CREAM, 'right', 900);
    ly += 36;
  }
  const blink = Math.sin(performance.now() / 380) > -0.4;
  if (blink) text(ctx, footer, w / 2, y + ph - 34, 18, CORAL, 'center', 900);
}
