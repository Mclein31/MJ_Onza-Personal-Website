// ink.js — INK IN WATER hero. Draws the real h1 into an offscreen canvas as the target the ink
// keeps finding its way back to, runs the intro bloom, the pointer/finger stir, the scroll sink,
// and pauses whenever the tank is off-screen or the tab is hidden.
import { createFluid } from './fluid.js';

const root = document.documentElement;
const hero = document.querySelector('[data-hero]');
const canvas = hero.querySelector('[data-tank]');
const nameEl = hero.querySelector('[data-name]');
const words = [...nameEl.querySelectorAll('[data-word]')];
const dotEl = nameEl.querySelector('[data-dot]');
const zoneEls = [...hero.querySelectorAll('[data-zone]')];
const hintText = hero.querySelector('[data-hint-text]');
const mqReduce = matchMedia('(prefers-reduced-motion: reduce)');
const coarse = matchMedia('(pointer: coarse)').matches;

const QUALITY = {
  desk: { simArea: 24000, dyeArea: 700000, iterations: 22, dprMax: 1.5 },
  phone: { simArea: 10000, dyeArea: 330000, iterations: 14, dprMax: 1.5 },
};

const state = { ready: false, frames: 0, fps: 0, mode: 'init', sink: 0, dpr: 1, quality: null };
window.__ink = state;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const rand = mulberry(7);
function mulberry (a) { return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

let fluid;
let W = 0, H = 0;
let q;
let zones = [];
let drops = [];
let dot = { x: 0.9, y: 0.3, r: 0.02 };
let nameBox = { x0: 0, x1: 1, y0: 0, y1: 1 };
let scale = 1; // letter size relative to the 1440px desktop name: small letters get gentler water
let introStart = 0;
let introDone = false;
let clock = 0;
const targetCanvas = document.createElement('canvas');

// ---------- the name, drawn where the h1 really sits ----------
function textRect (node) {
  const r = document.createRange();
  r.selectNodeContents(node);
  const rects = r.getClientRects();
  return rects[0] || node.getBoundingClientRect();
}

function buildTarget () {
  const { dyeW, dyeH } = fluid.size;
  targetCanvas.width = dyeW;
  targetCanvas.height = dyeH;
  const ctx = targetCanvas.getContext('2d');
  const hr = hero.getBoundingClientRect();
  const sx = dyeW / hr.width;
  const sy = dyeH / hr.height;
  const fsCss = parseFloat(getComputedStyle(nameEl).fontSize);
  scale = clamp(fsCss / 300, 0.3, 1.25);
  const fs = fsCss * sx;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, dyeW, dyeH);
  ctx.font = `400 ${fs}px Anton`;
  ctx.textBaseline = 'alphabetic';
  const m = ctx.measureText('MCLEIN');
  const asc = m.fontBoundingBoxAscent ?? fs * 1.18;
  const desc = m.fontBoundingBoxDescent ?? fs * 0.33;
  const blur = Math.max(0.6, fs * 0.006);
  if ('filter' in ctx) ctx.filter = `blur(${blur.toFixed(2)}px)`;
  ctx.globalCompositeOperation = 'lighter';

  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  const baselineOf = (r) => (r.top - hr.top) * sy + (r.height * sy) * (asc / (asc + desc));
  ctx.fillStyle = 'rgb(255,0,0)';
  for (const w of words) {
    const r = textRect(w);
    const x = (r.left - hr.left) * sx;
    const base = baselineOf(r);
    const text = w.textContent.toUpperCase();
    ctx.fillText(text, x, base);
    const mm = ctx.measureText(text);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x + mm.width);
    y0 = Math.min(y0, base - mm.actualBoundingBoxAscent); y1 = Math.max(y1, base);
  }

  // the period after ONZA becomes a round orange dot of ink
  const dr = textRect(dotEl);
  const pm = ctx.measureText('.');
  const base = baselineOf(dr);
  const gx = (dr.left - hr.left) * sx;
  const gw = (pm.actualBoundingBoxRight ?? fs * 0.12) + (pm.actualBoundingBoxLeft ?? 0);
  const gh = (pm.actualBoundingBoxAscent ?? fs * 0.12) + (pm.actualBoundingBoxDescent ?? 0);
  const cx = gx + ((pm.actualBoundingBoxRight ?? gw) - (pm.actualBoundingBoxLeft ?? 0)) / 2 + gw * 0.12;
  const rad = Math.max(gw, gh) * 0.56;
  const cy = base - rad * 0.98;
  ctx.fillStyle = 'rgb(0,255,0)';
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.fill();
  ctx.filter = 'none';
  ctx.globalCompositeOperation = 'source-over';

  fluid.setTarget(targetCanvas);
  dot = { x: cx / dyeW, y: 1 - cy / dyeH, r: rad / dyeH };
  nameBox = { x0: x0 / dyeW, x1: x1 / dyeW, y0: 1 - y1 / dyeH, y1: 1 - y0 / dyeH };

  // intro drops: points inside the letters, spread left to right, released in a loose cascade
  const img = ctx.getImageData(0, 0, dyeW, dyeH).data;
  const n = q.phone ? 16 : 26;
  drops = [];
  for (let k = 0; k < n; k++) {
    const bx0 = x0 + ((x1 - x0) * k) / n;
    const bw = (x1 - x0) / n;
    for (let tries = 0; tries < 400; tries++) {
      const px = Math.floor(bx0 + rand() * bw);
      const py = Math.floor(y0 + rand() * (y1 - y0));
      if (img[(py * dyeW + px) * 4] > 200) {
        // each drop lands inside a letter, falling in from a little above it
        const ex = px / dyeW, ey = 1 - py / dyeH;
        const fall = (0.16 + rand() * 0.16) * (0.55 + 0.45 * scale);
        drops.push({ ex, ey, sx: ex + (rand() - 0.5) * 0.04, sy: ey + fall, t: 0.02 + Math.pow(rand(), 1.3) * 1.15, life: 0.5 + rand() * 0.25, s: 0.65 + rand() * 0.6 });
        break;
      }
    }
  }
}

