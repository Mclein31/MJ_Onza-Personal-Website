/**
 * stickers.js: the shared sticker motion of redesign v7 "Sticker" (BRIEF-STICKER.md §3). Owner: sticker system.
 * Pairs with styles/stickers.css. Plain Web Animations (no GSAP needed), transform-family properties only
 * (`scale`, `rotate`, `translate`, `transform`) plus the registered shadow dials --stk-sa / --stk-lift.
 * Never throws; every function accepts an Element, a NodeList / array, or a selector string.
 *
 * API
 *   slapIn(elements, { stagger = 70, delay = 0, duration = 520 })  -> Promise
 *       Each sticker drops onto the paper: scale 1.25 -> 1 with a small squash, its shadow grows in. Adds
 *       .is-slapped (the CSS pre-state hides [data-stk-slap] until then). Runs once per element.
 *   peelOut(el, { duration = 560 })  -> Promise      lifts from its peel corner (or bottom-right) and comes off;
 *                                                    leaves .is-peeled (invisible, no pointer events)
 *   peelIn(el, { duration = 620 })   -> Promise      the reverse: lays back down from that corner
 *   makeTossable(el, { bounds = 'auto', onDrop, flick = 1000 })  -> controller { reset(), offset(), destroy() }
 *       Drag with mouse, pen or touch. THE DROP RULE (owner): a gentle release leaves the sticker exactly where the
 *       pointer let go (no drift, no slide, no settle offset). Only a real flick, release speed over the last ~60 ms
 *       above `flick` px/s, throws it with momentum and friction (it bounces softly off the bounds). Landing never
 *       moves it sideways: the only landing motion is a press-down scale 1.03 -> 1 about its centre.
 *       bounds: 'auto' (closest [data-stk-bounds], else the closest section / header / footer) | 'viewport' |
 *               an Element | a DOMRect-like {left, top, right, bottom} in client px | a function returning one | false
 *       onDrop(detail) and the bubbling `stk:drop` event: detail { x, y, rotate, flicked } (offsets from the authored
 *       spot, px / deg). `stk:grab` fires when a drag starts. A drag never fires the element's click.
 *   makePeelable(el, { corner = 'br', max })  -> controller { destroy() }
 *       A corner peel: grab the corner and it folds back following the pointer (flap with the white sticker back, matte
 *       shading, a shadow under the lifted part); release and it springs back with a little wobble. Fine pointers get a
 *       2-3 px hover lift as a hint. Decorative: keyboard and screen readers never see it (the grip is aria-hidden); a
 *       tap on the corner is forwarded to whatever is underneath. corner: 'tl' | 'tr' | 'bl' | 'br'. max: the longest
 *       the flap can be pulled, px (default 38% of the shorter side, 14..64). Do not combine with .stk--peel (it also
 *       clips the element). Reduced motion: no dragging, only a static small lift on hover.
 *   tidy(elements?, { stagger = 40, duration = 520 })  -> Promise
 *       Animates moved stickers back to their authored spots (all moved stickers when called without elements).
 *
 * AUTO-BINDING (init(), called once from main.js; also re-scans markup added later)
 *   Works on both .stk elements and .deco decorative stickers (wrap <img> in a <span> for [data-stk-peel]).
 *   [data-stk-slap]            slaps in once on scroll entry (after the intro). Elements entering together are
 *                              staggered in document order; data-stk-delay="ms" adds a delay. Already scrolled
 *                              past (anchor jump): shown at once.
 *   [data-stk-toss]            tossable on fine pointers and touch. On touch a vertical swipe that starts on the
 *                              sticker still scrolls the page; data-stk-toss="grab" captures every direction (use it
 *                              only for small stickers). data-stk-bounds="viewport" | a selector picks the bounds.
 *   [data-stk-peel]            peelable corner (value tl | tr | bl | br, default br); on fine pointers and touch.
 *                              data-stk-peel-max="px" sets the longest flap. Also auto-bound: .rcard__tbadge (Work strip).
 *   [data-stk-tidy]            a button: tidies moved stickers inside the selector it names, or all of them.
 *   [data-stk-nodrag]          inside a tossable: pressing here never starts a drag (inputs never do either).
 *
 * STATE AND EVENTS
 *   html.stk-live              this module is running (turns the 4s CSS failsafe off)
 *   html.has-stk-moved         at least one sticker is away from its authored spot
 *   html.is-stk-dragging       a drag is in progress (grabbing cursor everywhere)
 *   .is-tossable / .is-dragging / .is-moved / .is-slapped / .is-peeled   on the stickers
 *   document `stk:change`      detail { moved }   the number of moved stickers changed
 *
 * REDUCED MOTION: stickers appear in place (no slap, no peel animation); dragging still works, but a release always
 * drops in place (no throw) and tidy jumps back.
 */

import { whenIntroDone } from '../core/intro.js';
import { CALM } from '../core/motion.js';   // owner round 5: no decorative slap-ins

