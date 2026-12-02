/*
 * reveal.js: lightweight block-level scroll reveals (transform + opacity only).
 * Driven by a single IntersectionObserver and CSS compositor transitions (styles/base.css):
 *   - No per-scroll layout reads, no per-word/per-line SplitText, no clip-path/filter/box-shadow animation.
 *   - Collapses .section-head groups and [data-reveal-stagger] containers into one block reveal;
 *     decorative hairline .rule elements appear cleanly without separate animations.
 *   - Short distances (<=14px) and durations (<=360ms); unobserves each element once revealed and
 *     disconnects the observer when done; never animates elements already above the viewport.
 *   - Preserves the 4s CSS failsafe (html.has-reveal:not(.reveal-live)) and live reduced-motion support.
 *
 * API
 *   init()                    idempotent setup; never throws
 *   observe(scope = document) register newly inserted markup under `scope`
 *   reveal(el, opts?)         reveal an element immediately; opts: { immediate = false }
 *   destroy()                 teardown observers/listeners; leaves all elements visible
 */
import { reducedMotion, onMotionPreferenceChange, CALM } from '../core/motion.js';
import { whenIntroDone } from '../core/intro.js';

const root = document.documentElement;
const SELECTOR = '[data-reveal], [data-reveal-stagger], [data-tick], [data-scan]';
const MAX_DELAY_MS = 120;
const DONE_MS = 420;

let initialized = false;
let destroyed = false;
let introReady = false;
let io = null;
let warmObserver = null;
let primeObserver = null;   // promotes waiting elements to their own layer ~half a screen before they fade in (.rv-prime)
let unsubPref = null;
let introFailsafeTimer = 0;

const cleanups = [];
const records = new Map(); // Element -> Record (only unrevealed/pending elements while active)
const childToBlock = new WeakMap(); // collapsed child Element -> block Element
const activeTimers = new Set();
const activeTickRafs = new Set();

/* ---------- helpers ---------- */

function parseDelayMs(raw) {
  if (raw == null) return 0;
  const s = String(raw).trim().toLowerCase();
  if (!s) return 0;
  let ms = NaN;
  if (s.endsWith('ms')) ms = parseFloat(s.slice(0, -2));
  else if (s.endsWith('s')) ms = parseFloat(s.slice(0, -1)) * 1000;
  else {
    const n = parseFloat(s);
    if (Number.isFinite(n)) ms = n >= 5 ? n : n * 1000;
  }
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.min(Math.round(ms), MAX_DELAY_MS);
}

function isHiddenAncestor(el) {
  let cur = el;
  while (cur && cur !== root) {
    if (cur.tagName === 'DIALOG' && !cur.hasAttribute('open')) return true;
    if (cur.tagName === 'DETAILS' && !cur.hasAttribute('open') && el.tagName !== 'SUMMARY' && !el.closest('summary')) {
      return true;
    }
    cur = cur.parentElement;
  }
  return false;
}

function isDecorativeRule(el) {
  if (!el.classList.contains('rule')) return false;
  const t = (el.getAttribute('data-reveal') || '').trim().toLowerCase();
  return t === 'draw' || t === 'clip' || t === 'fade';
}

function showInstant(el) {
  el.style.removeProperty('--d');
  el.classList.add('is-instant', 'is-in', 'is-done');
  requestAnimationFrame(() => {
    el.classList.remove('is-instant');
  });
}

function scheduleTimer(fn, ms) {
  const id = setTimeout(() => {
    activeTimers.delete(id);
    fn();
  }, ms);
  activeTimers.add(id);
  return id;
}

/* ---------- number ticks (<=420ms, pauses/completes cleanly if hidden) ---------- */

const NUM = /-?\d[\d,]*(?:\.\d+)?/;