function measureZones () {
  const hr = hero.getBoundingClientRect();
  zones = zoneEls.map((el) => {
    const r = el.getBoundingClientRect();
    const pad = 6;
    return [
      (r.left - pad - hr.left) / hr.width,
      1 - (r.bottom + pad - hr.top) / hr.height,
      (r.right + pad - hr.left) / hr.width,
      1 - (r.top - pad - hr.top) / hr.height,
    ];
  });
}

// ---------- the simulation's knobs over time ----------
function params (t, dt) {
  // small (phone) letters resolve a little sooner so the name reads by ~2.5 s
  const end = 2.65 - 0.3 * (1 - scale);
  const intro = introDone ? 1 : smooth(0.45, end, t);
  const sinkK = smooth(0.0, 0.3, state.sink);
  const p = {
    time: clock,
    iterations: q.iterations,
    curl: (introDone ? 0.8 : 0.8 + (8 + 12 * scale) * (1 - smooth(1.2, end + 0.4, t))) + 12 * sinkK,
    current: 0.34 * (0.25 + 0.75 * scale) * (1 - 0.4 * sinkK),
    gravity: 210 * state.sink,
    floor: 1 - 0.1 * sinkK,
    velDiss: 0.45 + 0.6 * (1 - scale),
    dyeDiss: 0.0,
    reveal: introDone ? -1 : 1.05 - 1.4 * easeInOut(smooth(0.5, end - 0.2, t)),
    oReveal: introDone ? 1 : smooth(2.25, 3.0, t),
    rateIn: (0.3 + 1.7 * intro) * (1 + 1.1 * (1 - scale)) * (1 - sinkK),
    rateOut: (0.14 + 0.62 * intro) * (1 - sinkK) + 0.03 * sinkK,
    hold: (introDone ? 0.035 : 0.035 * intro) * (1 + 0.6 * (1 - scale)) * (1 - sinkK),
    oRateIn: 5 * (1 - sinkK),
    oRateOut: (introDone ? 8 : 3.2) * (1 - sinkK) + 0.15 * sinkK,
    marble: 0.42,
  };
  return p;
}

