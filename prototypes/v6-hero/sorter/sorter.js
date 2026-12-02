// THE SORTER — hero prototype.
// Record cards stream in from the screen edge, tumble with momentum and snap into stacks whose
// front edges spell the name. The pointer is a hand through the deck; scroll dollies the camera
// through the stacks, riffles them aside and raises five project cards into a curved ribbon.
import { gsap } from '/vendor/gsap/index.js';
import { ScrollTrigger } from '/vendor/gsap/ScrollTrigger.js';
import { SplitText } from '/vendor/gsap/SplitText.js';
import { CustomEase } from '/vendor/gsap/CustomEase.js';
import { createRenderer, FLOATS, perspective, lookAt, project } from './gl.js';
import { sampleName, makeCardTexture, makeProjectAtlas, PROJECTS } from './layout.js';

gsap.registerPlugin(ScrollTrigger, SplitText, CustomEase);
CustomEase.create('cine', 'M0,0 C0.3,0 0.12,1 1,1');
CustomEase.create('settle', 'M0,0 C0.16,0.84 0.3,1 1,1');

const root = document.documentElement;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const canvas = document.querySelector('[data-gl]');
const track = document.querySelector('[data-track]');
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const BG = [0xE9 / 255, 0xEA / 255, 0xEC / 255];

const params = new URLSearchParams(location.search);
const FREEZE = params.has('t') ? parseFloat(params.get('t')) : null; // test hook: fixed intro time

// ---------- viewport profile ----------
function profile() {
  const w = innerWidth, h = innerHeight;
  const portrait = w / h < 0.9;
  const phone = Math.min(w, h) < 560;
  return {
    w, h, portrait, phone,
    lines: portrait ? ['McLein', 'Jei', 'Onza'] : ['McLein Jei Onza'],
    cols: portrait ? (phone ? 44 : 58) : (w < 1000 ? 120 : 160),
    worldW: portrait ? 7.2 : 16,
    cellAspect: portrait ? 0.5 : 0.42,
    dpr: Math.min(devicePixelRatio || 1, phone ? 1.5 : 1.75),
    shadow: phone ? 256 : 512,
    fovStart: portrait ? 34 : 30,
    fovEnd: portrait ? 46 : 44,
  };
}

// sample the name only once Geist is ready (top-level await), so the stacks use the real letterforms
await Promise.race([
  Promise.all([document.fonts.load('600 100px Geist'), document.fonts.load("400 20px 'Geist Mono'")]),
  new Promise((r) => setTimeout(r, 1500)),
]).catch(() => {});
let P = profile();
let L = sampleName(P.lines, P.cols, P.worldW, P.cellAspect);
const N = L.cards.length;
const DOT = N;            // index of the orange card
const PROJ0 = N + 1;      // five project cards follow
const COUNT = N + 1 + 5;
root.style.setProperty('--cards', N);

// ---------- simulation state ----------
const home = new Float32Array(COUNT * 3);
const pos = new Float32Array(COUNT * 3);
const vel = new Float32Array(COUNT * 3);
const rot = new Float32Array(COUNT * 3);
const avel = new Float32Array(COUNT * 3);
const homeRot = new Float32Array(COUNT * 3);
const size = new Float32Array(COUNT * 3);
const seed = new Float32Array(COUNT);
const release = new Float32Array(COUNT);
const dur = new Float32Array(COUNT);
const state = new Uint8Array(COUNT);      // 0 parked, 1 flight, 2 spring
const path = new Float32Array(COUNT * 9); // start, c1, c2
const spin = new Float32Array(COUNT * 3);
const inst = new Float32Array(COUNT * FLOATS);
const columns = new Map();

const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
let floorY = 0, nameCX = 0, nameCY = 0, nameH = 1;

