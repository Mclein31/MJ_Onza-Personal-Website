/**
 * motion.js: the one shared motion setup for the whole site (GSAP + ScrollTrigger + SplitText + Lenis).
 *
 * Design-agnostic: it only reads data hooks and CSS custom properties, and only writes state classes.
 * Never throws; every public function is safe to call before init, twice, or with missing hooks.
 *
 * WHAT INIT DOES (initMotion(), idempotent)
 *   - registers ScrollTrigger and SplitText once (re-exported below so every module shares one gsap instance:
 *     `import { gsap, ScrollTrigger, SplitText } from './motion.js'`)
 *   - Lenis smoothing is OFF (SMOOTH_WHEEL = false, owner 2026-11-25: the lerp made wheel/trackpad scrolling feel
 *     like it was being slowed down). Every visitor gets native scroll; the Lenis path below stays as a lazy dynamic
 *     import for a quick revert. When enabled it starts only on fine pointers with motion allowed.
 *   - syncs Lenis with ScrollTrigger on the GSAP ticker (lenis.on('scroll', ScrollTrigger.update),
 *     gsap.ticker.add(raf), lagSmoothing(0)); lagSmoothing is restored when Lenis is torn down
 *   - follows live changes: reduced-motion toggled in the OS, pointer type changing (devtools device mode,
 *     2-in-1) => Lenis is created or destroyed on the spot
 *   - calls refresh() after fonts, intro gate (intro:done / whenIntroDone()), window load, and every late <img>/<video> load
 *
 * HOOKS READ
 *   :root --header-h          fixed header height (any length: px, rem, calc, clamp). scrollTo() subtracts it.
 *                             Also give targets `scroll-margin-top: var(--header-h)` for native hash jumps.
 *   [data-lenis-prevent]      on any scrollable region / dialog that must scroll natively under Lenis
 *                             (lightbox, message dialog, menu panel). Lenis also auto-detects nested scrollers.
 *   Stylesheet                link vendor/lenis/lenis.css in <head> (stopped/prevent rules).
 *
 * STATE CLASSES WRITTEN (on <html>)
 *   is-reduced-motion   prefers-reduced-motion: reduce is on
 *   is-smooth-scroll    Lenis is running
 *   is-scroll-locked    one or more lockScroll() keys are held (written by lock.js, as is body.is-locked; the
 *                       module blocks scrolling itself: lenis.stop() with Lenis, inline overflow:hidden without)
 *   (Lenis itself adds `lenis lenis-smooth lenis-stopped`.)
 *
 * EVENTS (dispatched on document)
 *   motion:change   detail { reduced: boolean, smooth: boolean }   after init and after every mode change
 *   motion:refresh  detail { }                                     after ScrollTrigger.refresh() ran
 *
 * API
 *   initMotion(options?)               -> { gsap, ScrollTrigger, SplitText, lenis }   options: { lerp = 0.1 }
 *   reducedMotion()                    -> boolean (live)
 *   isFinePointer()                    -> boolean (live `(hover: hover) and (pointer: fine)`)
 *   onMotionPreferenceChange(cb)       cb(reduced:boolean); returns an unsubscribe function
 *   isSmoothScroll(), getLenis()       -> boolean / Lenis | null
 *   scrollTo(target, opts?)            target: number (absolute px) | Element | selector | "#id".
 *                                      opts: { offset = 0, immediate = false, duration, onComplete }
 *                                      Element targets stop `--header-h` px short. Returns true if accepted.
 *                                      Uses Lenis when running, native smooth scroll otherwise, instant when
 *                                      motion is reduced. Does nothing (returns false) while scroll is locked.
 *   refresh(opts?)                     debounced (~100ms) lenis.resize() + ScrollTrigger.refresh(); { now: true }
 *                                      runs immediately. Call after anything that changes page height.
 *   tilt(el, opts?)                    pointer 3D tilt on fine pointers only (max 6 deg, eased, resets on leave).
 *                                      opts: { max = 6, perspective = 900, scale = 1, duration = 0.32,
 *                                      resetDuration = 0.48, ease = 'power2.out' }. Returns destroy().
 *   magnetic(el, opts?)                magnetic pointer pull for buttons on fine pointers only (eased, resets on leave).
 *                                      opts: { strength = 0.28, max = 10, duration = 0.28, resetDuration = 0.45,
 *                                      ease = 'power3.out', resetEase = 'back.out(1.4)' }. Returns destroy().
 *   lockScroll(key) / unlockScroll(key)  keyed (idempotent per key) lock, re-exported from lock.js
 *   isScrollLocked()                   true while any key is held
 *   headerHeight()                     resolved --header-h in px
 *   gsap, ScrollTrigger, SplitText      re-exports
 */