// ---------- input: the pointer and the finger stir the water ----------
const pointer = { x: 0, y: 0, px: 0, py: 0, active: false, moved: false, last: 0, turn: 0, dx0: 0, dy0: 0 };
function toUV (clientX, clientY) {
  const r = hero.getBoundingClientRect();
  return { x: (clientX - r.left) / r.width, y: 1 - (clientY - r.top) / r.height, inside: clientY >= r.top && clientY <= r.bottom };
}
function moveTo (clientX, clientY, fresh) {
  const p = toUV(clientX, clientY);
  if (!p.inside) { pointer.active = false; return; }
  if (fresh || !pointer.active) { pointer.px = p.x; pointer.py = p.y; }
  pointer.x = p.x; pointer.y = p.y;
  pointer.active = true; pointer.moved = true; pointer.last = performance.now();
}
window.addEventListener('pointermove', (e) => { if (e.pointerType !== 'touch') moveTo(e.clientX, e.clientY, false); }, { passive: true });
document.addEventListener('pointerleave', () => { pointer.active = false; });
window.addEventListener('touchstart', (e) => {
  const t = e.touches[0]; if (!t) return;
  moveTo(t.clientX, t.clientY, true);
  if (pointer.active && fluid && state.mode === 'live') {
    // a tap gives the water a soft twist
    fluid.splatVelocity(pointer.x, pointer.y, 0, 0, 0.07, (rand() > 0.5 ? 1 : -1) * 70);
    wake();
  }
}, { passive: true });
window.addEventListener('touchmove', (e) => { const t = e.touches[0]; if (t) moveTo(t.clientX, t.clientY, false); }, { passive: true });
window.addEventListener('touchend', () => { pointer.active = false; }, { passive: true });

function applyPointer (dt) {
  if (!pointer.moved) return;
  pointer.moved = false;
  const { simW, simH } = fluid.size;
  const dx = pointer.x - pointer.px;
  const dy = pointer.y - pointer.py;
  pointer.px = pointer.x; pointer.py = pointer.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-5) return;
  const k = 1 / Math.max(dt, 1 / 120);
  let vx = dx * k * simW * 0.85;
  let vy = dy * k * simH * 0.85;
  const sp = Math.hypot(vx, vy);
  const max = 420;
  if (sp > max) { vx *= max / sp; vy *= max / sp; }
  // turning direction of the stroke curls the wake around the cursor
  const cross = pointer.dx0 * dy - pointer.dy0 * dx;
  pointer.turn = pointer.turn * 0.8 + Math.sign(cross) * 0.2;
  pointer.dx0 = dx; pointer.dy0 = dy;
  const r = 0.045 + 0.015 * scale;
  fluid.splatVelocity(pointer.x, pointer.y, vx, vy, r, pointer.turn * Math.min(sp, max) * 0.22);
}

// an unseen hand: a slow eddy that wanders through the name when nobody is stirring
function applyWander (t, dt) {
  const idle = (performance.now() - pointer.last) / 1000;
  const on = smooth(3.5, 6, idle) * (introDone ? 1 : 0);
  if (on < 0.01 || state.sink > 0.2) return;
  const cycle = 9.5;
  const ph = (t % cycle) / cycle;
  const env = Math.sin(Math.PI * smooth(0.0, 0.55, ph)) * on;
  if (env < 0.02) return;
  const a = t * 0.31;
  const cx = nameBox.x0 + (nameBox.x1 - nameBox.x0) * (0.5 + 0.48 * Math.sin(a * 0.9 + Math.floor(t / cycle) * 2.1));
  const cy = nameBox.y0 + (nameBox.y1 - nameBox.y0) * (0.5 + 0.42 * Math.sin(a * 1.7 + 1.3));
  const tx = 0.9 * Math.cos(a * 0.9) , ty = 1.4 * Math.cos(a * 1.7 + 1.3);
  const { simW } = fluid.size;
  const s = 0.035 * simW * env * scale;
  fluid.splatVelocity(cx, cy, tx * s, ty * s, 0.09 * (0.5 + 0.5 * scale), 4 * env * scale * Math.sin(a));
}