function build() {
  const cw = L.cellW, chh = L.cellH;
  nameCY = (L.minY + L.maxY) / 2;
  nameH = L.maxY - L.minY;
  nameCX = (L.minX + L.maxX) / 2;
  floorY = L.minY - Math.max(0.35, nameH * 0.28);
  const right = L.maxX + 4;
  const span = L.maxX - L.minX;
  columns.clear();
  L.cards.forEach((c, i) => {
    const j = (rnd() - 0.5);
    home[i * 3] = c.x - nameCX; home[i * 3 + 1] = c.y; home[i * 3 + 2] = j * cw * 0.12;
    homeRot[i * 3] = 0; homeRot[i * 3 + 1] = (rnd() - 0.5) * 0.05; homeRot[i * 3 + 2] = (rnd() - 0.5) * 0.012;
    size[i * 3] = cw * 0.9; size[i * 3 + 1] = chh * 0.66; size[i * 3 + 2] = cw * 2.27;
    seed[i] = rnd() * 100;
    const xn = (c.x - L.minX) / span;
    release[i] = 0.02 + xn * 1.9 + c.row * 0.02 + rnd() * 0.18;
    dur[i] = 0.8 + rnd() * 0.3;
    const key = `${c.line}:${c.col}`;
    if (!columns.has(key)) columns.set(key, []);
    columns.get(key).push(i);
  });
  columns.forEach((ids) => ids.sort((a, b) => home[b * 3 + 1] - home[a * 3 + 1])); // top first
  // the dot: one orange card standing upright, the last record in
  const d = DOT;
  home[d * 3] = L.dot.x - nameCX; home[d * 3 + 1] = L.dot.y; home[d * 3 + 2] = cw * 0.4;
  homeRot[d * 3] = Math.PI / 2; homeRot[d * 3 + 1] = 0; homeRot[d * 3 + 2] = 0;
  size[d * 3] = L.dot.s * 1.15; size[d * 3 + 1] = chh * 0.7; size[d * 3 + 2] = L.dot.s * 1.15;
  seed[d] = 11; release[d] = 2.75; dur[d] = 1.25;
  for (let i = 0; i <= DOT; i++) {
    const i3 = i * 3, i9 = i * 9;
    const hx = home[i3], hy = home[i3 + 1], hz = home[i3 + 2];
    const lane = (rnd() - 0.5);
    // the intake chute: in from the right edge, behind the name, swinging toward the camera
    path[i9] = right - nameCX + 1.5 + rnd() * 1.5; path[i9 + 1] = nameCY + 0.6 + lane * 1.2; path[i9 + 2] = -4 - rnd() * 3;
    path[i9 + 3] = right - nameCX - span * 0.3 + lane * 2; path[i9 + 4] = nameCY + 1.2 + lane * 1.4; path[i9 + 5] = (P.portrait ? 6 : 9) + lane * 3;
    path[i9 + 6] = hx + 1.2 + rnd() * 0.6; path[i9 + 7] = hy + 1.5 + rnd() * 0.5; path[i9 + 8] = hz + 1.8;
    spin[i3] = (rnd() - 0.5) * 7; spin[i3 + 1] = (rnd() - 0.5) * 3; spin[i3 + 2] = (rnd() - 0.5) * 5;
    state[i] = 0;
    pos[i3] = path[i9]; pos[i3 + 1] = path[i9 + 1]; pos[i3 + 2] = path[i9 + 2];
    vel.fill(0, i3, i3 + 3); avel.fill(0, i3, i3 + 3);
  }
  spin[DOT * 3] = 9; spin[DOT * 3 + 2] = 4;
  layoutRibbon();
}

let ribbon = [];
function layoutRibbon() {
  ribbon = [];
  const portrait = P.portrait;
  const W = portrait ? 2.3 : 1.75, H = W * 9 / 16;
  const camZ = -9.5;
  for (let k = 0; k < 5; k++) {
    const i = PROJ0 + k;
    let x, y, z, ry, rx;
    if (!portrait) {
      const R = 8, a = (k - 2) * ((W + 0.32) / R);
      x = Math.sin(a) * R; z = camZ - 10 + R * (1 - Math.cos(a)); y = floorY + 1.45 + H * 0.5; ry = -a; rx = Math.PI / 2;
    } else {
      // phones: a vertical ribbon on the left, labels ride on the right
      const visHalfW = 12.5 * Math.tan((P.fovEnd * Math.PI) / 360) * (P.w / P.h);
      const R = 11, a = (k - 2) * ((H + 0.36) / R);
      x = -visHalfW + 0.3 + W / 2 + (k % 2 ? 0.12 : 0); y = floorY + 3.45 - Math.sin(a) * R; z = camZ - 12.5 + R * (1 - Math.cos(a)); ry = 0.12; rx = Math.PI / 2 + a;
    }
    ribbon.push({ x, y, z, rx, ry });
    home[i * 3] = x; home[i * 3 + 1] = y; home[i * 3 + 2] = z;
    homeRot[i * 3] = rx; homeRot[i * 3 + 1] = ry; homeRot[i * 3 + 2] = 0;
    size[i * 3] = W; size[i * 3 + 1] = 0.035; size[i * 3 + 2] = H;
    seed[i] = 50 + k; state[i] = 2;
    pos[i * 3] = x; pos[i * 3 + 1] = floorY - 4; pos[i * 3 + 2] = z + 2;
    rot[i * 3] = 0; rot[i * 3 + 1] = ry; rot[i * 3 + 2] = (k - 2) * 0.4;
  }
}
build();