function tick(el, delayMs = 0) {
  try {
    const text = el.textContent;
    const m = text && text.match(NUM);
    if (!m) return;
    const raw = m[0];
    const target = Number(raw.replace(/,/g, ''));
    if (!Number.isFinite(target)) return;
    const from = Number(el.getAttribute('data-tick-from')) || 0;
    if (from === target) return;

    const decimals = (raw.split('.')[1] || '').length;
    const commas = raw.includes(',');
    const pad = /^-?0\d/.test(raw) ? raw.replace(/^-/, '').split('.')[0].length : 0;
    const before = text.slice(0, m.index);
    const after = text.slice(m.index + raw.length);

    const fmt = (v) => {
      let s = Math.abs(v).toFixed(decimals);
      if (pad) s = s.padStart(pad + (decimals ? decimals + 1 : 0), '0');
      if (commas) {
        const [i, d] = s.split('.');
        s = i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d ? `.${d}` : '');
      }
      return before + (v < 0 ? '-' : '') + s + after;
    };

    const dur = Math.min(420, 260 + Math.log10(Math.abs(target - from) + 1) * 70);
    const t0 = performance.now() + delayMs;
    let last = fmt(from);
    el.textContent = last;

    let rafId = 0;
    const frame = (now) => {
      activeTickRafs.delete(rafId);
      if (destroyed || reducedMotion() || document.hidden || !el.isConnected) {
        if (el.isConnected && el.textContent === last) el.textContent = text;
        return;
      }
      if (el.textContent !== last) return;
      const p = Math.min(1, Math.max(0, (now - t0) / dur));
      const e = 1 - Math.pow(1 - p, 3);
      last = p >= 1 ? text : fmt(decimals === 0 ? Math.round(from + (target - from) * e) : from + (target - from) * e);
      el.textContent = last;
      if (p < 1) {
        rafId = requestAnimationFrame(frame);
        activeTickRafs.add(rafId);
      }
    };
    rafId = requestAnimationFrame(frame);
    activeTickRafs.add(rafId);
  } catch {}
}

/* ---------- record lifecycle ---------- */

function detachRecord(rec) {
  if (io) {
    try { io.unobserve(rec.el); } catch {}
  }
  records.delete(rec.el);
  if (io && records.size === 0) {
    try { io.disconnect(); } catch {}
    io = null;
  }
}

function finishRecordInstant(rec) {
  if (rec.status === 'done') return;
  rec.status = 'done';
  detachRecord(rec);
  showInstant(rec.el);
}

function playRecord(rec) {
  if (rec.status === 'done') return;
  if (reducedMotion() || document.hidden) {
    finishRecordInstant(rec);
    return;
  }
  rec.status = 'done';
  detachRecord(rec);

  const el = rec.el;
  if (rec.delayMs > 0) el.style.setProperty('--d', `${rec.delayMs}ms`);
  else el.style.removeProperty('--d');

  el.classList.add('is-in');

  if (rec.hasTick) {
    tick(el, rec.delayMs);
  }

  scheduleTimer(() => {
    if (!destroyed && el.isConnected) {
      el.classList.add('is-done');
      el.style.removeProperty('--d');
    }
  }, rec.delayMs + DONE_MS);
}

function handleEntry(rec, isIntersecting, rectBottom) {
  if (destroyed || rec.status === 'done') return;
  if (reducedMotion()) {
    finishRecordInstant(rec);
    return;
  }
  if (!isIntersecting) {
    if (rectBottom <= 0) finishRecordInstant(rec);
    return;
  }
  if (!introReady) {
    rec.status = 'queued';
    return;
  }
  playRecord(rec);
}

function ensureObserver() {
  if (io || destroyed || typeof IntersectionObserver !== 'function') return io;
  io = new IntersectionObserver(
    (entries) => {
      if (destroyed) return;
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        const rec = records.get(entry.target);
        if (!rec || rec.status === 'done') {
          try { io?.unobserve(entry.target); } catch {}
          continue;
        }
        handleEntry(rec, entry.isIntersecting, entry.boundingClientRect.bottom);
      }
    },
    { rootMargin: '0px 0px -2% 0px', threshold: 0.01 },
  );
  return io;
}

/** One batched read pass used ONLY on hashchange or post-intro flush (never on scroll). */
function syncVisibleRecords(flushOnlyQueued = false) {
  if (destroyed || !records.size) return;
  const vh = window.innerHeight || 800;
  const items = [];
  for (const rec of records.values()) {
    if (rec.status === 'done') continue;
    if (flushOnlyQueued && rec.status !== 'queued') continue;
    if (!rec.el.isConnected) {
      detachRecord(rec);
      continue;
    }
    items.push({ rec, rect: rec.el.getBoundingClientRect() });
  }
  for (let i = 0; i < items.length; i++) {
    const { rec, rect } = items[i];
    if (rect.width === 0 && rect.height === 0) continue;
    if (rect.bottom <= 0) {
      finishRecordInstant(rec);
    } else if (rect.top < vh * 0.96 || rec.status === 'queued') {
      playRecord(rec);
    }
  }
}

