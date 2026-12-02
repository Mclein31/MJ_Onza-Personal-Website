/**
 * intro.js: the once-per-session intro GATE. It decides whether the intro plays, owns the html state classes,
 * the Skip control, the startup failsafe and the `intro:done` event. It does NOT draw the intro: the design's
 * loader animation listens for `intro:start`, plays, and waits for the visitor to peel or skip.
 * Standalone on purpose (no GSAP import), so a broken vendor file can never keep the page hidden.
 *
 * Never throws; with no [data-intro] element on the page it resolves immediately and writes nothing to storage.
 *
 * HOOKS READ
 *   [data-intro]            the loader / overlay.
 *   [data-intro-skip]       any control(s) inside or outside the loader; click = skip. Escape also skips.
 *   sessionStorage "v6-intro"   "1" once the intro has finished (any reason except repeat/reduced/noop/failsafe).
 *                           Storage access is wrapped; when blocked an in-memory flag is used instead.
 *
 * STATE CLASSES (on <html>)
 *   is-intro    the intro is playing: hide/offset hero content under this class.
 *   intro-armed playIntro() mounted and armed the peel sheet: cancels the 6s startup failsafe so the sheet
 *               waits indefinitely until the visitor peels or skips.
 *   is-ready    the intro is over (or never played): content is revealed. Set exactly when is-intro is removed.
 *
 * EVENTS (dispatched on document)
 *   intro:start   detail { }                       the intro decided to play (not fired for repeat/reduced)
 *   intro:done    detail { reason, duration }      reason: 'complete' | 'skip' | 'failsafe' | 'repeat' |
 *                                                  'reduced' | 'noop'; duration in ms since init. Fired once.
 *                 A running animation should jump to its end (or kill itself) when reason !== 'complete'.
 *
 * FAILSAFE (startup / failure only: never cuts off a working peel sheet)
 *   JS:  if playIntro() never arms the sheet within 6000ms after navigation start (performance.now()), or
 *        never earlier than 400ms after init, or if playIntro() throws, the failsafe reveals the page.
 *   CSS: if JS fails before this module runs (or before playIntro() arms), a timed CSS animation reveals
 *        everything at 6s (`html.is-intro:not(.intro-armed)`), and no-JS never hides anything. Put this in
 *        the page <head> (critical CSS):
 *
 *     <script>               (sets is-intro before first paint, same decision as initIntro())
 *       (function(){var d=document.documentElement,p=true;
 *       try{p=sessionStorage.getItem('v6-intro')!=='1'}catch(e){}
 *       try{if(matchMedia('(prefers-reduced-motion: reduce)').matches)p=false}catch(e){}
 *       d.classList.add(p?'is-intro':'is-ready')})();
 *     </script>
 *     <style>
 *       html.is-intro:not(.intro-armed) [data-intro]      { animation: intro-leave   1ms linear 6s forwards }
 *       html.is-intro:not(.intro-armed) [data-intro-hold] { animation: intro-release 1ms linear 6s forwards }
 *       @keyframes intro-leave   { 1%, 100% { opacity: 0; visibility: hidden; pointer-events: none } }
 *       @keyframes intro-release { 1%, 100% { opacity: 1; transform: none; visibility: visible } }
 *     </style>
 *
 *   (The 1%, 100% stops are deliberate: a 1ms animation ending on `to` can stall at progress 0.99999 and leave
 *   `visibility` un-flipped.) Mark every element the intro hides with data-intro-hold (or use the same keyframes on it). The class
 *   `is-intro` is only ever added by script, so with JS disabled nothing is hidden. Because both rules are
 *   scoped to `html.is-intro:not(.intro-armed)`, arming the sheet or removing `is-intro` (is-ready) hands control
 *   back to normal styles and inline GSAP styles at once; no stale forwards-filled animation remains.
 *
 * API
 *   initIntro(options?)    -> Promise<{ reason }> resolved with intro:done.  options: { maxMs = 6000, minPlayMs = 400 }
 *   completeIntro()        the loader animation calls this when its timeline ends (reason 'complete')
 *   skipIntro()            same as pressing Skip (reason 'skip')
 *   whenIntroDone()        -> Promise<{ reason }>, safe to call before or after init
 *   introState()           -> 'idle' | 'playing' | 'done'
 */

import { makeLetterPeel } from './peel.js';

const KEY = 'v6-intro';
const root = document.documentElement;

