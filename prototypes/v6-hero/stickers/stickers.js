/*
 * Sticker hero v7 engine (prototype copy; the site runs the same code from /scripts/design/hero.js).
 *
 * DOM stickers: every [data-toss] element on [data-hero-desk] is a sticker. Its outer box is moved by the physics
 * (style.translate + style.rotate); its .hs__in child carries the authored tilt, the slap-in, the press and the idle
 * corner lift (all CSS). Nothing runs per frame unless a sticker is flying or being tidied.
 *
 * DROP RULE (owner): a gentle release leaves the sticker exactly where the pointer let go: no drift, no slide, no
 * settle offset (only the 1.03 -> 1 press-down). Only a real flick throws it: the release speed is measured over the
 * last 60 ms before pointerup (the release point is the last sample, so a pointer that stopped reads 0) and has to
 * reach FLICK px/s. A thrown sticker slows with friction, bounces softly off the hero's edges and lands where it
 * stops: the landing never moves it sideways.
 *
 * Tidy: double-click the desk, double-tap it, press R (hero on screen, not typing) or the Tidy button.
 * Reduced motion: stickers are simply there; dragging still works, releases always drop, tidy is instant.
 */

const FLICK = 950;            // px/s over the last WINDOW ms: slower releases are drops
const WINDOW = 60;            // ms
const MAX_V = 2600;           // px/s cap for a throw
const FRICTION = 4.6;         // 1/s (a throw at v travels about v / FRICTION px)
const SPIN_FRICTION = 5.2;    // 1/s
const REVEAL_FAILSAFE = 3400; // ms after navigation start: the CSS failsafe shows the stickers at 3.6 s

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutBack = (t) => { const c = 1.3; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };
const mq = (q) => { try { return matchMedia(q).matches; } catch { return false; } };
const reduced = () => mq('(prefers-reduced-motion: reduce)');

/**
 * @param {object} o
 * @param {Element} [o.root]      element containing [data-hero]
 * @param {Promise} [o.ready]     resolves when the sticker font is usable (capped at 900 ms)
 * @param {Promise} [o.gate]      resolves when the hero may slap in (the site passes the intro gate)
 */