const root = document.documentElement;
const FLICK_SPEED = 1000;   // px/s over the last ~60 ms of movement: below this a release is a gentle drop
const FLICK_WINDOW = 60;    // ms
const MAX_SPEED = 3200;     // px/s cap on a throw
const FRICTION = 6.5;       // 1/s exponential decay: a throw glides speed / FRICTION px in total
const BOUNCE = 0.38;        // velocity kept when a throw meets the bounds
const SLAP_EASE_IN = 'cubic-bezier(.55, 0, .85, .45)';
const EASE_OUT = 'cubic-bezier(.16, 1, .3, 1)';

const controllers = new WeakMap();
const moved = new Set();
let topZ = 40;
let started = false;

const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const emit = (target, name, detail) => { try { target.dispatchEvent(new CustomEvent(name, { detail, bubbles: true })); } catch {} };

/** Element | NodeList | array | selector -> Element[] */
function list(input) {
  try {
    if (!input) return [];
    if (typeof input === 'string') return [...document.querySelectorAll(input)];
    if (input instanceof Element) return [input];
    return [...input].filter((el) => el instanceof Element);
  } catch { return []; }
}

/** Computed `rotate` in degrees ('none' -> 0). */
function rotationOf(el) {
  try {
    const r = getComputedStyle(el).rotate;
    if (!r || r === 'none') return 0;
    const m = r.match(/(-?[\d.]+)(deg|rad|turn|grad)?\s*$/);
    if (!m) return 0;
    const v = parseFloat(m[1]);
    return m[2] === 'rad' ? (v * 180) / Math.PI : m[2] === 'turn' ? v * 360 : m[2] === 'grad' ? v * 0.9 : v;
  } catch { return 0; }
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* slapIn                                                                                                           */
/* ---------------------------------------------------------------------------------------------------------------- */

export function slapIn(elements, { stagger = 70, delay = 0, duration = 520 } = {}) {
  const els = list(elements).filter((el) => !el.classList.contains('is-slapped'));
  if (!els.length) return Promise.resolve();
  if (reduced()) { els.forEach((el) => el.classList.add('is-slapped')); return Promise.resolve(); }
  if (CALM) {                       // owner round 5: no slap, a soft fade-and-rise instead (the same as reveal.js fadeIn)
    els.forEach((el, i) => {
      el.classList.add('is-slapped');
      try { el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, delay: delay + Math.min(i * 50, 350), easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' }); } catch {}
    });
    return Promise.resolve();
  }
  const runs = els.map((el, i) => {
    try {
      const r = rotationOf(el);
      const twist = (i % 2 ? -1 : 1) * 4;
      const extra = Number(el.getAttribute('data-stk-delay')) || 0;
      el.classList.add('is-slapped');
      const anim = el.animate([
        { offset: 0, opacity: 0, scale: '1.25', rotate: `${r + twist}deg`, '--stk-sa': 0, '--stk-lift': 1, easing: SLAP_EASE_IN },
        { offset: 0.2, opacity: 1 },
        { offset: 0.52, scale: '1.04 0.955', rotate: `${r}deg`, '--stk-sa': 1, '--stk-lift': 0, easing: 'ease-out' },
        { offset: 0.74, scale: '0.992 1.01', easing: 'ease-in-out' },
        { offset: 1, opacity: 1, scale: '1', rotate: `${r}deg`, '--stk-sa': 1, '--stk-lift': 0 },
      ], { duration, delay: delay + extra + i * stagger, fill: 'backwards' });
      return anim.finished.catch(() => {});
    } catch {
      el.classList.add('is-slapped');
      return Promise.resolve();
    }
  });
  return Promise.all(runs).then(() => {});
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* peelOut / peelIn                                                                                                 */
/* ---------------------------------------------------------------------------------------------------------------- */

/* ------------------------------------------------------------------------------------------------------------------ */
/* makePeelable: the corner peel (generalised from the footer wordmark)                                                */
/* ------------------------------------------------------------------------------------------------------------------ */
const fineHover = () => { try { return matchMedia('(hover: hover) and (pointer: fine)').matches; } catch { return false; } };
const PEEL_REST = 0;        // px: the sticker lies flat
const PEEL_HINT = 2.8;      // px: hover hint (per axis)

/** The border box as a polygon (rounded corners approximated), [[x, y], ...] clockwise from the top-left. */
function shapePolygon(el, W, H) {
  const cs = getComputedStyle(el);
  const rad = (v, side) => {
    const n = parseFloat(v) || 0;
    return String(v).includes('%') ? (n / 100) * side : n;
  };
  let r = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius]
    .map((v) => Math.min(rad(v, W), rad(v, H), W / 2, H / 2));
  const pts = [];
  const arc = (cx, cy, rr, a0) => {
    if (rr < 0.5) { pts.push([cx + Math.cos(a0 + Math.PI / 4) * 0, cy]); return; }
    for (let i = 0; i <= 6; i += 1) {
      const a = a0 + (i / 6) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
    }
  };
  const sharp = (x, y) => pts.push([x, y]);
  r[0] < 0.5 ? sharp(0, 0) : arc(r[0], r[0], r[0], Math.PI);
  r[1] < 0.5 ? sharp(W, 0) : arc(W - r[1], r[1], r[1], -Math.PI / 2);
  r[2] < 0.5 ? sharp(W, H) : arc(W - r[2], H - r[2], r[2], 0);
  r[3] < 0.5 ? sharp(0, H) : arc(r[3], H - r[3], r[3], Math.PI / 2);
  return pts;
}

/** Keeps the part of a polygon where (p - o) . n >= d (Sutherland-Hodgman against one half-plane). */
function clipHalf(poly, o, n, d) {
  const out = [];
  const f = (p) => (p[0] - o[0]) * n[0] + (p[1] - o[1]) * n[1] - d;
  for (let i = 0; i < poly.length; i += 1) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const fa = f(a);
    const fb = f(b);
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) {
      const t = fa / (fa - fb);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

// A click that lands on a corner grip (the end of a drag, or a tap) never reaches the page: taps are forwarded by hand.
// Capture phase on the window, so it runs before any section's own capture-phase click handler.
let gripClickGuard = false;
function guardGripClicks() {
  if (gripClickGuard) return;
  gripClickGuard = true;
  window.addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.classList.contains('stk-peel__grip')) { e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
}

export function makePeelable(element, { corner = 'br', max = 0 } = {}) {
  try {
    const el = list(element)[0];
    if (!el || el.__stkPeel) return el?.__stkPeel || null;
    if (el.tagName === 'IMG' || el.tagName === 'SVG' || el.tagName === 'INPUT') return null;
    guardGripClicks();
    const C = ['tl', 'tr', 'bl', 'br'].includes(corner) ? corner : 'br';
    const sx = C[1] === 'r' ? -1 : 1;   // inward direction of the corner, screen axes
    const sy = C[0] === 'b' ? -1 : 1;

    const flap = document.createElement('span');
    flap.className = 'stk-peel__flap';
    flap.setAttribute('aria-hidden', 'true');
    const face = document.createElement('span');
    face.className = 'stk-peel__face';
    flap.append(face);
    const grip = document.createElement('span');
    grip.className = `stk-peel__grip stk-peel__grip--${C}`;
    grip.setAttribute('aria-hidden', 'true');
    el.append(flap, grip);
    el.classList.add('is-peelable');

    // current peel: tip offset (u, v) from the corner, along the inward axes, px
    const st = { u: 0, v: 0, tu: 0, tv: 0, vu: 0, vv: 0 };
    let geo = null;
    let raf = 0;
    let dragging = false;
    let hover = false;
    let pid = null;
    let p0 = null;
    let t0 = null;
    let down = null;
    let last = 0;
    let ro = null;

    const ensureObserver = () => {
      if (ro) return;
      try {
        ro = new ResizeObserver(() => { if (dragging) return; geo = null; if (el.offsetWidth) measure(); });
        ro.observe(el);
      } catch {}
    };

    const measure = () => {
      ensureObserver();
      const W = el.offsetWidth;
      const H = el.offsetHeight;
      const poly = shapePolygon(el, W, H);
      // the corner of the shape: its extreme point towards the box corner (round stickers: the 45 degree rim point)
      const cx = sx < 0 ? 1 : -1;
      const cy = sy < 0 ? 1 : -1;
      let K = poly[0];
      let best = -Infinity;
      poly.forEach((p) => { const s = p[0] * cx + p[1] * cy; if (s > best) { best = s; K = p; } });
      const lim = max > 0 ? max : Math.min(64, Math.max(14, Math.min(W, H) * 0.38));
      geo = { W, H, poly, K, lim, bx: el.clientLeft, by: el.clientTop };
      const tossable = el.hasAttribute('data-stk-toss') || el.classList.contains('is-tossable');
      const g = tossable
        ? Math.round(Math.min(fineHover() ? 22 : 28, Math.max(12, Math.min(W, H) * 0.34)))
        : Math.round(Math.min(fineHover() ? 30 : 40, Math.max(12, Math.min(W, H) * 0.56)));
      grip.style.width = `${g}px`;
      grip.style.height = `${g}px`;
      grip.style.right = 'auto';
      grip.style.bottom = 'auto';
      const gx = sx > 0 ? K[0] : K[0] - g;
      const gy = sy > 0 ? K[1] : K[1] - g;
      grip.style.left = `${gx - geo.bx}px`;
      grip.style.top = `${gy - geo.by}px`;
    };

    const render = () => {
      if (!geo) measure();
      const { W, H, poly, K, lim } = geo;
      let u = st.u;
      let v = st.v;
      const len = Math.hypot(u, v);
      if (len < 0.5) { clearPeel(); return; }
      // keep the fold sensible: limit the angle and the length
      const lo = 0.5;
      if (u < v * lo) u = v * lo;
      if (v < u * lo) v = u * lo;
      u = Math.max(u, 1.2);
      v = Math.max(v, 1.2);
      const l2 = Math.hypot(u, v);
      if (l2 > lim) { u *= lim / l2; v *= lim / l2; }
      const T = [K[0] + sx * u, K[1] + sy * v];
      const L = Math.hypot(u, v);
      const n = [(sx * u) / L, (sy * v) / L];            // unit, from the corner into the sticker
      const half = L / 2;
      const removed = clipHalf(poly, K, [-n[0], -n[1]], -half);    // part on the corner side of the fold
      if (removed.length < 3) { clearPeel(); return; }
      // reflect the removed part across the fold: p' = p + 2 * (half - (p - K).n) * n
      const flapPts = removed.map((p) => {
        const s = half - ((p[0] - K[0]) * n[0] + (p[1] - K[1]) * n[1]);
        return [p[0] + 2 * s * n[0], p[1] + 2 * s * n[1]];
      });
      const o = 60;
      const hole = removed.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join(' ');
      el.style.clipPath = `path(evenodd, 'M${-o} ${-o} H${W + o} V${H + o} H${-o} Z ${hole} Z')`;
      el.classList.add('has-peel');

      // the flap: polygon in border-box px, gradient from the fold (darker) to the tip (paler), shadow underneath
      flap.style.left = `${-geo.bx}px`;
      flap.style.top = `${-geo.by}px`;
      flap.style.width = `${W}px`;
      flap.style.height = `${H}px`;
      face.style.clipPath = `polygon(${flapPts.map((p) => `${p[0].toFixed(2)}px ${p[1].toFixed(2)}px`).join(',')})`;
      const gdx = n[0];
      const gdy = n[1];
      const ang = (Math.atan2(gdx, -gdy) * 180) / Math.PI;
      const Lg = Math.abs(W * gdx) + Math.abs(H * gdy);
      const along = (p) => (p[0] - W / 2) * gdx + (p[1] - H / 2) * gdy + Lg / 2;
      const sf = along([K[0] + n[0] * half, K[1] + n[1] * half]);
      const stp = along(T);
      const mid = sf + (stp - sf) * 0.5;
      face.style.background = `linear-gradient(${ang.toFixed(1)}deg, #C3CBDC ${sf.toFixed(1)}px, #E7EBF3 ${mid.toFixed(1)}px, #FBFCFE ${stp.toFixed(1)}px)`;
      flap.style.setProperty('--sd', `${(2 + L * 0.06).toFixed(1)}px`);
      flap.style.setProperty('--sb', `${(3 + L * 0.12).toFixed(1)}px`);
      flap.style.setProperty('--sa', Math.min(0.38, 0.14 + L * 0.006).toFixed(3));
      flap.style.display = 'block';
    };

    function clearPeel() {
      el.style.removeProperty('clip-path');
      el.classList.remove('has-peel');
      flap.style.display = 'none';
    }

    const targetNow = () => {
      if (dragging) return null;
      const h = hover ? PEEL_HINT : PEEL_REST;
      return [h, h];
    };

    // a damped spring toward the target (a little wobble on release)
    const loop = (now) => {
      raf = 0;
      const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000 || 0.016));
      last = now;
      const tg = targetNow();
      if (tg) {
        const k = 260;
        const c = 13;
        st.vu += (k * (tg[0] - st.u) - c * st.vu) * dt;
        st.vv += (k * (tg[1] - st.v) - c * st.vv) * dt;
        st.u += st.vu * dt;
        st.v += st.vv * dt;
        if (Math.abs(st.u - tg[0]) < 0.04 && Math.abs(st.v - tg[1]) < 0.04 && Math.abs(st.vu) + Math.abs(st.vv) < 0.4) {
          st.u = tg[0]; st.v = tg[1]; st.vu = 0; st.vv = 0;
          if (tg[0] === 0) { clearPeel(); el.classList.remove('is-peel-active'); return; }
          render();
          return;
        }
      }
      render();
      raf = requestAnimationFrame(loop);
    };
    const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(loop); } };

    const staticRender = (h) => { st.u = h; st.v = h; st.vu = 0; st.vv = 0; if (h) render(); else clearPeel(); };

    const inward = (e) => {
      // pointer position in the inward axes of the corner, relative to the shape's corner point
      const r = el.getBoundingClientRect();
      const kx = r.left + (geo.K[0] + geo.bx - geo.bx) * (r.width / geo.W);
      const ky = r.top + geo.K[1] * (r.height / geo.H);
      return [(e.clientX - kx) / (r.width / geo.W) * sx, (e.clientY - ky) / (r.height / geo.H) * sy];
    };

    const onEnter = (e) => {
      if (e.pointerType === 'touch') return;
      hover = true;
      measure();
      el.classList.add('is-peel-active');
      if (reduced()) { staticRender(PEEL_HINT); return; }
      kick();
    };
    const onLeave = () => {
      hover = false;
      if (dragging) return;
      if (reduced()) { staticRender(0); el.classList.remove('is-peel-active'); return; }
      kick();
    };

    const onDown = (e) => {
      if (e.button !== 0 || reduced()) return;
      e.stopPropagation();
      measure();
      down = { x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
      p0 = inward(e);
      t0 = [Math.max(st.u, 2), Math.max(st.v, 2)];
      dragging = true;
      pid = e.pointerId;
      el.classList.add('is-peeling', 'is-peel-active');
      try { grip.setPointerCapture(e.pointerId); } catch {}
      st.vu = 0; st.vv = 0;
      if (e.pointerType !== 'mouse') e.preventDefault();
    };
    const onMove = (e) => {
      if (!dragging || e.pointerId !== pid) return;
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) down.moved = true;
      const p = inward(e);
      st.u = Math.max(0, t0[0] + (p[0] - p0[0]));
      st.v = Math.max(0, t0[1] + (p[1] - p0[1]));
      // a peel only goes as far as the lim; the spring-back starts from what is drawn
      const l = Math.hypot(st.u, st.v);
      if (l > geo.lim) { st.u *= geo.lim / l; st.v *= geo.lim / l; }
      render();
    };
    const onUp = (e) => {
      if (!dragging || e.pointerId !== pid) return;
      dragging = false;
      pid = null;
      el.classList.remove('is-peeling');
      try { grip.releasePointerCapture(e.pointerId); } catch {}
      const tap = down && !down.moved && performance.now() - down.t < 450 && e.type === 'pointerup';
      if (tap) {
        grip.style.pointerEvents = 'none';
        let under = null;
        try { under = document.elementFromPoint(e.clientX, e.clientY); } catch {}
        grip.style.pointerEvents = '';
        const t = under && under.closest ? (under.closest('a, button, summary, [role="button"]') || under) : null;
        if (t && (t === el || el.contains(t))) { try { t.click(); } catch {} }
      }
      down = null;
      kick();
    };

    grip.addEventListener('pointerenter', onEnter);
    grip.addEventListener('pointerleave', onLeave);
    grip.addEventListener('pointerdown', onDown);
    grip.addEventListener('pointermove', onMove);
    grip.addEventListener('pointerup', onUp);
    grip.addEventListener('pointercancel', onUp);
    grip.addEventListener('lostpointercapture', onUp);
    grip.addEventListener('dragstart', (e) => e.preventDefault());

    const ctl = {
      destroy() {
        if (raf) cancelAnimationFrame(raf);
        try { ro?.disconnect(); } catch {}
        clearPeel();
        flap.remove();
        grip.remove();
        el.classList.remove('is-peelable', 'is-peeling', 'is-peel-active');
        delete el.__stkPeel;
      },
    };
    el.__stkPeel = ctl;
    flap.style.display = 'none';
    return ctl;
  } catch {
    return null;
  }
}

