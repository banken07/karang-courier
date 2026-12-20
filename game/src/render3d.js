// render3d.js — WebGL renderer: builds the static archipelago mesh once, then
// draws sky, sea, islands and the dynamic actors each frame with lambert light + haze.
import { WORLD, ISLANDS, VILLAGES, DOCKS, RUNWAY, RUNWAY_ALT, LIGHTHOUSE,
         heightAt, surfaceAt, makeRng, runwayDistance } from './world.js';
import { MeshBuilder, hex, shade, PAL } from './models.js';

const VSH = `
attribute vec3 aPos; attribute vec3 aNor; attribute vec3 aCol;
uniform mat4 uMVP; uniform mat4 uModel; uniform vec3 uCam;
varying vec3 vCol; varying vec3 vNor; varying float vDist;
void main(){
  vec4 wp = uModel * vec4(aPos, 1.0);
  vNor = mat3(uModel) * aNor;
  vCol = aCol;
  vDist = distance(wp.xyz, uCam);
  gl_Position = uMVP * vec4(aPos, 1.0);
}`;
const FSH = `
precision mediump float;
varying vec3 vCol; varying vec3 vNor; varying float vDist;
uniform vec3 uTint; uniform float uAlpha; uniform float uFog; uniform vec3 uFogCol; uniform float uUnlit;
void main(){
  vec3 n = normalize(vNor);
  vec3 sun = normalize(vec3(0.55, 0.78, 0.35));
  float lam = max(dot(n, sun), 0.0);
  vec3 c = vCol * uTint * mix(0.52 + 0.62 * lam, 1.0, uUnlit);
  float f = clamp((vDist - 1700.0) / 3600.0, 0.0, 1.0) * uFog;
  c = mix(c, uFogCol, f * 0.82);
  gl_FragColor = vec4(c, uAlpha);
}`;

function mat4Identity() { return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); }
function mat4Mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1]
                 + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}
function mat4Perspective(fov, aspect, near, far) {
  const f = 1 / Math.tan(fov / 2), o = new Float32Array(16);
  o[0] = f / aspect; o[5] = f; o[10] = (far + near) / (near - far);
  o[11] = -1; o[14] = 2 * far * near / (near - far);
  return o;
}
function mat4Translate(x, y, z) { const o = mat4Identity(); o[12] = x; o[13] = y; o[14] = z; return o; }
function mat4Scale(s) { const o = mat4Identity(); o[0] = s; o[5] = s; o[10] = s; return o; }
function mat4RotX(a) { const c = Math.cos(a), s = Math.sin(a), o = mat4Identity(); o[5] = c; o[6] = s; o[9] = -s; o[10] = c; return o; }
function mat4RotY(a) { const c = Math.cos(a), s = Math.sin(a), o = mat4Identity(); o[0] = c; o[2] = -s; o[8] = s; o[10] = c; return o; }
function mat4RotZ(a) { const c = Math.cos(a), s = Math.sin(a), o = mat4Identity(); o[0] = c; o[1] = s; o[4] = -s; o[5] = c; return o; }
// Model matrix: translate * yaw * pitch * roll * scale. Heading 0 faces -z (north).
export function modelMatrix(x, y, z, yaw, pitch, roll, scale = 1) {
  let m = mat4Translate(x, y, z);
  m = mat4Mul(m, mat4RotY(-yaw));
  m = mat4Mul(m, mat4RotX(pitch));
  m = mat4Mul(m, mat4RotZ(roll));
  if (scale !== 1) m = mat4Mul(m, mat4Scale(scale));
  return m;
}

const SURFACE_COLORS = {
  sand: hex('#f2ddae'), grass: hex('#57b95e'), jungle: hex('#2e8f4e'),
  rock: hex('#8d8578'), ash: hex('#6e6259'), terrace: hex('#5fb84a'),
  paddy: hex('#c9e36a'),
};

