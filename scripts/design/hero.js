/*
 * hero.js: the v7 "Sticker" hero (design layer). Owner: hero worker. Prototype: prototypes/v6-hero/stickers/.
 *
 * 1. The desk. Every [data-hero-toss] element on [data-hero-desk] (the letters of the name, its orange dots, the torn
 *    scraps, the note, the arrow, the AdvanCare prize, the sparkle) is made tossable with the shared makeTossable()
 *    from stickers.js, bounded by the desk, so a sticker can never be dropped over the buttons. The drop rule is the
 *    shared one (owner): a gentle release leaves the sticker exactly where the pointer let go; only a real flick
 *    (release speed over the last ~60 ms above 1000 px/s) throws it; landing never moves it sideways.
 *    Tidy: double-click the desk, double-tap it, press R (hero on screen, not typing, no dialog) or the Tidy button
 *    (shown only while a hero sticker is away from its spot; its space is always reserved, so showing it never
 *    reflows the page). A new layout (rotation, fold, resize) puts everything back at once.
 * 2. The slap-in (once, after the intro gate, ~3 s): scraps, the letters one by one (scale 1.25 -> 1 with a squash,
 *    the shadow grows in), the orange dots (the period lands last). Once the name has landed: the status label peels
 *    on (stickers.js peelIn), the AdvanCare tag swings in on its tape like a hanging tag (a damped pendulum about the
 *    tape) and its burst pops, the note writes itself, the arrow draws itself at the name, the sparkles pop
 *    (and any sticker a later pass drops into a [data-deco-slot] slaps in with them). The CSS draws it, this module only times it.
 * 3. Idle: every 5 to 10 s one sticker lifts a corner and presses back down (only while the hero is on screen, the
 *    tab is visible and nothing is being dragged). Nothing runs continuously.
 * 4. Scroll drift: as the hero scrolls away, the name's letters and dots lift off their scraps and drift apart a
 *    little (outer `transform`, smoothed toward the scroll position, so it is reversible; the toss owns translate /
 *    rotate / scale, so both compose). Runs only while the smoothed value is catching up; off for reduced motion.
 * 5. The nav readout: current section name + scroll progress (000-100%) in the header.
 * 6. Toolchain cursor (fine pointers): over the 24-tool row the native cursor hides and a tilted navy sticker label
 *    with the tool's name (its img alt) follows the pointer (transform only, one rAF per move), the same look as the
 *    Work section's "View" cursor (work.js makeViewCursor / .view-cursor). Off for touch and pen.
 *
 * The old WebGL field is gone from the hero; scripts/core/gl.js stays in the repo, unused.
 * HOOKS: [data-hero] [data-hero-sheet] [data-hero-desk] [data-hero-toss] [data-lift] [data-hero-tidy] [data-hero-live]
 *        .hero__status (the label that peels on) (readout, optional) [data-readout-name] [data-readout-pct]
 * STATE: .hero__desk.is-slap (slapping) / .is-in (done), the same two on [data-hero-sheet] (they gate the label);
 *        .hs.is-lift (idle corner lift); .hero__desk.is-drift / .is-afloat (scroll drift running / letters lifted);
 *        stickers.js adds .is-tossable / .is-dragging / .is-moved / .is-peeled.
 * Never throws; reduced motion: no slap, no peel, no idle lift, no drift, drags always drop, tidy jumps (stickers.js).
 */
import { whenIntroDone } from '../core/intro.js';
import { makeTossable, tidy, peelIn, slapIn } from './stickers.js';
import { reveal } from './reveal.js';
import { CALM } from '../core/motion.js';
import { makeLetterPeel } from '../core/peel.js';

const root = document.documentElement;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mq = (q) => { try { return matchMedia(q).matches; } catch { return false; } };
const reduced = () => mq('(prefers-reduced-motion: reduce)');
const REVEAL_FAILSAFE = 3400;   // ms after navigation start; the CSS failsafe shows the desk at 3.6 s