// ---------- intro: drops of ink bloom, then condense into the name ----------
function applyIntro (t, dt) {
  if (introDone) return;
  const { simH } = fluid.size;
  for (const d of drops) {
    const u = (t - d.t) / d.life;
    if (u < 0 || u > 1) continue;
    // the drop slows as it sinks; its head sheds ink and drags a vortex ring behind it
    const e = 1 - Math.pow(1 - u, 2);
    const x = d.sx + (d.ex - d.sx) * e;
    const y = d.sy + (d.ey - d.sy) * e;
    const r = (q.phone ? 0.012 : 0.012) * d.s * (0.6 + 0.4 * scale);
    fluid.splatDye(x, y, 0.5 * d.s * (1 - u * 0.6) * (60 * dt), 0, r);
    const speed = ((d.sy - d.ey) / d.life) * 2 * (1 - u) * simH;
    fluid.splatVelocity(x, y, (d.ex - d.sx) / d.life * simH, -speed, r * 1.35, 0);
  }
  // a thin thread of orange ink finds its way to the dot
  if (t > 1.45 && t < 2.75) {
    const u = easeInOut(smooth(1.45, 2.6, t));
    const sx = Math.min(0.985, dot.x + 0.1), sy = 1.02;
    const x = sx + (dot.x - sx) * u + Math.sin(u * Math.PI * 1.6) * 0.025 * (1 - u);
    const y = sy + (dot.y - sy) * u;
    fluid.splatDye(x, y, 0, 0.6 * (60 * dt), Math.max(0.0028, dot.r * 0.2));
  }
  if (t > 1.25 && !root.classList.contains('is-in')) root.classList.add('is-in');
  if (t > 3.3) {
    introDone = true;
    root.classList.add('is-intro-done');
  }
}

// ---------- loop, pause, quality ----------
let raf = 0, last = 0, visible = true, running = false;
let frameAcc = 0, frameCount = 0, slowStreak = 0;

function frame (now) {
  raf = 0;
  if (!running) return;
  const dt = Math.min((now - last) / 1000, 1 / 30);
  const realDt = (now - last) / 1000;
  last = now;
  clock += dt;
  const t = (now - introStart) / 1000;

  // ease the scroll sink
  const goal = clamp(window.scrollY / (H * 0.5), 0, 1);
  state.sink += (goal - state.sink) * (1 - Math.exp(-(goal > state.sink ? 5 : 2.2) * dt));

  applyIntro(t, dt);
  if (state.sink < 0.6) applyPointer(dt); else pointer.moved = false;
  applyWander(clock, dt);
  fluid.step(dt, params(t, dt));
  fluid.render({ time: clock, seed: Math.floor(clock * 24) % 97, grain: 0.045, caustic: 0.06, zones });
  state.frames++;

  // adaptive quality: if the laptop or phone cannot hold ~45 fps, render fewer pixels
  frameAcc += realDt; frameCount++;
  if (frameAcc > 1.5) {
    state.fps = Math.round(frameCount / frameAcc);
    if (state.fps < 45 && document.visibilityState === 'visible') slowStreak++; else slowStreak = 0;
    if (slowStreak >= 2) {
      slowStreak = 0;
      if (state.dpr > 1) { state.dpr = Math.max(1, state.dpr - 0.25); resizeCanvasOnly(); }
      else if (q.iterations > 10) q = { ...q, iterations: q.iterations - 4 };
    }
    frameAcc = 0; frameCount = 0;
  }
  raf = requestAnimationFrame(frame);
}