function buildTerrain() {
  const b = new MeshBuilder();
  const step = 40, n = WORLD / step;
  const rng = makeRng(777);
  const jitter = new Float32Array((n + 1) * (n + 1));
  for (let i = 0; i < jitter.length; i++) jitter[i] = 0.92 + rng() * 0.16;
  const P = (i, j) => {
    const x = -WORLD / 2 + i * step, z = -WORLD / 2 + j * step;
    return [x, heightAt(x, z), z];
  };
  const C = (i, j, p) => {
    const hx = heightAt(p[0] + step, p[2]) - heightAt(p[0] - step, p[2]);
    const hz = heightAt(p[0], p[2] + step) - heightAt(p[0], p[2] - step);
    const slope = Math.hypot(hx, hz) / (2 * step);
    let col = SURFACE_COLORS[surfaceAt(p[0], p[2], p[1], slope)];
    if (p[1] < 0.4) col = hex('#e8d49a'); // submerged sand shelf
    const f = jitter[j * (n + 1) + i];
    return [col[0] * f, col[1] * f, col[2] * f];
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = P(i, j), bb = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
    if (a[1] < -6 && bb[1] < -6 && c[1] < -6 && d[1] < -6) continue; // deep floor hidden by sea
    const ca = C(i, j, a), cb = C(i + 1, j, bb), cc = C(i + 1, j + 1, c), cd = C(i, j + 1, d);
    // Two triangles with per-vertex colours, flat normal from the builder math.
    const tri = (p, q, r, cp, cq, cr) => {
      const before = b.pos.length / 3;
      b.tri(p, q, r, cp);
      b.col.splice(before * 3, 9, ...cp, ...cq, ...cr);
    };
    if ((i + j) % 2) { tri(a, bb, c, ca, cb, cc); tri(a, c, d, ca, cc, cd); }
    else { tri(a, bb, d, ca, cb, cd); tri(bb, c, d, cb, cc, cd); }
  }
  return b.build();
}

function buildSea() {
  const b = new MeshBuilder();
  const step = 160, n = WORLD / step;
  const deep = hex('#146b9e'), mid = hex('#1b93b8'), shoal = hex('#3fd0c4'), reef = hex('#8fe8d8');
  const colAt = (x, z) => {
    const h = heightAt(x, z);
    if (h > -2.5) return reef;
    if (h > -7) return shoal;
    if (h > -13) return mid;
    return deep;
  };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x0 = -WORLD / 2 + i * step, z0 = -WORLD / 2 + j * step;
    const a = [x0, 0, z0], bb = [x0 + step, 0, z0], c = [x0 + step, 0, z0 + step], d = [x0, 0, z0 + step];
    const cols = [colAt(x0, z0), colAt(x0 + step, z0), colAt(x0 + step, z0 + step), colAt(x0, z0 + step)];
    const quad = (p, q, r, s, cp, cq, cr, cs) => {
      const before = b.pos.length / 3;
      b.quad(p, q, r, s, cp);
      b.col.splice(before * 3, 18, ...cp, ...cq, ...cr, ...cp, ...cr, ...cs);
    };
    quad(a, bb, c, d, ...cols);
  }
  return b.build();
}