import { gsap } from '../../vendor/gsap/index.js';
import { ScrollTrigger } from '../../vendor/gsap/ScrollTrigger.js';
import { lockScroll, unlockScroll, isScrollLocked, applyScrollLock, setLockHandler } from './lock.js';
import { whenIntroDone } from './intro.js';

const SplitText = null;
export { lockScroll, unlockScroll, isScrollLocked };
export { gsap, ScrollTrigger, SplitText };

const root = document.documentElement;
const mq = (q) => { try { return matchMedia(q); } catch { return null; } };

let initialised = false;
let lenis = null;
let tick = null;
let lerp = 0.1;
let probe = null;
let cachedHeaderH = -1;
let refreshTimer = 0;
let hasRefreshedOnce = false;
let lastRefreshH = 0;
let lastRefreshW = 0;
let lastRefreshVH = 0;
let lastPinCount = 0;
let pendingForce = false;
let lastScrollAt = -1e9;
const prefListeners = new Set();

/* ---------- preference ---------- */

export function reducedMotion() {
  const m = mq('(prefers-reduced-motion: reduce)');
  return !!(m && m.matches);
}

/* CALM (owner round 5, 2026-12-02: "minimize the animations, it's too much"). Decorative motion is off: scroll
   slap-ins, staged section entrances (About, Activity, Stack, Contact, footer wordmark), idle corner lifts, the
   hero scroll drift, count-ups and pointer tilt/magnet effects. Those elements appear in place, exactly as with
   reduced motion. Still animated: the intro, the hero's one entrance, the small heading/block fades (reveal.js,
   journey.js, proof.js) and everything the visitor drives (toss, Work ribbon, lanyard, peels, dialogs).
   Set to false to bring the decorative motion back. */
export const CALM = true;
/** true when decorative (non-essential) motion should not play */
export function calmMotion() { return CALM || reducedMotion(); }

export function isFinePointer() {
  const m = mq('(hover: hover) and (pointer: fine)');
  return !!(m && m.matches);
}

let prefWatching = false;
function watchPreference() {
  if (prefWatching) return;
  prefWatching = true;
  const reduce = mq('(prefers-reduced-motion: reduce)');
  const pointer = mq('(pointer: fine)');
  const hoverPointer = mq('(hover: hover) and (pointer: fine)');
  const onReduce = () => {
    const r = reducedMotion();
    syncMode();
    prefListeners.forEach((cb) => { try { cb(r); } catch {} });
  };
  try { reduce?.addEventListener('change', onReduce); } catch {}
  try { pointer?.addEventListener('change', () => syncMode()); } catch {}
  try { hoverPointer?.addEventListener('change', () => syncMode()); } catch {}
}

export function onMotionPreferenceChange(cb) {
  if (typeof cb !== 'function') return () => {};
  prefListeners.add(cb);
  watchPreference();
  return () => prefListeners.delete(cb);
}

// Native scroll everywhere. Flip to true to bring Lenis smooth-wheel back (fine pointers, motion allowed only).
const SMOOTH_WHEEL = false;

const wantSmooth = () => {
  if (!SMOOTH_WHEEL) return false;
  const fine = mq('(pointer: fine)');
  return !reducedMotion() && !!(fine && fine.matches);
};

/* ---------- Lenis lifecycle ---------- */

let settleBound = false;
let lenisLoading = null;