/* ------------------------------------------------------------------ the desk */
function initDesk() {
  const hero = document.querySelector('[data-hero]');
  const desk = hero && hero.querySelector('[data-hero-desk]');
  if (!desk) return;
  const sheet = hero.querySelector('[data-hero-sheet]') || hero;
  const tidyBtn = hero.querySelector('[data-hero-tidy]');
  const live = hero.querySelector('[data-hero-live]');
  const els = [...desk.querySelectorAll('[data-hero-toss]')];

  /* 1. tossable, bounded by the desk (below the fixed header) */
  const navH = () => parseFloat(getComputedStyle(root).getPropertyValue('--nav-h')) || 56;
  const bounds = () => {
    const r = desk.getBoundingClientRect();
    return { left: r.left, top: Math.max(r.top, navH() + 4), right: r.right, bottom: r.bottom };
  };
  const ctrls = els.map((el) => makeTossable(el, { bounds })).filter(Boolean);
  // the two Ns peel like the preloader's and the footer's N (scripts/core/peel.js): grab the folded corner to peel,
  // grab anywhere else to toss (the peel listens in capture on the same sticker, so it wins only at the corner)
  desk.querySelectorAll('.hl > .hs__in.tx-peel').forEach((n) => makeLetterPeel(n, { handle: n.parentElement, cornerOnly: true }));

  const movedEls = () => els.filter((el) => el.classList.contains('is-moved'));
  const sync = () => { if (tidyBtn) tidyBtn.classList.toggle('is-off', movedEls().length === 0); };
  const announce = (msg) => {
    if (!live) return;
    live.textContent = '';
    requestAnimationFrame(() => { live.textContent = msg; });
  };
  const tidyAll = () => {
    const m = movedEls();
    if (!m.length) return;
    tidy(m, { stagger: 24, duration: 560 });
    sync();
    announce('Stickers tidied back into place.');
  };
  document.addEventListener('stk:change', sync);
  desk.addEventListener('stk:drop', sync);
  desk.addEventListener('stk:grab', (e) => {
    const el = e.target instanceof Element ? e.target.closest('.hs') : null;
    if (el) el.classList.remove('is-lift');
  });
  if (tidyBtn) tidyBtn.addEventListener('click', tidyAll);
  desk.addEventListener('dblclick', (e) => { if (movedEls().length) { e.preventDefault(); tidyAll(); } });

  // double-tap (touch / pen) anywhere on the desk
  let down = null;
  let lastTap = { t: 0, x: 0, y: 0 };
  desk.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  desk.addEventListener('pointerup', (e) => {
    if (!down || e.pointerType === 'mouse') { down = null; return; }
    const still = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 8 && performance.now() - down.t < 300;
    down = null;
    if (!still) return;
    const now = performance.now();
    if (now - lastTap.t < 340 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40) {
      lastTap.t = 0;
      tidyAll();
      return;
    }
    lastTap = { t: now, x: e.clientX, y: e.clientY };
  });

  // R tidies while the hero is on screen
  let inView = true;
  try {
    new IntersectionObserver((en) => { inView = en[0] ? en[0].isIntersecting : true; }, { threshold: 0.2 }).observe(sheet);
  } catch {}
  addEventListener('keydown', (e) => {
    if ((e.key !== 'r' && e.key !== 'R') || e.metaKey || e.ctrlKey || e.altKey || e.repeat || !inView) return;
    const a = document.activeElement;
    if (a && (a.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
    if (document.querySelector('dialog[open]') || root.classList.contains('is-menu-open')) return;
    tidyAll();
  });

  // a new layout moves every authored spot: put the stickers back at once
  let lastW = innerWidth;
  let rz = 0;
  addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(() => {
      if (Math.abs(innerWidth - lastW) < 2) return;
      lastW = innerWidth;
      ctrls.forEach((c) => { try { c.reset({ animate: false }); } catch {} });
      sync();
    }, 140);
  });

  /* 3. idle: now and then one corner lifts */
  const liftable = els.filter((el) => el.hasAttribute('data-lift'));
  const CORNERS = [
    { lo: '0% 0%', lx: 1, ly: -1, la: '15deg' },        // the bottom-right corner lifts
    { lo: '100% 0%', lx: 1, ly: 1, la: '-15deg' },      // the bottom-left corner lifts
  ];
  let liftTimer = 0;
  let lastLift = null;
  const scheduleLift = () => {
    clearTimeout(liftTimer);
    if (reduced() || CALM) return;      // owner round 5: no idle corner lifts
    liftTimer = setTimeout(liftOne, 5200 + Math.random() * 4600);
  };
  function liftOne() {
    const busy = root.classList.contains('is-stk-dragging') || els.some((el) => el.classList.contains('is-dragging'));
    if (inView && !document.hidden && !busy) {
      const pool = liftable.filter((el) => el !== lastLift);
      const el = pool[Math.floor(Math.random() * pool.length)];
      if (el) {
        const c = CORNERS[Math.floor(Math.random() * CORNERS.length)];
        el.style.setProperty('--lo', c.lo);
        el.style.setProperty('--lx', c.lx);
        el.style.setProperty('--ly', c.ly);
        el.style.setProperty('--la', c.la);
        el.classList.add('is-lift');
        lastLift = el;
      }
    }
    scheduleLift();
  }
  desk.addEventListener('animationend', (e) => {
    if (/^hs-lift/.test(e.animationName)) e.target.closest('.hs')?.classList.remove('is-lift');
  });

  /* 4. scroll drift (off in CALM, owner round 5) */
  if (!CALM) initDrift(sheet, desk);

  /* 2. the slap-in. Beats (ms): the name 0-1060 (the full stop lands ~1060), the label peels on at LABEL_AT, the tag's
     tape 900 and its swing 960-2360 (burst 1880), the note 1240 (ink 1380-2080), deco-slot stickers from 1500, the
     arrow draws 1980-2540, the sparkles 2320 / 2440. */
  const label = hero.querySelector('.hero__status');
  const toolsLabel = hero.querySelector('.hero__tools-label');
  const toolStickers = [...hero.querySelectorAll('.hero__tools [data-stk-slap]')];
  const LABEL_AT = 1120;
  function choreograph() {
    const set = (el, name, ms) => el && el.style.setProperty(name, `${Math.round(ms)}ms`);
    desk.querySelectorAll('.hs--scrap').forEach((el, i) => set(el, '--d', i * 50));
    [...desk.querySelectorAll('.hl')].forEach((el, i) => {
      set(el, '--d', 100 + i * 42);
      el.querySelectorAll('.hero__tape').forEach((tp) => set(tp, '--dt', 100 + i * 42 + 280));
    });
    const period = desk.querySelector('.hl-dot--period');
    [...desk.querySelectorAll('.hl-dot')].filter((d) => d !== period).forEach((el, i) => set(el, '--d', 640 + i * 60));
    set(period, '--d', 820);                            // the orange full stop lands last of the name
    const prize = desk.querySelector('.hero__prize');
    if (prize) {
      prize.querySelectorAll('.hero__tape').forEach((tp) => set(tp, '--dt', 900));   // the tape first, then the tag
      set(prize, '--d', 960);
      set(prize.querySelector('.hero__burst'), '--db', 1880);
    }
    const note = desk.querySelector('.hero__note');
    if (note) { set(note, '--d', 1240); set(note, '--dn', 1380); }
    [...desk.querySelectorAll('[data-deco-slot] .hs, .hero__plane')].forEach((el, i) => set(el, '--d', 1500 + i * 140));
    const arrow = desk.querySelector('.hero__arrow');
    if (arrow) set(arrow, '--da', 1980);
    [...desk.querySelectorAll('.hero__spark')].forEach((el, i) => set(el, '--d', 2320 + i * 120));
    return 3000;
  }
  const done = () => {
    desk.classList.add('is-in');
    desk.classList.remove('is-slap');
    sheet.classList.add('is-in');
    sheet.classList.remove('is-slap');
    if (label) label.classList.remove('is-peeled');
    if (toolsLabel) try { reveal(toolsLabel, { immediate: true }); } catch {}
    toolStickers.forEach((el) => el.classList.add('is-slapped'));
  };
  function show(animate) {
    if (!animate) { done(); scheduleLift(); return; }
    const total = choreograph();
    if (label) label.classList.add('is-peeled');       // hidden until its beat (stickers.css .is-peeled)
    desk.classList.add('is-slap');
    sheet.classList.add('is-slap');
    if (label) setTimeout(() => { try { peelIn(label, { duration: 640 }); } catch { label.classList.remove('is-peeled'); } }, LABEL_AT);
    setTimeout(() => {
      if (toolsLabel) try { reveal(toolsLabel); } catch {}
      const pending = toolStickers.filter((el) => !el.classList.contains('is-slapped'));
      if (pending.length) try { slapIn(pending, { stagger: 18, delay: 0, duration: 360 }); } catch { pending.forEach((el) => el.classList.add('is-slapped')); }
    }, LABEL_AT);
    setTimeout(() => { done(); scheduleLift(); }, total);
  }
  const font = Promise.race([
    (document.fonts && document.fonts.load ? document.fonts.load('400 100px Anton') : Promise.resolve()).catch(() => {}),
    new Promise((r) => setTimeout(r, 900)),
  ]);
  Promise.all([whenIntroDone(), font]).then(() => {
    show(root.classList.contains('has-reveal') && !reduced() && performance.now() < REVEAL_FAILSAFE);
  }, () => show(false));
}