function buildProps() {
  const b = new MeshBuilder();
  const rng = makeRng(4242);
  // Jungle canopy + palms scattered where the ground allows.
  let planted = 0, guard = 0;
  while (planted < 1500 && guard++ < 30000) {
    const isl = ISLANDS[(rng() * ISLANDS.length) | 0];
    const a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * isl.r * 0.92;
    const x = isl.x + Math.cos(a) * r, z = isl.z + Math.sin(a) * r;
    const h = heightAt(x, z);
    if (h < 4 || h > 215) continue;
    if (runwayDistance(x, z).dist < 120) continue;
    let nearVillage = false;
    for (const v of VILLAGES) if (Math.hypot(x - v.x, z - v.z) < 150) nearVillage = true;
    if (nearVillage) continue;
    const s = 1.15 + rng() * 1.15;
    if (h < 26 && rng() < 0.55) { // palm: leaning trunk, star fronds
      const lean = (rng() - 0.5) * 0.5;
      b.box(x + lean * 4, h + 4.5 * s, z, 0.55, 9 * s, 0.55, hex('#8a6a44'));
      for (let k = 0; k < 6; k++) {
        const fa = (k / 6) * Math.PI * 2 + rng();
        b.box(x + lean * 8 + Math.cos(fa) * 2.6 * s, h + (9.4 - Math.abs(Math.sin(fa))) * s,
              z + Math.sin(fa) * 2.6 * s, 5.2 * s, 0.22, 1.1, hex('#2fae5f'), -fa);
      }
    } else { // broadleaf: trunk + two stacked canopy cones
      b.box(x, h + 2.2 * s, z, 0.7, 4.4 * s, 0.7, hex('#6e4f30'));
      const greens = ['#2e9e5b', '#37b268', '#27854c', '#43bd6e'];
      const g = hex(greens[(rng() * greens.length) | 0]);
      b.cone(x, h + 3.4 * s, z, 4.6 * s, 7.5 * s, g, 7);
      b.cone(x, h + 7.6 * s, z, 3.0 * s, 5.5 * s, shade(g, 1.12), 7);
    }
    planted++;
  }
  // Stilt villages: pastel walls, steep roofs, tiny jetties.
  const wallCols = ['#fff3da', '#ffe3c2', '#d8f0e8', '#fde8e0', '#e6ecff'];
  const roofCols = ['#c2503a', '#a83e2c', '#0e7c86', '#8a5a2e'];
  for (const v of VILLAGES) {
    for (let i = 0; i < v.houses; i++) {
      const a = rng() * Math.PI * 2, r = 24 + Math.sqrt(rng()) * 165;
      const x = v.x + Math.cos(a) * r, z = v.z + Math.sin(a) * r;
      const h = heightAt(x, z);
      if (h < 2.5 || h > 120) continue;
      const yaw = rng() * Math.PI;
      const w = 9 + rng() * 6, d = 8 + rng() * 5, hh = 5 + rng() * 3;
      b.box(x, h + hh / 2 - 1.2, z, w, hh + 2.4, d, hex(wallCols[(rng() * wallCols.length) | 0]), yaw);
      const roof = hex(roofCols[(rng() * roofCols.length) | 0]);
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const P = (px, py, pz) => [x + px * c + pz * s, h + py, z - px * s + pz * c];
      const rw = w / 2 + 1.2, rd = d / 2 + 1.2, rh = hh + 3.6 + rng() * 1.6;
      b.quad(P(-rw, hh, rd), P(rw, hh, rd), P(rw * 0.25, rh, 0), P(-rw * 0.25, rh, 0), roof);
      b.quad(P(rw, hh, -rd), P(-rw, hh, -rd), P(-rw * 0.25, rh, 0), P(rw * 0.25, rh, 0), shade(roof, 0.85));
      b.tri(P(-rw, hh, -rd), P(-rw, hh, rd), P(-rw * 0.25, rh, 0), shade(roof, 0.75));
      b.tri(P(rw, hh, rd), P(rw, hh, -rd), P(rw * 0.25, rh, 0), shade(roof, 0.75));
    }
  }
  // Lighthouse on Karang Kecil: red-white bands and a brass lamp room.
  {
    const { x, z } = LIGHTHOUSE, h = Math.max(6, heightAt(x, z));
    for (let i = 0; i < 5; i++) {
      b.cylinder(x, h + i * 9, z, 6.4 - i * 0.55, 9, i % 2 ? PAL.cream : PAL.coral, 12);
    }
    b.cylinder(x, h + 45, z, 4.6, 5, PAL.dark, 10);
    b.cylinder(x, h + 46, z, 3.4, 3.4, hex('#ffe9a3'), 10);
    b.cone(x, h + 50, z, 5.2, 5, PAL.deepTeal, 10);
    b.box(x + 14, h + 3, z + 6, 13, 6, 10, PAL.cream);
    b.cone(x + 14, h + 6, z + 6, 9, 5, PAL.coral, 4);
  }
  // Home grass strip: mown band, white thresholds, orange edge cones, windsock.
  {
    const dx = Math.sin(RUNWAY.heading), dz = -Math.cos(RUNWAY.heading);
    const px = Math.cos(RUNWAY.heading), pz = Math.sin(RUNWAY.heading);
    const y = RUNWAY_ALT + 0.35;
    const corner = (along, side) => [RUNWAY.x + dx * along + px * side, y,
                                     RUNWAY.z + dz * along + pz * side];
    const L = RUNWAY.length / 2, W = RUNWAY.width / 2;
    b.quad(corner(-L, -W - 3), corner(L, -W - 3), corner(L, W + 3), corner(-L, W + 3), hex('#3d8a44'));
    b.quad(corner(-L, -W), corner(L, -W), corner(L, W), corner(-L, W), hex('#57a85e'));
    for (let i = -4; i <= 4; i++) {
      const c = corner(i * 58, 0);
      b.box(c[0], y + 0.12, c[2], 2.2, 0.24, 16, PAL.cream, -RUNWAY.heading);
    }
    for (const end of [-L + 14, L - 14]) for (let i = -2; i <= 2; i++) {
      const c = corner(end, i * 8);
      b.box(c[0], y + 0.12, c[2], 4.6, 0.24, 10, PAL.cream, -RUNWAY.heading);
    }
    for (let i = -6; i <= 6; i++) for (const side of [-W - 4, W + 4]) {
      const c = corner(i * 44, side);
      b.cone(c[0], y, c[2], 1.7, 3.2, PAL.coral, 7);
    }
    const sock = corner(-L + 40, W + 26);
    b.box(sock[0], y + 7, sock[2], 0.5, 14, 0.5, PAL.dark);
    b.cone(sock[0] + 5, y + 12.6, sock[2], 1.6, 9, PAL.coral, 7);
  }
  // Docks: plank decks on posts, a hut, fuel drums, and a buoyed water lane.
  for (const dock of DOCKS) {
    const yaw = Math.atan2(dock.x, dock.z);
    b.box(dock.x, 2.2, dock.z, 34, 1.1, 12, hex('#9a7448'), yaw);
    for (let i = -2; i <= 2; i++) {
      b.box(dock.x + i * 7 * Math.cos(yaw), 0.4, dock.z - i * 7 * Math.sin(yaw), 1.1, 4.4, 1.1, hex('#6e4f30'));
    }
    b.box(dock.x - 12, 5.6, dock.z + 8, 11, 6.4, 9, PAL.cream, yaw);
    b.cone(dock.x - 12, 8.8, dock.z + 8, 8.4, 4.6, PAL.teal, 4);
    for (let i = 0; i < 4; i++) {
      b.cylinder(dock.x + 9 + i * 3.2, 2.8, dock.z - 3, 1.35, 3.4,
                 i % 2 ? PAL.coral : PAL.brass, 9);
    }
  }
  // Buoy lane off Teluk Camar: the water runway, red to port, cream to starboard.
  for (let i = 0; i < 7; i++) {
    const t = i / 6, x = -980 + t * 520, z = 1960 - t * 330;
    b.cone(x - 26, 0, z + 18, 2.6, 5.5, PAL.coral, 8);
    b.cone(x + 26, 0, z - 18, 2.6, 5.5, PAL.cream, 8);
  }
  return b.build();
}