function startLenis() {
  if (lenis || lenisLoading) return;
  lenisLoading = import('../../vendor/lenis/lenis.js')
    .then(({ default: Lenis }) => {
      if (!wantSmooth() || lenis) return;
      lenis = new Lenis({ autoRaf: false, lerp, smoothWheel: true, syncTouch: false, allowNestedScroll: true, anchors: false });
      lenis.on('scroll', ScrollTrigger.update);
      // Lenis quirk: a native scroll event that arrives with zero velocity (a layout shift right after a jump) sets
      // isScrolling = 'native' but never arms the timer that clears it, so html.lenis-scrolling can stay for good.
      // Once the page has been quiet for 450ms, clear that state ourselves (a 'smooth' run is left alone).
      if (!settleBound) {
        settleBound = true;
        let quiet = 0;
        window.addEventListener('scroll', () => {
          clearTimeout(quiet);
          quiet = setTimeout(() => { try { if (lenis && lenis.isScrolling === 'native') lenis.isScrolling = false; } catch {} }, 450);
        }, { passive: true });
      }
      tick = (time) => { try { lenis && lenis.raf(time * 1000); } catch {} };
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);
      if (isScrollLocked()) lenis.stop();
      root.classList.toggle('is-smooth-scroll', !!lenis);
      applyScrollLock();
      refresh();
      document.dispatchEvent(new CustomEvent('motion:change', { detail: { reduced: reducedMotion(), smooth: !!lenis } }));
    })
    .catch(() => {
      lenis = null;
      tick = null;
    })
    .finally(() => {
      lenisLoading = null;
    });
}

function stopLenis() {
  if (!lenis) return;
  try { if (tick) gsap.ticker.remove(tick); } catch {}
  try { lenis.destroy(); } catch {}
  try { gsap.ticker.lagSmoothing(500, 33); } catch {}
  lenis = null;
  tick = null;
}

function syncMode() {
  try {
    const reduced = reducedMotion();
    const before = !!lenis;
    if (wantSmooth()) startLenis(); else stopLenis();
    root.classList.toggle('is-reduced-motion', reduced);
    root.classList.toggle('is-smooth-scroll', !!lenis);
    applyScrollLock();
    if (before !== !!lenis) refresh();
    document.dispatchEvent(new CustomEvent('motion:change', { detail: { reduced, smooth: !!lenis } }));
  } catch {}
}

export const getLenis = () => lenis;
export const isSmoothScroll = () => !!lenis;

/* ---------- scroll lock ---------- */

// The keyed lock registry lives in lock.js (shared with dialogs on pages that never load GSAP). Here is the
// policy: while a key is held and Lenis runs, Lenis is stopped; otherwise lock.js falls back to overflow:hidden.
setLockHandler((on) => {
  if (!lenis) return false;
  try { if (on) lenis.stop(); else lenis.start(); } catch {}
  return true;
});

/* ---------- header offset + scrollTo ---------- */

export function headerHeight() {
  try {
    if (cachedHeaderH >= 0) return cachedHeaderH;
    if (!probe) {
      if (!document.body) return 0;
      probe = document.createElement('div');
      probe.setAttribute('aria-hidden', 'true');
      probe.style.cssText = 'position:absolute;left:0;top:0;width:0;height:var(--header-h,0px);visibility:hidden;pointer-events:none;';
      document.body.append(probe);
    }
    cachedHeaderH = probe.offsetHeight || 0;
    return cachedHeaderH;
  } catch { return 0; }
}

function resolveTop(target) {
  if (typeof target === 'number') return Number.isFinite(target) ? target : null;
  let el = target;
  if (typeof target === 'string') {
    try { el = target.startsWith('#') ? document.getElementById(decodeURIComponent(target.slice(1))) : document.querySelector(target); } catch { el = null; }
  }
  if (!(el instanceof Element)) return null;
  return el.getBoundingClientRect().top + window.scrollY - headerHeight();
}

export function scrollTo(target, { offset = 0, immediate = false, duration, onComplete } = {}) {
  try {
    const raw = resolveTop(target);
    if (raw === null) return false;
    if (isScrollLocked()) return false;
    const max = Math.max(0, root.scrollHeight - window.innerHeight);
    const top = Math.round(Math.min(Math.max(0, raw + offset), max));
    const instant = immediate || reducedMotion();

    if (lenis) {
      lenis.scrollTo(top, { immediate: instant, duration, onComplete: () => { try { onComplete?.(); } catch {} } });
      return true;
    }
    window.scrollTo({ top, behavior: instant ? 'auto' : 'smooth' });
    if (typeof onComplete === 'function') {
      let done = false;
      const finish = () => { if (done) return; done = true; window.removeEventListener('scrollend', finish); try { onComplete(); } catch {} };
      window.addEventListener('scrollend', finish, { once: true });
      setTimeout(finish, instant ? 50 : 1200);
    }
    return true;
  } catch { return false; }
}