// ---------- renderer ----------
const R = createRenderer(canvas, { maxInstances: COUNT, shadowSize: P.shadow });
if (!R) {
  root.classList.add('no-gl');
} else {
  root.classList.add('has-gl');
  root.classList.toggle('is-portrait', P.portrait);
  document.fonts.load("400 20px 'Geist Mono'").then(() => R.setCardTexture(makeCardTexture(P.phone ? 0.7 : 1)));
  makeProjectAtlas(P.phone ? 640 : 1024, P.phone ? 'intro' : 'full').then((cv) => R.setAtlas(cv));
}

// ---------- camera ----------
const cam = { pos: [0, 0, 20], tgt: [0, 0, 0], fov: 30, D: 20 };
function fitDistance() {
  const asp = P.w / P.h;
  const t = Math.tan((P.fovStart * Math.PI) / 360);
  const nameW = L.maxX - L.minX;
  const dw = (nameW / (P.portrait ? 0.84 : 0.88)) / (2 * t * asp);
  const dh = (nameH / (P.portrait ? 0.5 : 0.42)) / (2 * t);
  return Math.max(dw, dh);
}
cam.D = fitDistance();

const sc = { dolly: 0, riffle: 0, ribbon: 0, grid: 1 };
const pointer = { x: 0, y: 0, nx: 0, ny: 0, wx: 0, wy: 0, vx: 0, vy: 0, active: 0, target: 0, has: false };
const view = { yaw: 0, pitch: 0 };

function bez(a, b, c, d, t) {
  const u = 1 - t;
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
}
function cameraAt(time) {
  const d = sc.dolly;
  const D = cam.D;
  const visH = 2 * D * Math.tan((P.fovStart * Math.PI) / 360);
  const ty = nameCY - visH * (P.portrait ? 0.0 : 0.035);
  const idle = reduced ? 0 : 1;
  const yaw = view.yaw + Math.sin(time * 0.17) * 0.035 * idle;
  const pitch = view.pitch + Math.sin(time * 0.23) * 0.012 * idle;
  const p0 = [Math.sin(yaw) * D, ty + D * (0.15 + pitch), Math.cos(yaw) * D];
  if (reduced && d === 0) {
    // composed still: a three-quarter view so the stacks read as cards
    const k = P.portrait ? 0.16 : 0.36, far = P.portrait ? 1.12 : 1;
    p0[0] = D * k * far; p0[1] = ty + D * 0.2 * far; p0[2] = D * 0.95 * far;
  }
  const portrait = P.portrait;
  const pEnd = portrait ? [0, floorY + 4.4, -9.5] : [0, floorY + 2.75, -9.5];
  const mid = [nameCX * 0 + 0.35, nameCY + nameH * 0.1, 0.9];
  cam.pos = [
    bez(p0[0], p0[0] * 0.4 + 0.6, mid[0], pEnd[0], d),
    bez(p0[1], p0[1] - 0.2, mid[1], pEnd[1], d),
    bez(p0[2], D * 0.45, mid[2] + 2.5, pEnd[2], d),
  ];
  const t0 = [0, ty, 0];
  const tEnd = portrait ? [0, floorY + 4.4, -30] : [0, floorY + 1.35, -30];
  const lt = gsap.parseEase('power2.inOut')(Math.min(1, d * 1.25));
  cam.tgt = [t0[0] + (tEnd[0] - t0[0]) * lt, t0[1] + (tEnd[1] - t0[1]) * lt, t0[2] + (tEnd[2] - t0[2]) * lt];
  cam.fov = P.fovStart + (P.fovEnd - P.fovStart) * gsap.parseEase('power3.inOut')(d);
}