function buildSky() {
  const b = new MeshBuilder();
  const bands = [
    [0.0, hex('#cfeef7')], [0.14, hex('#a5dcf2')], [0.38, hex('#6fc3ec')],
    [0.68, hex('#3f9ede')], [1.0, hex('#2b7fc4')],
  ];
  const seg = 36, R = 9000;
  for (let i = 0; i < bands.length - 1; i++) {
    const [t0, c0] = bands[i], [t1, c1] = bands[i + 1];
    const y0 = -300 + t0 * 5200, y1 = -300 + t1 * 5200;
    const r0 = Math.sqrt(Math.max(1, R * R - y0 * y0)), r1 = Math.sqrt(Math.max(1, R * R - y1 * y1));
    for (let s = 0; s < seg; s++) {
      const a0 = (s / seg) * Math.PI * 2, a1 = ((s + 1) / seg) * Math.PI * 2;
      const before = b.pos.length / 3;
      b.quad([Math.cos(a0) * r0, y0, Math.sin(a0) * r0], [Math.cos(a1) * r0, y0, Math.sin(a1) * r0],
             [Math.cos(a1) * r1, y1, Math.sin(a1) * r1], [Math.cos(a0) * r1, y1, Math.sin(a0) * r1], c0);
      b.col.splice(before * 3, 18, ...c0, ...c0, ...c1, ...c0, ...c1, ...c1);
    }
  }
  return b.build();
}

function buildClouds() {
  const b = new MeshBuilder();
  const rng = makeRng(9911);
  const white = hex('#ffffff'), shadeC = hex('#dceef7');
  for (let i = 0; i < 34; i++) {
    const x = (rng() - 0.5) * 7600, z = (rng() - 0.5) * 7600;
    const y = 920 + rng() * 430, s = 30 + rng() * 52;
    const puffs = 4 + ((rng() * 4) | 0);
    for (let p = 0; p < puffs; p++) {
      const px = x + (rng() - 0.5) * s * 2.4, pz = z + (rng() - 0.5) * s * 0.9;
      const py = y + (rng() - 0.5) * s * 0.32, pr = s * (0.42 + rng() * 0.4);
      b.box(px, py, pz, pr * 2, pr * 0.85, pr * 1.35, p % 2 ? white : shadeC, rng() * 0.6);
    }
  }
  return b.build();
}