/* ---------- refresh ---------- */

function countPins() {
  try {
    const all = ScrollTrigger.getAll();
    let n = 0;
    for (let i = 0; i < all.length; i++) if (all[i].pin) n += 1;
    return n;
  } catch { return 0; }
}

function doRefresh(force = false) {
  refreshTimer = 0;
  const sinceScroll = performance.now() - lastScrollAt;
  if (!force && hasRefreshedOnce && sinceScroll < 220) {
    refreshTimer = setTimeout(() => doRefresh(false), Math.max(80, Math.ceil(240 - sinceScroll)));
    return;
  }
  const mustRun = force || pendingForce;
  pendingForce = false;
  const h = root.scrollHeight;
  const w = window.innerWidth;
  const vh = window.innerHeight;
  const pins = countPins();
  if (
    !mustRun &&
    hasRefreshedOnce &&
    Math.abs(h - lastRefreshH) <= 2 &&
    w === lastRefreshW &&
    vh === lastRefreshVH &&
    pins === lastPinCount
  ) {
    return;
  }
  hasRefreshedOnce = true;
  cachedHeaderH = -1;
  try { lenis?.resize(); } catch {}
  try { ScrollTrigger.refresh(); } catch {}
  lastRefreshH = root.scrollHeight;
  lastRefreshW = window.innerWidth;
  lastRefreshVH = window.innerHeight;
  lastPinCount = countPins();
  document.dispatchEvent(new CustomEvent('motion:refresh'));
}

export function refresh({ now = false, force = false } = {}) {
  try {
    if (force) pendingForce = true;
    clearTimeout(refreshTimer);
    if (now) doRefresh(force);
    else refreshTimer = setTimeout(() => doRefresh(false), 220);
  } catch {}
}

/* ---------- shared pointer helpers ---------- */

/**
 * Pointer 3D tilt on fine pointers only (max 6 deg, eased, resets on leave).
 * Safe on elements that already carry section-managed transforms: never calls clearProps:'transform'.
 * Returns an idempotent destroy() function.
 */
