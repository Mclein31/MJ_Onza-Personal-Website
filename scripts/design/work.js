/*
 * work.js: the Work 3D ribbon in the sticker world (Sticker redesign v7). Owner: Work role.
 * Loaded by scripts/design/index.js (lazily, as #work approaches). Must never throw; a no-op if the hooks are absent.
 *
 * MODES (class on section.work; CSS in styles/work.css)
 *   'h'     .is-ribbon           >720px wide: five taped printed label cards on a convex cylinder (rotateY), section
 *                                pinned. Seen from slightly above (-8deg) so its rims curve over a navy contact shadow.
 *   'v'     .is-ribbon.is-wheel  <=720px wide: the cylinder stood on its side (rotateX), a vertical rolling wheel whose
 *                                cards above and below tilt away around the X axis.
 *   'list'  .is-list             prefers-reduced-motion, or a screen under 520px tall: a plain grid of taped cards.
 *   The mode follows resizes and reduced-motion changes live.
 *
 * ONE PROJECT PER STEP (owner rule: one scroll per project, never a multi-screen sequence per project)
 *   The pin is (N-1) steps long; each step is one card. A gesture starts at the first wheel / touchstart; when it ends,
 *   ScrollTrigger's snap is pointed at exactly one card past where it started (in its direction), so a wheel notch, a
 *   trackpad swipe or a finger flick moves one project. Jumps without a gesture (scrollbar drag, anchor link, PageDown)
 *   land on the nearest card. Drag (mouse on the ribbon), Arrow keys, Home / End and the prev / next buttons drive the
 *   same page scroll, so the scroll position is the single source of truth for the ring angle.
 *   Rendering: a short-lived rAF loop runs a damped spring from the drawn angle to the scroll target (a little settle
 *   at the end of each step; transform, opacity, one shade property and, on wide screens, blur on the far cards only).
 *   It stops when settled. Pointer tilt (fine pointers, max 6deg) rides on the same loop.
 *
 * TOOL STICKER STRIP + MOTION MOMENT (v7 Sticker)
 *   Each card gets a backing-paper strip of tiny round die-cut tool-logo stickers matching the hero's 24-tool row
 *   (assets/stickers/tools/<slug>.svg when present, otherwise a round monogram initial sticker), and the stage gets a
 *   fixed matte orange die-cut sticker tab read head. When a new project settles at the front, its two corner washi
 *   tape strips snap on, its tool stickers slap in left to right via stickers.js slapIn(), the count ticks up in sync,
 *   and the orange sticker tab presses once — then everything rests completely calm.
 *   Strips and readouts are aria-hidden: the chips stay the accessible list.
 *
 * THE SHEET (dialog.work__sheet)
 *   "View project" (or a click on the front card) opens that project's archival paper spec sheet full screen with taped
 *   corners: it grows out of the card (clip-path), then the content rises in and the corner tapes snap on. Previous /
 *   Next walk the projects (the ribbon follows behind), Escape or the close button shrink it back into the card. Focus
 *   moves to the project title and returns to the ribbon card on close; the page scroll is locked (lock.js key
 *   'work-sheet'). Galleries (core gallery.js), screenshot viewer (core viewer.js) and promo video (core video.js) work
 *   inside it unchanged; their dialogs open above the sheet.
 *
 * KEYBOARD: in the ribbon modes only the front card's "View project" is in the Tab order (roving tabindex), so Tab and
 * Shift+Tab enter the ribbon at the project in front; Arrow keys / Home / End change the project and keep focus on it.
 */
import { gsap, ScrollTrigger, reducedMotion, calmMotion, lockScroll, unlockScroll, refresh } from '../core/motion.js';
import { slapIn } from './stickers.js';

const DEG = Math.PI / 180;
// Ring geometry. theta = degrees per card; radius in card widths (h) or card heights (v). A card spans R * 2tan(theta/2)
// of the ring, so R >= 1 / (2 tan(theta / 2)) keeps neighbours from cutting into each other (30deg: 1.87, 40deg: 1.37).
// Horizontal (owner, round 5: "widen it so it spans more to the left and right"): a wider, flatter ring, so the
// neighbours sit further out and the next ones show at the edges (was theta 38, radius 1.52).
const H = { theta: 30, radius: 2.2, persp: 2.6, tilt: -8 };
const V = { theta: 40, radius: 1.44, persp: 2.6, tiltY: -9, tiltZ: -2 };
const SPRING = { w: 12.5, z: 0.64 };       // stepping (desktop horizontal ribbon): natural frequency (rad/s), damping ratio
const SPRING_WHEEL = { w: 26, z: 1 };      // phone vertical wheel: crisp, critically damped so active cards never lag or overshoot
const SPRING_DRAG = { w: 32, z: 1 };       // under the mouse: stiff, no overshoot
const TILT_MAX = 6;                        // pointer tilt, degrees (fine pointers)
const SLAP_DELAY = 70;                     // ms after front settle before the first tool sticker slaps in
const SLAP_STAGGER = 40;                   // ms between consecutive tool stickers left to right
const MIN_HEIGHT = 520;                    // below this the ribbon is a list (matches @media (min-height: 520px))
const PHONE = '(max-width: 720px)';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const mq = (q) => { try { return matchMedia(q); } catch { return null; } };
const finePointer = () => !!mq('(hover: hover) and (pointer: fine)')?.matches;

let R = null;   // the ribbon controller (one per page)

/* ==========================================================================
   TOOL STICKER STRIPS: built once from the hero's 24-tool row and each card's stack chips
   ========================================================================== */
const FALLBACK_TOOLS = [
  'Python', 'PostgreSQL', 'SQLite', 'Neon', 'Supabase', 'Drizzle', 'TypeScript', 'JavaScript',
  'React', 'Angular', 'Ionic', 'Capacitor', 'Expo', 'Node.js', 'Hono', 'Cloudflare',
  'Vercel', 'Git', 'GitHub', 'VS Code', 'Cursor', 'Claude', 'Gemini', 'Ollama',
];

// Official self-hosted tool SVGs present in assets/stickers/tools/<slug>.svg
const TOOL_SVG_SLUGS = new Set([
  'angular', 'bash', 'capacitor', 'chrome', 'claude', 'cloudflare', 'css', 'cursor',
  'drizzle', 'expo', 'gemini', 'git', 'github', 'hono', 'html5', 'ionic', 'javascript',
  'neon', 'nodejs', 'ollama', 'postgresql', 'python', 'react', 'sqlite', 'supabase',
  'typescript', 'vercel',
]);

// Light brand colors (lime, yellow, cyan, mint) read crisply on a dark navy vinyl face inside the white die-cut ring
const DARK_FACE_TOOLS = new Set(['drizzle', 'javascript', 'react', 'neon']);

// Deterministic organic tilts (-6deg..6deg) so each tool sticker looks hand-placed
const STICKER_TILTS = [-6, 5, -4, 6, -5, 4, -3, 5];