/* ------------------------------------------------------------------ scroll drift */
/* As the first screen scrolls away the name's stickers lift (scale up a touch, the lifted shadow) and drift apart a
   little: each one moves away from the name's centre, rises, and turns a few degrees. Progress p (0 at the top, 1
   once ~85% of the sheet has scrolled by) is eased toward the scroll position each frame (critically damped, so it
   is smooth and fully reversible) and the loop stops as soon as it has caught up. The authored spots are read from
   offsetLeft/Top (layout, so neither the toss nor the drift itself skews them). */
const DRIFT = { spread: 0.1, lift: 0.2, scale: 0.045, turn: 4 };
function initDrift(sheet, desk) {
  const name = desk.querySelector('.hero__name');
  const wrap = desk.querySelector('.hero__wrap');
  if (!name || !wrap) return;
  const els = [...name.querySelectorAll('.hl, .hl-dot')];
  let items = [];
  let target = 0, cur = 0, raf = 0, last = 0, span = 1;
  // a stable pseudo-random per sticker (no Math.random: the same sticker always turns the same way)
  const rnd = (i, k) => { const s = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453; return s - Math.floor(s); };

  const offsetIn = (el) => {
    let x = 0, y = 0, n = el;
    while (n && n !== wrap) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
    return { x, y };
  };
  const measure = () => {
    const fs = parseFloat(getComputedStyle(wrap).fontSize) || 100;
    const o = offsetIn(name);
    const cx = o.x + name.offsetWidth / 2, cy = o.y + name.offsetHeight / 2;
    items = els.filter((el) => el.offsetWidth > 0).map((el, i) => {
      const p = offsetIn(el);
      const dx = (p.x + el.offsetWidth / 2 - cx) / fs, dy = (p.y + el.offsetHeight / 2 - cy) / fs;
      return {
        el,
        x: dx * DRIFT.spread * fs,
        y: (dy * DRIFT.spread - DRIFT.lift * (0.75 + rnd(i, 1) * 0.5)) * fs,
        r: (rnd(i, 2) < 0.5 ? -1 : 1) * DRIFT.turn * (0.4 + rnd(i, 3) * 0.6),
      };
    });
    span = Math.max(1, sheet.offsetHeight * 0.85);
  };

  const paint = () => {
    const p = cur;
    const on = p > 0.0005;
    desk.classList.toggle('is-drift', on);
    desk.classList.toggle('is-afloat', p > 0.06);
    const s = 1 + DRIFT.scale * p;
    items.forEach((it) => {
      it.el.style.transform = on
        ? `translate3d(${(it.x * p).toFixed(2)}px, ${(it.y * p).toFixed(2)}px, 0) rotate(${(it.r * p).toFixed(3)}deg) scale(${s.toFixed(4)})`
        : '';
    });
  };
  const frame = (now) => {
    raf = 0;
    const dt = Math.min(0.05, Math.max(0.001, (now - (last || now)) / 1000));
    last = now;
    cur += (target - cur) * (1 - Math.exp(-dt * 9));
    if (Math.abs(target - cur) < 0.0008) cur = target;
    paint();
    if (cur !== target) raf = requestAnimationFrame(frame);
    else last = 0;
  };
  const update = () => {
    target = reduced() ? 0 : clamp(window.scrollY / span);
    if (reduced()) { cur = 0; paint(); return; }
    if (!raf && cur !== target) { last = 0; raf = requestAnimationFrame(frame); }
  };

  measure();
  addEventListener('scroll', update, { passive: true });
  let rz = 0;
  addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(() => { measure(); cur = target = reduced() ? 0 : clamp(window.scrollY / span); paint(); }, 160);
  }, { passive: true });
  try { document.fonts && document.fonts.ready.then(() => { measure(); paint(); }); } catch {}
  try { matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', update); } catch {}
  cur = target = reduced() ? 0 : clamp(window.scrollY / span);   // a reload mid-page starts where it is
  paint();
}

