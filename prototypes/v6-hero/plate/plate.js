// Machined Plate — controller: layout, height map, pointer/scroll light, tilt, hand-off timeline.
import { gsap } from '/vendor/gsap/index.js';
import { ScrollTrigger } from '/vendor/gsap/ScrollTrigger.js';
import { createRenderer } from './gl.js';
import { buildMap } from './heightmap.js';

gsap.registerPlugin(ScrollTrigger);

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const root = document.documentElement;

const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(hover: none) and (pointer: coarse)').matches;
const lite = coarse || Math.min(innerWidth, innerHeight) < 600;
const motion = !reduce;

const track = $('[data-track]');
const stage = $('[data-stage]');
const plate = $('[data-plate]');
const tiltEl = $('[data-tilt]');
const canvas = $('[data-gl]');
const liftLayer = $('[data-lift]');
const copy = $('[data-copy]');
const statusEl = $('[data-status]');
const work = $('[data-work]');
const workHead = $('[data-work-head]');
const cards = $$('[data-card]');

if (motion) root.classList.add('js-motion');
if (lite) root.classList.add('is-lite');

try {
  await Promise.all([
    document.fonts.load('600 100px "Geist"'),
    document.fonts.load('500 10px "Geist Mono"'),
    document.fonts.load('400 16px "Geist"'),
  ]);
} catch { /* fall back to whatever loaded */ }

const R = createRenderer(canvas, {
  lite,
  onLost: () => { root.classList.remove('has-gl', 'has-plate'); },
});
if (R) root.classList.add('has-gl', 'has-plate');
// Letters exist when they animate (motion) or when there is no GL engraving to show the name.
const useLetters = motion || !R;
if (useLetters) root.classList.add('has-plate');
else if (!R) root.classList.add('no-letters');

const MAXTILT_X = 4.2, MAXTILT_Y = 5.5; // degrees
const S = { still: 1, rot: 0, drop: 0, z: 0, fade: 1, lift: 0 };
const light = { x: reduce ? 0.2 : -0.35, y: reduce ? 0.14 : 0.24, z: 0.48, tx: 0.2, ty: 0.14 };
const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
let L = null;
let tl = null;
let lastPointer = 0;
let lastTouch = 0;
let introDone = reduce;
let dirty = true;

// ───────── Layout ─────────
const measure = document.createElement('canvas').getContext('2d');

function computeLayout() {
  const pw = plate.clientWidth, ph = plate.clientHeight;
  const narrow = pw / ph < 1.15;
  root.classList.toggle('is-narrow', narrow);
  const pad = narrow ? clamp(pw * 0.06, 18, 28) : clamp(pw * 0.045, 30, 64);
  plate.style.setProperty('--pad', `${pad}px`);
  const groove = narrow ? 9 : clamp(pad * 0.36, 16, 24);
  const radius = narrow ? 6 : 8;
  const rulerZone = narrow ? 46 : 60;
  const rulerY = ph - pad * (narrow ? 0.9 : 0.75) - (narrow ? 10 : 12);

  const lines = narrow ? ['McLein', 'Jei Onza.'] : ['McLein Jei Onza.'];
  const track = -0.04;
  measure.font = '600 100px Geist';
  const w100 = Math.max(...lines.map((t) => measure.measureText(t).width + track * 100 * (t.length - 1)));
  let fs = ((pw - 2 * pad) / w100) * 100 * (narrow ? 0.99 : 0.92);

  // Copy block width follows the name on wide plates.
  const lh = 0.94;
  const statusBottom = pad + statusEl.offsetHeight;
  let copyH, nameTop;
  for (let pass = 0; pass < 3; pass++) {
    const nameW = Math.min(pw - 2 * pad, (w100 * fs) / 100);
    copy.style.width = `${narrow ? pw - 2 * pad : nameW}px`;
    copyH = copy.offsetHeight;
    const cap = fs * 0.72;
    const nameH = cap + (lines.length - 1) * fs * lh;
    const gap = fs * (narrow ? 0.42 : 0.34);
    const top = statusBottom + (narrow ? 26 : 34);
    const bottom = ph - rulerZone - pad * 0.6 - (narrow ? 34 : 18);
    const avail = bottom - top;
    const need = nameH + gap + copyH;
    if (need > avail && pass < 2) {
      const fixed = copyH;
      fs = Math.max(34, (avail - fixed) / (0.72 + (lines.length - 1) * lh + (narrow ? 0.42 : 0.34)));
      continue;
    }
    nameTop = top + Math.max(0, (avail - need) * (narrow ? 0.5 : 0.46));
    break;
  }

  const font = `600 ${fs}px Geist`;
  measure.font = font;
  const m = measure.measureText('M');
  const A = m.fontBoundingBoxAscent ?? fs * 0.9;
  const D = m.fontBoundingBoxDescent ?? fs * 0.22;
  const capH = m.actualBoundingBoxAscent || fs * 0.72;
  const glyphs = [];
  let maxRight = 0;
  lines.forEach((t, li) => {
    const baseline = nameTop + capH + li * fs * lh;
    [...t].forEach((c, i) => {
      const x = pad + measure.measureText(t.slice(0, i)).width + track * fs * i;
      const w = measure.measureText(c).width;
      maxRight = Math.max(maxRight, x + w);
      if (c === ' ') return;
      const g = { c, x, w, baseline, dot: c === '.' };
      if (g.dot) {
        // Geist's period is a square: inlay it as a square enamel tile.
        const dm = measure.measureText('.');
        g.bx = x - dm.actualBoundingBoxLeft;
        g.by = baseline - dm.actualBoundingBoxAscent;
        g.bw = dm.actualBoundingBoxRight + dm.actualBoundingBoxLeft;
        g.bh = dm.actualBoundingBoxAscent + dm.actualBoundingBoxDescent;
      }
      glyphs.push(g);
    });
  });
  const lastBaseline = nameTop + capH + (lines.length - 1) * fs * lh;
  const copyTop = lastBaseline + fs * (narrow ? 0.42 : 0.34);
  copy.style.top = `${copyTop}px`;
  copy.style.left = `${pad}px`;

  return {
    pw, ph, pad, groove, radius, narrow, rulerY, fs, font, glyphs, A, D,
    nameBox: { x0: pad, x1: maxRight, y0: nameTop, y1: lastBaseline },
  };
}