/** Which corner lifts (from the .stk--peel-* class), the transform-origin opposite it and the 3D hinge axis. */
function peelGeometry(el) {
  const c = el.classList;
  const corner = c.contains('stk--peel-tl') ? 'tl' : c.contains('stk--peel-tr') ? 'tr' : c.contains('stk--peel-bl') ? 'bl' : 'br';
  // The hinge runs through the opposite corner along the other diagonal; the lifted corner comes toward the viewer.
  return {
    br: { origin: '0% 0%', axis: '1, -1, 0', lift: '6%, -22px' },
    tl: { origin: '100% 100%', axis: '-1, 1, 0', lift: '-6%, -22px' },
    tr: { origin: '0% 100%', axis: '1, 1, 0', lift: '6%, -22px' },
    bl: { origin: '100% 0%', axis: '-1, -1, 0', lift: '-6%, -22px' },
  }[corner];
}

function peelFrames(el) {
  const g = peelGeometry(el);
  return [
    { offset: 0, transformOrigin: g.origin, transform: `perspective(700px) translate(0, 0) rotate3d(${g.axis}, 0deg)`, opacity: 1, '--stk-lift': 0 },
    { offset: 0.42, transformOrigin: g.origin, transform: `perspective(700px) translate(0, -2px) rotate3d(${g.axis}, 34deg)`, opacity: 1, '--stk-lift': 0.8 },
    { offset: 1, transformOrigin: g.origin, transform: `perspective(700px) translate(${g.lift}) rotate3d(${g.axis}, 72deg)`, opacity: 0, '--stk-lift': 1 },
  ];
}