/* ------------------------------------------------------------------ toolchain cursor */
function initToolCursor() {
  const list = document.querySelector('.hero__tool-list');
  if (!list) return;
  let fine;
  try { fine = matchMedia('(hover: hover) and (pointer: fine)'); } catch { return; }
  const el = document.createElement('div');
  el.className = 'tool-cursor';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<span class="tool-cursor__box"><span class="tool-cursor__text"></span></span>';
  document.body.append(el);
  root.classList.add('has-tool-cursor');
  const text = el.querySelector('.tool-cursor__text');

  let x = -200, y = -200, raf = 0, name = '';
  const place = () => { raf = 0; el.style.transform = `translate3d(${x}px, ${y}px, 0)`; };
  const set = (n) => {
    if (n === name) return;
    name = n;
    if (n) text.textContent = n;
    el.classList.toggle('is-on', !!n);
  };
  const nameAt = (node) => {
    if (!fine.matches || !(node instanceof Element)) return '';
    const img = node.closest('.hero__tool')?.querySelector('img[alt]');
    return img ? img.alt : '';
  };
  list.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') { set(''); return; }
    x = e.clientX; y = e.clientY;
    if (!raf) raf = requestAnimationFrame(place);
    set(nameAt(e.target));
  }, { passive: true });
  list.addEventListener('pointerleave', () => set(''));
  list.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') set(''); });
  addEventListener('scroll', () => { if (name) set(''); }, { passive: true });   // the row moves away under a still pointer
  addEventListener('blur', () => set(''));
}