/* ---------- block consolidation & observation ---------- */

function registerBlock(el, { delayMs = 0, hasTick = false, isBlock = false } = {}) {
  if (records.has(el) || el.classList.contains('is-done')) return null;
  if (isBlock && !el.hasAttribute('data-reveal')) {
    el.setAttribute('data-reveal-block', '');
  }
  const rec = {
    el,
    delayMs,
    hasTick,
    status: 'pending',
  };
  records.set(el, rec);
  return rec;
}

export function observe(scope = document) {
  try {
    if (destroyed) return;
    if (!(scope instanceof Element || scope instanceof Document)) return;

    const rawEls = [...scope.querySelectorAll(SELECTOR)];
    if (scope instanceof Element && scope.matches(SELECTOR)) rawEls.unshift(scope);

    if (reducedMotion()) {
      for (const el of rawEls) {
        showInstant(el);
        if (el.hasAttribute('data-reveal-stagger')) {
          for (const child of el.children) showInstant(child);
        }
      }
      return;
    }

    const candidates = [];
    const seenHeads = new Set();

    for (const el of rawEls) {
      if (records.has(el) || el.classList.contains('is-done')) continue;

      // Hidden dialog/details ancestors stay visible immediately when opened.
      if (isHiddenAncestor(el)) {
        showInstant(el);
        continue;
      }

      // Decorative 1px hairline rules: show cleanly without separate animations.
      if (isDecorativeRule(el)) {
        showInstant(el);
        continue;
      }

      // Collapse .section-head groups with 2+ [data-reveal] children into ONE block reveal.
      const head = el.closest('.section-head');
      if (head && !el.hasAttribute('data-tick') && !el.hasAttribute('data-scan') && head.querySelectorAll('[data-reveal]').length >= 2) {
        childToBlock.set(el, head);
        showInstant(el);
        if (!seenHeads.has(head) && !records.has(head) && !head.classList.contains('is-done')) {
          seenHeads.add(head);
          const rec = registerBlock(head, { delayMs: 0, hasTick: false, isBlock: true });
          if (rec) candidates.push(rec);
        }
        continue;
      }

      // [data-reveal-stagger]: animate the container once as one block, not per child.
      if (el.hasAttribute('data-reveal-stagger')) {
        for (const child of el.children) {
          if (child.hasAttribute('data-reveal')) {
            childToBlock.set(child, el);
            showInstant(child);
          }
        }
        const rec = registerBlock(el, {
          delayMs: parseDelayMs(el.getAttribute('data-reveal-delay')),
          hasTick: el.hasAttribute('data-tick'),
          isBlock: !el.hasAttribute('data-reveal'),
        });
        if (rec) candidates.push(rec);
        continue;
      }

      // Skip children whose parent is already a stagger container (unless they carry data-tick).
      const parentStagger = el.parentElement?.hasAttribute('data-reveal-stagger') ? el.parentElement : null;
      if (parentStagger && !el.hasAttribute('data-tick')) {
        childToBlock.set(el, parentStagger);
        showInstant(el);
        continue;
      }

      const rec = registerBlock(el, {
        delayMs: parseDelayMs(el.getAttribute('data-reveal-delay')),
        hasTick: el.hasAttribute('data-tick'),
        isBlock: false,
      });
      if (rec) candidates.push(rec);
    }

    if (candidates.length) {
      // Single batched read pass before observing: immediately reveal elements already above viewport.
      const vh = window.innerHeight || 800;
      const rects = candidates.map((rec) => rec.el.getBoundingClientRect());
      const observer = ensureObserver();
      for (let i = 0; i < candidates.length; i++) {
        const rec = candidates[i];
        const r = rects[i];
        if (r.width === 0 && r.height === 0) {
          if (observer) observer.observe(rec.el);
          else finishRecordInstant(rec);
          continue;
        }
        if (r.bottom <= 0) {
          finishRecordInstant(rec);
        } else if (r.top < vh * 0.94 && r.bottom > 0) {
          handleEntry(rec, true, r.bottom);
        } else if (observer) {
          observer.observe(rec.el);
          primeObserver?.observe(rec.el);
        } else {
          finishRecordInstant(rec);
        }
      }
    }

    if (warmObserver) {
      for (const img of scope.querySelectorAll('.plate img[loading="lazy"]')) {
        if (!img.complete) warmObserver.observe(img);
      }
    }
  } catch {}
}