export function peelOut(element, { duration = 560 } = {}) {
  const el = list(element)[0];
  if (!el) return Promise.resolve();
  if (el.classList.contains('is-peeled')) return Promise.resolve();
  if (reduced()) { el.classList.add('is-peeled'); return Promise.resolve(); }
  try {
    const anim = el.animate(peelFrames(el), { duration, easing: 'cubic-bezier(.45, 0, .7, .4)', fill: 'forwards' });
    return anim.finished.then(() => { el.classList.add('is-peeled'); anim.cancel(); }, () => {});
  } catch {
    el.classList.add('is-peeled');
    return Promise.resolve();
  }
}

export function peelIn(element, { duration = 620 } = {}) {
  const el = list(element)[0];
  if (!el) return Promise.resolve();
  el.classList.remove('is-peeled');
  if (reduced()) return Promise.resolve();
  try {
    const anim = el.animate(peelFrames(el), { duration, easing: 'cubic-bezier(.3, .6, .55, 1)', direction: 'reverse', fill: 'backwards' });
    return anim.finished.catch(() => {});
  } catch { return Promise.resolve(); }
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* makeTossable                                                                                                     */
/* ---------------------------------------------------------------------------------------------------------------- */

function boundsRect(el, bounds) {
  try {
    if (bounds === false || bounds === null) return null;
    if (bounds === 'viewport') return { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
    if (typeof bounds === 'function') return bounds(el) || null;
    if (bounds instanceof Element) return bounds.getBoundingClientRect();
    if (typeof bounds === 'string' && bounds !== 'auto') {
      const t = el.closest(bounds) || document.querySelector(bounds);
      return t ? t.getBoundingClientRect() : null;
    }
    if (bounds && typeof bounds === 'object' && 'left' in bounds) return bounds;
    const host = el.parentElement && (el.parentElement.closest('[data-stk-bounds]') || el.parentElement.closest('section, header, footer, [data-hero]'));
    if (host) {
      const sel = host.getAttribute('data-stk-bounds');
      if (sel === 'viewport') return { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
      return host.getBoundingClientRect();
    }
    return { left: 0, top: 0, right: root.clientWidth, bottom: Math.max(innerHeight, root.scrollHeight - scrollY) };
  } catch { return null; }
}

function syncMoved(el, isMoved) {
  const before = moved.size;
  if (isMoved) moved.add(el); else moved.delete(el);
  el.classList.toggle('is-moved', isMoved);
  if (moved.size !== before) {
    root.classList.toggle('has-stk-moved', moved.size > 0);
    emit(document, 'stk:change', { moved: moved.size });
  }
}

export function makeTossable(element, { bounds = 'auto', onDrop = null, flick = FLICK_SPEED } = {}) {
  const el = list(element)[0];
  if (!el) return null;
  if (controllers.has(el)) return controllers.get(el);

  let x = 0, y = 0, rot = 0;          // offsets from the authored spot (px, px, deg)
  let base = { tx: '0px', ty: '0px' }; // the element's own CSS translate, composed under the offset
  let baseR = 0;                       // its own CSS rotation (deg), composed under a throw's spin
  let drag = null;
  let flight = 0;
  let lim = null;
  const off = [];

  const readBase = () => {
    try {
      const prev = el.style.translate;
      el.style.translate = '';
      const t = getComputedStyle(el).translate;
      el.style.translate = prev;
      if (t && t !== 'none') { const [tx, ty = '0px'] = t.split(/\s+/); base = { tx, ty }; }
    } catch {}
  };
  const apply = () => {
    el.style.translate = x || y ? `calc(${base.tx} + ${x.toFixed(2)}px) calc(${base.ty} + ${y.toFixed(2)}px)` : '';
    el.style.rotate = rot ? `${(baseR + rot).toFixed(2)}deg` : '';
  };
  const stopFlight = () => { if (flight) cancelAnimationFrame(flight); flight = 0; };

  /** Allowed offset range so the sticker's box stays inside the bounds (measured once per drag). */
  const limits = () => {
    const b = boundsRect(el, bounds);
    if (!b) return null;
    const r = el.getBoundingClientRect();
    const left = r.left - x, right = r.right - x, top = r.top - y, bottom = r.bottom - y;
    let minX = b.left - left, maxX = b.right - right, minY = b.top - top, maxY = b.bottom - bottom;
    if (minX > maxX) [minX, maxX] = [maxX, minX];
    if (minY > maxY) [minY, maxY] = [maxY, minY];
    // never force a move: a sticker authored (or thrown) partly outside may stay there, it just cannot go further out
    return { minX: Math.min(minX, x), maxX: Math.max(maxX, x), minY: Math.min(minY, y), maxY: Math.max(maxY, y) };
  };
  const clampX = (v) => (lim ? clamp(v, lim.minX, lim.maxX) : v);
  const clampY = (v) => (lim ? clamp(v, lim.minY, lim.maxY) : v);

  function land(flicked) {
    flight = 0;
    el.classList.remove('is-dragging');
    root.classList.remove('is-stk-dragging');
    el.style.scale = '';
    if (!reduced()) { try { el.animate([{ scale: '1.03' }, { scale: '1' }], { duration: 180, easing: EASE_OUT }); } catch {} }
    syncMoved(el, !!(Math.abs(x) > 0.5 || Math.abs(y) > 0.5 || Math.abs(rot) > 0.5));
    const detail = { x, y, rotate: rot, flicked };
    emit(el, 'stk:drop', detail);
    try { if (typeof onDrop === 'function') onDrop(detail); } catch {}
  }

  function fly(vx, vy) {
    let vr = clamp(vx * 0.05, -240, 240);
    let last = performance.now();
    const step = (now) => {
      const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000));
      last = now;
      const decay = Math.exp(-FRICTION * dt);
      const k = (1 - decay) / FRICTION;    // exact integral of the decaying velocity over dt
      x += vx * k; y += vy * k; rot += vr * k;
      vx *= decay; vy *= decay; vr *= decay;
      if (lim) {
        if (x < lim.minX) { x = lim.minX; vx = Math.abs(vx) * BOUNCE; vr *= -BOUNCE; }
        else if (x > lim.maxX) { x = lim.maxX; vx = -Math.abs(vx) * BOUNCE; vr *= -BOUNCE; }
        if (y < lim.minY) { y = lim.minY; vy = Math.abs(vy) * BOUNCE; }
        else if (y > lim.maxY) { y = lim.maxY; vy = -Math.abs(vy) * BOUNCE; }
      }
      apply();
      if (Math.hypot(vx, vy) < 14 && Math.abs(vr) < 3) { land(true); return; }
      flight = requestAnimationFrame(step);
    };
    flight = requestAnimationFrame(step);
  }

  const pagePoint = (e) => ({ x: e.clientX + scrollX, y: e.clientY + scrollY });

  function onDown(e) {
    if (drag || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable], [data-stk-nodrag]')) return;
    if (flight) { stopFlight(); land(true); }
    const p = pagePoint(e);
    let panY = false;
    try { panY = e.pointerType === 'touch' && /pan-y|auto|manipulation/.test(getComputedStyle(el).touchAction); } catch {}
    drag = { id: e.pointerId, type: e.pointerType, panY, sx: p.x, sy: p.y, ox: x, oy: y, moved: false, samples: [{ x: p.x, y: p.y, t: e.timeStamp }] };
    addEventListener('pointermove', onMove, { passive: false });
    addEventListener('pointerup', onUp);
    addEventListener('pointercancel', onUp);
  }

  function begin(e) {
    drag.moved = true;
    if (!x && !y) readBase();
    if (!rot) baseR = rotationOf(el);
    lim = limits();
    el.classList.add('is-dragging');
    root.classList.add('is-stk-dragging');
    el.style.zIndex = String(++topZ);
    el.style.scale = '1.03';
    if (!reduced()) { try { el.animate([{ scale: '1' }, { scale: '1.03' }], { duration: 110, easing: EASE_OUT }); } catch {} }
    try { el.setPointerCapture(e.pointerId); } catch {}
    try { getSelection()?.removeAllRanges(); } catch {}
    emit(el, 'stk:grab', { x, y });
  }

  const unlisten = () => {
    removeEventListener('pointermove', onMove);
    removeEventListener('pointerup', onUp);
    removeEventListener('pointercancel', onUp);
  };

  function onMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const p = pagePoint(e);
    if (!drag.moved) {
      const dx = p.x - drag.sx, dy = p.y - drag.sy;
      if (Math.hypot(dx, dy) < (drag.type === 'mouse' ? 3 : 6)) return;
      // Touch where the page may scroll vertically: a mostly vertical swipe is the page's, never a drag
      if (drag.panY && Math.abs(dy) > Math.abs(dx)) { drag = null; unlisten(); return; }
      begin(e);
    }
    if (e.cancelable) e.preventDefault();
    x = clampX(drag.ox + p.x - drag.sx);
    y = clampY(drag.oy + p.y - drag.sy);
    apply();
    const s = drag.samples;
    s.push({ x: p.x, y: p.y, t: e.timeStamp });
    while (s.length > 2 && e.timeStamp - s[1].t > FLICK_WINDOW * 2) s.shift();
  }

  function onUp(e) {
    if (!drag || e.pointerId !== drag.id) return;
    unlisten();
    const d = drag;
    drag = null;
    if (!d.moved) return;                                   // a plain press: let the click through
    try { el.releasePointerCapture(d.id); } catch {}
    // A drag never clicks: swallow the click this release would fire on the sticker.
    const swallow = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
    el.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => el.removeEventListener('click', swallow, { capture: true }), 0);

    const now = e.timeStamp;
    let end = d.samples[d.samples.length - 1];
    if (e.type === 'pointerup') {
      // land exactly under the release point
      const p = pagePoint(e);
      x = clampX(d.ox + p.x - d.sx);
      y = clampY(d.oy + p.y - d.sy);
      apply();
      end = { x: p.x, y: p.y, t: now };
    }
    // Release speed over the last ~60 ms: from the last sample at or before (now - 60 ms) to the release point,
    // divided by the real elapsed time, so a pause before letting go reads as slow.
    let from = d.samples[0];
    for (const s of d.samples) { if (now - s.t >= FLICK_WINDOW) from = s; else break; }
    const dt = Math.max(16, now - from.t) / 1000;
    let vx = (end.x - from.x) / dt, vy = (end.y - from.y) / dt;
    const speed = Math.hypot(vx, vy);
    if (e.type === 'pointerup' && speed > flick && !reduced()) {
      if (speed > MAX_SPEED) { vx *= MAX_SPEED / speed; vy *= MAX_SPEED / speed; }
      fly(vx, vy);
    } else {
      land(false);
    }
  }

  const onDragStart = (e) => e.preventDefault();
  el.addEventListener('pointerdown', onDown);
  el.addEventListener('dragstart', onDragStart);
  off.push(() => el.removeEventListener('pointerdown', onDown), () => el.removeEventListener('dragstart', onDragStart));
  el.classList.add('is-tossable');
  if (el.tagName === 'IMG') el.draggable = false;
  el.querySelectorAll('img').forEach((img) => { img.draggable = false; });

  const controller = {
    el,
    offset: () => ({ x, y, rotate: rot }),
    /** Back to the authored spot. animate=false jumps. */
    reset({ animate = true, delay = 0, duration = 520 } = {}) {
      stopFlight();
      if (!x && !y && !rot) { el.style.zIndex = ''; return Promise.resolve(); }
      let from = null;
      try { const cs = getComputedStyle(el); from = { translate: cs.translate, rotate: cs.rotate }; } catch {}
      x = 0; y = 0; rot = 0;
      apply();
      syncMoved(el, false);
      if (!animate || reduced() || !from) { el.style.zIndex = ''; return Promise.resolve(); }
      try {
        const cs = getComputedStyle(el);
        const anim = el.animate([from, { translate: cs.translate, rotate: cs.rotate }], { duration, delay, easing: 'cubic-bezier(.2, .9, .25, 1)', fill: 'backwards' });
        return anim.finished.then(() => { el.style.zIndex = ''; }, () => {});
      } catch { el.style.zIndex = ''; return Promise.resolve(); }
    },
    destroy() {
      stopFlight();
      off.forEach((fn) => { try { fn(); } catch {} });
      el.classList.remove('is-tossable', 'is-dragging');
      controllers.delete(el);
    },
  };
  controllers.set(el, controller);
  return controller;
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* tidy                                                                                                             */
/* ---------------------------------------------------------------------------------------------------------------- */