let state = 'idle';
let armed = false;
let result = null;
let startedAt = 0;
let timers = [];
let memorySeen = false;
let resolveDone;
const donePromise = new Promise((r) => { resolveDone = r; });
let initPromise = null;

const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const seen = () => { try { return sessionStorage.getItem(KEY) === '1'; } catch { return memorySeen; } };
const markSeen = () => { memorySeen = true; try { sessionStorage.setItem(KEY, '1'); } catch {} };

export const introState = () => state;
export const whenIntroDone = () => donePromise;

function armIntro() {
  if (state === 'done') return;
  armed = true;
  timers.forEach(clearTimeout);
  timers = [];
  root.classList.add('intro-armed');
}

function failIntro() {
  armed = false;
  root.classList.remove('intro-armed', 'intro-peel');
  if (state !== 'done') {
    finish('failsafe', false);
  } else {
    root.classList.remove('is-intro');
    root.classList.add('is-ready');
  }
}

function finish(reason, remember) {
  if (state === 'done') return;
  state = 'done';
  armed = false;
  timers.forEach(clearTimeout);
  timers = [];
  document.removeEventListener('click', onClick, true);
  document.removeEventListener('keydown', onKey, true);
  try { if (remember) markSeen(); } catch {}
  root.classList.remove('is-intro', 'intro-armed');
  root.classList.add('is-ready');
  result = { reason, duration: Math.round(performance.now() - startedAt) };
  try { document.dispatchEvent(new CustomEvent('intro:done', { detail: result })); } catch {}
  resolveDone({ reason });
}

function onClick(e) {
  const el = e.target instanceof Element ? e.target.closest('[data-intro-skip]') : null;
  if (el) { e.preventDefault(); skipIntro(); }
}
function onKey(e) { if (e.key === 'Escape') skipIntro(); }

export function completeIntro() { if (state === 'playing') finish('complete', true); }
export function skipIntro() { if (state === 'playing') finish('skip', true); }

export function initIntro({ maxMs = 6000, minPlayMs = 400 } = {}) {
  if (initPromise) return initPromise;
  initPromise = donePromise;
  try {
    startedAt = performance.now();
    const el = document.querySelector('[data-intro]');

    if (!el) { finish('noop', false); return initPromise; }
    if (reduced()) { finish('reduced', false); return initPromise; }
    if (seen()) { finish('repeat', false); return initPromise; }

    state = 'playing';
    root.classList.remove('is-ready');
    root.classList.add('is-intro');

    // Startup failsafe only: cleared once playIntro() arms the sheet (html.intro-armed).
    if (!armed) {
      const wait = Math.max(minPlayMs, maxMs - startedAt);
      timers.push(setTimeout(() => { if (!armed) finish('failsafe', false); }, wait));
    }

    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKey, true);
    document.dispatchEvent(new CustomEvent('intro:start'));
  } catch {
    finish('failsafe', false);
  }
  return initPromise;
}

/* ---------------------------------------------------------------------------------------------------------------
 * playIntro(): draws the v7 sticker preloader (markup in index.html, look in styles/loader.css) and runs the PEEL.
 * Kept in this file so the gate and its drawing ship together; still no GSAP (CSS keyframes + rAF), so a broken
 * vendor file can never delay the hero.
 *
 * The letters are the header wordmark itself (.brandmark__l, same wear and die-cut edge, scaled up by loader.css).
 * Timeline (ms): letters M C L E I N slap at 80 + 150*i (300 ms each, CSS; settled by ~1130). At INVITE (1450) the
 * sheet becomes a giant sticker backing: a corner curls up (bottom-right; top-left too on phones) with a "peel me" tag
 * and an idle wiggle, and waits indefinitely (it never peels by itself) until the visitor peels it away:
 *   - drag the corner (mouse or touch): the sheet peels back across the screen; release past COMMIT (35% of the
 *     diagonal, or a fast flick) and it finishes and flies off, earlier and it springs back and keeps waiting;
 *   - tap or click the corner: it peels in one smooth sweep;
 *   - Enter / Space / Escape / the Skip button: a quick peel at once.
 *
 * The peel is geometry, not a mock-up. With corner C and the dragged point P, the fold is the perpendicular bisector of
 * C-P. The sheet's front (.intro__front) is clipped to the side that stays; the cut-off piece is drawn as the back of
 * the paper (.intro__flap), clipped to that piece and reflected across the fold with one 2D matrix, so the page shows
 * through where the paper left. A soft strip along the fold (.intro__fold) is the shadow on the page. Only clip-path
 * and transform change per frame.
 *
 * GATE: window.__introLoaderDone is resolved (index.html turns it into completeIntro()) the moment the peel starts
 * (first real drag movement, a tap or a skip), so the hero enters under the paper as it leaves. html keeps
 * `intro-peel` (the sheet stays on screen, scroll locked) from then until the sheet is gone. Spring-back after a
 * released drag returns to the invite state and keeps waiting. Reduced motion never gets here (index.html fades the
 * sheet in 300 ms, no peel).
 * ------------------------------------------------------------------------------------------------------------- */