/**
 * Reveal an element (or its collapsed block) right away.
 * opts: { immediate = false }
 */
export function reveal(el, { immediate = false } = {}) {
  try {
    if (!(el instanceof Element)) return;
    const target = records.has(el) ? el : (childToBlock.get(el) || el);
    let rec = records.get(target);
    if (!rec && target === el) {
      observe(el);
      rec = records.get(el);
    }
    if (!rec) {
      showInstant(el);
      return;
    }
    if (immediate || reducedMotion()) finishRecordInstant(rec);
    else playRecord(rec);
  } catch {}
}

function revealAllInstant() {
  clearTimeout(introFailsafeTimer);
  root.classList.remove('has-reveal');
  if (io) {
    try { io.disconnect(); } catch {}
    io = null;
  }
  for (const id of activeTimers) clearTimeout(id);
  activeTimers.clear();
  for (const id of activeTickRafs) cancelAnimationFrame(id);
  activeTickRafs.clear();

  for (const rec of [...records.values()]) finishRecordInstant(rec);
  records.clear();

  try {
    document.querySelectorAll(`${SELECTOR}, [data-reveal-block]`).forEach((el) => {
      showInstant(el);
      if (el.hasAttribute('data-reveal-stagger')) {
        for (const child of el.children) showInstant(child);
      }
    });
  } catch {}
}

export function destroy() {
  if (destroyed) return;
  destroyed = true;
  initialized = false;
  clearTimeout(introFailsafeTimer);
  try { warmObserver?.disconnect(); } catch {}
  warmObserver = null;
  try { primeObserver?.disconnect(); } catch {}
  primeObserver = null;
  try { unsubPref?.(); } catch {}
  unsubPref = null;
  while (cleanups.length) {
    const fn = cleanups.pop();
    try { fn(); } catch {}
  }
  revealAllInstant();
  root.classList.remove('reveal-live');
}

/* ---------- calm fades (owner round 5: "do not fully remove the fade-in when scrolling") ----------
   With CALM motion on, the sections' own entrances (desk arrivals, pin-ons, slap-ins, sweeps) are off; their pieces get
   this one soft fade instead: opacity plus a 14px rise (added to the element's own translate, so tilted / placed
   stickers keep their spot), once, on scroll entry, lightly staggered. Hidden by a class (.cf-wait), never by inline
   style, because the section modules clear inline styles. Elements already on screen or above it are left alone. */
const CALM_SELECTOR = [
  '#about [data-about-mat]', '#about .about__scrap-wrap', '#about [data-about-stamp]', '#about [data-about-sticky]',
  '#about [data-about-card]',
  '#stack .stack__meta', '#stack .stack__tag', '#stack [data-stack-item]',
  '#activity [data-activity-calendar]',
  '#contact [data-lanyard]', '#contact [data-envelope]', '#contact [data-stamp-sheet]', '#contact [data-tear-ticket]',
  '#contact .channel', '#contact .contact__stats',
  '.site-footer .wordmark__letter', '.site-footer .wordmark__period',
].join(',');
const FADE_FRAMES = [{ opacity: 0, translate: '0 14px' }, { opacity: 1, translate: '0 0' }];
let calmIO = null;

export function fadeIn(els, { stagger = 55, delay = 0 } = {}) {
  const list = [...els].filter(Boolean);
  // Read every computed transform first (one style pass), then start the animations (no read/write interleave).
  const own = list.map((el) => { try { return getComputedStyle(el).transform; } catch { return 'x'; } });
  list.forEach((el, i) => {
    const opts = { duration: 460, delay: delay + Math.min(i * stagger, 400), easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' };
    try {
      // The rise rides on `transform`, which composes after the sticker's own translate / rotate / scale, so its
      // placed spot and tilt are kept. Plain (replace) keyframes on transform + opacity run on the compositor; the old
      // `composite: 'add'` translate ran on the main thread and stuttered whenever the page was busy. An element that
      // already has a transform of its own only fades.
      el.animate(own[i] === 'none'
        ? [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }]
        : [{ opacity: 0 }, { opacity: 1 }], opts);
    } catch {
      try { el.animate(FADE_FRAMES, { duration: 460, delay: opts.delay, fill: 'backwards' }); } catch {}
    }
    el.classList.remove('cf-wait');
  });
}