// Chip wording that names a tool in other words (keys are the tool name, lower case, letters and digits only)
const ALIAS = {
  postgresql: /postgres/i,
  cloudflare: /cloudflare|\bworkers\b/i,   // "Hono on Workers", "Cloudflare Workers"
  javascript: /javascript|\bjs\b/i,         // "HTML / CSS / JS"
  typescript: /typescript|\bts\b/i,
  nodejs: /\bnode(\.?js)?\b/i,
  vscode: /\bvs ?code\b/i,
  git: /\bgit\b(?!hub)/i,
};
const keyOf = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const initialOf = (name) => {
  const words = name.trim().split(/[\s./-]+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return name.replace(/[^a-z0-9]/gi, '').slice(0, 2).toUpperCase() || '?';
};

function readTools() {
  const fromHero = [...document.querySelectorAll('.hero__tool-list img[alt]')]
    .map((img) => img.getAttribute('alt').trim()).filter(Boolean);
  return fromHero.length >= 2 ? fromHero : FALLBACK_TOOLS;
}

function buildStrips(section) {
  const tools = readTools();
  if (tools.length < 2) return [];
  const match = tools.map((t) => ALIAS[keyOf(t)] || new RegExp(`(^|[^a-z0-9])${escRe(t)}([^a-z0-9]|$)`, 'i'));
  return [...section.querySelectorAll('[data-ribbon-item] .rcard')].map((card) => {
    const chips = [...card.querySelectorAll('.rcard__chips li')].map((li) => li.textContent.trim());
    const matched = [];
    tools.forEach((toolName, k) => {
      if (match[k].test(chips.join(' | ')) || chips.some((c) => match[k].test(c))) {
        matched.push({ name: toolName, slug: keyOf(toolName), rowIndex: k });
      }
    });
    const n = matched.length;
    const strip = document.createElement('div');
    strip.className = 'rcard__strip';
    strip.setAttribute('aria-hidden', 'true');

    const row = document.createElement('span');
    row.className = 'rcard__stickers';

    const badges = matched.map((tool, idx) => {
      const slot = document.createElement('span');
      slot.className = 'rcard__slot';
      slot.dataset.tool = tool.slug;
      slot.style.setProperty('--k', String(idx));

      const ring = document.createElement('span');
      ring.className = 'rcard__slot-ring';
      slot.append(ring);

      const dark = DARK_FACE_TOOLS.has(tool.slug);
      const tilt = STICKER_TILTS[idx % STICKER_TILTS.length];
      const badge = document.createElement('span');
      badge.className = `rcard__tbadge stk stk--sm stk--round ${dark ? 'stk--navy rcard__tbadge--dark' : 'stk--paper'}`;
      badge.style.setProperty('--r', `${tilt}deg`);
      badge.title = tool.name;

      const makeInitial = () => {
        const span = document.createElement('span');
        span.className = 'rcard__tbadge-init';
        span.textContent = initialOf(tool.name);
        return span;
      };

      if (TOOL_SVG_SLUGS.has(tool.slug)) {
        const img = document.createElement('img');
        img.src = `/assets/stickers/tools/${tool.slug}.svg`;
        img.alt = '';
        img.width = 16;
        img.height = 16;
        img.decoding = 'async';
        img.loading = 'lazy';
        img.addEventListener('error', () => { badge.replaceChildren(makeInitial()); }, { once: true });
        badge.append(img);
      } else {
        badge.append(makeInitial());
      }

      slot.append(badge);
      row.append(slot);
      return badge;
    });

    const count = document.createElement('span');
    count.className = 'rcard__count';
    count.innerHTML = `<span class="rcard__n">${n}</span> of ${tools.length}<span class="rcard__unit"> tools</span>`;

    strip.append(row, count);
    card.append(strip);

    return {
      el: strip,
      n,
      total: tools.length,
      badges,
      num: count.querySelector('.rcard__n'),
    };
  });
}

/* ==========================================================================
   RIBBON
   ========================================================================== */
function createRibbon(section, strips) {
  const pin = section.querySelector('[data-work-pin]');
  const stage = section.querySelector('[data-work-stage]');
  const ribbon = section.querySelector('[data-ribbon]');
  const items = [...section.querySelectorAll('[data-ribbon-item]')];
  if (!pin || !stage || !ribbon || items.length < 2) return null;
  const N = items.length;
  const cards = items.map((li) => li.querySelector('.rcard'));
  const tapes = cards.map((c) => [...(c?.querySelectorAll('.rcard__tape') || [])]);
  const opens = items.map((li) => li.querySelector('[data-work-open]'));
  const titles = items.map((li) => (li.querySelector('.rcard__title')?.textContent || '').trim());
  const prevBtn = section.querySelector('[data-ribbon-prev]');
  const nextBtn = section.querySelector('[data-ribbon-next]');
  const currentEl = section.querySelector('[data-ribbon-current]');
  const statusEl = section.querySelector('[data-ribbon-status]');
  const ticks = [...section.querySelectorAll('.work__ticks i')];

  // The five covers load now (this module arrives ~900px before the section), not lazily on arrival: each late image
  // load refreshes ScrollTrigger (motion.js), and those refreshes would land on the visitor's first scroll steps
  cards.forEach((c) => { const img = c?.querySelector('.rcard__cover img'); if (img && !img.complete) { try { img.loading = 'eager'; } catch {} } });

  // The pin's step length comes from CSS (--work-step), which also reserves the runway before this script runs
  const probe = document.createElement('i');
  probe.className = 'work__probe';
  probe.setAttribute('aria-hidden', 'true');
  pin.append(probe);

  // The read head: a fixed matte orange die-cut sticker tab perched below the front card's tool sticker strip
  const reader = document.createElement('div');
  reader.className = 'work__reader';
  reader.setAttribute('aria-hidden', 'true');
  reader.innerHTML = '<i class="work__reader-tab"></i>';
  if (strips.length) stage.append(reader);
  const tab = reader.firstElementChild;

  let mode = null;            // 'h' | 'v' | 'list'
  let st = null;              // the pin ScrollTrigger
  let step = 600;             // px of scroll per project
  let geo = { theta: H.theta, r: 1000, w: 500, h: 500 };
  let target = 0;             // continuous card index from the scroll position
  let pos = 0;                // drawn card index (a spring towards target)
  let vel = 0;                // its velocity, cards per second
  let front = -1;             // rounded drawn index
  let raf = 0, last = 0;
  const tilt = { x: 0, y: 0, tx: 0, ty: 0 };
  // gesture bookkeeping for the one-step snap
  let gestureFrom = null, restIdx = null, lastIdx = null, idleTimer = 0, snapping = false, pending = null, tween = null;
  // drag
  let drag = null, dragging = false, swallowClick = false;
  let announce = false;
  let warmTimer = 0;
  // tape + sticker slap moment
  let readWant = -1, readDone = -1, countRaf = 0, readRaf = 0, wasInView = false;
  let sectionVisible = true;
  let stageRect = null;
  let lastMeasureW = 0, lastMeasureH = 0, lastMeasureMode = null;
  let lastRt = '';
  const cardAnims = items.map(() => []);
  let focusWant = -1;

  const idxAtScroll = () => (st ? (window.scrollY - st.start) / step : 0);
  // ScrollTrigger's isActive is false at progress 0 and 1 (first and last project), so check the range ourselves
  const inPin = () => !!st && window.scrollY >= st.start - 2 && window.scrollY <= st.end + 2;

  function clearCardAnims(i) {
    cardAnims[i].forEach((a) => { try { a.cancel(); } catch {} });
    cardAnims[i].length = 0;
    const s = strips[i];
    if (s) {
      s.badges.forEach((b) => {
        try { b.getAnimations().forEach((a) => a.cancel()); } catch {}
        b.classList.remove('is-slapped');
      });
    }
    tapes[i].forEach((t) => {
      try { t.getAnimations().forEach((a) => a.cancel()); } catch {}
    });
  }

  function resetCard(i) {
    clearCardAnims(i);
    items[i].classList.remove('is-read');
  }

  /* ---------- geometry (layout reads happen here only: build, resize, ScrollTrigger refresh) ---------- */
  const tallest = () => Math.max(...cards.map((c) => c.offsetHeight || 0));
  function measure(force = false) {
    stageRect = null;
    if (!force && mode === lastMeasureMode && innerWidth === lastMeasureW && innerHeight === lastMeasureH && geo.w > 0) {
      return;
    }
    lastMeasureMode = mode;
    lastMeasureW = innerWidth;
    lastMeasureH = innerHeight;
    step = Math.max(320, probe.offsetHeight || Math.round(innerHeight * 0.85));
    if (mode === 'list' || !mode) return;
    const sh = stage.getBoundingClientRect().height;
    const portrait = innerHeight > innerWidth;
    const horizontal = mode === 'h';
    // width from the viewport, then shrunk until the tallest card fits: the whole stage less room for the corner
    // washi tape, orange sticker tab and floor shadow (h), or about two thirds so neighbours show above and below (v)
    let w = horizontal ? Math.min(580, innerWidth * (portrait ? 0.6 : 0.4)) : Math.min(420, innerWidth * 0.84);
    const minW = horizontal ? 240 : 230;
    const avail = horizontal ? sh - 64 : sh * (sh < 560 ? 0.78 : 0.7);
    stage.style.removeProperty('--card-h');
    for (let pass = 0; pass < 3; pass++) {
      stage.style.setProperty('--card-w', `${Math.round(w)}px`);
      const h = tallest();
      if (h <= avail || w <= minW) break;
      // only the 16:9 cover scales with the width; the body and strip stay about the same height
      const cover = cards[0]?.querySelector('.rcard__cover')?.offsetHeight || w * 0.56;
      const fit = cover - (h - avail);
      w = Math.max(minW, fit > 40 ? w * (fit / cover) : minW);
    }
    w = Math.round(w);
    stage.style.setProperty('--card-w', `${w}px`);
    const ch = tallest();
    stage.style.setProperty('--card-h', `${ch}px`);
    stage.style.setProperty('--band-h', `${strips[0]?.el.offsetHeight || 0}px`);
    if (horizontal) {
      geo = { theta: H.theta, r: w * H.radius, w, h: ch };
      stage.style.setProperty('--persp', `${Math.round(w * H.persp)}px`);
    } else {
      geo = { theta: V.theta, r: ch * V.radius, w, h: ch };
      stage.style.setProperty('--persp', `${Math.round(Math.max(820, ch * V.persp))}px`);
    }
    stage.style.setProperty('--ring-r', `${Math.round(geo.r)}px`);
  }

  /* ---------- drawing ---------- */
  function ringTransform() {
    return mode === 'v'
      ? `rotateY(${(V.tiltY + tilt.y).toFixed(3)}deg) rotateZ(${V.tiltZ}deg) rotateX(${tilt.x.toFixed(3)}deg)`
      : `rotateX(${(H.tilt + tilt.x).toFixed(3)}deg) rotateY(${tilt.y.toFixed(3)}deg)`;
  }

  function render() {
    const vertical = mode === 'v';
    const { theta, r } = geo;
    for (let i = 0; i < N; i++) {
      const it = items[i];
      const d = i - pos;
      const a = d * theta;
      const abs = Math.abs(a);
      const vis = abs < 100;
      if (vis !== it._vis) { it.style.visibility = vis ? 'visible' : 'hidden'; it._vis = vis; }
      if (!vis) continue;
      const s = Math.sin(a * DEG) * r;
      const z = (Math.cos(a * DEG) - 1) * r;
      const tf = vertical
        ? `translate3d(0px, ${s.toFixed(2)}px, ${z.toFixed(2)}px) rotateX(${(-a).toFixed(3)}deg)`
        : `translate3d(${s.toFixed(2)}px, 0px, ${z.toFixed(2)}px) rotateY(${a.toFixed(3)}deg)`;
      if (tf !== it._tf) { it.style.transform = tf; it._tf = tf; }
      // only cards about to turn edge-on fade, so nothing pops at the visibility cut
      const op = Math.round(clamp((100 - abs) / 24, 0, 1) * 20) / 20;
      if (op !== it._op) { it.style.opacity = String(op); it._op = op; }
      // turned cards darken in cool navy; active front zone (|d| <= 0.52) stays completely clear (0) so active cards never hold a dark veil
      const card = cards[i] || it;
      const dead = theta * 0.52;
      const rawShade = abs <= dead ? 0 : Math.min(1, (abs - dead) / Math.max(1, 82 - dead)) ** 1.15 * (vertical ? 0.38 : 0.62);
      const shade = Math.round(rawShade * 100) / 100;
      if (shade !== it._shade) { card.style.setProperty('--w-shade', shade.toFixed(3)); it._shade = shade; }
      if (shade > 0) {
        const dir = vertical ? (d > 0 ? 180 : 0) : (d > 0 ? 90 : 270);
        if (dir !== it._dir) { card.style.setProperty('--w-shade-dir', `${dir}deg`); it._dir = dir; }
      }
    }
    const rt = ringTransform();
    if (rt !== lastRt) {
      ribbon.style.transform = rt;
      reader.style.transform = rt;
      lastRt = rt;
    }
    for (let k = 0; k < ticks.length; k++) {
      const fill = (Math.round(clamp(pos + 1 - k, 0, 1) * 50) / 50).toFixed(2);
      if (fill !== ticks[k]._fill) {
        ticks[k].style.setProperty('--w-fill', fill);
        ticks[k]._fill = fill;
      }
    }
    const f = clamp(Math.round(pos), 0, N - 1);
    if (f !== front) setFront(f);
    if (focusWant >= 0) focusPending();
  }

  function focusPending() {
    if (focusWant < 0 || !items[focusWant]._vis) return;
    const a = document.activeElement;
    const btn = opens[focusWant];
    focusWant = -1;
    if (a && a !== document.body && !pin.contains(a)) return;   // focus went elsewhere meanwhile
    try { btn.focus({ preventScroll: true }); } catch {}
  }

  function setFront(f) {
    front = f;
    const roving = mode === 'h' || mode === 'v';
    items.forEach((li, i) => {
      const on = i === f;
      li.classList.toggle('is-front', on);
      if (on) li.setAttribute('aria-current', 'true'); else li.removeAttribute('aria-current');
      if (i !== f) resetCard(i);
      if (roving && opens[i]) opens[i].tabIndex = on ? 0 : -1;
    });
    ticks.forEach((t, i) => t.classList.toggle('is-front', i === f));
    if (currentEl) currentEl.textContent = String(f + 1).padStart(2, '0');
    if (prevBtn) prevBtn.disabled = f <= 0;
    if (nextBtn) nextBtn.disabled = f >= N - 1;
    if (announce && statusEl) statusEl.textContent = `Project ${f + 1} of ${N}: ${titles[f]}`;
    readWant = f;
    readDone = -1;   // a new card in front always plays its tape-snap + sticker-slap moment
  }

  /* ---------- the motion moment: corner washi tapes snap on, tool stickers slap in left to right ---------- */
  function maybeRead() {
    if (readWant < 0 || readWant === readDone || readRaf || mode === 'list' || !strips[readWant]) return;
    if (Math.abs(pos - readWant) > 0.08 || Math.abs(vel) > 0.9 || !inView()) return;
    const f = readWant;
    // Defer to next frame so slapIn's style reads never flush render()'s inline transform writes synchronously
    readRaf = requestAnimationFrame(() => {
      readRaf = 0;
      if (sectionVisible && !document.hidden && f === readWant && f !== readDone && inView()) read(f);
    });
  }
  function inView() {
    if (!st) return false;
    const y = window.scrollY;
    return y > st.start - innerHeight * 0.25 && y < st.end + innerHeight * 0.25;
  }
  function read(f) {
    readDone = f;
    const s = strips[f];
    const li = items[f];
    cancelAnimationFrame(countRaf);
    clearCardAnims(f);
    li.classList.add('is-read');
    if (calmMotion()) {                 // owner round 5: tapes, tool stickers and count are simply there
      s.num.textContent = String(s.n);
      s.badges.forEach((b) => b.classList.add('is-slapped'));
      return;
    }

    // Beat 1: the two corner washi tape strips snap onto the card corners
    tapes[f].forEach((tape, idx) => {
      try {
        cardAnims[f].push(tape.animate([
          { offset: 0, opacity: 0, transform: 'translateY(-10px) scale(1.12, 1.04)' },
          { offset: 0.68, opacity: 1, transform: 'translateY(1px) scale(0.98, 1.02)' },
          { offset: 1, opacity: 1, transform: 'none' },
        ], {
          duration: 240,
          delay: idx * 60,
          easing: 'cubic-bezier(.22, 1.35, .36, 1)',
          fill: 'backwards',
        }));
      } catch {}
    });

    // Beat 2: the project's round tool-logo stickers slap in left to right (shared stickers.js slapIn)
    try {
      slapIn(s.badges, { stagger: SLAP_STAGGER, delay: SLAP_DELAY, duration: 340 });
    } catch {
      s.badges.forEach((b) => b.classList.add('is-slapped'));
    }

    // Beat 3: the orange sticker tab read head gives a single crisp press
    if (tab) {
      try {
        cardAnims[f].push(tab.animate([
          { offset: 0, transform: 'translateY(0) scale(1)' },
          { offset: 0.38, transform: 'translateY(-4px) scale(1.1, 0.92)' },
          { offset: 0.72, transform: 'translateY(1px) scale(0.98, 1.02)' },
          { offset: 1, transform: 'none' },
        ], { duration: 260, delay: 55, easing: 'cubic-bezier(.16, 1, .3, 1)' }));
      } catch {}
    }

    // Sync the "n of 24 tools" counter with each sticker hitting the backing strip
    const totalMs = SLAP_DELAY + Math.max(1, s.n) * SLAP_STAGGER + 140;
    const t0 = performance.now();
    let shown = -1;
    const count = (now) => {
      if (!sectionVisible || document.hidden || readDone !== f) {
        countRaf = 0;
        s.num.textContent = String(s.n);
        return;
      }
      const e = now - t0;
      let c = 0;
      for (let k = 0; k < s.n; k++) {
        if (SLAP_DELAY + k * SLAP_STAGGER + 90 <= e) c++;
      }
      if (c !== shown) { s.num.textContent = String(c); shown = c; }
      if (e < totalMs) countRaf = requestAnimationFrame(count);
      else { countRaf = 0; s.num.textContent = String(s.n); }
    };
    countRaf = requestAnimationFrame(count);
  }

  /* ---------- the loop: a damped spring from pos to target, plus the pointer tilt ---------- */
  function pauseLoops() {
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (countRaf) { cancelAnimationFrame(countRaf); countRaf = 0; }
    if (readRaf) { cancelAnimationFrame(readRaf); readRaf = 0; }
    last = 0;
    tilt.tx = 0; tilt.ty = 0;
  }

  function frame(now) {
    raf = 0;
    if (!sectionVisible || document.hidden || mode === 'list') {
      last = 0;
      return;
    }
    const dt = Math.min(0.05, (now - (last || now - 16.7)) / 1000);
    last = now;
    const sp = dragging ? SPRING_DRAG : (mode === 'v' ? SPRING_WHEEL : SPRING);
    const n = Math.max(1, Math.ceil(dt / 0.008)), h = dt / n;
    for (let k = 0; k < n; k++) {
      vel += (sp.w * sp.w * (target - pos) - 2 * sp.z * sp.w * vel) * h;
      pos += vel * h;
    }
    if (Math.abs(target - pos) < 0.0006 && Math.abs(vel) < 0.01) { pos = target; vel = 0; }
    const kt = 1 - Math.exp(-dt / 0.16);
    tilt.x += (tilt.tx - tilt.x) * kt;
    tilt.y += (tilt.ty - tilt.y) * kt;
    if (Math.abs(tilt.tx - tilt.x) < 0.005) tilt.x = tilt.tx;
    if (Math.abs(tilt.ty - tilt.y) < 0.005) tilt.y = tilt.ty;
    render();
    // the read head steps back while the ring turns under it, and is full again when a card settles
    const moving = Math.abs(vel) > 0.5 || Math.abs(target - pos) > 0.12;
    if (moving !== reader._moving) { reader.classList.toggle('is-moving', moving); reader._moving = moving; }
    maybeRead();
    if (pos !== target || vel || tilt.x !== tilt.tx || tilt.y !== tilt.ty) raf = requestAnimationFrame(frame);
    else last = 0;
  }
  const kick = () => { if (!raf && mode !== 'list' && sectionVisible && !document.hidden) raf = requestAnimationFrame(frame); };
  const settle = () => { pos = target; vel = 0; render(); };

  /* ---------- the one-step snap ---------- */
  function snapIndex(p1) {
    if (dragging) return p1;
    if (pending !== null) return pending;
    const p0 = gestureFrom ?? p1;
    const d = p1 - p0;
    let t;
    if (!byHand) t = Math.round(p1);                                          // scrollbar, PageDown, an anchor jump
    else if (p0 < -0.2) t = p1 < 1.25 ? 0 : Math.round(p1);                       // arrived from above: first project
    else if (p0 > N - 1 + 0.2) t = p1 > N - 2.25 ? N - 1 : Math.round(p1);   // arrived from below: last project
    else if (Math.abs(d) < 0.015 || Math.abs(d) > 2.2) t = Math.round(p1);   // no move / a big jump
    else {
      const r0 = Math.round(p0);
      const base = Math.abs(p0 - r0) < 0.2 ? r0 : (d > 0 ? Math.floor(p0) : Math.ceil(p0));
      t = base + Math.sign(d);
    }
    gestureFrom = null;
    byHand = false;
    return clamp(t, 0, N - 1);
  }

  // A gesture starts at its first scroll event, from where the ribbon last rested (restIdx).
  function onScroll() {
    if (!st) return;
    if (!sectionVisible && !wasInView) return;
    stageRect = null;
    const idx = idxAtScroll();
    if (gestureFrom === null && !snapping && pending === null && !dragging) gestureFrom = restIdx ?? lastIdx ?? idx;
    lastIdx = idx;
    // the card in front replays its tape-snap + sticker-slap moment each time the ribbon comes back into view
    const v = inView();
    if (v && !wasInView) { readDone = -1; kick(); }
    else if (!v && wasInView) items.forEach((_, i) => resetCard(i));
    wasInView = v;
    clearTimeout(idleTimer);
    idleTimer = setTimeout(idle, 450);
  }
  function idle() {
    if (snapping || pending !== null || dragging) return;
    if (touching || performance.now() - touchEnd < 1000) { idleTimer = setTimeout(idle, 250); return; }
    gestureFrom = null;
    byHand = false;
    restIdx = idxAtScroll();
  }
  let touching = false, touchEnd = -1e4, byHand = false;
  function onGestureStart(e) {
    if (e.type === 'touchstart') touching = true;
    byHand = true;
    if (tween) { tween.kill(); tween = null; pending = null; gestureFrom = idxAtScroll(); }
  }
  const onTouchEnd = (e) => { if (!e.touches?.length) { touching = false; touchEnd = performance.now(); } };

  function scrollToIndex(i, { instant = false } = {}) {
    if (!st) return;
    const y = Math.round(st.start + i * step);
    if (tween) { tween.kill(); tween = null; }
    gestureFrom = null;
    if (instant || reducedMotion()) {
      pending = null;
      window.scrollTo({ top: y, behavior: 'instant' });
      lastIdx = restIdx = i; target = i; settle();
      return;
    }
    pending = i;
    const o = { y: window.scrollY };
    const dist = Math.abs(o.y - y) / step;
    tween = gsap.to(o, {
      y,
      duration: mode === 'v' ? Math.min(0.45, 0.26 + 0.08 * dist) : Math.min(0.9, 0.42 + 0.12 * dist),
      ease: mode === 'v' ? 'power2.out' : 'power2.inOut',
      onUpdate: () => window.scrollTo({ top: o.y, behavior: 'instant' }),
      onComplete: () => { tween = null; pending = null; lastIdx = restIdx = i; },
    });
  }

  function goTo(i, { instant = false, say = false } = {}) {
    i = clamp(i, 0, N - 1);
    announce = say;
    if (mode === 'list' || !st) return;
    scrollToIndex(i, { instant });
  }
  const current = () => (pending !== null ? pending : front);

  /* ---------- pin ---------- */
  // Any ScrollTrigger.refresh unwraps and re-wraps the pinned element, dropping keyboard focus inside it: restore it.
  let refocus = null;
  ScrollTrigger.addEventListener('refreshInit', () => {
    const a = document.activeElement;
    refocus = a && a !== document.body && pin.contains(a) ? a : null;
  });
  ScrollTrigger.addEventListener('refresh', () => {
    const a = document.activeElement;
    if (refocus?.isConnected && a !== refocus && (!a || a === document.body)) { try { refocus.focus({ preventScroll: true }); } catch {} }
    refocus = null;
  });

  function buildPin() {
    measure(true);
    section.classList.add('is-pinned');
    st = ScrollTrigger.create({
      trigger: pin,
      start: 'top top',
      end: () => `+=${step * (N - 1)}`,
      pin: true,
      pinSpacing: true,
      anticipatePin: 1,
      refreshPriority: 1,
      invalidateOnRefresh: true,
      onRefreshInit: () => measure(false),
      onRefresh: (self) => { target = clamp(self.progress * (N - 1), 0, N - 1); settle(); },
      onUpdate: (self) => { target = self.progress * (N - 1); kick(); },
      snap: {
        snapTo: (v) => snapIndex(v * (N - 1)) / (N - 1),
        duration: mode === 'v' ? { min: 0.16, max: 0.32 } : { min: 0.26, max: 0.52 },
        delay: mode === 'v' ? 0.02 : 0.05,
        ease: mode === 'v' ? 'power2.out' : 'power2.inOut',
        inertia: false,
        onStart: () => { snapping = true; },
        onInterrupt: () => { snapping = false; gestureFrom = idxAtScroll(); },
        onComplete: () => { snapping = false; gestureFrom = null; byHand = false; lastIdx = restIdx = idxAtScroll(); kick(); },
      },
    });
    lastIdx = restIdx = idxAtScroll();
  }

  /* ---------- input ---------- */
  function onDocKey(e) {
    if (!inPin() || document.querySelector('dialog[open]')) return;
    const a = document.activeElement;
    if (a && a !== document.body && a !== document.documentElement) return;
    onKey(e);
  }

  function onKey(e) {
    if (mode === 'list' || !st || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target.closest?.('input, textarea, select, [contenteditable]')) return;
    const fwd = e.key === 'ArrowRight' || (mode === 'v' && e.key === 'ArrowDown');
    const back = e.key === 'ArrowLeft' || (mode === 'v' && e.key === 'ArrowUp');
    let to = null;
    const c = current();
    if (fwd && c < N - 1) to = c + 1;
    else if (back && c > 0) to = c - 1;
    else if (e.key === 'Home' && c > 0) to = 0;
    else if (e.key === 'End' && c < N - 1) to = N - 1;
    if (to === null) return;
    e.preventDefault();
    goTo(to, { say: true });
    if (opens[to] && pin.contains(document.activeElement) && document.activeElement.closest('[data-ribbon-item]')) {
      opens[to].tabIndex = 0;
      focusWant = to;
      focusPending();
    }
  }

  function onFocusIn(e) {
    if (mode === 'list' || !st || dragging) return;
    const li = e.target.closest?.('[data-ribbon-item]');
    if (!li) return;
    const i = items.indexOf(li);
    if (i >= 0 && i !== current()) goTo(i, { say: true });
  }

  function onPointerDown(e) {
    if (mode !== 'h' || !inPin() || e.button !== 0) return;
    if (e.target.closest('a, button, [data-work-open]')) return;
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId, from: front, idx: idxAtScroll(), type: e.pointerType };
  }
  function onPointerMove(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x;
    if (!dragging) {
      if (Math.abs(dx) < 7) return;
      if (drag.type !== 'mouse' && Math.abs(e.clientY - drag.y) > Math.abs(dx)) { drag = null; return; }
      dragging = true;
      section.classList.add('is-dragging');
      try { stage.setPointerCapture(drag.id); } catch {}
      if (tween) { tween.kill(); tween = null; pending = null; }
    }
    const per = Math.max(160, geo.w * 0.85);
    const idx = clamp(drag.idx - dx / per, 0, N - 1);
    window.scrollTo({ top: Math.round(st.start + idx * step), behavior: 'instant' });
  }
  function onPointerUp(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const was = dragging;
    const dx = e.clientX - drag.x;
    const from = drag.from;
    drag = null;
    if (!was) return;
    dragging = false;
    section.classList.remove('is-dragging');
    swallowClick = true;
    setTimeout(() => { swallowClick = false; }, 0);
    const per = Math.max(160, geo.w * 0.85);
    const moved = -dx / per;
    const t = Math.abs(moved) < 0.12 ? from : from + Math.sign(moved) * Math.max(1, Math.round(Math.abs(moved)));
    goTo(t, { say: true });
  }

  function onClick(e) {
    if (swallowClick) { e.preventDefault(); e.stopPropagation(); return; }
    const li = e.target.closest?.('[data-ribbon-item]');
    if (!li) return;
    const i = items.indexOf(li);
    if (mode !== 'list' && st && i !== front) { e.preventDefault(); goTo(i, { say: true }); return; }
    const open = e.target.closest('[data-work-open]') || (e.target.closest('.rcard') ? opens[i] : null);
    if (!open) return;
    e.preventDefault();
    R?.open?.(i, opens[i] || open);
  }

  // Tilt towards the pointer (fine pointers): the ring turns its face a little towards it, at most TILT_MAX degrees
  function onPointerTilt(e) {
    if (mode === 'list' || !sectionVisible || e.pointerType !== 'mouse' || !finePointer() || calmMotion()) return;   // no pointer tilt (owner round 5)
    if (!stageRect) stageRect = stage.getBoundingClientRect();
    const r = stageRect;
    if (!r.width || !r.height) return;
    if (e.clientY < r.top || e.clientY > r.bottom) { if (tilt.tx || tilt.ty) { tilt.tx = 0; tilt.ty = 0; kick(); } return; }
    const nx = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
    const ny = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
    let tx = -ny * 4.5, ty = nx * TILT_MAX;
    const m = Math.hypot(tx, ty);
    if (m > TILT_MAX) { tx *= TILT_MAX / m; ty *= TILT_MAX / m; }
    tilt.tx = tx;
    tilt.ty = ty;
    kick();
  }
  const resetTilt = () => { stageRect = null; tilt.tx = 0; tilt.ty = 0; kick(); };

  /* ---------- modes ---------- */
  const wantMode = () => {
    if (reducedMotion() || innerHeight < MIN_HEIGHT) return 'list';
    return mq(PHONE)?.matches ? 'v' : 'h';
  };

  function teardown() {
    if (tween) { tween.kill(); tween = null; }
    pending = null; gestureFrom = null; restIdx = null; snapping = false; dragging = false; drag = null;
    if (st) {
      const keep = window.scrollY - st.start;
      const inside = keep > 0 && keep < step * (N - 1);
      st.kill(true);
      st = null;
      if (inside) window.scrollTo({ top: Math.max(0, window.scrollY - keep), behavior: 'instant' });
    }
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    if (countRaf) { cancelAnimationFrame(countRaf); countRaf = 0; }
    if (readRaf) { cancelAnimationFrame(readRaf); readRaf = 0; }
    vel = 0; tilt.x = tilt.y = tilt.tx = tilt.ty = 0;
    lastRt = ''; stageRect = null; lastMeasureMode = null;
    section.classList.remove('is-ribbon', 'is-wheel', 'is-pinned', 'is-dragging');
    items.forEach((li, i) => {
      resetCard(i);
      li.style.transform = ''; li.style.opacity = ''; li.style.visibility = ''; li.style.filter = '';
      li.style.removeProperty('--w-shade'); li.style.removeProperty('--w-shade-dir');
      cards[i]?.style.removeProperty('--w-shade'); cards[i]?.style.removeProperty('--w-shade-dir');
      li._vis = li._op = li._shade = li._dir = li._tf = undefined;
    });
    opens.forEach((a) => a?.removeAttribute('tabindex'));
    strips.forEach((s) => { s.num.textContent = String(s.n); });
    ['--card-w', '--card-h', '--band-h', '--persp', '--ring-r'].forEach((p) => stage.style.removeProperty(p));
    ribbon.style.transform = '';
    reader.style.transform = '';
    ticks.forEach((t) => { t.style.removeProperty('--w-fill'); t._fill = undefined; });
    readWant = readDone = -1;
  }

  function build() {
    const next = wantMode();
    if (next === mode) {
      if (st) {
        measure(true);
        refresh({ force: true });
      }
      return;
    }
    const keepFront = front >= 0 ? front : 0;
    teardown();
    mode = next;
    section.classList.toggle('is-list', mode === 'list');
    if (mode === 'list') {
      front = -1;
      setFront(keepFront);
      items.forEach((li) => li.classList.remove('is-front'));
      strips.forEach((s) => s.badges.forEach((b) => b.classList.add('is-slapped')));
      return;
    }
    section.classList.add('is-ribbon');
    section.classList.toggle('is-wheel', mode === 'v');
    buildPin();
    target = clamp(st.progress * (N - 1), 0, N - 1);
    front = -1;
    settle();
    // coming back from the list with a project chosen: put it in front if the pin is on screen
    if (keepFront && inPin()) scrollToIndex(keepFront, { instant: true });
    refresh({ now: true, force: true });
    wasInView = inView();
    kick();
  }

  // Pause spring / counter rAF loops whenever #work is off screen or the tab is backgrounded
  if (typeof IntersectionObserver === 'function') {
    const visIO = new IntersectionObserver((entries) => {
      const vis = entries.some((e) => e.isIntersecting);
      sectionVisible = vis;
      if (!vis) {
        pauseLoops();
      } else if (st && !document.hidden) {
        target = clamp(st.progress * (N - 1), 0, N - 1);
        kick();
      }
    }, { rootMargin: '240px 0px', threshold: 0 });
    visIO.observe(section);
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseLoops();
    else if (sectionVisible && st) {
      target = clamp(st.progress * (N - 1), 0, N - 1);
      kick();
    }
  });

  // listeners (bound once; each checks the mode)
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('wheel', onGestureStart, { passive: true });
  window.addEventListener('touchstart', onGestureStart, { passive: true });
  window.addEventListener('touchend', onTouchEnd, { passive: true });
  window.addEventListener('touchcancel', onTouchEnd, { passive: true });
  pin.addEventListener('keydown', onKey);
  document.addEventListener('keydown', onDocKey);
  pin.addEventListener('focusin', (e) => {
    onFocusIn(e);
    const li = e.target instanceof Element ? e.target.closest('[data-ribbon-item]') : null;
    if (li) {
      const i = items.indexOf(li);
      if (i >= 0) {
        clearTimeout(warmTimer);
        warmTimer = setTimeout(() => R?.warm?.(i), 120);
      }
    }
  });
  stage.addEventListener('pointerover', (e) => {
    if (e.pointerType !== 'mouse') return;
    const li = e.target instanceof Element ? e.target.closest('[data-ribbon-item]') : null;
    if (!li) return;
    const i = items.indexOf(li);
    if (i >= 0 && (mode === 'list' || i === front)) {
      clearTimeout(warmTimer);
      warmTimer = setTimeout(() => R?.warm?.(i), 140);
    }
  }, { passive: true });
  stage.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('pointercancel', onPointerUp);
  stage.addEventListener('click', onClick, true);
  stage.addEventListener('dragstart', (e) => e.preventDefault());
  pin.addEventListener('pointermove', onPointerTilt, { passive: true });
  pin.addEventListener('pointerleave', resetTilt);
  prevBtn?.addEventListener('click', () => goTo(current() - 1, { say: true }));
  nextBtn?.addEventListener('click', () => goTo(current() + 1, { say: true }));

  let resizeTimer = 0, lastW = innerWidth, lastH = innerHeight;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const dw = Math.abs(innerWidth - lastW), dh = Math.abs(innerHeight - lastH);
      if (dw < 2 && dh < 120 && mq('(pointer: coarse)')?.matches) return;
      lastW = innerWidth; lastH = innerHeight;
      build();
    }, 180);
  });
  const onPref = () => build();
  try { mq('(prefers-reduced-motion: reduce)')?.addEventListener('change', onPref); } catch {}

  build();

  return {
    get mode() { return mode; },
    get front() { return front; },
    get count() { return N; },
    items,
    opens,
    goTo,
    show(i) { goTo(i, { instant: true }); if (mode === 'list' || !st) { front = -1; setFront(clamp(i, 0, N - 1)); } },
    cardRect(i) {
      const c = cards[i];
      if (!c) return null;
      const r = c.getBoundingClientRect();
      if (r.width < 40 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return null;
      return r;
    },
    rebuild: build,
  };
}