export class Renderer {
  constructor(canvas) {
    this.gl = canvas.getContext('webgl', { antialias: true, alpha: false });
    if (!this.gl) throw new Error('WebGL unavailable');
    const gl = this.gl;
    const compile = (type, src) => {
      const sh = gl.createShader(type); gl.shaderSource(sh, src); gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      return sh;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VSH));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FSH));
    gl.linkProgram(prog); gl.useProgram(prog);
    this.prog = prog;
    this.loc = {};
    for (const name of ['aPos', 'aNor', 'aCol']) this.loc[name] = gl.getAttribLocation(prog, name);
    for (const name of ['uMVP', 'uModel', 'uCam', 'uTint', 'uAlpha', 'uFog', 'uFogCol', 'uUnlit']) {
      this.loc[name] = gl.getUniformLocation(prog, name);
    }
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.meshes = new Map();
    this.register('terrain', buildTerrain());
    this.register('sea', buildSea());
    this.register('props', buildProps());
    this.register('sky', buildSky());
    this.register('clouds', buildClouds());
    this.fogCol = hex('#bfe6f4');
  }
  register(name, mesh) {
    const gl = this.gl;
    const mk = (arr) => {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
      return buf;
    };
    this.meshes.set(name, { pos: mk(mesh.pos), nor: mk(mesh.nor), col: mk(mesh.col), count: mesh.count });
  }
  resize(w, h) {
    this.gl.canvas.width = w; this.gl.canvas.height = h;
    this.gl.viewport(0, 0, w, h);
    this.aspect = w / h;
  }
  begin(cam) {
    const gl = this.gl;
    gl.clearColor(this.fogCol[0], this.fogCol[1], this.fogCol[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.cam = cam;
    const proj = mat4Perspective(cam.fov, this.aspect || 16 / 9, 0.6, 14000);
    let view = mat4RotZ(-cam.roll);
    view = mat4Mul(view, mat4RotX(-cam.pitch));
    view = mat4Mul(view, mat4RotY(cam.yaw));
    view = mat4Mul(view, mat4Translate(-cam.x, -cam.y, -cam.z));
    this.viewProj = mat4Mul(proj, view);
    gl.uniform3f(this.loc.uCam, cam.x, cam.y, cam.z);
    gl.uniform3f(this.loc.uFogCol, this.fogCol[0], this.fogCol[1], this.fogCol[2]);
  }
  draw(name, model, opts = {}) {
    const gl = this.gl, m = this.meshes.get(name);
    if (!m) return;
    const bind = (loc, buf) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    };
    bind(this.loc.aPos, m.pos); bind(this.loc.aNor, m.nor); bind(this.loc.aCol, m.col);
    gl.uniformMatrix4fv(this.loc.uModel, false, model);
    gl.uniformMatrix4fv(this.loc.uMVP, false, mat4Mul(this.viewProj, model));
    const tint = opts.tint || [1, 1, 1];
    gl.uniform3f(this.loc.uTint, tint[0], tint[1], tint[2]);
    gl.uniform1f(this.loc.uAlpha, opts.alpha === undefined ? 1 : opts.alpha);
    gl.uniform1f(this.loc.uFog, opts.fog === undefined ? 1 : opts.fog);
    gl.uniform1f(this.loc.uUnlit, opts.unlit ? 1 : 0);
    if (opts.noDepthWrite) gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLES, 0, m.count);
    if (opts.noDepthWrite) gl.depthMask(true);
  }
  // World point to screen pixels for HUD target markers; null when behind.
  project(x, y, z, w, h) {
    const m = this.viewProj;
    const cx = m[0] * x + m[4] * y + m[8] * z + m[12];
    const cy = m[1] * x + m[5] * y + m[9] * z + m[13];
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    if (cw <= 0.1) return null;
    return { x: (cx / cw * 0.5 + 0.5) * w, y: (0.5 - cy / cw * 0.5) * h, depth: cw };
  }
}
export { mat4Translate, mat4Mul, mat4RotZ };