/* ------------------------------------------------------------------ nav readout */
function initReadout() {
  const nameEl = document.querySelector('[data-readout-name]');
  const pctEl = document.querySelector('[data-readout-pct]');
  if (!nameEl && !pctEl) return;

  const names = new Map();
  document.querySelectorAll('[data-header] [data-nav]').forEach((a) => {
    const id = (a.getAttribute('href') || '').replace('#', '');
    const text = [...a.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim();
    if (id) names.set(id, text || id);
  });
  document.addEventListener('nav:change', (e) => {
    const id = e.detail && e.detail.id;
    if (nameEl) nameEl.textContent = id ? (names.get(id) || id) : 'Index';
  });

  let last = -1, queued = false;
  const update = () => {
    queued = false;
    const max = Math.max(1, root.scrollHeight - innerHeight);
    const pct = Math.round(clamp(window.scrollY / max) * 100);
    if (pct !== last && pctEl) { pctEl.textContent = String(pct).padStart(3, '0'); last = pct; }
  };
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
  addEventListener('resize', update, { passive: true });
  update();
}

export function init() {
  try { initDesk(); } catch {
    document.querySelector('[data-hero-desk]')?.classList.add('is-in');
    document.querySelector('[data-hero-sheet]')?.classList.add('is-in');
    document.querySelector('.hero__status')?.classList.remove('is-peeled');
    const tl = document.querySelector('.hero__tools-label');
    if (tl) try { reveal(tl, { immediate: true }); } catch {}
    document.querySelectorAll('.hero__tools [data-stk-slap]').forEach((el) => el.classList.add('is-slapped'));
  }
  try { initReadout(); } catch {}
  try { initToolCursor(); } catch {}
}