export function tilt(el, {
  max = 6,
  perspective = 900,
  scale = 1,
  duration = 0.32,
  resetDuration = 0.48,
  ease = 'power2.out',
} = {}) {
  const noop = () => {};
  if (!(el instanceof Element)) return noop;

  try {
    const maxDeg = Math.min(6, Math.max(0, Number.isFinite(Number(max)) ? Number(max) : 6));
    const targetScale = Number.isFinite(Number(scale)) && Number(scale) > 0 ? Number(scale) : 1;
    const canTilt = () => !reducedMotion() && isFinePointer();

    let active = false;
    let destroyed = false;
    let rect = null;
    let perspectiveReady = false;
    let qx = null;
    let qy = null;

    const ensurePerspective = () => {
      if (perspectiveReady) return;
      perspectiveReady = true;
      try {
        const parent = el.parentElement;
        const parentPersp = parent ? getComputedStyle(parent).perspective : 'none';
        if (!parentPersp || parentPersp === 'none') {
          gsap.set(el, { transformPerspective: perspective });
        }
      } catch {}
    };

    const ensureQuickTo = () => {
      if (!qx) qx = gsap.quickTo(el, 'rotationX', { duration, ease });
      if (!qy) qy = gsap.quickTo(el, 'rotationY', { duration, ease });
    };

    const bindActiveWin = () => {
      window.addEventListener('blur', onLeave);
      window.addEventListener('scroll', invalidateRect, { passive: true });
      window.addEventListener('resize', invalidateRect, { passive: true });
    };
    const unbindActiveWin = () => {
      window.removeEventListener('blur', onLeave);
      window.removeEventListener('scroll', invalidateRect);
      window.removeEventListener('resize', invalidateRect);
    };

    const reset = (immediate = false) => {
      active = false;
      rect = null;
      qx = null;
      qy = null;
      unbindActiveWin();
      try {
        if (immediate) {
          gsap.killTweensOf(el, 'rotationX,rotationY,scale');
          const vars = { rotationX: 0, rotationY: 0 };
          if (targetScale !== 1) vars.scale = 1;
          gsap.set(el, vars);
          el.style.willChange = '';
          return;
        }
        const vars = {
          rotationX: 0,
          rotationY: 0,
          duration: resetDuration,
          ease: 'power3.out',
          overwrite: 'auto',
          onComplete: () => { if (!active) el.style.willChange = ''; },
        };
        if (targetScale !== 1) vars.scale = 1;
        gsap.to(el, vars);
      } catch {}
    };

    const onEnter = (e) => {
      if (destroyed || !canTilt() || e.pointerType === 'touch') return;
      active = true;
      rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) { active = false; rect = null; return; }
      ensurePerspective();
      ensureQuickTo();
      bindActiveWin();
      el.style.willChange = 'transform';
      if (targetScale !== 1) {
        gsap.to(el, { scale: targetScale, duration, ease, overwrite: 'auto' });
      }
    };

    const onMove = (e) => {
      if (destroyed || !active || !canTilt() || e.pointerType === 'touch') return;
      if (!rect) rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      ensureQuickTo();
      const nx = Math.max(-1, Math.min(1, ((e.clientX - rect.left) / rect.width) * 2 - 1));
      const ny = Math.max(-1, Math.min(1, ((e.clientY - rect.top) / rect.height) * 2 - 1));
      qx(-ny * maxDeg);
      qy(nx * maxDeg);
    };

    const onLeave = () => { if (active) reset(false); };
    const invalidateRect = () => { if (active) rect = null; };

    el.addEventListener('pointerenter', onEnter);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('pointercancel', onLeave);

    const unsubPref = onMotionPreferenceChange((isReduced) => {
      if (isReduced) reset(true);
    });
    const fineMQ = mq('(hover: hover) and (pointer: fine)');
    const onFineChange = () => { if (!canTilt()) reset(true); };
    try { fineMQ?.addEventListener('change', onFineChange); } catch {}

    return () => {
      if (destroyed) return;
      destroyed = true;
      el.removeEventListener('pointerenter', onEnter);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
      el.removeEventListener('pointercancel', onLeave);
      unbindActiveWin();
      unsubPref();
      try { fineMQ?.removeEventListener('change', onFineChange); } catch {}
      reset(true);
    };
  } catch {
    return noop;
  }
}

/**
 * Magnetic pointer attraction for buttons/CTAs on fine pointers only (eased, resets on leave).
 * Clears inline x/y transform props once settled so CSS :active press feedback continues to work.
 * Returns an idempotent destroy() function.
 */