// ───────── Lifted letters (DOM twins of the engraving) ─────────
let chars = [];
function buildLetters() {
  liftLayer.textContent = '';
  chars = [];
  if (!useLetters) return;
  const ox = plate.offsetLeft, oy = plate.offsetTop;
  const lineTop = (L.fs - (L.A + L.D)) / 2 + L.A; // baseline offset inside a 1em line box
  const frag = document.createDocumentFragment();
  L.glyphs.forEach((g) => {
    const el = document.createElement('span');
    el.className = `ch${g.dot ? ' ch--dot' : ''}`;
    el.style.cssText = `left:${ox + g.x}px;top:${oy + g.baseline - lineTop}px;width:${g.w}px;height:${L.fs}px;font-size:${L.fs}px`;
    el.innerHTML = `<span class="ch__s"></span><span class="ch__g"></span><span class="ch__bar"></span>`;
    el.children[0].textContent = g.c;
    el.children[1].textContent = g.c;
    el.dataset.dot = g.dot ? '1' : '';
    frag.appendChild(el);
    chars.push(el);
  });
  liftLayer.appendChild(frag);
}

// Five cards, five letter groups: McL · ein · Jei · On · za — each group becomes a card's top edge.
const GROUPS = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [9, 10], [11, 12]];
function computeTargets() {
  const sr = stage.getBoundingClientRect();
  const letters = chars.filter((c) => !c.dataset.dot);
  const dot = chars.find((c) => c.dataset.dot);
  GROUPS.forEach((grp, ci) => {
    const card = cards[ci].querySelector('a').getBoundingClientRect();
    const segW = card.width / grp.length;
    grp.forEach((li, j) => {
      const el = letters[li];
      if (!el) return;
      const sx = parseFloat(el.style.left), sy = parseFloat(el.style.top);
      const w = parseFloat(el.style.width), h = parseFloat(el.style.height);
      el._tx = card.left - sr.left + j * segW - sx;
      el._ty = card.top - sr.top - sy;
      el._sx = (segW + 0.5) / w;
      el._sy = 3 / h;
    });
  });
  if (dot) {
    const card = cards[0].querySelector('a').getBoundingClientRect();
    const sx = parseFloat(dot.style.left), sy = parseFloat(dot.style.top);
    const w = parseFloat(dot.style.width), h = parseFloat(dot.style.height);
    dot._tx = card.left - sr.left - sx;
    dot._ty = card.top - sr.top - sy;
    dot._sx = 28 / w;
    dot._sy = 3 / h;
  }
}