export function initStickerHero({ root = document, ready = Promise.resolve(), gate = Promise.resolve() } = {}) {
  const hero = root.querySelector('[data-hero]');
  const desk = hero && hero.querySelector('[data-hero-desk]');
  if (!hero || !desk) return null;
  const sheet = hero.querySelector('[data-hero-sheet]') || hero;
  const tidyBtn = hero.querySelector('[data-hero-tidy]');
  const live = hero.querySelector('[data-hero-live]');
  const html = document.documentElement;

  const items = [...desk.querySelectorAll('[data-toss]')].map((el) => ({ el, x: 0, y: 0, a: 0, vx: 0, vy: 0, va: 0, mode: 'rest', g: null, tw: null }));
  const itemOf = new Map(items.map((it) => [it.el, it]));
  let drag = null;
  let raf = 0;
  let lastT = 0;
  let topZ = 30;
  let inView = true;
  let idleOn = false;
  let liftTimer = 0;
  let lastLift = null;
  let lastTap = { t: 0, x: 0, y: 0 };

  /* ---------------------------------------------------------------- state -> DOM */
  const apply = (it) => {
    it.el.style.translate = it.x || it.y ? `${it.x.toFixed(2)}px ${it.y.toFixed(2)}px` : '';
    it.el.style.rotate = it.a ? `${it.a.toFixed(2)}deg` : '';
  };
  const moved = () => items.some((it) => it.x || it.y || it.a || it.mode === 'fly');
  const syncTidy = () => { if (tidyBtn) tidyBtn.hidden = !moved(); };
  const announce = (msg) => {
    if (!live) return;
    live.textContent = '';
    requestAnimationFrame(() => { live.textContent = msg; });
  };
  const topPad = () => {
    const h = parseFloat(getComputedStyle(html).getPropertyValue('--nav-h')) || 56;
    return h + 6;
  };

  // Offset bounds for the sticker's centre, so it stays on the hero sheet (the header strip excluded). Home (0, 0) is
  // always allowed, even when the authored spot overhangs an edge.
  function geometry(it) {
    const r = it.el.getBoundingClientRect();
    const s = sheet.getBoundingClientRect();
    const sx = window.scrollX, sy = window.scrollY;
    const hx = r.left + r.width / 2 + sx - it.x;
    const hy = r.top + r.height / 2 + sy - it.y;
    const pad = Math.min(r.width, r.height) * 0.32;
    return {
      w: r.width, h: r.height, hx, hy,
      minX: Math.min(0, s.left + sx + pad - hx),
      maxX: Math.max(0, s.right + sx - pad - hx),
      minY: Math.min(0, s.top + sy + topPad() + pad - hy),
      maxY: Math.max(0, s.bottom + sy - pad - hy),
    };
  }

  /* ---------------------------------------------------------------- loop (only while something moves) */
  function wake() {
    if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(tick); }
  }
  function land(it) {
    it.vx = it.vy = it.va = 0;
    it.mode = 'rest';
    it.el.classList.remove('is-held');            // 1.03 -> 1 press-down, shadow settles; position untouched
  }
  function tick(t) {
    raf = 0;
    const dt = clamp((t - lastT) / 1000, 0.001, 0.034);
    lastT = t;
    let busy = false;
    for (const it of items) {
      if (it.mode === 'fly') {
        busy = true;
        it.x += it.vx * dt;
        it.y += it.vy * dt;
        it.a += it.va * dt;
        const f = Math.exp(-FRICTION * dt);
        it.vx *= f; it.vy *= f;
        it.va *= Math.exp(-SPIN_FRICTION * dt);
        const g = it.g;
        if (it.x < g.minX) { it.x = g.minX; it.vx = Math.abs(it.vx) * 0.42; it.va *= 0.7; }
        else if (it.x > g.maxX) { it.x = g.maxX; it.vx = -Math.abs(it.vx) * 0.42; it.va *= 0.7; }
        if (it.y < g.minY) { it.y = g.minY; it.vy = Math.abs(it.vy) * 0.42; it.va *= 0.7; }
        else if (it.y > g.maxY) { it.y = g.maxY; it.vy = -Math.abs(it.vy) * 0.42; it.va *= 0.7; }
        if (Math.hypot(it.vx, it.vy) < 20 && Math.abs(it.va) < 8) { land(it); syncTidy(); }
        apply(it);
      } else if (it.mode === 'tidy') {
        busy = true;
        const p = clamp((t - it.tw.t0) / it.tw.dur, 0, 1);
        if (p > 0) {
          const e = easeOutBack(p);
          it.x = lerp(it.tw.x0, 0, e);
          it.y = lerp(it.tw.y0, 0, e);
          it.a = lerp(it.tw.a0, 0, e);
        }
        if (p >= 1) {
          it.x = it.y = it.a = 0;
          land(it);
          it.el.style.zIndex = '';
        }
        apply(it);
      }
    }
    if (busy) raf = requestAnimationFrame(tick);
  }

  /* ---------------------------------------------------------------- pointer */
  function onDown(e) {
    if (drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const el = e.target instanceof Element ? e.target.closest('[data-toss]') : null;
    const it = el && itemOf.get(el);
    if (!it) return;
    if (e.pointerType === 'mouse') e.preventDefault();        // no text selection, no native image drag
    try { el.setPointerCapture(e.pointerId); } catch {}
    it.mode = 'held';
    it.vx = it.vy = it.va = 0;
    it.tw = null;
    el.classList.remove('is-lift');
    el.classList.add('is-held');
    el.style.zIndex = String(++topZ);
    const g = geometry(it);
    it.g = g;
    const now = performance.now();
    drag = {
      it, id: e.pointerId, type: e.pointerType,
      px: e.pageX, py: e.pageY, x0: it.x, y0: it.y,
      lever: { x: e.pageX - (g.hx + it.x), y: e.pageY - (g.hy + it.y) },
      samples: [{ t: now, x: e.pageX, y: e.pageY }],
      dist: 0,
    };
  }

  function onMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const { it } = drag;
    const g = it.g;
    // the sticker follows the pointer 1:1 (only the hero's edges stop it)
    it.x = clamp(drag.x0 + (e.pageX - drag.px), g.minX, g.maxX);
    it.y = clamp(drag.y0 + (e.pageY - drag.py), g.minY, g.maxY);
    apply(it);
    const now = performance.now();
    drag.samples.push({ t: now, x: e.pageX, y: e.pageY });
    while (drag.samples.length > 2 && now - drag.samples[0].t > 140) drag.samples.shift();
    drag.dist = Math.max(drag.dist, Math.hypot(e.pageX - drag.px, e.pageY - drag.py));
  }

  // Release speed over the last WINDOW ms, measured up to the release itself.
  function releaseVelocity(d, e) {
    const now = performance.now();
    const pts = [...d.samples, { t: now, x: e.pageX, y: e.pageY }].filter((p) => now - p.t <= WINDOW);
    if (pts.length < 2) return { vx: 0, vy: 0 };
    const a = pts[0], b = pts[pts.length - 1];
    const dt = (b.t - a.t) / 1000;
    if (dt < 0.012) return { vx: 0, vy: 0 };
    return { vx: (b.x - a.x) / dt, vy: (b.y - a.y) / dt };
  }

  function onUp(e, cancelled = false) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    const { it } = d;
    try { it.el.releasePointerCapture(e.pointerId); } catch {}

    let { vx, vy } = cancelled || reduced() ? { vx: 0, vy: 0 } : releaseVelocity(d, e);
    const speed = Math.hypot(vx, vy);
    if (speed >= FLICK) {
      const k = Math.min(1, MAX_V / speed);
      vx *= k; vy *= k;
      const R = Math.max(40, Math.hypot(it.g.w, it.g.h) / 2);
      // spin from where it was held: torque = lever x velocity (+ a little drift spin from the sideways speed)
      it.va = clamp(((d.lever.x * vy - d.lever.y * vx) / (R * R)) * 26 + vx * 0.035, -380, 380);
      it.vx = vx; it.vy = vy;
      it.mode = 'fly';
      wake();
    } else {
      land(it);                                  // exactly where it was let go
    }
    syncTidy();
    if (d.dist < 6 && !cancelled) tapped(e);
  }

  // double-tap (touch) anywhere on the desk tidies
  function tapped(e) {
    if (e.pointerType === 'mouse') return;
    const now = performance.now();
    if (now - lastTap.t < 340 && Math.hypot(e.pageX - lastTap.x, e.pageY - lastTap.y) < 40) {
      lastTap.t = 0;
      if (moved()) tidy();
      return;
    }
    lastTap = { t: now, x: e.pageX, y: e.pageY };
  }

  desk.addEventListener('pointerdown', onDown);
  desk.addEventListener('pointerup', (e) => { if (!drag && !e.target.closest('[data-toss]')) tapped(e); });
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerup', (e) => onUp(e));
  window.addEventListener('pointercancel', (e) => onUp(e, true));   // the page took the gesture (scroll): drop in place
  desk.addEventListener('dragstart', (e) => e.preventDefault());
  desk.addEventListener('dblclick', (e) => { if (moved()) { e.preventDefault(); tidy(); } });
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'r' && e.key !== 'R') return;
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || !inView) return;
    const a = document.activeElement;
    if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
    if (document.querySelector('dialog[open]')) return;
    if (moved()) tidy();
  });
  if (tidyBtn) tidyBtn.addEventListener('click', () => tidy());

  /* ---------------------------------------------------------------- tidy */
  function tidy() {
    if (drag) { land(drag.it); drag = null; }
    const out = items.filter((it) => it.x || it.y || it.a || it.mode !== 'rest');
    if (!out.length) return;
    if (reduced()) {
      out.forEach((it) => { it.x = it.y = it.a = 0; land(it); it.el.style.zIndex = ''; apply(it); });
    } else {
      const now = performance.now();
      out.forEach((it) => {
        const dist = Math.hypot(it.x, it.y);
        let a0 = ((it.a % 360) + 540) % 360 - 180;        // shortest way back to the authored tilt
        if (Math.abs(a0) < 1e-3) a0 = 0;
        it.tw = { x0: it.x, y0: it.y, a0, t0: now + Math.min(140, dist * 0.15), dur: clamp(460 + dist * 0.32, 460, 800) };
        it.a = a0;
        it.vx = it.vy = it.va = 0;
        it.mode = 'tidy';
        it.el.classList.add('is-held');                  // lifts off, glides home, presses down
      });
      wake();
    }
    syncTidy();
    if (tidyBtn) tidyBtn.hidden = true;
    announce('Stickers tidied back into place.');
  }

  // A new layout (rotation, fold, resize across a breakpoint) moves every home spot: put everything back at once.
  let lastW = window.innerWidth;
  let rz = 0;
  window.addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(() => {
      if (Math.abs(window.innerWidth - lastW) < 2) return;
      lastW = window.innerWidth;
      if (drag) { land(drag.it); drag = null; }
      items.forEach((it) => { it.x = it.y = it.a = 0; it.mode = 'rest'; it.el.classList.remove('is-held'); it.el.style.zIndex = ''; apply(it); });
      syncTidy();
    }, 120);
  });

  /* ---------------------------------------------------------------- idle: now and then one corner lifts */
  const liftable = items.filter((it) => it.el.hasAttribute('data-lift'));
  const CORNERS = [
    { lo: '0% 0%', lx: 1, ly: -1, la: '15deg' },          // bottom-right corner lifts
    { lo: '100% 0%', lx: 1, ly: 1, la: '-15deg' },        // bottom-left corner lifts
  ];
  function scheduleLift() {
    clearTimeout(liftTimer);
    if (!idleOn || reduced()) return;
    liftTimer = setTimeout(liftOne, 5200 + Math.random() * 4600);
  }
  function liftOne() {
    if (inView && !document.hidden && !drag && items.every((it) => it.mode === 'rest')) {
      const pool = liftable.filter((it) => it !== lastLift);
      const it = pool[Math.floor(Math.random() * pool.length)];
      if (it) {
        const c = CORNERS[Math.floor(Math.random() * CORNERS.length)];
        it.el.style.setProperty('--lo', c.lo);
        it.el.style.setProperty('--lx', c.lx);
        it.el.style.setProperty('--ly', c.ly);
        it.el.style.setProperty('--la', c.la);
        it.el.classList.add('is-lift');
        lastLift = it;
      }
    }
    scheduleLift();
  }
  desk.addEventListener('animationend', (e) => {
    if (e.animationName === 'hs-lift') e.target.closest('.hs')?.classList.remove('is-lift');
  });
  try {
    new IntersectionObserver((en) => { inView = en[0] ? en[0].isIntersecting : true; }, { threshold: 0.15 }).observe(sheet);
  } catch {}

  /* ---------------------------------------------------------------- the slap-in */
  // Timings (ms): scraps, then the letters one by one, then the orange dots (the period lands last), the prize and its
  // burst, the note (its ink writes itself) and the arrow (drawn on), the sparkle. About 2.3 s, once.
  function choreograph() {
    const set = (el, name, ms) => el && el.style.setProperty(name, `${Math.round(ms)}ms`);
    desk.querySelectorAll('.hs--scrap').forEach((el, i) => set(el, '--d', i * 50));
    const letters = [...desk.querySelectorAll('.hl')];
    letters.forEach((el, i) => {
      set(el, '--d', 120 + i * 48);
      el.querySelectorAll('.hero__tape').forEach((tp) => set(tp, '--dt', 120 + i * 48 + 280));
    });
    const period = desk.querySelector('.hl-dot--period');
    [...desk.querySelectorAll('.hl-dot')].filter((d) => d !== period).forEach((el, i) => set(el, '--d', 760 + i * 70));
    set(period, '--d', 960);                          // the orange full stop lands last of the name
    const prize = desk.querySelector('.hero__prize');
    if (prize) {
      set(prize, '--d', 1000);
      prize.querySelectorAll('.hero__tape').forEach((tp) => set(tp, '--dt', 1280));
      set(prize.querySelector('.hero__burst'), '--db', 1320);
    }
    const note = desk.querySelector('.hero__note');
    if (note) { set(note, '--d', 1150); set(note, '--dn', 1360); }
    const arrow = desk.querySelector('.hero__arrow');
    if (arrow) { set(arrow, '--d', 1240); set(arrow, '--da', 1440); }
    const spark = desk.querySelector('.hero__spark');
    if (spark) set(spark, '--d', 1720);
    return 2300;
  }

  function show(animate) {
    if (!animate) {
      desk.classList.add('is-in');
      idleOn = true; scheduleLift();
      return;
    }
    const total = choreograph();
    desk.classList.add('is-slap');
    setTimeout(() => {
      desk.classList.add('is-in');
      desk.classList.remove('is-slap');
      idleOn = true; scheduleLift();
    }, total);
  }

  const capped = (p, ms) => Promise.race([Promise.resolve(p).catch(() => {}), new Promise((r) => setTimeout(r, ms))]);
  Promise.all([capped(ready, 900), Promise.resolve(gate).catch(() => {})]).then(() => {
    const canAnimate = html.classList.contains('has-reveal') && !reduced() && performance.now() < REVEAL_FAILSAFE;
    show(canAnimate);
  });

  const api = {
    tidy,
    get moved() { return moved(); },
    get settled() { return items.every((it) => it.mode === 'rest'); },
    get dragging() { return !!drag; },
    items: () => items.map((it) => ({ cls: it.el.className, x: +it.x.toFixed(2), y: +it.y.toFixed(2), a: +it.a.toFixed(2), mode: it.mode })),
  };
  window.__stickers = api;
  return api;
}