// ---------- pointer: a hand through the deck ----------
function setPointer(cx, cy) {
  pointer.nx = (cx / P.w) * 2 - 1;
  pointer.ny = 1 - (cy / P.h) * 2;
  pointer.has = true;
  pointer.target = 1;
}
addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') setPointer(e.clientX, e.clientY); }, { passive: true });
document.addEventListener('pointerleave', () => { pointer.target = 0; });
addEventListener('blur', () => { pointer.target = 0; });
addEventListener('touchstart', (e) => { const t = e.touches[0]; setPointer(t.clientX, t.clientY); }, { passive: true });
addEventListener('touchmove', (e) => { const t = e.touches[0]; setPointer(t.clientX, t.clientY); }, { passive: true });
addEventListener('touchend', () => { pointer.target = 0; }, { passive: true });

function pointerToWorld() {
  // ray from the camera through the pointer, intersected with the plane z = 0.1
  const f = norm(sub(cam.tgt, cam.pos));
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const t = Math.tan((cam.fov * Math.PI) / 360);
  const asp = P.w / P.h;
  const dir = norm([
    f[0] + r[0] * pointer.nx * t * asp + u[0] * pointer.ny * t,
    f[1] + r[1] * pointer.nx * t * asp + u[1] * pointer.ny * t,
    f[2] + r[2] * pointer.nx * t * asp + u[2] * pointer.ny * t,
  ]);
  if (Math.abs(dir[2]) < 1e-4) return null;
  const k = (0.1 - cam.pos[2]) / dir[2];
  if (k <= 0) return null;
  return [cam.pos[0] + dir[0] * k, cam.pos[1] + dir[1] * k];
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// ---------- simulation step ----------
const projScale = new Float32Array(5);
let settledCount = 0;
let glow = 0;
let lastKick = 0;
const wordInPlace = L.words.map(() => 0);

function step(time, dt) {
  // pointer world position, smoothed, with velocity for scatter impulses
  pointer.active += (pointer.target - pointer.active) * Math.min(1, dt * 6);
  const pw = pointer.has ? pointerToWorld() : null;
  if (pw) {
    const nx = pointer.wx + (pw[0] - pointer.wx) * Math.min(1, dt * 18);
    const ny = pointer.wy + (pw[1] - pointer.wy) * Math.min(1, dt * 18);
    pointer.vx = (nx - pointer.wx) / Math.max(dt, 1e-3);
    pointer.vy = (ny - pointer.wy) / Math.max(dt, 1e-3);
    pointer.wx = nx; pointer.wy = ny;
  }
  const handR = (P.portrait ? 1.05 : 1.25) * (1 - sc.dolly);
  const hand = pointer.active * (1 - Math.min(1, sc.dolly * 3));
  // camera xy during the dolly, for the riffle
  const rif = sc.riffle;
  const cx = cam.pos[0], cy = cam.pos[1];

  // idle re-sort: every so often the top of one stack pops and drops back in
  if (!reduced && time - lastKick > 0.55 && time > 4.2 && sc.dolly < 0.05) {
    lastKick = time;
    const keys = [...columns.keys()];
    const ids = columns.get(keys[(rnd() * keys.length) | 0]);
    for (let k = 0; k < Math.min(4, ids.length); k++) {
      const i = ids[k];
      if (state[i] !== 2) continue;
      vel[i * 3 + 1] += 2.6 - k * 0.5;
      vel[i * 3 + 2] += 0.5;
      avel[i * 3] += (rnd() - 0.3) * 9;
      avel[i * 3 + 2] += (rnd() - 0.5) * 5;
    }
  }

  let settled = 0;
  for (let w = 0; w < wordInPlace.length; w++) wordInPlace[w] = 0;
  for (let i = 0; i < COUNT; i++) {
    const i3 = i * 3;
    const isProj = i >= PROJ0;
    if (!isProj && state[i] === 0) {
      if (time >= release[i]) state[i] = 1; else continue;
    }
    if (state[i] === 1) {
      const i9 = i * 9;
      let u = (time - release[i]) / dur[i];
      if (u >= 1) {
        // hand off to the spring with the path's exit momentum
        state[i] = 2;
        const e = [home[i3], home[i3 + 1] + 0.32, home[i3 + 2] + 0.5];
        pos[i3] = e[0]; pos[i3 + 1] = e[1]; pos[i3 + 2] = e[2];
        vel[i3] = 3 * (e[0] - path[i9 + 6]) / dur[i] * 0.5;
        vel[i3 + 1] = 3 * (e[1] - path[i9 + 7]) / dur[i] * 0.5;
        vel[i3 + 2] = 3 * (e[2] - path[i9 + 8]) / dur[i] * 0.5;
        avel[i3] = -spin[i3] * 0.35; avel[i3 + 1] = -spin[i3 + 1] * 0.35; avel[i3 + 2] = -spin[i3 + 2] * 0.35;
        rot[i3] = homeRot[i3] + spin[i3] * 0.08; rot[i3 + 1] = homeRot[i3 + 1] + spin[i3 + 1] * 0.08; rot[i3 + 2] = homeRot[i3 + 2] + spin[i3 + 2] * 0.08;
      } else {
        const ue = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        const us = ue * 0.85 + u * 0.15;
        const e0 = home[i3], e1 = home[i3 + 1] + 0.32, e2 = home[i3 + 2] + 0.5;
        pos[i3] = bez(path[i9], path[i9 + 3], path[i9 + 6], e0, us);
        pos[i3 + 1] = bez(path[i9 + 1], path[i9 + 4], path[i9 + 7], e1, us);
        pos[i3 + 2] = bez(path[i9 + 2], path[i9 + 5], path[i9 + 8], e2, us);
        const tumble = (1 - us);
        rot[i3] = homeRot[i3] + spin[i3] * tumble * 1.1 + spin[i3] * 0.08;
        rot[i3 + 1] = homeRot[i3 + 1] + spin[i3 + 1] * tumble + spin[i3 + 1] * 0.08;
        rot[i3 + 2] = homeRot[i3 + 2] + spin[i3 + 2] * tumble + spin[i3 + 2] * 0.08;
        continue;
      }
    }
    // spring toward (home + interaction offsets)
    let tx = home[i3], ty = home[i3 + 1], tz = home[i3 + 2];
    let trx = homeRot[i3], trY = homeRot[i3 + 1], trz = homeRot[i3 + 2];
    let k = 150, c = 13, ka = 170, ca = 15;
    if (isProj) {
      const kk = i - PROJ0;
      const q = Math.min(1, Math.max(0, sc.ribbon * 1.55 - kk * 0.11));
      const e = gsap.parseEase('settle')(q);
      tx = home[i3]; ty = floorY - 3.2 + (home[i3 + 1] - floorY + 3.2) * e; tz = home[i3 + 2] + 2.5 * (1 - e);
      trx = homeRot[i3] * e; trY = homeRot[i3 + 1]; trz = (kk - 2) * 0.5 * (1 - e);
      k = 60; c = 10.5; ka = 50; ca = 9;
      const sz = Math.min(1, q * 6);
      size[i3 + 1] = 0.035;
      projScale[kk] = sz;
    } else {
      if (hand > 0.001) {
        const dx = home[i3] - pointer.wx, dy = home[i3 + 1] - pointer.wy;
        const d = Math.hypot(dx, dy);
        if (d < handR) {
          const f = (1 - d / handR); const f2 = f * f * (3 - 2 * f) * hand;
          const ux = dx / (d + 1e-3), uy = dy / (d + 1e-3);
          tx += ux * f2 * 0.3; ty += f2 * 0.22 + uy * f2 * 0.1; tz += f2 * 0.9;
          trx += -f2 * 0.42; trz += ux * f2 * 0.35; trY += ux * f2 * 0.3;
          const imp = f2 * dt * 0.9;
          vel[i3] += pointer.vx * imp; vel[i3 + 1] += pointer.vy * imp;
        }
      }
      if (rif > 0.001) {
        // riffle aside from the camera's path as it passes through the name
        const dx = home[i3] - cx, dy = home[i3 + 1] - cy;
        const side = dx >= 0 ? 1 : -1;
        const near = Math.exp(-Math.abs(dx) / (P.portrait ? 2.2 : 3.4));
        const r = Math.min(1, Math.max(0, rif * 1.5 - (1 - near) * 0.5));
        const re = r * r * (3 - 2 * r);
        const push = P.portrait ? 0.35 + near * 0.9 : 0.8 + near * 1.7;
        tx += side * re * push;
        ty += dy * re * 0.3 + re * 0.2;
        tz += re * (0.4 + (seed[i] % 1.3) * 0.8);
        trz += -side * re * (0.8 + near * 0.9);
        trY += side * re * 0.9;
        trx += re * ((seed[i] % 1) - 0.5) * 2.2;
      }
    }
    const kx = tx - pos[i3], ky = ty - pos[i3 + 1], kz = tz - pos[i3 + 2];
    vel[i3] += (kx * k - vel[i3] * c) * dt;
    vel[i3 + 1] += (ky * k - vel[i3 + 1] * c) * dt;
    vel[i3 + 2] += (kz * k - vel[i3 + 2] * c) * dt;
    pos[i3] += vel[i3] * dt; pos[i3 + 1] += vel[i3 + 1] * dt; pos[i3 + 2] += vel[i3 + 2] * dt;
    // landing: a card can't sink into the one below it; it bounces a little
    if (!isProj && pos[i3 + 1] < ty - 0.002 && hand < 0.01 && rif < 0.01) {
      pos[i3 + 1] = ty - 0.002;
      if (vel[i3 + 1] < 0) vel[i3 + 1] *= -0.22;
    }
    avel[i3] += ((trx - rot[i3]) * ka - avel[i3] * ca) * dt;
    avel[i3 + 1] += ((trY - rot[i3 + 1]) * ka - avel[i3 + 1] * ca) * dt;
    avel[i3 + 2] += ((trz - rot[i3 + 2]) * ka - avel[i3 + 2] * ca) * dt;
    rot[i3] += avel[i3] * dt; rot[i3 + 1] += avel[i3 + 1] * dt; rot[i3 + 2] += avel[i3 + 2] * dt;
    if (!isProj) {
      const off = Math.abs(home[i3] - pos[i3]) + Math.abs(home[i3 + 1] - pos[i3 + 1]) + Math.abs(home[i3 + 2] - pos[i3 + 2]);
      if (off < 0.03) {
        settled++;
        if (i < N) wordInPlace[L.cards[i].word]++;
      }
    }
  }
  settledCount = settled;
}
function writeInstances(time) {
  for (let i = 0; i < COUNT; i++) {
    const o = i * FLOATS, i3 = i * 3;
    const parked = i < PROJ0 && state[i] === 0;
    inst[o] = pos[i3]; inst[o + 1] = pos[i3 + 1]; inst[o + 2] = pos[i3 + 2];
    inst[o + 3] = rot[i3]; inst[o + 4] = rot[i3 + 1]; inst[o + 5] = rot[i3 + 2];
    let s = parked ? 0 : 1;
    if (i >= PROJ0) s = projScale[i - PROJ0];
    inst[o + 6] = size[i3] * s; inst[o + 7] = size[i3 + 1] * s; inst[o + 8] = size[i3 + 2] * s;
    inst[o + 9] = seed[i];
    inst[o + 10] = i < N ? 0 : i === DOT ? 1 : 2 + (i - PROJ0);
    inst[o + 11] = i === DOT ? glow : 0;
  }
}
// ---------- overlays synced to the scene ----------
const notes = $('[data-notes]');
const noteEls = L.words.map((w, k) => {
  const el = document.createElement('p');
  el.className = 'note';
  el.innerHTML = `<span class="note__rule" aria-hidden="true"></span><span class="note__k">STACK ${String.fromCharCode(65 + k)}</span><span class="note__v" data-v>0000 / ${String(w.ids.length).padStart(4, '0')}</span>`;
  notes.append(el);
  return { el, v: el.querySelector('[data-v]'), last: -1, total: w.ids.length, w };
});
const counter = $('[data-count]');
const labels = $$('[data-label]');
const h1 = $('[data-name]');
let lastCount = -1;

function syncOverlays(proj, viewM) {
  const W = P.w, H = P.h;
  noteEls.forEach((n, k) => {
    const w = n.w;
    const a = project(proj, viewM, [w.wx0 - nameCX, w.wyTop, 0.15], W, H);
    const b = project(proj, viewM, [w.wx1 - nameCX, w.wyTop, 0.15], W, H);
    n.el.style.transform = `translate3d(${a.x.toFixed(1)}px, ${a.y.toFixed(1)}px, 0)`;
    n.el.style.setProperty('--w', `${Math.max(0, b.x - a.x).toFixed(1)}px`);
    const v = wordInPlace[k];
    if (v !== n.last) {
      n.last = v;
      n.v.textContent = `${String(v).padStart(4, '0')} / ${String(n.total).padStart(4, '0')}`;
      n.el.classList.toggle('is-full', v === n.total);
    }
  });
  if (settledCount !== lastCount) {
    lastCount = settledCount;
    counter.textContent = `${String(settledCount).padStart(4, '0')} / ${String(N).padStart(4, '0')}`;
  }
  // h1 stays real text, laid exactly over the stacked name
  const tl = project(proj, viewM, [L.minX - nameCX, L.maxY, 0.1], W, H);
  const br = project(proj, viewM, [L.maxX - nameCX, L.minY, 0.1], W, H);
  h1.style.setProperty('--x', `${tl.x}px`);
  h1.style.setProperty('--y', `${tl.y}px`);
  h1.style.setProperty('--nw', `${Math.max(1, br.x - tl.x)}px`);
  h1.style.setProperty('--nh', `${Math.max(1, br.y - tl.y)}px`);
  // project labels ride under their cards
  labels.forEach((el, k) => {
    const r = ribbon[k];
    const i = PROJ0 + k;
    const hw = size[i * 3] / 2, hh = size[i * 3 + 2] / 2;
    const cosY = Math.cos(rot[i * 3 + 1]), sinY = Math.sin(rot[i * 3 + 1]);
    const sideK = P.portrait ? 1 : -1;
    const px = pos[i * 3] + sideK * hw * cosY, pz = pos[i * 3 + 2] - sideK * hw * sinY;
    const p = project(proj, viewM, [px, pos[i * 3 + 1] - (P.portrait ? 0 : hh), pz], W, H);
    el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`;
    el.style.opacity = p.behind ? 0 : '';
  });
}

// ---------- frame loop ----------
let raf = 0, last = 0, t0 = 0, running = false;
let proj = perspective(0.5, 1, 0.1, 200), viewM = lookAt([0, 0, 10], [0, 0, 0]);

function resize() {
  const w = Math.round(P.w * P.dpr), h = Math.round(P.h * P.dpr);
  canvas.style.width = `${P.w}px`; canvas.style.height = `${P.h}px`;
  R && R.resize(w, h);
}

function render(time) {
  cameraAt(time);
  proj = perspective((cam.fov * Math.PI) / 180, P.w / P.h, 0.08, 120);
  viewM = lookAt(cam.pos, cam.tgt);
  writeInstances(time);
  const dd = sc.dolly;
  const fog = [(cam.D * 0.95 + 2) * (1 - dd) + 13 * dd, (cam.D * 1.9 + 14) * (1 - dd) + 38 * dd];
  const bounds = [-16, -32, 32, 40];
  R.draw({ data: inst, count: COUNT, proj, view: viewM, cam: cam.pos, bg: BG, fog, floorY, bounds, time, grid: sc.grid });
  syncOverlays(proj, viewM);
}

function frame(now) {
  raf = requestAnimationFrame(frame);
  if (!t0) t0 = now;
  const time = FREEZE !== null ? FREEZE : (now - t0) / 1000;
  let dt = Math.min(1 / 30, (now - (last || now)) / 1000) || 1 / 60;
  last = now;
  view.yaw += ((pointer.has ? pointer.nx * 0.07 : 0) - view.yaw) * Math.min(1, dt * 2.5);
  view.pitch += ((pointer.has ? -pointer.ny * 0.025 : 0) - view.pitch) * Math.min(1, dt * 2.5);
  glow *= Math.pow(0.02, dt);
  if (FREEZE !== null) {
    // deterministic capture: simulate up to the frozen time once
    if (!frame.done) { simulateTo(FREEZE); frame.done = true; }
  } else {
    const sub = dt > 1 / 70 ? 2 : 1;
    for (let s = 0; s < sub; s++) step(time, dt / sub);
  }
  if (state[DOT] === 2 && !frame.dotLanded) { frame.dotLanded = true; glow = 1; root.classList.add('is-sorted'); }
  render(time);
}
function simulateTo(T) {
  const h = 1 / 120;
  for (let t = 0; t < T; t += h) step(t, h);
}

function start() {
  if (running || !R) return;
  running = true; last = 0;
  raf = requestAnimationFrame(frame);
}
function stop() {
  running = false;
  cancelAnimationFrame(raf);
}

// ---------- intro typography ----------
function intro() {
  const kick = SplitText.create('[data-kicker] span', { type: 'chars', mask: 'chars' });
  const line = SplitText.create('[data-line]', { type: 'words,lines', mask: 'lines' });
  const tl = gsap.timeline({ defaults: { ease: 'cine' } });
  tl.from('[data-bar] > *', { yPercent: -120, autoAlpha: 0, duration: 0.9, stagger: 0.08 }, 0.1)
    .from(kick.chars, { yPercent: 110, duration: 0.7, stagger: 0.012 }, 0.35)
    .from('[data-notes]', { autoAlpha: 0, duration: 0.6 }, 0.6)
    .from(line.words, { yPercent: 105, duration: 0.9, stagger: 0.03 }, 2.55)
    .from('[data-cta] > *', { y: 18, autoAlpha: 0, duration: 0.8, stagger: 0.08 }, 2.85)
    .from('[data-hint]', { autoAlpha: 0, duration: 0.8 }, 3.4);
  return tl;
}

// ---------- scroll sequence ----------
function scrollSequence() {
  const capA = SplitText.create('[data-cap-a]', { type: 'chars,words', mask: 'chars' });
  const capB = SplitText.create('[data-cap-b]', { type: 'chars,words', mask: 'chars' });
  gsap.set(capA.chars, { yPercent: 110 });
  gsap.set(capB.chars, { yPercent: 110 });
  gsap.set(labels, { autoAlpha: 0 });
  const tl = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: { trigger: track, start: 'top top', end: 'bottom bottom', scrub: 1.1 },
  });
  tl.to(sc, { dolly: 1, duration: 1, ease: 'power1.inOut' }, 0)
    .to(sc, { riffle: 1, duration: 0.34, ease: 'power2.inOut' }, 0.4)
    .to(sc, { ribbon: 1, duration: 0.36, ease: 'power1.out' }, 0.62)
    .to(sc, { grid: 0.4, duration: 0.3 }, 0.2)
    .to('[data-hero-ui]', { autoAlpha: 0, y: -40, duration: 0.14, ease: 'power2.in' }, 0.02)
    .to('[data-notes]', { autoAlpha: 0, duration: 0.1 }, 0.08)
    .to(capA.chars, { yPercent: 0, duration: 0.1, stagger: 0.004, ease: 'power3.out' }, 0.14)
    .to(capA.chars, { yPercent: -110, duration: 0.1, stagger: 0.003, ease: 'power3.in' }, 0.5)
    .to(capB.chars, { yPercent: 0, duration: 0.12, stagger: 0.005, ease: 'power3.out' }, 0.7)
    .to('[data-chapter]', { '--p': 1, duration: 1 }, 0)
    .to(labels, { autoAlpha: 1, duration: 0.1, stagger: 0.04 }, 0.82)
    .to('[data-end]', { autoAlpha: 1, y: 0, duration: 0.12 }, 0.86);
  const chapters = ['01 INTAKE', '02 RIFFLE', '03 OUTPUT'];
  const chapterEl = $('[data-chapter-text]');
  ScrollTrigger.create({
    trigger: track, start: 'top top', end: 'bottom bottom',
    onUpdate: (self) => {
      const c = chapters[self.progress < 0.3 ? 0 : self.progress < 0.66 ? 1 : 2];
      if (chapterEl.textContent !== c) chapterEl.textContent = c;
    },
  });
}

// ---------- boot ----------
async function boot() {
  resize();
  if (!R) return;
  if (reduced) {
    root.classList.add('is-reduced');
    for (let i = 0; i < COUNT; i++) {
      const i3 = i * 3;
      state[i] = 2;
      pos[i3] = home[i3]; pos[i3 + 1] = home[i3 + 1]; pos[i3 + 2] = home[i3 + 2];
      rot[i3] = homeRot[i3]; rot[i3 + 1] = homeRot[i3 + 1]; rot[i3 + 2] = homeRot[i3 + 2];
    }
    settledCount = N;
    L.words.forEach((w, k) => { wordInPlace[k] = w.ids.length; });
    render(0);
    addEventListener('resize', () => { Object.assign(P, { w: innerWidth, h: innerHeight }); cam.D = fitDistance(); resize(); render(0); });
    return;
  }
  intro();
  scrollSequence();
  start();
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  addEventListener('resize', () => {
    // the card layout is fixed at load; only the camera refits
    Object.assign(P, { w: innerWidth, h: innerHeight });
    cam.D = fitDistance();
    resize();
    ScrollTrigger.refresh();
  });
  // expose a tiny probe for the verification script
  window.__sorter = { get settled() { return settledCount; }, total: N, count: COUNT };
}
boot();