/* ==========================================================================
   SHEET: one project, full screen archival paper with taped corners
   ========================================================================== */
function createSheet(section, ribbonCtl) {
  const dlg = section.querySelector('[data-work-sheet]');
  if (!dlg || typeof dlg.showModal !== 'function') return null;
  const panel = dlg.querySelector('[data-sheet-panel]');
  const scroller = dlg.querySelector('[data-sheet-scroll]');
  const articles = [...dlg.querySelectorAll('article.project')];
  const prevBtn = dlg.querySelector('[data-sheet-prev]');
  const nextBtn = dlg.querySelector('[data-sheet-next]');
  const closeBtn = dlg.querySelector('[data-sheet-close]');
  const indexEl = dlg.querySelector('[data-sheet-index]');
  const sheetTapes = [...dlg.querySelectorAll('.sheet__tape')];
  if (!panel || !scroller || !articles.length) return null;
  const N = articles.length;
  const name = (a) => (a.querySelector('.project__title')?.textContent || '').trim();

  let index = 0, opener = null, closing = false, anims = [];
  articles.forEach((a, i) => { a.hidden = i !== 0; });

  const stopAnims = () => { anims.forEach((a) => { try { a.cancel(); } catch {} }); anims = []; };
  const reduced = () => reducedMotion();

  // Preload a project's first screenshots with detached Image objects so no load event triggers ScrollTrigger.refresh
  const warmed = new Set();
  function warm(i) {
    const a = articles[i];
    if (!a) return;
    [...a.querySelectorAll('.project__slide img')].slice(0, 2).forEach((img) => {
      const key = img.getAttribute('src');
      if (!key || warmed.has(key) || img.complete) return;
      warmed.add(key);
      try {
        const im = new Image();
        im.decoding = 'async';
        if (img.sizes) im.sizes = img.sizes;
        if (img.srcset) im.srcset = img.srcset;
        im.src = img.currentSrc || key;
      } catch {}
    });
  }

  function label(btn, i, word) {
    if (!btn) return;
    const ok = i >= 0 && i < N;
    btn.disabled = !ok;
    btn.setAttribute('aria-label', ok ? `${word} project: ${name(articles[i])}` : `${word} project`);
  }

  function show(i, dir = 0) {
    index = clamp(i, 0, N - 1);
    articles.forEach((a, k) => { a.hidden = k !== index; });
    const a = articles[index];
    const title = a.querySelector('.project__title');
    if (title?.id) dlg.setAttribute('aria-labelledby', title.id);
    if (indexEl) indexEl.textContent = String(index + 1).padStart(2, '0');
    label(prevBtn, index - 1, 'Previous');
    label(nextBtn, index + 1, 'Next');
    scroller.scrollTop = 0;
    warm(index);
    warm(index + 1);
    if (dir && !reduced()) {
      const parts = [a.querySelector('.project__spec'), a.querySelector('.project__gallery')].filter(Boolean);
      parts.forEach((el, k) => anims.push(el.animate(
        [{ opacity: 0, transform: `translate3d(${dir * 16}px, 0, 0)` }, { opacity: 1, transform: 'none' }],
        { duration: 320, delay: k * 45, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' },
      )));
    }
  }

  function focusTitle() {
    const t = articles[index]?.querySelector('.project__title');
    if (!t) return;
    if (!t.hasAttribute('tabindex')) t.setAttribute('tabindex', '-1');
    try { t.focus({ preventScroll: true }); } catch {}
  }

  const cardShiftOf = (r) => {
    if (!r) return { dx: 0, dy: 14 };
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    return {
      dx: Math.round(clamp((cx - innerWidth / 2) * 0.08, -16, 16)),
      dy: Math.round(clamp((cy - innerHeight / 2) * 0.08, -16, 16)),
    };
  };

  function open(i, from) {
    if (dlg.open) { show(i, i > index ? 1 : -1); return; }
    stopAnims();
    closing = false;
    opener = from || document.activeElement;
    show(i);
    const rect = ribbonCtl?.cardRect(i);
    try { dlg.showModal(); } catch { return; }
    lockScroll('work-sheet');
    dlg.classList.add('is-open');
    focusTitle();
    R?.cursorInto?.(dlg);
    requestAnimationFrame(() => dlg.classList.add('is-shown'));
    if (reduced()) {
      anims.push(panel.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 140, easing: 'linear' }));
      return;
    }
    const content = [dlg.querySelector('.sheet__bar'), articles[index].querySelector('.project__spec'), articles[index].querySelector('.project__gallery')].filter(Boolean);
    const { dx, dy } = cardShiftOf(rect);
    anims.push(panel.animate(
      [
        { opacity: 0, transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.96)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 340, easing: 'cubic-bezier(.16,1,.3,1)' },
    ));
    content.forEach((el, k) => anims.push(el.animate(
      [{ opacity: 0, transform: 'translate3d(0, 12px, 0)' }, { opacity: 1, transform: 'none' }],
      { duration: 320, delay: 70 + k * 45, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'backwards' },
    )));
    sheetTapes.forEach((tape, k) => anims.push(tape.animate([
      { offset: 0, opacity: 0, transform: 'translateY(-10px) scale(1.1, 1.04)' },
      { offset: 0.7, opacity: 1, transform: 'translateY(1px) scale(0.98, 1.02)' },
      { offset: 1, opacity: 1, transform: 'none' },
    ], { duration: 240, delay: 140 + k * 55, easing: 'cubic-bezier(.22, 1.35, .36, 1)', fill: 'backwards' })));
  }

  async function close() {
    if (!dlg.open || closing) return;
    closing = true;
    stopAnims();
    dlg.classList.remove('is-shown');
    if (!reduced()) {
      const rect = ribbonCtl?.cardRect(index);
      const { dx, dy } = cardShiftOf(rect);
      const shrink = panel.animate(
        [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.97)` },
        ],
        { duration: 220, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' },
      );
      anims.push(shrink);
      try { await Promise.race([shrink.finished, new Promise((r) => setTimeout(r, 400))]); } catch {}
    } else {
      const fade = panel.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: 'forwards' });
      anims.push(fade);
      try { await Promise.race([fade.finished, new Promise((r) => setTimeout(r, 300))]); } catch {}
    }
    try { dlg.close(); } catch {}
  }

  dlg.addEventListener('close', () => {
    stopAnims();
    closing = false;
    dlg.classList.remove('is-open', 'is-shown');
    unlockScroll('work-sheet');
    R?.cursorInto?.(document.body);
    const back = ribbonCtl?.opens?.[index] || opener;
    try { if (back?.isConnected) back.focus({ preventScroll: true }); } catch {}
    document.dispatchEvent(new CustomEvent('work:sheet-close', { detail: { index } }));
  });
  dlg.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  closeBtn?.addEventListener('click', close);
  const step = (d) => {
    const to = index + d;
    if (to < 0 || to >= N) return;
    show(to, d);
    ribbonCtl?.show(to);
    focusTitle();
  };
  prevBtn?.addEventListener('click', () => step(-1));
  nextBtn?.addEventListener('click', () => step(1));

  // Deep link (#medcore ...): bring that card to the front and open its sheet once the page has settled
  const fromHash = () => {
    const id = decodeURIComponent((location.hash || '').slice(1));
    const i = articles.findIndex((a) => a.id === id);
    if (i < 0) return;
    setTimeout(() => { ribbonCtl?.show(i); open(i, ribbonCtl?.opens?.[i]); }, 120);
  };
  if (document.readyState === 'complete') fromHash(); else window.addEventListener('load', fromHash, { once: true });
  window.addEventListener('hashchange', fromHash);

  return { open, close, show, warm, get index() { return index; }, dialog: dlg };
}

/* ==========================================================================
   GALLERY SLIDE-CHANGE WIPE (cobalt scan line, interruptible, off under reduced motion)
   ========================================================================== */
const WIPE_MS = 300;
const WIPE_EASE = 'cubic-bezier(0.33, 1, 0.68, 1)';
const WIPE_REASONS = new Set(['button', 'dot', 'key']);

function setupWipe(root) {
  const track = root.querySelector('[data-gallery-track]');
  const plate = root.querySelector('.project__plate');
  if (!track || !plate) return;
  const slides = [...track.children];
  if (slides.length < 2) return;

  const ghost = document.createElement('span');
  ghost.className = 'project__ghost';
  ghost.setAttribute('aria-hidden', 'true');
  const scan = document.createElement('span');
  scan.className = 'project__scan';
  scan.setAttribute('aria-hidden', 'true');
  plate.append(ghost, scan);

  let armed = false, intent = null;
  root.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target.closest('[data-gallery-prev], [data-gallery-next], [data-gallery-dot]') : null;
    if (!t) return;
    armed = true;
    intent = t.hasAttribute('data-gallery-prev') ? 'prev' : t.hasAttribute('data-gallery-next') ? 'next' : null;
  }, true);
  root.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    armed = true;
    intent = e.key === 'ArrowLeft' ? 'prev' : e.key === 'ArrowRight' ? 'next' : null;
  }, true);
  const nativeScrollTo = track.scrollTo.bind(track);
  track.scrollTo = (opts, y) => {
    if (armed && !reducedMotion() && opts && typeof opts === 'object') {
      armed = false;
      return nativeScrollTo({ ...opts, behavior: 'instant' });
    }
    armed = false;
    return typeof opts === 'object' ? nativeScrollTo(opts) : nativeScrollTo(opts, y);
  };

  let running = [];
  const stop = () => {
    running.forEach((a) => { try { a.cancel(); } catch {} });
    running = [];
    plate.classList.remove('is-wiping');
  };
  const markTicks = (index) => {
    root.querySelectorAll('[data-gallery-dot]').forEach((d, i) => d.classList.toggle('is-past', i < index));
  };

  function wipe(slide, previous, direction) {
    stop();
    const media = slide.querySelector('.project__zoom') || slide;
    const oldImg = previous?.querySelector('img');
    const caption = slide.querySelector('.project__caption');
    const pr = plate.getBoundingClientRect();
    const mr = media.getBoundingClientRect();
    if (!mr.width || !mr.height) return;
    const box = { left: `${mr.left - pr.left}px`, top: `${mr.top - pr.top}px`, width: `${mr.width}px`, height: `${mr.height}px` };
    Object.assign(ghost.style, box);
    Object.assign(scan.style, { left: box.left, top: box.top, height: box.height });
    const url = oldImg ? oldImg.currentSrc || oldImg.src : '';
    ghost.style.backgroundImage = url ? `url("${url.replace(/"/g, '%22')}")` : 'none';
    plate.classList.add('is-wiping');
    const fwd = direction !== 'prev';
    const shift = fwd ? 14 : -14;
    const x0 = fwd ? 0 : mr.width, x1 = fwd ? mr.width : 0;
    const opts = { duration: WIPE_MS, easing: WIPE_EASE };
    const revealAnim = media.animate(
      [
        { opacity: 0.25, transform: `translate3d(${shift}px, 0, 0)` },
        { opacity: 1, transform: 'none' },
      ],
      opts,
    );
    running.push(revealAnim);
    running.push(scan.animate([
      { transform: `translateX(${x0}px)`, opacity: 1 },
      { transform: `translateX(${x1}px)`, opacity: 1, offset: 0.96 },
      { transform: `translateX(${x1}px)`, opacity: 0 },
    ], opts));
    if (caption) {
      running.push(caption.animate(
        [{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }],
        { duration: 220, delay: 60, easing: 'cubic-bezier(0.23, 1, 0.32, 1)', fill: 'backwards' },
      ));
    }
    revealAnim.onfinish = () => { if (running[0] === revealAnim) stop(); };
  }

  root.addEventListener('gallery:change', (e) => {
    const { index, previous, direction, reason } = e.detail || {};
    markTicks(index);
    const dir = intent || direction;
    intent = null;
    if (reducedMotion() || !WIPE_REASONS.has(reason) || !slides[index]) { stop(); return; }
    wipe(slides[index], slides[previous], dir);
  });
  markTicks(Number(root.dataset.index) || 0);
}