function initCalmFades() {
  if (!CALM || reducedMotion() || typeof IntersectionObserver !== 'function') return;
  const vh = window.innerHeight || 800;
  const els = [...document.querySelectorAll(CALM_SELECTOR)].filter((el) => {
    if (el.closest('[data-reveal], [data-reveal-block], [data-reveal-stagger]')) return false;
    if (el.parentElement?.closest(CALM_SELECTOR)) return false;          // its container fades already
    return el.getBoundingClientRect().top > vh * 0.92;
  });
  if (!els.length) return;
  els.forEach((el) => el.classList.add('cf-wait'));
  calmIO = new IntersectionObserver((entries) => {
    const now = entries.filter((e) => e.isIntersecting).map((e) => e.target);
    if (!now.length) return;
    now.forEach((el) => calmIO.unobserve(el));
    const above = now.filter((el) => el.getBoundingClientRect().bottom < 0);
    above.forEach((el) => el.classList.remove('cf-wait'));               // scrolled past (anchor jump): just show
    fadeIn(now.filter((el) => !above.includes(el)).sort((a, b) => (a.compareDocumentPosition(b) & 4 ? -1 : 1)));
  }, { rootMargin: '100000px 0px -8% 0px', threshold: 0.12 });   // everything above the fold counts too, so a jump past still releases it
  els.forEach((el) => { calmIO.observe(el); primeObserver?.observe(el); });
  cleanups.push(() => { calmIO?.disconnect(); calmIO = null; document.querySelectorAll('.cf-wait').forEach((el) => el.classList.remove('cf-wait')); });
}

export function init() {
  try {
    if (initialized) return;
    destroyed = false;
    initialized = true;

    if (reducedMotion()) {
      revealAllInstant();
      return;
    }

    root.classList.add('has-reveal');

    if (typeof IntersectionObserver === 'function') {
      // Layer priming: a fading element becomes a GPU layer when its animation starts, and on a phone rasterising that
      // layer in the animation's first frame is the hitch at the start of a fade. Marking it .rv-prime (will-change,
      // styles/base.css) while it is still half a screen away lets the browser build and paint the layer during the
      // scroll, so the fade starts smooth. Hidden elements already form a stacking context (opacity 0), so this never
      // changes how anything looks; the hint drops by itself once the element is revealed (CSS :not(.is-in)).
      primeObserver = new IntersectionObserver((entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          primeObserver?.unobserve(e.target);
          e.target.classList.add('rv-prime');
        }
      }, { rootMargin: '0px 0px 60% 0px' });
      warmObserver = new IntersectionObserver(
        (entries) => {
          for (let i = 0; i < entries.length; i++) {
            const e = entries[i];
            if (!e.isIntersecting) continue;
            warmObserver?.unobserve(e.target);
            try { e.target.loading = 'eager'; } catch {}
          }
        },
        { rootMargin: '0px 0px 80% 0px' },
      );
    }

    introReady = !root.classList.contains('is-intro');
    observe(document);
    root.classList.add('reveal-live');

    const listen = (target, type, fn, opts) => {
      target.addEventListener(type, fn, opts);
      cleanups.push(() => target.removeEventListener(type, fn, opts));
    };

    listen(window, 'hashchange', () => syncVisibleRecords(false));

    const releaseAfterIntro = () => {
      if (destroyed || introReady) return;
      introReady = true;
      syncVisibleRecords(true);
    };

    if (!introReady) {
      listen(document, 'intro:done', releaseAfterIntro, { once: true });
      try { whenIntroDone().then(releaseAfterIntro); } catch {}
      introFailsafeTimer = setTimeout(releaseAfterIntro, 3400);
    }

    if (introReady) initCalmFades();
    else whenIntroDone().then(() => { if (!destroyed) initCalmFades(); }).catch(() => {});

    unsubPref = onMotionPreferenceChange((isReduced) => {
      if (isReduced) { revealAllInstant(); document.querySelectorAll('.cf-wait').forEach((el) => el.classList.remove('cf-wait')); }
    });
  } catch {
    root.classList.remove('has-reveal');
  }
}