export function tidy(elements, { stagger = 40, duration = 520 } = {}) {
  const els = (elements ? list(elements) : [...moved]).filter((el) => controllers.has(el));
  return Promise.all(els.map((el, i) => controllers.get(el).reset({ delay: i * stagger, duration }))).then(() => {});
}

/* ---------------------------------------------------------------------------------------------------------------- */
/* Auto-binding                                                                                                     */
/* ---------------------------------------------------------------------------------------------------------------- */

let slapIO = null;
const pendingSlaps = new Set();
let introDone = false;

function observeSlap(el) {
  if (el.classList.contains('is-slapped') || el.__stkSlap) return;
  el.__stkSlap = true;
  if (reduced()) { el.classList.add('is-slapped'); return; }
  if (!introDone || !slapIO) { pendingSlaps.add(el); return; }
  slapIO.observe(el);
}

function startSlapObserver() {
  try {
    slapIO = new IntersectionObserver((entries) => {
      const now = [];
      entries.forEach((en) => {
        if (!en.isIntersecting && en.boundingClientRect.bottom > 0) return;
        slapIO.unobserve(en.target);
        if (!en.isIntersecting) { en.target.classList.add('is-slapped'); return; }   // already scrolled past
        now.push(en.target);
      });
      if (!now.length) return;
      now.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
      slapIn(now);
    }, { rootMargin: '0px 0px -6% 0px', threshold: 0.15 });
  } catch {
    slapIO = null;
  }
  introDone = true;
  pendingSlaps.forEach((el) => { if (slapIO) slapIO.observe(el); else el.classList.add('is-slapped'); });
  pendingSlaps.clear();
}