/* ==========================================================================
   CURSOR STICKER LABEL (fine pointers): "View" / "Play" over screenshots, "Drag" over the ribbon.
   ========================================================================== */
function initCursor(section) {
  const fine = mq('(hover: hover) and (pointer: fine)');
  const el = document.createElement('div');
  el.className = 'view-cursor';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<span class="view-cursor__box"><span class="view-cursor__text">View</span></span>';
  document.body.append(el);
  document.documentElement.classList.add('has-view-cursor');
  const text = el.querySelector('.view-cursor__text');

  let x = -100, y = -100, raf = 0, on = false, word = '', pressed = false;
  let zoneVisible = true;
  let inSheet = false;
  const place = () => { raf = 0; el.style.transform = `translate3d(${x}px, ${y}px, 0)`; };

  if (typeof IntersectionObserver === 'function') {
    const zoneIO = new IntersectionObserver((entries) => {
      zoneVisible = entries.some((e) => e.isIntersecting);
      if (!zoneVisible && !inSheet && on) update(null);
    }, { rootMargin: '80px 0px', threshold: 0 });
    zoneIO.observe(section);
  }

  const wordFor = (node) => {
    if (!fine?.matches || !(node instanceof Element) || pressed) return '';
    const zoom = node.closest('.work__sheet .project__zoom');
    if (zoom && !zoom.closest('.is-dragging')) return zoom.closest('.project__slide--video') ? 'Play' : 'View';
    if (!section.classList.contains('is-ribbon') || section.classList.contains('is-list')) return '';
    if (!node.closest('[data-work-stage]') || node.closest('a, button')) return '';
    if (section.classList.contains('is-dragging')) return 'Drag';
    const li = node.closest('[data-ribbon-item]');
    if (li && li.classList.contains('is-front') && node.closest('.rcard__cover')) return 'View';
    return section.classList.contains('is-wheel') ? '' : 'Drag';
  };
  const update = (node) => {
    const w = wordFor(node);
    if (w === word && on === !!w) return;
    word = w;
    on = !!w;
    if (w) text.textContent = w;
    el.classList.toggle('is-on', on);
    section.classList.toggle('has-chip', on);
  };

  document.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    x = e.clientX; y = e.clientY;
    if (!zoneVisible && !inSheet) {
      if (on) update(null);
      return;
    }
    if (!raf) raf = requestAnimationFrame(place);
    update(e.target);
  }, { passive: true });
  document.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'mouse' || (!zoneVisible && !inSheet && !on)) return;
    pressed = !section.classList.contains('is-ribbon') || !!e.target.closest?.('.work__sheet');
    update(e.target);
  });
  document.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'mouse' || (!zoneVisible && !inSheet && !on && !pressed)) return;
    pressed = false;
    update(e.target);
  });
  document.documentElement.addEventListener('pointerleave', () => update(null));
  window.addEventListener('blur', () => update(null));
  document.addEventListener('visibilitychange', () => { if (document.hidden) update(null); });
  let scrollTimer = 0;
  window.addEventListener('scroll', () => {
    if (!zoneVisible && !inSheet) {
      if (on) update(null);
      return;
    }
    if (x < 0) return;
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      scrollTimer = 0;
      if (!zoneVisible && !inSheet) { if (on) update(null); return; }
      update(document.elementFromPoint(x, y));
    }, 120);
  }, { passive: true });

  return {
    into(parent) {
      try {
        inSheet = !!(parent && parent.tagName === 'DIALOG');
        if (parent && el.parentNode !== parent) parent.append(el);
        update(null);
      } catch {}
    },
  };
}