// ───────── Scroll hand-off ─────────
function buildTimeline() {
  if (tl) { tl.scrollTrigger && tl.scrollTrigger.kill(); tl.kill(); tl = null; }
  if (!motion) return;
  Object.assign(S, { still: 1, rot: 0, drop: 0, z: 0, fade: 1, lift: 0 });
  const edgesV = $$('.card__edge--l, .card__edge--r');
  const edgesB = $$('.card__edge--b');
  const inners = $$('.card__in');
  const bgs = $$('.card__bg');
  gsap.set([workHead, ...inners, ...bgs, ...edgesV, ...edgesB, liftLayer], { clearProps: 'all' });
  computeTargets();

  const glyphEls = chars.map((c) => c.children[1]);
  const shadowEls = chars.map((c) => c.children[0]);
  const barEls = chars.map((c) => c.children[2]);
  const H = L.fs;

  tl = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: {
      trigger: track, start: 'top top', end: 'bottom bottom',
      scrub: lite ? 0.35 : 0.7,
      onUpdate: (self) => {
        work.classList.toggle('is-live', self.progress > 0.72);
        plate.style.pointerEvents = self.progress > 0.2 ? 'none' : '';
        dirty = true;
      },
    },
  });
  tl.to(S, { still: 0, duration: 0.04 }, 0)
    .set(liftLayer, { autoAlpha: 1 }, 0.04)
    .to(S, { lift: 1, duration: 0.12 }, 0.04)
    .to(chars, { y: -H * 0.1, scale: 1.03, duration: 0.12, ease: 'power2.out', stagger: 0.005 }, 0.045)
    .to(shadowEls, { opacity: 1, y: H * 0.16, x: H * 0.04, duration: 0.12, stagger: 0.005 }, 0.045)
    .to(S, { rot: 74, drop: L.ph * 0.06, z: -240, duration: 0.42, ease: 'power2.in' }, 0.12)
    .to(S, { fade: 0, duration: 0.1 }, 0.45)
    // Letters travel as letters, then flatten into the card's top edge on arrival.
    .to(chars, {
      x: (i, el) => el._tx, y: (i, el) => el._ty,
      duration: 0.3, ease: 'power3.inOut', stagger: 0.011,
    }, 0.24)
    .to(chars, {
      scaleX: (i, el) => el._sx, scaleY: (i, el) => el._sy,
      duration: 0.16, ease: 'power2.in', stagger: 0.011,
    }, 0.37)
    .to(shadowEls, { opacity: 0, duration: 0.08 }, 0.3)
    .to(glyphEls, { opacity: 0, duration: 0.07, stagger: 0.011 }, 0.45)
    .to(barEls, { opacity: 1, duration: 0.05, stagger: 0.011 }, 0.43)
    .fromTo(workHead, { autoAlpha: 0, y: 18 }, { autoAlpha: 1, y: 0, duration: 0.12 }, 0.5)
    .fromTo(bgs, { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.12, stagger: 0.012 }, 0.6)
    .fromTo(edgesV, { scaleY: 0 }, { scaleY: 1, duration: 0.14, ease: 'power2.out', stagger: 0.008 }, 0.62)
    .fromTo(edgesB, { scaleX: 0 }, { scaleX: 1, duration: 0.1, ease: 'power2.out', stagger: 0.012 }, 0.7)
    .fromTo(inners, { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: 0.12, stagger: 0.014 }, 0.66)
    .to({}, { duration: 0.12 }, 0.88);
}

// ───────── GL map ─────────
function rebuildMap() {
  if (!R) return;
  const dpr = Math.min(devicePixelRatio || 1, lite ? 1.5 : 2);
  let mapScale = lite ? 1.25 : Math.min(devicePixelRatio || 1, 1.5);
  const maxSide = Math.max(L.pw, L.ph) * mapScale;
  if (maxSide > R.maxTex) mapScale *= R.maxTex / maxSide;
  R.setMap(buildMap(L, mapScale), mapScale);
  R.resize(L.pw, L.ph, dpr);
  dirty = true;
}

function relayout() {
  L = computeLayout();
  buildLetters();
  rebuildMap();
  buildTimeline();
  ScrollTrigger.refresh();
}

// ───────── Input ─────────
function plateRect() {
  const sr = stage.getBoundingClientRect();
  return { left: sr.left + plate.offsetLeft, top: sr.top + plate.offsetTop, width: plate.clientWidth, height: plate.clientHeight };
}
function aimAt(clientX, clientY, withTilt) {
  const r = plateRect();
  light.tx = clamp((clientX - r.left) / r.width, -0.2, 1.2);
  light.ty = clamp((clientY - r.top) / r.height, -0.2, 1.2);
  if (withTilt) {
    tilt.ty = clamp(light.tx - 0.5, -0.6, 0.6) * 2 * MAXTILT_Y;
    tilt.tx = clamp(0.5 - light.ty, -0.6, 0.6) * 2 * MAXTILT_X;
  }
}
if (!reduce) {
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    lastPointer = performance.now();
    if (introDone) aimAt(e.clientX, e.clientY, true);
  }, { passive: true });
  const onTouch = (e) => {
    if (e.pointerType !== 'touch') return;
    lastTouch = performance.now();
    if (introDone) aimAt(e.clientX, e.clientY, false);
  };
  plate.addEventListener('pointerdown', onTouch, { passive: true });
  plate.addEventListener('pointermove', onTouch, { passive: true });
  document.addEventListener('mouseleave', () => { tilt.tx = 0; tilt.ty = 0; });
}