export function magnetic(el, {
  strength = 0.28,
  max = 10,
  duration = 0.28,
  resetDuration = 0.45,
  ease = 'power3.out',
  resetEase = 'back.out(1.4)',
} = {}) {
  const noop = () => {};
  if (!(el instanceof Element)) return noop;

  try {
    const pull = Number.isFinite(Number(strength)) ? Number(strength) : 0.28;
    const maxPx = Math.max(0, Number.isFinite(Number(max)) ? Number(max) : 10);
    const canMagnet = () => !reducedMotion() && isFinePointer();

    let active = false;
    let destroyed = false;
    let baseCx = 0;
    let baseCy = 0;
    let hasBase = false;
    let qx = null;
    let qy = null;

    const measureBase = () => {
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) { hasBase = false; return; }
      const curX = Number(gsap.getProperty(el, 'x')) || 0;
      const curY = Number(gsap.getProperty(el, 'y')) || 0;
      baseCx = r.left + r.width / 2 - curX;
      baseCy = r.top + r.height / 2 - curY;
      hasBase = true;
    };

    const ensureQuickTo = () => {
      if (!qx) qx = gsap.quickTo(el, 'x', { duration, ease });
      if (!qy) qy = gsap.quickTo(el, 'y', { duration, ease });
    };

    const bindActiveWin = () => {
      window.addEventListener('blur', onLeave);
      window.addEventListener('scroll', invalidateBase, { passive: true });
      window.addEventListener('resize', invalidateBase, { passive: true });
    };
    const unbindActiveWin = () => {
      window.removeEventListener('blur', onLeave);
      window.removeEventListener('scroll', invalidateBase);
      window.removeEventListener('resize', invalidateBase);
    };

    const reset = (immediate = false) => {
      active = false;
      hasBase = false;
      qx = null;
      qy = null;
      unbindActiveWin();
      try {
        if (immediate) {
          gsap.killTweensOf(el, 'x,y');
          gsap.set(el, { clearProps: 'x,y,transform' });
          el.style.willChange = '';
          return;
        }
        gsap.to(el, {
          x: 0,
          y: 0,
          duration: resetDuration,
          ease: resetEase,
          overwrite: 'auto',
          onComplete: () => {
            if (!active) {
              el.style.willChange = '';
              gsap.set(el, { clearProps: 'x,y,transform' });
            }
          },
        });
      } catch {}
    };

    const onEnter = (e) => {
      if (destroyed || !canMagnet() || e.pointerType === 'touch') return;
      active = true;
      measureBase();
      if (!hasBase) { active = false; return; }
      ensureQuickTo();
      bindActiveWin();
      el.style.willChange = 'transform';
    };

    const onMove = (e) => {
      if (destroyed || !active || !canMagnet() || e.pointerType === 'touch') return;
      if (!hasBase) measureBase();
      if (!hasBase) return;
      ensureQuickTo();
      let dx = (e.clientX - baseCx) * pull;
      let dy = (e.clientY - baseCy) * pull;
      const dist = Math.hypot(dx, dy);
      if (dist > maxPx && dist > 0) {
        const s = maxPx / dist;
        dx *= s;
        dy *= s;
      }
      qx(dx);
      qy(dy);
    };

    const onLeave = () => { if (active) reset(false); };
    const invalidateBase = () => { if (active) hasBase = false; };

    el.addEventListener('pointerenter', onEnter);
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerleave', onLeave);
    el.addEventListener('pointercancel', onLeave);

    const unsubPref = onMotionPreferenceChange((isReduced) => {
      if (isReduced) reset(true);
    });
    const fineMQ = mq('(hover: hover) and (pointer: fine)');
    const onFineChange = () => { if (!canMagnet()) reset(true); };
    try { fineMQ?.addEventListener('change', onFineChange); } catch {}

    return () => {
      if (destroyed) return;
      destroyed = true;
      el.removeEventListener('pointerenter', onEnter);
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
      el.removeEventListener('pointercancel', onLeave);
      unbindActiveWin();
      unsubPref();
      try { fineMQ?.removeEventListener('change', onFineChange); } catch {}
      reset(true);
    };
  } catch {
    return noop;
  }
}

/* ---------- init ---------- */

export function initMotion(options = {}) {
  try {
    if (!initialised) {
      initialised = true;
      if (Number.isFinite(options.lerp)) lerp = options.lerp;
      try { gsap.registerPlugin(ScrollTrigger); } catch {}
      try { ScrollTrigger.config({ ignoreMobileResize: true }); } catch {}
      watchPreference();
      syncMode();

      try { document.fonts?.ready?.then(() => refresh()); } catch {}
      try { whenIntroDone().then(() => refresh()); } catch {}
      if (document.readyState === 'complete') refresh(); else addEventListener('load', () => refresh(), { once: true });
      window.addEventListener('scroll', () => {
        lastScrollAt = performance.now();
      }, { passive: true });
      // Invalidate cached header height on viewport resize (debounced inside ScrollTrigger/callers).
      let rzTimer = 0;
      window.addEventListener('resize', () => {
        cachedHeaderH = -1;
        clearTimeout(rzTimer);
        rzTimer = setTimeout(() => refresh(), 180);
      }, { passive: true });
      // load / loadedmetadata do not bubble: capture them for late media, skipping hidden dialogs
      // and images whose width/height attributes already reserve their layout box.
      const late = (e) => {
        const t = e.target;
        if (!(t instanceof HTMLImageElement || t instanceof HTMLVideoElement)) return;
        if (t.closest?.('dialog:not([open])')) return;
        if (t instanceof HTMLImageElement && t.getAttribute('width') && t.getAttribute('height')) return;
        refresh();
      };
      document.addEventListener('load', late, true);
      document.addEventListener('loadedmetadata', late, true);
    }
  } catch {}
  return { gsap, ScrollTrigger, SplitText, lenis };
}