const COUNT_MS = 1150;          // the decorative counter reaches 100 when the last letter has landed
const INVITE = 1450;            // the corner curls up (about 1.5 s in), then waits for the visitor
const SWEEP_MS = 1150;          // tap-to-peel sweep
const FAST_MS = 480;            // skip / key / drag-release finish
const COMMIT = 0.35;            // release past this share of the diagonal and the peel completes

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const f1 = (n) => (Math.round(n * 10) / 10).toString();

// Keep the points of `poly` on the side nx*x + ny*y <= k (Sutherland-Hodgman, one half-plane).
function clipPoly(poly, nx, ny, k) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const da = nx * a[0] + ny * a[1] - k, db = nx * b[0] + ny * b[1] - k;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}
const polyCss = (p) => `polygon(${p.map((q) => `${f1(q[0])}px ${f1(q[1])}px`).join(',')})`;

export async function playIntro() {
  const done = window.__introLoaderDone || (() => {});
  const el = document.querySelector('[data-intro]');
  if (!el || !root.classList.contains('is-intro')) return done();

  let released = false;
  const release = () => { if (released) return; released = true; done(); };
  let phase = 'slap';            // slap | invite | drag | spring | leave | gone
  let cleanup = () => {};
  const fail = () => {
    phase = 'gone';
    try { cleanup(); } catch {}
    failIntro();
    release();
  };

  try {
    const timers = [];
    const anims = [];
    let raf = 0;
    const later = (fn, ms) => { const id = setTimeout(fn, ms); timers.push(id); return id; };

    const front = el.querySelector('[data-intro-front]') || el;
    const stage = el.querySelector('.intro__stage');
    const stickers = [...el.querySelectorAll('[data-intro-stk]')];
    // the N peels like the hero's and the footer's (scripts/core/peel.js; dependency-free, so this module stays standalone)
    const nPeel = makeLetterPeel(stage && stage.querySelector('.tx-peel'));
    const countEl = el.querySelector('[data-intro-count]');

    // ---- geometry ------------------------------------------------------------------------------------------------
    let W = 0, H = 0, DIAG = 0, S = 56;
    const measure = () => {
      const r = el.getBoundingClientRect();
      W = r.width || innerWidth; H = r.height || innerHeight; DIAG = Math.hypot(W, H);
      S = clamp(Math.min(W, H) * 0.085, 46, 76);
    };
    measure();
    const phone = (() => { try { return matchMedia('(max-width: 720px)').matches; } catch { return false; } })();

    const mk = (cls) => { const d = document.createElement('div'); d.className = cls; d.setAttribute('aria-hidden', 'true'); return d; };
    const corners = [{ id: 'br', sx: 1, sy: 1 }, ...(phone ? [{ id: 'tl', sx: -1, sy: -1 }] : [])].map((c) => {
      c.fold = mk('intro__fold');
      c.wrap = mk('intro__flapwrap');
      c.flap = mk('intro__flap');
      c.wrap.appendChild(c.flap);
      c.grab = mk(`intro__grab intro__grab--${c.id}`);
      c.vx = 0; c.vy = 0;          // vector from the corner to the dragged point
      c.hover = false;
      el.insertBefore(c.fold, front);
      el.appendChild(c.wrap);
      el.appendChild(c.grab);
      return c;
    });
    const cornerPt = (c) => (c.sx > 0 ? [W, H] : [0, 0]);
    // inward unit vectors: the 45 degree one (idle curl, drag clamp) and the true diagonal (sweeps)
    const inward = (c) => [-c.sx * Math.SQRT1_2, -c.sy * Math.SQRT1_2];
    const diagDir = (c) => [-c.sx * W / DIAG, -c.sy * H / DIAG];
    const idleVec = (c) => [-c.sx * S, -c.sy * S];

    let lastFront = '';
    function render() {
      let shape = [[0, 0], [W, 0], [W, H], [0, H]];
      let curled = false;
      for (const c of corners) {
        const L = Math.hypot(c.vx, c.vy);
        if (L < 0.8) { c.flap.style.visibility = 'hidden'; c.fold.style.visibility = 'hidden'; continue; }
        curled = true;
        const [cx, cy] = cornerPt(c);
        const dx = -c.vx / L, dy = -c.vy / L;                     // unit vector from the fold toward the corner
        const mx = cx + c.vx / 2, my = cy + c.vy / 2;              // fold midpoint
        const k = dx * mx + dy * my;
        shape = clipPoly(shape, dx, dy, k);
        const piece = clipPoly([[0, 0], [W, 0], [W, H], [0, H]], -dx, -dy, -k);
        c.flap.style.visibility = 'visible';
        c.flap.style.clipPath = polyCss(piece);
        c.flap.style.transform = `matrix(${1 - 2 * dx * dx},${-2 * dx * dy},${-2 * dx * dy},${1 - 2 * dy * dy},${f1(2 * k * dx)},${f1(2 * k * dy)})`;
        // strips along the fold, lying on the corner side of it (rotate so the strip's +y points away from the corner)
        const th = Math.atan2(dx, -dy);                            // fold direction t = (-dy, dx)
        const len = DIAG * 3;
        const strip = (h) => `translate(${f1(mx)}px,${f1(my)}px) rotate(${th.toFixed(4)}rad) translate(${f1(-len / 2)}px,${-h}px)`;
        c.flap.style.setProperty('--shade', strip(70));
        c.flap.style.setProperty('--shade-w', `${f1(len)}px`);
        c.fold.style.width = `${f1(len)}px`;
        c.fold.style.transform = strip(44);
        c.fold.style.visibility = 'visible';
      }
      const css = curled && shape.length >= 3 ? polyCss(shape) : (curled ? 'polygon(0 0,0 0,0 0)' : 'none');
      if (css !== lastFront) { front.style.clipPath = css; lastFront = css; }
      return curled && shape.length < 3;                           // true once nothing of the front is left
    }

    // ---- animation loop ------------------------------------------------------------------------------------------
    let tween = null;              // { c, fromX, fromY, toX, toY, t0, dur, ease, cb }
    let drag = null;               // { c, id, x0, y0, offX, offY, moved, hist }
    let active = null;             // the corner being peeled; the other one (phones) eases away meanwhile
    let t0 = performance.now();
    let prev = 0;
    function frame(now) {
      raf = 0;
      try {
        const dt = Math.min(64, now - (prev || now)); prev = now;
        if (phase === 'gone') return;
        if (tween) {
          const k = clamp((now - tween.t0) / tween.dur, 0, 1);
          const e = tween.ease(k);
          const c = tween.c;
          c.vx = tween.fromX + (tween.toX - tween.fromX) * e;
          c.vy = tween.fromY + (tween.toY - tween.fromY) * e;
          if (k >= 1) { const cb = tween.cb; tween = null; if (cb) cb(); }
        } else if (phase === 'invite') {
          // idle: curl up, ease toward the target, wiggle gently
          const w = (now - t0) / 1400 * Math.PI * 2;
          for (const c of corners) {
            const [ix, iy] = idleVec(c);
            const grow = c.hover ? 1.3 : 1 + 0.13 * Math.sin(w);
            const rot = (c.hover ? 0.02 : 0.07 * Math.sin(w + 1));
            const tx = (ix * Math.cos(rot) - iy * Math.sin(rot)) * grow;
            const ty = (ix * Math.sin(rot) + iy * Math.cos(rot)) * grow;
            const a = 1 - Math.exp(-dt / 90);
            c.vx += (tx - c.vx) * a; c.vy += (ty - c.vy) * a;
          }
        }
        if (active && phase !== 'invite') {
          const a = Math.exp(-dt / 60);
          for (const c of corners) if (c !== active) { c.vx *= a; c.vy *= a; }
        }
        const empty = render();
        if (empty && phase === 'leave') return gone();
        if (phase !== 'gone' && phase !== 'slap') raf = requestAnimationFrame(frame);
      } catch {
        fail();
      }
    }
    const kick = () => { if (!raf && phase !== 'gone') raf = requestAnimationFrame(frame); };

    const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const easeFast = (t) => 0.25 * t + 0.75 * t * t;
    const easeBack = (t) => { const c1 = 1.9, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
    const run = (c, toX, toY, dur, ease, cb) => {
      tween = { c, fromX: c.vx, fromY: c.vy, toX, toY, t0: performance.now(), dur, ease, cb };
      kick();
    };

    // ---- phases ---------------------------------------------------------------------------------------------------
    function beginPeel() {                 // the visitor has committed to peeling: open the gate, lock the page
      root.classList.add('intro-peel');
      el.classList.add('is-peeling');
      release();
    }
    function gone() {
      if (phase === 'gone') return;
      phase = 'gone';
      cleanup();
      release();
    }
    // Finish the peel from wherever the corner is. dur / ease shape the sweep; `dir` is the unit direction to fly along.
    function finish(c, dur, ease, dir) {
      if (phase === 'leave' || phase === 'gone') return;
      phase = 'leave';
      drag = null;
      el.classList.remove('is-dragging', 'is-invite');
      beginPeel();
      active = c;
      const d = dir || diagDir(c);
      // distance to push the fold clear of the far corner of the sheet along d, with a margin
      const [cx, cy] = cornerPt(c);
      let ext = 0;
      for (const q of [[0, 0], [W, 0], [W, H], [0, H]]) ext = Math.max(ext, (q[0] - cx) * d[0] + (q[1] - cy) * d[1]);
      const L = 2 * ext + 40;
      run(c, d[0] * L, d[1] * L, dur, ease);
    }
    const quick = () => finish(corners[0], FAST_MS, easeFast);
    const sweep = (c) => finish(c || corners[0], SWEEP_MS, easeIO);

    function invite() {
      if (phase !== 'slap') return;
      phase = 'invite';
      measure();
      el.classList.add('is-invite');
      t0 = performance.now();
      kick();
    }

    // ---- pointer: drag the corner ------------------------------------------------------------------------------------
    function dragVec(c, px, py) {
      const [cx, cy] = cornerPt(c);
      const [nx, ny] = inward(c);
      let vx = px + drag.offX - cx, vy = py + drag.offY - cy;
      let a = vx * nx + vy * ny;
      let b = vx * -ny + vy * nx;
      a = clamp(a, 30, DIAG * 2.2);
      b = clamp(b, -a * 2.4, a * 2.4);
      return [a * nx + b * -ny, a * ny + b * nx];
    }
    corners.forEach((c) => {
      const g = c.grab;
      g.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && phase === 'invite') c.hover = true; });
      g.addEventListener('pointerleave', () => { c.hover = false; });
      g.addEventListener('pointerdown', (e) => {
        if (phase !== 'invite' || e.button > 0) return;
        e.preventDefault();
        try { g.setPointerCapture(e.pointerId); } catch {}
        tween = null;
        active = c;
        drag = { c, id: e.pointerId, x0: e.clientX, y0: e.clientY, offX: c.vx - (e.clientX - cornerPt(c)[0]), offY: c.vy - (e.clientY - cornerPt(c)[1]), moved: false, hist: [[performance.now(), e.clientX, e.clientY]] };
        c.hover = false;
      });
      g.addEventListener('pointermove', (e) => {
        if (!drag || drag.c !== c || e.pointerId !== drag.id || phase !== (drag.moved ? 'drag' : 'invite')) return;
        if (!drag.moved) {
          if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5) return;
          drag.moved = true; phase = 'drag';
          el.classList.remove('is-invite'); el.classList.add('is-dragging');
          beginPeel();
        }
        const h = drag.hist; h.push([performance.now(), e.clientX, e.clientY]); while (h.length > 6 || (h.length > 2 && h[h.length - 1][0] - h[0][0] > 120)) h.shift();
        [c.vx, c.vy] = dragVec(c, e.clientX, e.clientY);
        kick();
      });
      const end = (e) => {
        if (!drag || drag.c !== c || e.pointerId !== drag.id) return;
        const d = drag; drag = null;
        try { g.releasePointerCapture(e.pointerId); } catch {}
        if (!d.moved) { if (e.type === 'pointerup') sweep(c); return; }       // a tap peels it
        el.classList.remove('is-dragging');
        const L = Math.hypot(c.vx, c.vy);
        const [nx, ny] = inward(c);
        const h = d.hist, a = h[0], b = h[h.length - 1];
        const dtm = Math.max(1, b[0] - a[0]);
        const speed = ((b[1] - a[1]) * nx + (b[2] - a[2]) * ny) / dtm;        // px/ms along the inward axis
        if (e.type === 'pointerup' && (L / DIAG >= COMMIT || (speed > 1.1 && L > S * 2.2))) {
          phase = 'drag';
          finish(c, FAST_MS + 120, easeFast, [c.vx / L, c.vy / L]);
        } else {
          phase = 'spring';
          const [ix, iy] = idleVec(c);
          run(c, ix, iy, 520, easeBack, () => {
            phase = 'invite'; el.classList.remove('is-peeling'); el.classList.add('is-invite'); t0 = performance.now();
          });
        }
      };
      g.addEventListener('pointerup', end);
      g.addEventListener('pointercancel', end);
    });

    // ---- keyboard / skip / wheel / resize --------------------------------------------------------------------------------
    const skipNow = () => { if (phase === 'slap') { phase = 'invite'; measure(); } if (phase === 'invite' || phase === 'drag' || phase === 'spring') { drag = null; quick(); } };
    function onKey(e) {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        if (phase === 'leave' || phase === 'gone') return;
        e.preventDefault();
        skipNow();
      }
    }
    document.addEventListener('keydown', onKey, true);
    const skipBtn = el.querySelector('[data-intro-skip]');
    if (skipBtn) skipBtn.addEventListener('click', (e) => { e.preventDefault(); skipNow(); });
    el.addEventListener('wheel', (e) => { e.preventDefault(); e.stopPropagation(); }, { passive: false });
    function onResize() { measure(); kick(); }
    window.addEventListener('resize', onResize);
    function onIntroDone(e) {
      const r = e.detail && e.detail.reason;
      if (r === 'complete') return;
      if (r === 'skip' || r === 'failsafe') return skipNow();            // the sheet still peels away, quickly
      if (phase !== 'gone') { phase = 'gone'; cleanup(); release(); }   // anything else: drop the sheet at once
    }
    document.addEventListener('intro:done', onIntroDone);

    cleanup = () => {
      timers.forEach(clearTimeout); timers.length = 0;
      cancelAnimationFrame(raf); raf = 0; tween = null;
      anims.forEach((a) => { try { a.cancel(); } catch {} });
      window.removeEventListener('resize', onResize);
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('intro:done', onIntroDone);
      root.classList.remove('intro-peel', 'intro-armed');
      el.classList.remove('is-dragging', 'is-invite');
      front.style.clipPath = '';
      nPeel.destroy();
    };

    // The letter face, capped at 500 ms so the slaps never wait long.
    if (document.fonts && typeof document.fonts.load === 'function') {
      try { await Promise.race([document.fonts.load('1em Anton'), new Promise((r) => setTimeout(r, 500))]); } catch {}
    }
    if (phase === 'gone' || !root.classList.contains('is-intro')) { if (phase !== 'leave' && phase !== 'gone') { phase = 'gone'; cleanup(); release(); } return; }

    measure();
    if (!W || !H) { fail(); return; }
    armIntro();

    el.classList.add('is-play');
    t0 = performance.now();
    const tPlay = t0;

    // A tiny paper shake each time a letter lands (transform only, 2 px).
    if (stage && stage.animate) {
      stickers.forEach((s, i) => {
        const at = 80 + i * 150 + 150;
        const dx = i % 2 ? 2 : -2;
        later(() => {
          if (phase !== 'slap') return;
          anims.push(stage.animate(
            [{ translate: '0 0' }, { translate: `${dx}px 1.5px` }, { translate: `${-dx / 2}px -1px` }, { translate: '0 0' }],
            { duration: 130, easing: 'ease-out' }));
        }, at);
      });
    }

    // Counter 000 to 100 over the slap run (decorative, aria-hidden).
    if (countEl) {
      let last = -1;
      const tick = () => {
        const v = Math.min(100, Math.round(((performance.now() - tPlay) / COUNT_MS) * 100));
        if (v !== last) { last = v; countEl.textContent = String(v).padStart(3, '0'); }
        if (v < 100 && phase !== 'gone') requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }

    // The invite: once the stickers have landed the corner curls up and waits for the visitor.
    later(invite, INVITE);
  } catch {
    fail();
  }
}