/* ==========================================================================
   INIT
   ========================================================================== */
export function init() {
  if (R) return;
  const section = document.querySelector('[data-work]') || document.getElementById('work');
  if (!section) return;
  R = {};
  let ribbonCtl = null, sheet = null, cursor = null, strips = [];
  try { strips = buildStrips(section); } catch (err) { console.warn('[work] strips failed:', err); }
  try { ribbonCtl = createRibbon(section, strips); } catch (err) { console.warn('[work] ribbon failed:', err); section.classList.add('is-list'); }
  try { sheet = createSheet(section, ribbonCtl); } catch (err) { console.warn('[work] sheet failed:', err); }
  try { cursor = initCursor(section); } catch {}
  R.open = (i, from) => sheet?.open(i, from);
  R.warm = (i) => sheet?.warm(i);
  R.cursorInto = (parent) => cursor?.into(parent);
  try { section.querySelectorAll('[data-gallery]').forEach((root) => { try { setupWipe(root); } catch {} }); } catch {}
  // List mode / no ribbon: "View project" still opens the sheet
  if (!ribbonCtl) {
    section.addEventListener('click', (e) => {
      const a = e.target.closest?.('[data-work-open]');
      if (!a || !sheet) return;
      const li = a.closest('[data-ribbon-item]');
      const i = [...section.querySelectorAll('[data-ribbon-item]')].indexOf(li);
      if (i < 0) return;
      e.preventDefault();
      sheet.open(i, a);
    });
  }
}