$('[data-to-work]').addEventListener('click', (e) => {
  if (!motion) return;
  e.preventDefault();
  const end = track.offsetTop + track.offsetHeight - innerHeight;
  scrollTo({ top: end, behavior: 'smooth' });
});
work.addEventListener('focusin', () => {
  if (!motion || !tl || tl.scrollTrigger.progress > 0.72) return;
  scrollTo({ top: track.offsetTop + track.offsetHeight - innerHeight, behavior: 'instant' });
});

// ───────── Frame loop ─────────
function rotMat(axDeg, ayDeg) {
  const ax = (axDeg * Math.PI) / 180, ay = (ayDeg * Math.PI) / 180;
  const cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay);
  // CSS rotateX(ax) rotateY(ay), column-major.
  return new Float32Array([cy, sx * sy, -cx * sy, 0, cx, sx, sy, -sx * cy, cx * cy]);
}

let prevKey = '';
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(64, now - lastT); lastT = now;
  const k = 1 - Math.pow(1 - 0.09, dt / 16.67);
  const kt = 1 - Math.pow(1 - 0.07, dt / 16.67);

  if (!reduce && introDone) {
    const idle = now - Math.max(lastPointer, lastTouch);
    if (coarse && now - lastTouch > 2500) {
      // Phones: the probe light drifts with scroll through the hero.
      const p = clamp(scrollY / (innerHeight * 0.55), 0, 1);
      light.tx = 0.16 + 0.78 * p + Math.sin(now * 0.00035) * 0.04;
      light.ty = 0.22 + 0.2 * p;
      tilt.ty = (light.tx - 0.5) * 2.5;
      tilt.tx = 0;
    } else if (!coarse && idle > 4000) {
      // Desktop, untouched: a slow survey sweep.
      light.tx = 0.5 + Math.cos(now * 0.00023) * 0.4;
      light.ty = 0.36 + Math.sin(now * 0.00031) * 0.22;
      tilt.tx *= 0.98; tilt.ty *= 0.98;
    }
  }
  if (introDone) {
    light.x += (light.tx - light.x) * k;
    light.y += (light.ty - light.y) * k;
  }
  tilt.x += (tilt.tx - tilt.x) * kt;
  tilt.y += (tilt.ty - tilt.y) * kt;

  const tx = tilt.x * S.still, ty = tilt.y * S.still;
  const key = [light.x, light.y, tx, ty, S.rot, S.drop, S.z, S.fade, S.lift].map((v) => v.toFixed(4)).join('|');
  if (key !== prevKey || dirty) {
    prevKey = key; dirty = false;
    if (motion) {
      plate.style.transform = `translate3d(0, ${S.drop}px, ${S.z}px) rotateX(${S.rot}deg)`;
      plate.style.opacity = S.fade;
      plate.style.visibility = S.fade < 0.01 ? 'hidden' : '';
      tiltEl.style.transform = `rotateX(${tx}deg) rotateY(${ty}deg)`;
    }
    if (R && L && S.fade > 0.01) {
      const aspect = L.pw / L.ph;
      R.draw({
        light: [(light.x - 0.5) * aspect, light.y - 0.5, light.z],
        rot: rotMat(S.rot + tx, ty),
        lift: S.lift,
        cam: 1600 / L.ph,
      });
    }
  }
  if (!reduce) requestAnimationFrame(frame);
}

// ───────── Boot ─────────
relayout();
if (reduce) {
  frame(performance.now());
} else {
  requestAnimationFrame(frame);
  // Intro: one raking pass of light across the plate, then hand over to the pointer.
  gsap.to(light, {
    x: 0.72, y: 0.3, duration: lite ? 1.8 : 2.4, ease: 'power2.inOut', delay: 0.15,
    onComplete: () => { introDone = true; light.tx = light.x; light.ty = light.y; },
  });
}

let lastW = innerWidth, lastH = innerHeight, rt = 0;
addEventListener('resize', () => {
  clearTimeout(rt);
  rt = setTimeout(() => {
    // Ignore mobile URL-bar height jitter.
    if (innerWidth === lastW && Math.abs(innerHeight - lastH) < 140) return;
    lastW = innerWidth; lastH = innerHeight;
    relayout();
    if (reduce) { dirty = true; frame(performance.now()); }
  }, 160);
});

// Test hook for the lab screenshots.
window.__plate = { S, light, tilt, get progress() { return tl ? tl.scrollTrigger.progress : 0; } };