function scan(scope) {
  try {
    const pick = (sel) => [...(scope.matches?.(sel) ? [scope] : []), ...scope.querySelectorAll(sel)];
    pick('[data-stk-slap]').forEach(observeSlap);
    pick('[data-stk-peel]').forEach((el) => {
      const c = el.getAttribute('data-stk-peel');
      const m = parseFloat(el.getAttribute('data-stk-peel-max'));
      makePeelable(el, { corner: c || 'br', max: m > 0 ? m : 0 });
    });
    if (fineHover()) pick('.rcard__tbadge').forEach((el) => makePeelable(el, { corner: 'tr' }));
    pick('[data-stk-toss]').forEach((el) => {
      const b = el.getAttribute('data-stk-bounds');
      makeTossable(el, b ? { bounds: b } : {});
    });
  } catch {}
}

/** Binds every hook on the page (idempotent) and keeps binding hooks added later. */
export function init() {
  if (started) return;
  started = true;
  root.classList.add('stk-live');
  scan(document);

  const go = () => { if (!introDone) startSlapObserver(); };
  if (!root.classList.contains('is-intro')) go();
  else {
    try { whenIntroDone().then(go); } catch {}
    document.addEventListener('intro:done', go, { once: true });
    setTimeout(go, 4000);   // the intro has its own 3s failsafe; never wait past it
  }

  try {
    new MutationObserver((records) => {
      records.forEach((r) => r.addedNodes.forEach((n) => { if (n.nodeType === 1) scan(n); }));
    }).observe(document.body, { childList: true, subtree: true });
  } catch {}

  document.addEventListener('click', (e) => {
    const btn = e.target instanceof Element ? e.target.closest('[data-stk-tidy]') : null;
    if (!btn) return;
    const sel = btn.getAttribute('data-stk-tidy');
    let scope = null;
    try { scope = sel ? document.querySelector(sel) : null; } catch {}
    tidy(scope ? [...moved].filter((el) => scope.contains(el)) : undefined);
  });
}