function wake () {
  const should = visible && document.visibilityState === 'visible' && state.mode === 'live';
  if (should && !running) { running = true; last = performance.now(); raf = requestAnimationFrame(frame); }
  if (!should && running) { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
}

function resizeCanvasOnly () {
  canvas.width = Math.round(W * state.dpr);
  canvas.height = Math.round(H * state.dpr);
}

function layout () {
  const r = hero.getBoundingClientRect();
  W = r.width; H = r.height;
  q = innerWidth <= 720 || (coarse && Math.min(innerWidth, innerHeight) < 600) ? { ...QUALITY.phone, phone: true } : { ...QUALITY.desk };
  state.quality = q.phone ? 'phone' : 'desk';
  state.dpr = Math.min(window.devicePixelRatio || 1, q.dprMax);
  fluid.resize(W, H, state.dpr, q);
  buildTarget();
  measureZones();
}

function stillFrame () {
  // reduced motion: let the ink drift for a moment off-screen, then hold one quiet frame
  fluid.clearVelocity();
  fluid.settle(params(10, 1 / 60));
  introDone = true;
  const saveClock = clock;
  clock = 6;
  // a few soft, fixed eddies along the letters so the still frame keeps its curling, smoky edges
  const r = mulberry(11);
  const { simW } = fluid.size;
  for (let i = 0; i < 9; i++) {
    const x = nameBox.x0 + (nameBox.x1 - nameBox.x0) * (i + 0.5) / 9;
    const y = r() > 0.5 ? nameBox.y1 + 0.01 : nameBox.y0 - 0.01;
    fluid.splatVelocity(x, y, (r() - 0.5) * 0.05 * simW * scale, (y > 0.5 ? 1 : -1) * 0.03 * simW * scale, 0.05, (r() - 0.5) * 30 * scale);
  }
  for (let i = 0; i < 80; i++) { clock += 1 / 60; fluid.step(1 / 60, { ...params(10, 1 / 60), curl: 1.5, current: 0.25 * scale, rateIn: 1.6, rateOut: 0.22 }); }
  fluid.render({ time: 7.3, seed: 3, grain: 0.04, caustic: 0.06, zones });
  clock = saveClock;
  state.frames++;
}

let resizeTimer = 0, lastW = 0, lastH = 0;
function onResize () {
  const r = hero.getBoundingClientRect();
  // ignore the mobile URL bar nudging the height a few pixels
  if (Math.abs(r.width - lastW) < 2 && Math.abs(r.height - lastH) < 80) return;
  lastW = r.width; lastH = r.height;
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    layout();
    fluid.settle(params(10, 0));
    if (state.mode === 'still') stillFrame();
  }, 120);
}

function setMode () {
  const reduce = mqReduce.matches;
  if (reduce) {
    state.mode = 'still';
    running = false; if (raf) cancelAnimationFrame(raf); raf = 0;
    root.classList.add('is-in', 'is-intro-done', 'is-still');
    stillFrame();
  } else {
    state.mode = 'live';
    root.classList.remove('is-still');
    if (!introDone) { introStart = performance.now(); }
    wake();
  }
}

async function start () {
  try {
    await Promise.race([
      Promise.all([document.fonts.load('400 100px Anton'), document.fonts.load('500 16px Geist')]),
      new Promise((r) => setTimeout(r, 2500)),
    ]);
  } catch { /* fall through with whatever loaded */ }
  try {
    fluid = createFluid(canvas);
  } catch (err) {
    state.mode = 'fallback';
    state.error = String(err && err.message || err);
    return; // the h1 stays visible in cobalt with its orange dot
  }
  hintText.textContent = coarse ? 'Touch to stir the water' : 'Move to stir the water';
  layout();
  const r = hero.getBoundingClientRect(); lastW = r.width; lastH = r.height;
  root.classList.add('is-live');
  state.ready = true;

  new IntersectionObserver((entries) => { visible = entries[0].isIntersecting; wake(); }, { threshold: 0 }).observe(hero);
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('resize', onResize);
  mqReduce.addEventListener?.('change', setMode);
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    running = false; state.mode = 'fallback';
    root.classList.remove('is-live');
  });
  setMode();
}

start();
