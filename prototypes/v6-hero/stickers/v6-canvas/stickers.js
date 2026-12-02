// Interactive Sticker Collage Hero (v6)
// Die-cut vinyl letter stickers ("MCLEIN JEI ONZA."), orange dot stickers,
// torn paper scraps, translucent washi tape, and peeling project screenshots.
// Features slap-down entrance, pointer-tracking glossy vinyl sheen,
// grab-and-toss physics (momentum, spin, wall bounce, soft landing, peel lift),
// double-click / double-tap / R-key smooth tidy-back, and off-screen/hidden pause.

import {
  makeLetterSprite,
  makeOrangeDotSprite,
  makePaperScrapSprite,
  makeWashiTapeSprite,
  makePhotoStickerSprite,
} from './sprites.js';

const PROJECT_PHOTOS = [
  { id: 'photo-advancare', src: '/assets/images/projects/intro-advancare.webp', label: '01 / ADVANCARE',   peel: 'br' },
  { id: 'photo-medcore',   src: '/assets/images/projects/intro-medcore.webp',   label: '02 / MEDCORE',     peel: 'tr' },
  { id: 'photo-mulat',     src: '/assets/images/projects/intro-mulat.webp',     label: '05 / MULAT MEDIA', peel: 'bl' },
];

// Curated letter finish & organic hand-placed tilt (degrees) + subtle baseline jitter (fraction of fontSize)
// Mostly cobalt (#2448D8), with deep navy (#0E1A4F) and crisp white-with-cobalt-outline accents.
const LETTER_SPECS = [
  // Word 1: MCLEIN
  { char: 'M', word: 0, variant: 'cobalt',  deg: -3.4, dy:  0.015 },
  { char: 'C', word: 0, variant: 'navy',    deg:  2.6, dy: -0.022 },
  { char: 'L', word: 0, variant: 'cobalt',  deg: -2.1, dy:  0.020 },
  { char: 'E', word: 0, variant: 'outline', deg:  3.2, dy: -0.012 },
  { char: 'I', word: 0, variant: 'cobalt',  deg: -4.0, dy:  0.018 },
  { char: 'N', word: 0, variant: 'cobalt',  deg:  2.2, dy: -0.016 },
  // Word 2: JEI
  { char: 'J', word: 1, variant: 'cobalt',  deg: -2.8, dy:  0.014 },
  { char: 'E', word: 1, variant: 'navy',    deg:  3.4, dy: -0.018 },
  { char: 'I', word: 1, variant: 'cobalt',  deg: -2.4, dy:  0.016 },
  // Word 3: ONZA
  { char: 'O', word: 2, variant: 'cobalt',  deg:  2.8, dy: -0.014 },
  { char: 'N', word: 2, variant: 'outline', deg: -3.2, dy:  0.020 },
  { char: 'Z', word: 2, variant: 'cobalt',  deg:  3.8, dy: -0.016 },
  { char: 'A', word: 2, variant: 'navy',    deg: -2.6, dy:  0.014 },
];

const DEG = Math.PI / 180;
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t) => {
  const c1 = 1.45;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

class StickerCollage {
  constructor() {
    this.heroEl = document.querySelector('[data-hero]');
    this.canvas = document.querySelector('[data-canvas]');
    this.stageEl = document.querySelector('[data-stage]');
    this.tidyBtn = document.querySelector('[data-tidy]');
    this.liveEl = document.querySelector('[data-live]');
    this.ctx = this.canvas.getContext('2d', { alpha: true });

    // Reusable scratch canvas for pixel-clipped glossy vinyl sheen
    this.sheenCanvas = document.createElement('canvas');
    this.sheenCtx = this.sheenCanvas.getContext('2d');

    this.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.dpr = 1;
    this.viewW = 0;
    this.viewH = 0;
    this.stageRect = { x: 0, y: 0, w: 0, h: 0 };
    this.isCompact = false;

    this.stickers = [];
    this.photos = new Map();
    this.topZ = 100;

    // Pointer & lighting state
    this.pointer = { x: 0, y: 0, active: false };
    this.light = { x: 0, y: 0 };
    this.hovered = null;
    this.drag = null;
    this.lastTap = { time: 0, x: 0, y: 0 };
    this.hasMovedAny = false;

    // Lifecycle & animation state
    this.rafId = 0;
    this.lastTs = 0;
    this.startTime = 0;
    this.idleTime = 0;
    this.visible = true;
    this.inView = true;
    this.needsRender = true;
    this.ready = false;

    this.init();
  }

  async init() {
    // Load fonts (Anton + Geist Mono) and project thumbnail images in parallel
    const fontWait = document.fonts
      ? Promise.allSettled([
          document.fonts.load('400 120px "Anton"'),
          document.fonts.load('500 12px "Geist Mono"'),
          document.fonts.ready,
        ])
      : Promise.resolve();

    const imgWaits = PROJECT_PHOTOS.map(async (p) => {
      const img = await loadImage(p.src);
      this.photos.set(p.id, img);
    });

    await Promise.all([fontWait, ...imgWaits]);

    this.resize(true);
    this.bindEvents();
    this.ready = true;
    this.startTime = performance.now();

    // Expose inspection hook for Playwright & debugging
    window.__stickers = {
      get count() { return self.stickers.length; },
      get settled() { return self.stickers.every((s) => s.mode === 'resting'); },
      get moved() { return self.hasMovedAny; },
      get paused() { return !self.rafId; },
      getStickers: () => self.stickers.map((s) => ({
        id: s.id, kind: s.kind, x: Math.round(s.x), y: Math.round(s.y),
        hx: Math.round(s.hx), hy: Math.round(s.hy), rot: +(s.rot / DEG).toFixed(1),
        mode: s.mode, lift: +s.lift.toFixed(2),
      })),
      tidy: () => self.tidyAll(),
    };
    const self = this;

    // Render initial frame immediately and kick off loop
    this.render(this.startTime);
    if (!this.reducedMotion) {
      this.wake();
    }
  }

  bindEvents() {
    let resizeTimer = 0;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        this.resize(false);
        this.wake();
      }, 90);
    });

    // Pause when tab hidden
    document.addEventListener('visibilitychange', () => {
      this.visible = !document.hidden;
      if (this.visible) {
        this.lastTs = performance.now();
        this.wake();
      } else {
        this.pause();
      }
    });

    // Pause when scrolled off-screen (ready for drop-in into the full site)
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(
        (entries) => {
          this.inView = entries[0]?.isIntersecting ?? true;
          if (this.inView) {
            this.lastTs = performance.now();
            this.wake();
          } else {
            this.pause();
          }
        },
        { threshold: 0.02 }
      );
      io.observe(this.heroEl);
    }

    // Listen for reduced-motion preference changes live
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    mq.addEventListener?.('change', (e) => {
      this.reducedMotion = e.matches;
      if (this.reducedMotion) {
        this.snapAllHome();
        this.render(performance.now());
        this.pause();
      }
    });

    // Pointer interaction on canvas
    this.canvas.addEventListener('pointerdown', (e) => this.onPointerDown(e));
    window.addEventListener('pointermove', (e) => this.onPointerMove(e), { passive: true });
    window.addEventListener('pointerup', (e) => this.onPointerUp(e));
    window.addEventListener('pointercancel', (e) => this.onPointerUp(e));

    // Double-click to tidy back into place
    this.canvas.addEventListener('dblclick', (e) => {
      if (this.hasMovedAny) {
        e.preventDefault();
        this.tidyAll();
      }
    });

    // Keyboard R to tidy back into place
    window.addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'r' || e.key === 'R') {
        this.tidyAll();
      }
    });

    if (this.tidyBtn) {
      this.tidyBtn.addEventListener('click', () => this.tidyAll());
    }
  }

  resize(isInitial) {
    const rect = this.heroEl.getBoundingClientRect();
    const stageBox = this.stageEl.getBoundingClientRect();

    this.viewW = Math.max(320, Math.round(rect.width));
    this.viewH = Math.max(480, Math.round(rect.height));
    this.isCompact = this.viewW < 640;

    // Cap DPR cleanly: crisp 2x on desktop & phones (lighter memory on 3x phones)
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);
    this.canvas.style.width = `${this.viewW}px`;
    this.canvas.style.height = `${this.viewH}px`;

    this.stageRect = {
      x: stageBox.left - rect.left,
      y: stageBox.top - rect.top,
      w: Math.max(280, stageBox.width),
      h: Math.max(220, stageBox.height),
    };

    if (!this.pointer.active) {
      this.pointer.x = this.viewW * 0.34;
      this.pointer.y = this.viewH * 0.32;
      this.light.x = this.pointer.x;
      this.light.y = this.pointer.y;
    }

    this.buildCollage(isInitial);
  }

  buildCollage(animateEntrance) {
    const { x: sx, y: sy, w: sw, h: sh } = this.stageRect;
    const dpr = this.dpr;
    const isMobile = sw < 620;
    const padX = isMobile ? 18 : clamp(sw * 0.055, 28, 86);
    const usableW = sw - padX * 2;
    const usableH = sh;

    // Calculate hero Anton font size so the name ALWAYS commands the stage cleanly without overflow
    let fontSize;
    if (isMobile) {
      // 3 stacked rows: MCLEIN / · JEI · / ONZA.
      const byW = usableW / 4.25;
      const byH = usableH / 3.45;
      fontSize = Math.round(clamp(Math.min(byW, byH), 66, 132));
    } else {
      // 2 editorial rows: MCLEIN · JEI / ONZA.
      const byW = usableW / 6.35;
      const byH = usableH / 2.48;
      fontSize = Math.round(clamp(Math.min(byW, byH), 98, 224));
    }

    // Bake letter sprites first so we have exact physical sticker widths for optical kerning
    const letterSprites = LETTER_SPECS.map((spec) =>
      makeLetterSprite(spec.char, fontSize, spec.variant, dpr)
    );

    // Orange vinyl dots: smaller separator dot(s) + bold period dot after ONZA
    const sepDotRadius = Math.max(8, Math.round(fontSize * 0.088));
    const periodRadius = Math.max(12, Math.round(fontSize * 0.132));
    const sepDotSprite = makeOrangeDotSprite(sepDotRadius, dpr);
    const periodSprite = makeOrangeDotSprite(periodRadius, dpr);

    // Measure word widths using actual glyph metrics + subtle tight vinyl overlap/kerning
    const letterGap = Math.max(4, fontSize * 0.052);
    const measureWord = (indices) => {
      let total = 0;
      indices.forEach((idx, i) => {
        total += letterSprites[idx].glyphW;
        if (i < indices.length - 1) total += letterGap;
      });
      return total;
    };

    const w1Idx = [0, 1, 2, 3, 4, 5]; // MCLEIN
    const w2Idx = [6, 7, 8];          // JEI
    const w3Idx = [9, 10, 11, 12];    // ONZA

    const w1Width = measureWord(w1Idx);
    const w2Width = measureWord(w2Idx);
    const w3Width = measureWord(w3Idx);

    const items = [];
    const letterPositions = new Map(); // char key -> { x, y, w, h }

    const cx = sx + sw * 0.5;
    const cy = sy + sh * 0.5;
    const glyphH = letterSprites[0].glyphH;

    let zCounter = 10;
    const nextZ = () => ++zCounter;

    // Helper to create sticker state object
    const makeSticker = ({
      id, kind, layer, sprite, x, y, rot, delay, dragFriction, spinFriction, mass = 1,
    }) => {
      const startNow = animateEntrance && !this.reducedMotion;
      return {
        id,
        kind,
        layer,
        sprite,
        hx: x,
        hy: y,
        hrot: rot,
        x,
        y,
        rot,
        vx: 0,
        vy: 0,
        vrot: 0,
        lift: 0,
        squash: 0,
        squashVel: 0,
        mode: startNow ? 'entering' : 'resting',
        delay: startNow ? delay : 0,
        enterDuration: kind === 'scrap' ? 0.34 : kind === 'tape' ? 0.32 : 0.44,
        enterOffsetX: (Math.sin(delay * 37) * 26) + 14,
        enterOffsetY: -(36 + (layer * 14)),
        enterSpin: (rot >= 0 ? 1 : -1) * 0.16,
        enterAlpha: startNow ? 0 : 1,
        returnStart: 0,
        returnDuration: 0.68,
        rx0: x,
        ry0: y,
        rrot0: rot,
        dragFriction,
        spinFriction,
        mass,
        zOrder: layer * 100 + nextZ(),
        baseZ: layer * 100 + zCounter,
      };
    };

    // --- 1. Compute exact letter & orange dot positions ---
    const letterQueue = [];

    if (!isMobile) {
      // DESKTOP / TABLET: 2-line editorial poster layout
      // Row 1: MCLEIN • JEI
      // Row 2: ONZA. (aligned cleanly with M on left, leaving right pocket for project sticker + scrap)
      const dotSpace = fontSize * 0.34;
      const row1W = w1Width + dotSpace + w2Width;
      const rowGap = glyphH * 1.15;
      const row1Y = cy - rowGap * 0.51;
      const row2Y = cy + rowGap * 0.51;
      const row1Left = cx - row1W * 0.5;

      // Place MCLEIN
      let cursor = row1Left;
      w1Idx.forEach((idx, i) => {
        const sp = letterSprites[idx];
        const spec = LETTER_SPECS[idx];
        const lx = cursor + sp.glyphW * 0.5;
        const ly = row1Y + spec.dy * fontSize;
        letterQueue.push({ id: `L-${idx}-${spec.char}`, kind: 'letter', sprite: sp, x: lx, y: ly, rot: spec.deg * DEG });
        letterPositions.set(idx, { x: lx, y: ly, w: sp.glyphW, h: sp.glyphH });
        cursor += sp.glyphW + (i < w1Idx.length - 1 ? letterGap : 0);
      });

      // Small orange dot separator between MCLEIN and JEI
      const sepX = cursor + dotSpace * 0.5;
      const sepY = row1Y + glyphH * 0.04;
      letterQueue.push({
        id: 'dot-sep-1',
        kind: 'dot',
        sprite: sepDotSprite,
        x: sepX,
        y: sepY,
        rot: 8 * DEG,
      });

      // Place JEI
      cursor += dotSpace;
      w2Idx.forEach((idx, i) => {
        const sp = letterSprites[idx];
        const spec = LETTER_SPECS[idx];
        const lx = cursor + sp.glyphW * 0.5;
        const ly = row1Y + spec.dy * fontSize;
        letterQueue.push({ id: `L-${idx}-${spec.char}`, kind: 'letter', sprite: sp, x: lx, y: ly, rot: spec.deg * DEG });
        letterPositions.set(idx, { x: lx, y: ly, w: sp.glyphW, h: sp.glyphH });
        cursor += sp.glyphW + (i < w2Idx.length - 1 ? letterGap : 0);
      });

      // Place ONZA. aligned crisply with M's left edge (slight visual indent for poise)
      cursor = row1Left + fontSize * 0.06;
      w3Idx.forEach((idx, i) => {
        const sp = letterSprites[idx];
        const spec = LETTER_SPECS[idx];
        const lx = cursor + sp.glyphW * 0.5;
        const ly = row2Y + spec.dy * fontSize;
        letterQueue.push({ id: `L-${idx}-${spec.char}`, kind: 'letter', sprite: sp, x: lx, y: ly, rot: spec.deg * DEG });
        letterPositions.set(idx, { x: lx, y: ly, w: sp.glyphW, h: sp.glyphH });
        cursor += sp.glyphW + (i < w3Idx.length - 1 ? letterGap : 0);
      });

      // Bold glossy orange period sticker right after ONZA.
      const periodX = cursor + periodRadius * 1.45;
      const periodY = row2Y + glyphH * 0.34;
      letterQueue.push({
        id: 'dot-period',
        kind: 'dot',
        sprite: periodSprite,
        x: periodX,
        y: periodY,
        rot: -6 * DEG,
      });

      // --- 2. Torn paper scraps (layer 0, behind letters) ---
      const mPos = letterPositions.get(0);
      const e1Pos = letterPositions.get(3);
      const jPos = letterPositions.get(6);
      const i2Pos = letterPositions.get(8);
      const oPos = letterPositions.get(9);
      const aPos = letterPositions.get(12);

      const scrapSpecs = [
        {
          id: 'scrap-grid',
          w: Math.round(fontSize * 1.45),
          h: Math.round(fontSize * 0.92),
          style: 'grid',
          seed: 101,
          x: mPos.x + fontSize * 0.25,
          y: mPos.y - fontSize * 0.24,
          rot: -5.5 * DEG,
          delay: 0.04,
        },
        {
          id: 'scrap-ruled',
          w: Math.round(fontSize * 1.38),
          h: Math.round(fontSize * 0.86),
          style: 'ruled',
          seed: 207,
          x: (jPos.x + i2Pos.x) * 0.5 + fontSize * 0.12,
          y: jPos.y + fontSize * 0.16,
          rot: 4.2 * DEG,
          delay: 0.09,
        },
        {
          id: 'scrap-navy',
          w: Math.round(fontSize * 1.48),
          h: Math.round(fontSize * 0.84),
          style: 'navy',
          seed: 319,
          x: aPos.x + fontSize * 0.02,
          y: aPos.y + fontSize * 0.14,
          rot: 3.1 * DEG,
          delay: 0.14,
        },
        {
          id: 'scrap-wash',
          w: Math.round(fontSize * 0.96),
          h: Math.round(fontSize * 0.56),
          style: 'wash',
          seed: 441,
          x: oPos.x - fontSize * 0.34,
          y: oPos.y + fontSize * 0.28,
          rot: -7.2 * DEG,
          delay: 0.18,
        },
      ];

      scrapSpecs.forEach((sc) => {
        const sp = makePaperScrapSprite(sc.w, sc.h, sc.style, sc.seed, dpr);
        items.push(
          makeSticker({
            id: sc.id,
            kind: 'scrap',
            layer: 0,
            sprite: sp,
            x: clamp(sc.x, sx + sp.w * 0.45, sx + sw - sp.w * 0.45),
            y: clamp(sc.y, sy + sp.h * 0.45, sy + sh - sp.h * 0.45),
            rot: sc.rot,
            delay: sc.delay,
            dragFriction: 0.91,
            spinFriction: 0.90,
            mass: 0.8,
          })
        );
      });

      // --- 3. Project screenshot stickers with peeling corners (layer 1, balanced triad around name) ---
      const photoW = Math.round(clamp(fontSize * 1.02, 136, 208));
      const photoHApprox = Math.round(photoW * 0.72);
      const rightPocketCenterX = Math.min(
        sx + sw - photoW * 0.82,
        periodX + periodRadius * 2.2 + photoW * 0.78
      );

      const photoPlacements = [
        {
          // Right pocket next to ONZA. — flagship MedCore screenshot
          meta: PROJECT_PHOTOS[1],
          w: Math.round(photoW * 1.08),
          x: rightPocketCenterX,
          y: row2Y + fontSize * 0.06,
          rot: -4.2 * DEG,
          delay: 1.54,
        },
        {
          // Upper-right beside JEI — AdvanCare screenshot, inset gently from right margin
          meta: PROJECT_PHOTOS[0],
          w: Math.round(photoW * 0.94),
          x: Math.min(sx + sw - photoW * 0.62, i2Pos.x + fontSize * 0.94),
          y: Math.max(sy + photoHApprox * 0.6, row1Y - fontSize * 0.28),
          rot: 5.8 * DEG,
          delay: 1.66,
        },
        {
          // Lower-left flanking ONZA — Mulat Media screenshot balancing the diagonal triad
          meta: PROJECT_PHOTOS[2],
          w: Math.round(photoW * 0.94),
          x: Math.max(sx + photoW * 0.58, oPos.x - fontSize * 0.92),
          y: Math.min(sy + sh - photoHApprox * 0.56, row2Y + fontSize * 0.2),
          rot: -6.8 * DEG,
          delay: 1.76,
        },
      ];

      // Only place 3rd photo if viewport has enough horizontal breathing room on left & right
      const desktopPhotos = sw >= 1120 ? photoPlacements : photoPlacements.slice(0, 2);
      const photoPosMap = new Map();

      desktopPhotos.forEach((pp) => {
        const sp = makePhotoStickerSprite(
          this.photos.get(pp.meta.id),
          pp.w,
          pp.meta.label,
          pp.meta.peel,
          dpr
        );
        const px = clamp(pp.x, sx + sp.w * 0.52, sx + sw - sp.w * 0.52);
        const py = clamp(pp.y, sy + sp.h * 0.52, sy + sh - sp.h * 0.52);
        photoPosMap.set(pp.meta.id, { x: px, y: py, w: sp.hitW, h: sp.hitH });
        items.push(
          makeSticker({
            id: pp.meta.id,
            kind: 'photo',
            layer: 1,
            sprite: sp,
            x: px,
            y: py,
            rot: pp.rot,
            delay: pp.delay,
            dragFriction: 0.92,
            spinFriction: 0.91,
            mass: 1.15,
          })
        );
      });

      // --- 4. Letters & orange dots (layer 2) — slapped down one by one ---
      letterQueue.forEach((lq, idx) => {
        items.push(
          makeSticker({
            id: lq.id,
            kind: lq.kind,
            layer: 2,
            sprite: lq.sprite,
            x: lq.x,
            y: lq.y,
            rot: lq.rot,
            delay: 0.12 + idx * 0.095,
            dragFriction: 0.925,
            spinFriction: 0.92,
            mass: 1.0,
          })
        );
      });

      // --- 5. Translucent washi tape strips over select letters & photo edge (layer 3) ---
      const lPos = letterPositions.get(2); // L
      const n2Pos = letterPositions.get(10); // N in ONZA
      const medPos = photoPosMap.get('photo-medcore');

      const tapeW = Math.round(clamp(fontSize * 0.58, 72, 118));
      const tapeH = Math.round(clamp(fontSize * 0.145, 20, 30));

      const tapeSpecs = [
        {
          id: 'tape-1',
          w: tapeW,
          h: tapeH,
          variant: 'cobalt',
          seed: 701,
          x: lPos.x + fontSize * 0.08,
          y: lPos.y - glyphH * 0.44,
          rot: -18 * DEG,
          delay: 1.84,
        },
        {
          id: 'tape-2',
          w: Math.round(tapeW * 0.92),
          h: tapeH,
          variant: 'stripe',
          seed: 733,
          x: n2Pos.x - fontSize * 0.06,
          y: n2Pos.y + glyphH * 0.42,
          rot: 13 * DEG,
          delay: 1.92,
        },
        {
          id: 'tape-4',
          w: Math.round(tapeW * 0.78),
          h: Math.round(tapeH * 0.88),
          variant: 'cobalt',
          seed: 811,
          x: i2Pos.x + fontSize * 0.04,
          y: i2Pos.y - glyphH * 0.43,
          rot: 24 * DEG,
          delay: 1.98,
        },
      ];

      if (medPos) {
        tapeSpecs.push({
          id: 'tape-3',
          w: Math.round(tapeW * 0.84),
          h: Math.round(tapeH * 0.9),
          variant: 'navy',
          seed: 777,
          x: medPos.x - medPos.w * 0.24,
          y: medPos.y - medPos.h * 0.46,
          rot: -22 * DEG,
          delay: 2.02,
        });
      }

      tapeSpecs.forEach((tp) => {
        const sp = makeWashiTapeSprite(tp.w, tp.h, tp.variant, tp.seed, dpr);
        items.push(
          makeSticker({
            id: tp.id,
            kind: 'tape',
            layer: 3,
            sprite: sp,
            x: tp.x,
            y: tp.y,
            rot: tp.rot,
            delay: tp.delay,
            dragFriction: 0.87, // fluttery light washi tape physics
            spinFriction: 0.89,
            mass: 0.45,
          })
        );
      });
    } else {
      // MOBILE & FOLDABLE (390x844, 466x678): 3 spacious, touch-friendly stacked rows
      // Row 1: M C L E I N
      // Row 2: • J E I •
      // Row 3: O N Z A .
      const rowGap = glyphH * 1.13;
      const row1Y = cy - rowGap;
      const row2Y = cy;
      const row3Y = cy + rowGap;

      // Row 1: MCLEIN (centered)
      let cursor = cx - w1Width * 0.5;
      w1Idx.forEach((idx, i) => {
        const sp = letterSprites[idx];
        const spec = LETTER_SPECS[idx];
        const lx = cursor + sp.glyphW * 0.5;
        const ly = row1Y + spec.dy * fontSize;
        letterQueue.push({ id: `L-${idx}-${spec.char}`, kind: 'letter', sprite: sp, x: lx, y: ly, rot: spec.deg * DEG });
        letterPositions.set(idx, { x: lx, y: ly, w: sp.glyphW, h: sp.glyphH });
        cursor += sp.glyphW + (i < w1Idx.length - 1 ? letterGap : 0);
      });

      // Row 2: • J E I • (centered, flanked by small orange separator dots)
      const sepGap = fontSize * 0.24;
      const row2Left = cx - w2Width * 0.5;
      letterQueue.push({
        id: 'dot-sep-1',
        kind: 'dot',
        sprite: sepDotSprite,
        x: row2Left - sepGap,
        y: row2Y + glyphH * 0.04,
        rot: 8 * DEG,
      });

      cursor = row2Left;
      w2Idx.forEach((idx, i) => {
        const sp = letterSprites[idx];
        const spec = LETTER_SPECS[idx];
        const lx = cursor + sp.glyphW * 0.5;
        const ly = row2Y + spec.dy * fontSize;
        letterQueue.push({ id: `L-${idx}-${spec.char}`, kind: 'letter', sprite: sp, x: lx, y: ly, rot: spec.deg * DEG });
        letterPositions.set(idx, { x: lx, y: ly, w: sp.glyphW, h: sp.glyphH });
        cursor += sp.glyphW + (i < w2Idx.length - 1 ? letterGap : 0);
      });

      letterQueue.push({
        id: 'dot-sep-2',
        kind: 'dot',
        sprite: sepDotSprite,
        x: cursor + sepGap,
        y: row2Y + glyphH * 0.04,
        rot: -7 * DEG,
      });

      // Row 3: O N Z A . (centered including orange period)
      const row3Total = w3Width + periodRadius * 2.2;
      cursor = cx - row3Total * 0.5;
      w3Idx.forEach((idx, i) => {
        const sp = letterSprites[idx];
        const spec = LETTER_SPECS[idx];
        const lx = cursor + sp.glyphW * 0.5;
        const ly = row3Y + spec.dy * fontSize;
        letterQueue.push({ id: `L-${idx}-${spec.char}`, kind: 'letter', sprite: sp, x: lx, y: ly, rot: spec.deg * DEG });
        letterPositions.set(idx, { x: lx, y: ly, w: sp.glyphW, h: sp.glyphH });
        cursor += sp.glyphW + (i < w3Idx.length - 1 ? letterGap : 0);
      });

      letterQueue.push({
        id: 'dot-period',
        kind: 'dot',
        sprite: periodSprite,
        x: cursor + periodRadius * 1.4,
        y: row3Y + glyphH * 0.34,
        rot: -5 * DEG,
      });

      // 2 curated torn paper scraps behind the letters
      const mPos = letterPositions.get(0);
      const aPos = letterPositions.get(12);
      const mobileScraps = [
        {
          id: 'scrap-grid',
          w: Math.round(fontSize * 1.6),
          h: Math.round(fontSize * 0.96),
          style: 'grid',
          seed: 101,
          x: mPos.x + fontSize * 0.22,
          y: row1Y - fontSize * 0.28,
          rot: -5.5 * DEG,
          delay: 0.04,
        },
        {
          id: 'scrap-navy',
          w: Math.round(fontSize * 1.5),
          h: Math.round(fontSize * 0.88),
          style: 'navy',
          seed: 319,
          x: aPos.x - fontSize * 0.12,
          y: row3Y + fontSize * 0.18,
          rot: 3.5 * DEG,
          delay: 0.1,
        },
      ];
      mobileScraps.forEach((sc) => {
        const sp = makePaperScrapSprite(sc.w, sc.h, sc.style, sc.seed, dpr);
        items.push(
          makeSticker({
            id: sc.id,
            kind: 'scrap',
            layer: 0,
            sprite: sp,
            x: clamp(sc.x, sx + sp.w * 0.42, sx + sw - sp.w * 0.42),
            y: clamp(sc.y, sy + sp.h * 0.42, sy + sh - sp.h * 0.42),
            rot: sc.rot,
            delay: sc.delay,
            dragFriction: 0.91,
            spinFriction: 0.90,
          })
        );
      });

      // 2 compact peeling project screenshot stickers tucked cleanly into left/right pockets of row 2 (JEI)
      const photoW = Math.round(clamp(sw * 0.25, 86, 118));
      const mobilePhotos = [
        {
          meta: PROJECT_PHOTOS[0],
          x: sx + photoW * 0.56,
          y: row2Y - fontSize * 0.05,
          rot: -7.5 * DEG,
          delay: 1.58,
        },
        {
          meta: PROJECT_PHOTOS[1],
          x: sx + sw - photoW * 0.56,
          y: row2Y + fontSize * 0.08,
          rot: 6.4 * DEG,
          delay: 1.68,
        },
      ];
      mobilePhotos.forEach((pp) => {
        const sp = makePhotoStickerSprite(
          this.photos.get(pp.meta.id),
          photoW,
          pp.meta.label,
          pp.meta.peel,
          dpr
        );
        items.push(
          makeSticker({
            id: pp.meta.id,
            kind: 'photo',
            layer: 1,
            sprite: sp,
            x: pp.x,
            y: pp.y,
            rot: pp.rot,
            delay: pp.delay,
            dragFriction: 0.92,
            spinFriction: 0.91,
          })
        );
      });

      // Letters & orange dots (layer 2)
      letterQueue.forEach((lq, idx) => {
        items.push(
          makeSticker({
            id: lq.id,
            kind: lq.kind,
            layer: 2,
            sprite: lq.sprite,
            x: lq.x,
            y: lq.y,
            rot: lq.rot,
            delay: 0.12 + idx * 0.085,
            dragFriction: 0.925,
            spinFriction: 0.92,
          })
        );
      });

      // 2 translucent washi tape strips over letter corners (layer 3)
      const lPos = letterPositions.get(2);
      const oPos = letterPositions.get(9);
      const tapeW = Math.round(clamp(fontSize * 0.65, 52, 78));
      const tapeH = Math.round(clamp(fontSize * 0.16, 15, 22));
      [
        {
          id: 'tape-1',
          variant: 'cobalt',
          seed: 701,
          x: lPos.x + fontSize * 0.05,
          y: lPos.y - glyphH * 0.44,
          rot: -16 * DEG,
          delay: 1.82,
        },
        {
          id: 'tape-2',
          variant: 'stripe',
          seed: 733,
          x: oPos.x - fontSize * 0.05,
          y: oPos.y + glyphH * 0.42,
          rot: 14 * DEG,
          delay: 1.92,
        },
      ].forEach((tp) => {
        const sp = makeWashiTapeSprite(tapeW, tapeH, tp.variant, tp.seed, dpr);
        items.push(
          makeSticker({
            id: tp.id,
            kind: 'tape',
            layer: 3,
            sprite: sp,
            x: tp.x,
            y: tp.y,
            rot: tp.rot,
            delay: tp.delay,
            dragFriction: 0.87,
            spinFriction: 0.89,
            mass: 0.45,
          })
        );
      });
    }

    this.stickers = items;
    this.topZ = 500;
    this.hasMovedAny = false;
    this.updateTidyButton();
    this.needsRender = true;
  }

  snapAllHome() {
    for (const s of this.stickers) {
      s.x = s.hx;
      s.y = s.hy;
      s.rot = s.hrot;
      s.vx = 0;
      s.vy = 0;
      s.vrot = 0;
      s.lift = 0;
      s.squash = 0;
      s.squashVel = 0;
      s.enterAlpha = 1;
      s.mode = 'resting';
      s.zOrder = s.baseZ;
    }
    this.hasMovedAny = false;
    this.updateTidyButton();
  }

  tidyAll() {
    if (!this.stickers.length) return;
    const now = performance.now();
    let anyReturning = false;

    if (this.reducedMotion) {
      this.snapAllHome();
      this.render(now);
      this.announce('Stickers tidied back into place.');
      return;
    }

    for (const s of this.stickers) {
      const dist = Math.hypot(s.x - s.hx, s.y - s.hy);
      const dRot = Math.abs(s.rot - s.hrot);
      if (dist > 1.5 || dRot > 0.015 || s.mode === 'flying') {
        s.mode = 'returning';
        s.rx0 = s.x;
        s.ry0 = s.y;
        s.rrot0 = s.rot;
        s.vx = 0;
        s.vy = 0;
        s.vrot = 0;
        // Slight stagger proportional to travel distance for a graceful sweep
        const stagger = clamp(dist * 0.00022, 0, 0.16);
        s.returnStart = now + stagger * 1000;
        s.returnDuration = clamp(0.54 + dist * 0.00038, 0.54, 0.82);
        s.zOrder = s.baseZ;
        anyReturning = true;
      }
    }

    if (anyReturning) {
      this.hasMovedAny = false;
      this.updateTidyButton();
      this.announce('Stickers tidied back into place.');
      this.wake();
    }
  }

  announce(msg) {
    if (!this.liveEl) return;
    this.liveEl.textContent = '';
    requestAnimationFrame(() => {
      this.liveEl.textContent = msg;
    });
  }

  updateTidyButton() {
    if (!this.tidyBtn) return;
    this.tidyBtn.hidden = !this.hasMovedAny;
  }

  // Hit-test topmost sticker at canvas CSS coordinates (px, py)
  hitTest(px, py) {
    const sorted = [...this.stickers].sort((a, b) => b.zOrder - a.zOrder);
    for (const s of sorted) {
      if (s.enterAlpha < 0.5) continue;
      // Transform point into sticker's local space
      const dx = px - s.x;
      const dy = py - s.y;
      const cos = Math.cos(-s.rot);
      const sin = Math.sin(-s.rot);
      const lx = dx * cos - dy * sin;
      const ly = dx * sin + dy * cos;

      const halfW = s.sprite.hitW * 0.55;
      const halfH = s.sprite.hitH * 0.55;
      if (Math.abs(lx) <= halfW && Math.abs(ly) <= halfH) {
        return s;
      }
    }
    return null;
  }

  getLocalPointer(e) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  onPointerDown(e) {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
    const pt = this.getLocalPointer(e);
    this.pointer.x = pt.x;
    this.pointer.y = pt.y;
    this.pointer.active = true;

    // Double-tap tidy detection for touch pointers
    if (e.pointerType !== 'mouse') {
      const now = performance.now();
      const dt = now - this.lastTap.time;
      const dist = Math.hypot(pt.x - this.lastTap.x, pt.y - this.lastTap.y);
      if (dt > 40 && dt < 330 && dist < 40 && this.hasMovedAny) {
        this.lastTap.time = 0;
        this.tidyAll();
        return;
      }
      this.lastTap = { time: now, x: pt.x, y: pt.y };
    }

    const hit = this.hitTest(pt.x, pt.y);
    if (!hit) return;

    e.preventDefault();
    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch (_) {
      // Synthetic pointer events may not support capture
    }

    // Bring grabbed sticker to top
    hit.zOrder = ++this.topZ;
    hit.mode = 'dragging';
    hit.vx = 0;
    hit.vy = 0;
    hit.vrot = 0;
    hit.enterAlpha = 1;

    // Store local grab offset so grabbing an edge creates realistic rotational leverage
    const dx = pt.x - hit.x;
    const dy = pt.y - hit.y;
    const cos = Math.cos(-hit.rot);
    const sin = Math.sin(-hit.rot);

    this.drag = {
      pointerId: e.pointerId,
      sticker: hit,
      offsetX: dx,
      offsetY: dy,
      localGrabX: dx * cos - dy * sin,
      localGrabY: dx * sin + dy * cos,
      startX: pt.x,
      startY: pt.y,
      samples: [{ x: pt.x, y: pt.y, t: performance.now() }],
    };

    this.hovered = hit;
    this.canvas.classList.add('is-grabbing');
    this.canvas.classList.remove('is-hover');
    this.wake();
  }

  onPointerMove(e) {
    const pt = this.getLocalPointer(e);
    this.pointer.x = pt.x;
    this.pointer.y = pt.y;
    this.pointer.active = true;

    if (this.drag && (e.pointerId === undefined || e.pointerId === this.drag.pointerId)) {
      const now = performance.now();
      const s = this.drag.sticker;
      const targetX = pt.x - this.drag.offsetX;
      const targetY = pt.y - this.drag.offsetY;

      // Subtle dynamic tilt from drag velocity + grab leverage
      const moveX = targetX - s.x;
      const moveY = targetY - s.y;
      const leverage = clamp(this.drag.localGrabY / Math.max(40, s.sprite.hitH), -0.6, 0.6);
      const tiltTarget = clamp(moveX * 0.0055 * (1 - leverage * 0.6), -0.22, 0.22);

      s.x = targetX;
      s.y = targetY;
      s.rot = lerp(s.rot, s.hrot + tiltTarget, 0.22);

      if (Math.hypot(pt.x - this.drag.startX, pt.y - this.drag.startY) > 4) {
        if (!this.hasMovedAny) {
          this.hasMovedAny = true;
          this.updateTidyButton();
        }
      }

      this.drag.samples.push({ x: pt.x, y: pt.y, t: now });
      if (this.drag.samples.length > 7) this.drag.samples.shift();

      this.idleTime = 0;
      this.wake();
      return;
    }

    // Hover peel-lift detection for fine pointers
    if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
      const overCanvas =
        pt.x >= 0 && pt.x <= this.viewW && pt.y >= 0 && pt.y <= this.viewH;
      const hit = overCanvas ? this.hitTest(pt.x, pt.y) : null;
      this.hovered = hit;
      this.canvas.classList.toggle('is-hover', Boolean(hit));
      this.idleTime = 0;
      if (!this.reducedMotion) this.wake();
    }
  }

  onPointerUp(e) {
    if (!this.drag) return;
    if (e.pointerId !== undefined && e.pointerId !== this.drag.pointerId) return;

    const { sticker: s, samples, localGrabX, localGrabY } = this.drag;
    try {
      this.canvas.releasePointerCapture(this.drag.pointerId);
    } catch (_) {
      // Ignore if not captured
    }

    this.drag = null;
    this.canvas.classList.remove('is-grabbing');

    // Compute smoothed toss velocity from last ~90ms of pointer movement
    const now = performance.now();
    let oldest = samples[0];
    for (let i = samples.length - 1; i >= 0; i--) {
      if (now - samples[i].t <= 95) oldest = samples[i];
    }
    const newest = samples[samples.length - 1];
    const dt = Math.max(0.014, (newest.t - oldest.t) / 1000);

    let vx = (newest.x - oldest.x) / dt;
    let vy = (newest.y - oldest.y) / dt;

    // Cap extreme velocities so stickers stay playful and controllable
    const speed = Math.hypot(vx, vy);
    const maxSpeed = 2300;
    if (speed > maxSpeed) {
      const k = maxSpeed / speed;
      vx *= k;
      vy *= k;
    }

    // Realistic spin torque from cross-product of grab lever arm and throw vector
    const torque = (localGrabX * vy - localGrabY * vx) * 0.000085;
    const lateralSpin = vx * 0.0022;
    s.vx = vx;
    s.vy = vy;
    s.vrot = clamp(torque + lateralSpin, -14, 14);

    if (speed > 45 || Math.abs(s.vrot) > 0.4) {
      s.mode = 'flying';
      this.hasMovedAny = true;
      this.updateTidyButton();
    } else {
      // Gentle drop in place with a soft vinyl landing squash
      s.mode = 'resting';
      s.squash = 0.048;
    }

    this.idleTime = 0;
    this.wake();
  }

  wake() {
    this.needsRender = true;
    this.idleTime = 0;
    if (!this.rafId && this.visible && this.inView) {
      this.lastTs = performance.now();
      this.rafId = requestAnimationFrame((ts) => this.tick(ts));
    }
  }

  pause() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  tick(ts) {
    this.rafId = 0;
    if (!this.visible || !this.inView) return;

    const dt = clamp((ts - this.lastTs) / 1000, 0.001, 0.033);
    this.lastTs = ts;

    const elapsed = (ts - this.startTime) / 1000;
    let activeMotion = false;

    // Smoothly track pointer light for silky glossy sheen shifts
    const lxDiff = this.pointer.x - this.light.x;
    const lyDiff = this.pointer.y - this.light.y;
    if (Math.abs(lxDiff) > 0.3 || Math.abs(lyDiff) > 0.3) {
      const k = 1 - Math.exp(-10 * dt);
      this.light.x += lxDiff * k;
      this.light.y += lyDiff * k;
      activeMotion = true;
    }

    const navSafeTop = 64;
    const wallPad = 26;

    for (const s of this.stickers) {
      // 1. Slap-down entrance animation
      if (s.mode === 'entering') {
        activeMotion = true;
        const localT = elapsed - s.delay;
        if (localT <= 0) {
          s.enterAlpha = 0;
          continue;
        }
        const p = clamp(localT / s.enterDuration, 0, 1);
        s.enterAlpha = clamp(p / 0.16, 0, 1);

        if (p < 0.44) {
          // Dropping toward the paper from elevated slap position
          const fall = easeOutCubic(p / 0.44);
          s.x = lerp(s.hx + s.enterOffsetX, s.hx, fall);
          s.y = lerp(s.hy + s.enterOffsetY, s.hy, fall);
          s.rot = lerp(s.hrot + s.enterSpin, s.hrot, fall);
          s.lift = lerp(1.25, 0.0, fall);
          s.squash = 0;
        } else {
          // Slap impact + elastic squash & tiny bounce settle
          const bounceP = (p - 0.44) / 0.56;
          s.x = s.hx;
          s.y = s.hy;
          s.rot = s.hrot;
          s.lift = 0;
          // Damped sine wave squash: wide squash at impact, slight vertical rebound, clean settle
          s.squash = Math.sin(bounceP * Math.PI * 2.2) * Math.exp(-bounceP * 4.2) * 0.11;
        }

        if (p >= 1) {
          s.x = s.hx;
          s.y = s.hy;
          s.rot = s.hrot;
          s.lift = 0;
          s.squash = 0;
          s.enterAlpha = 1;
          s.mode = 'resting';
        }
        continue;
      }

      // 2. Smooth tidy-back animation (double-click / double-tap / R)
      if (s.mode === 'returning') {
        activeMotion = true;
        const p = clamp((ts - s.returnStart) / (s.returnDuration * 1000), 0, 1);
        if (p <= 0) continue;

        const ease = easeOutBack(p);
        s.x = lerp(s.rx0, s.hx, ease);
        s.y = lerp(s.ry0, s.hy, ease);
        // Shortest angular path back to home rotation
        let dRot = s.hrot - s.rrot0;
        while (dRot > Math.PI) dRot -= Math.PI * 2;
        while (dRot < -Math.PI) dRot += Math.PI * 2;
        s.rot = s.rrot0 + dRot * ease;

        // Gentle arc peel lift while gliding home, soft landing squash at end
        s.lift = Math.sin(clamp(p, 0, 1) * Math.PI) * 0.62;
        if (p > 0.85) {
          const landP = (p - 0.85) / 0.15;
          s.squash = Math.sin(landP * Math.PI) * 0.055;
        } else {
          s.squash = 0;
        }

        if (p >= 1) {
          s.x = s.hx;
          s.y = s.hy;
          s.rot = s.hrot;
          s.lift = 0;
          s.squash = 0;
          s.mode = 'resting';
        }
        continue;
      }

      // 3. Currently grabbed by pointer
      if (s.mode === 'dragging') {
        activeMotion = true;
        s.lift = lerp(s.lift, 1.0, 1 - Math.exp(-18 * dt));
        s.squash = lerp(s.squash, -0.02, 1 - Math.exp(-14 * dt));
        continue;
      }

      // 4. Tossed with momentum, spin, wall bounce & soft landing
      if (s.mode === 'flying') {
        activeMotion = true;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.rot += s.vrot * dt;

        // Frame-rate independent air & paper drag
        const drag = Math.pow(s.dragFriction, dt * 60);
        const sDrag = Math.pow(s.spinFriction, dt * 60);
        s.vx *= drag;
        s.vy *= drag;
        s.vrot *= sDrag;

        // Keep stickers softly inside the hero desk bounds
        const halfR = Math.min(s.sprite.hitW, s.sprite.hitH) * 0.34;
        const minX = wallPad + halfR;
        const maxX = this.viewW - wallPad - halfR;
        const minY = navSafeTop + halfR;
        const maxY = this.viewH - wallPad - halfR;

        if (s.x < minX) {
          s.x = minX;
          s.vx = Math.abs(s.vx) * 0.52;
          s.vrot += s.vy * 0.004;
        } else if (s.x > maxX) {
          s.x = maxX;
          s.vx = -Math.abs(s.vx) * 0.52;
          s.vrot -= s.vy * 0.004;
        }

        if (s.y < minY) {
          s.y = minY;
          s.vy = Math.abs(s.vy) * 0.52;
          s.vrot -= s.vx * 0.004;
        } else if (s.y > maxY) {
          s.y = maxY;
          s.vy = -Math.abs(s.vy) * 0.52;
          s.vrot += s.vx * 0.004;
        }

        const spd = Math.hypot(s.vx, s.vy);
        const targetLift = clamp(spd / 750, 0.04, 0.92);
        s.lift = lerp(s.lift, targetLift, 1 - Math.exp(-9 * dt));

        // Soft landing when momentum settles
        if (spd < 28 && Math.abs(s.vrot) < 0.14) {
          s.vx = 0;
          s.vy = 0;
          s.vrot = 0;
          s.mode = 'resting';
          s.squash = 0.052; // tiny satisfying vinyl slap settle
          s.squashVel = 0;
        }
        continue;
      }

      // 5. Resting: smooth hover peel-lift & landing squash decay
      const isHovered = this.hovered === s && !this.drag;
      const targetLift = isHovered ? 0.36 : 0;
      if (Math.abs(s.lift - targetLift) > 0.003) {
        s.lift = lerp(s.lift, targetLift, 1 - Math.exp(-15 * dt));
        activeMotion = true;
      } else {
        s.lift = targetLift;
      }

      if (Math.abs(s.squash) > 0.001 || Math.abs(s.squashVel) > 0.001) {
        // Critically-underdamped spring for crisp vinyl squash bounce
        const force = -190 * s.squash - 18 * s.squashVel;
        s.squashVel += force * dt;
        s.squash += s.squashVel * dt;
        activeMotion = true;
      } else {
        s.squash = 0;
        s.squashVel = 0;
      }
    }

    this.render(ts);

    if (activeMotion) {
      this.idleTime = 0;
      this.rafId = requestAnimationFrame((nextTs) => this.tick(nextTs));
    } else {
      this.idleTime += dt;
      if (this.idleTime < 0.35) {
        this.rafId = requestAnimationFrame((nextTs) => this.tick(nextTs));
      }
      // Otherwise sleep cleanly at 0% CPU until next pointer/keyboard/resize event!
    }
  }

  render() {
    const ctx = this.ctx;
    const dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, this.viewW, this.viewH);

    // Subtle registration crop marks in far hero corners (whisper-quiet drafting craft)
    this.drawRegistrationMarks(ctx);

    // Sort stickers by live zOrder so dragged/tossed stickers overlap cleanly
    const ordered = [...this.stickers].sort((a, b) => a.zOrder - b.zOrder);

    for (const s of ordered) {
      if (s.enterAlpha <= 0.005) continue;
      this.drawSticker(ctx, s);
    }
  }

  drawRegistrationMarks(ctx) {
    const { x, y, w, h } = this.stageRect;
    const arm = 8;
    ctx.save();
    ctx.strokeStyle = 'rgba(14, 26, 79, 0.13)';
    ctx.lineWidth = 1;
    const corners = [
      [x + 12, y + 8, 1, 1],
      [x + w - 12, y + 8, -1, 1],
      [x + 12, y + h - 8, 1, -1],
      [x + w - 12, y + h - 8, -1, -1],
    ];
    for (const [cx, cy, dx, dy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + dy * arm);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + dx * arm, cy);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawSticker(ctx, s) {
    const sp = s.sprite;
    const lift = s.lift;
    const scaleBase = 1 + lift * 0.068;
    const sx = scaleBase * (1 + s.squash);
    const sy = scaleBase * (1 - s.squash * 0.85);

    ctx.save();
    ctx.globalAlpha = s.enterAlpha;

    // --- 1. Dual-layer realistic cast shadow (ambient + tight contact shadow) ---
    const shPad = sp.shadows.pad;
    const shW = sp.w + shPad * 2;
    const shH = sp.h + shPad * 2;

    // Ambient soft shadow shifts down-right and expands as sticker lifts off the paper
    const ambDx = (s.kind === 'tape' ? 1 : 2.5) + lift * 15;
    const ambDy = (s.kind === 'tape' ? 1.5 : 4.5) + lift * 22;
    const ambAlpha = s.kind === 'tape'
      ? 0.25 + lift * 0.25
      : clamp(0.68 - lift * 0.18, 0.38, 0.72);

    ctx.save();
    ctx.translate(s.x + ambDx, s.y + ambDy);
    ctx.rotate(s.rot);
    ctx.scale(sx * (1 + lift * 0.03), sy * (1 + lift * 0.03));
    ctx.globalAlpha = s.enterAlpha * ambAlpha;
    ctx.drawImage(sp.shadows.ambient, -shW * 0.5, -shH * 0.5, shW, shH);
    ctx.restore();

    // Tight crisp contact shadow right under sticker edge (fades out cleanly as sticker peels up!)
    if (lift < 0.85 && s.kind !== 'tape') {
      const contactAlpha = (1 - lift / 0.85) * 0.58;
      ctx.save();
      ctx.translate(s.x + 0.8, s.y + 1.6);
      ctx.rotate(s.rot);
      ctx.scale(sx, sy);
      ctx.globalAlpha = s.enterAlpha * contactAlpha;
      ctx.drawImage(sp.shadows.contact, -shW * 0.5, -shH * 0.5, shW, shH);
      ctx.restore();
    }

    // --- 2. Base die-cut sticker sprite ---
    ctx.translate(s.x, s.y);
    ctx.rotate(s.rot);
    ctx.scale(sx, sy);
    ctx.drawImage(sp.canvas, -sp.w * 0.5, -sp.h * 0.5, sp.w, sp.h);

    // --- 3. Pointer-reactive glossy PVC vinyl sheen (pixel-clipped to exact die-cut contour) ---
    if (sp.glossStrength > 0) {
      this.drawVinylSheen(ctx, s);
    }

    ctx.restore();
  }

  drawVinylSheen(ctx, s) {
    const sp = s.sprite;
    const mw = sp.mask.width;
    const mh = sp.mask.height;

    if (this.sheenCanvas.width < mw || this.sheenCanvas.height < mh) {
      this.sheenCanvas.width = Math.max(this.sheenCanvas.width, mw);
      this.sheenCanvas.height = Math.max(this.sheenCanvas.height, mh);
    }

    const sctx = this.sheenCtx;
    sctx.setTransform(1, 0, 0, 1, 0, 0);
    sctx.clearRect(0, 0, mw, mh);

    // Copy exact vinyl contour silhouette
    sctx.globalCompositeOperation = 'source-over';
    sctx.drawImage(sp.mask, 0, 0);

    // Compute pointer light vector relative to sticker in local coordinates
    const dx = this.light.x - s.x;
    const dy = this.light.y - s.y;
    const cos = Math.cos(-s.rot);
    const sin = Math.sin(-s.rot);
    const localLx = dx * cos - dy * sin;
    const localLy = dx * sin + dy * cos;

    // Normalize light position across hero span so specular sheen glides organically across every letter
    const nx = clamp(localLx / (this.viewW * 0.42), -1.25, 1.25);
    const ny = clamp(localLy / (this.viewH * 0.42), -1.25, 1.25);

    const cx = mw * 0.5 + nx * mw * 0.54;
    const cy = mh * 0.5 + ny * mh * 0.44;
    const angle = -0.56 + nx * 0.28 - s.lift * 0.18;
    const span = Math.hypot(mw, mh) * 0.54;

    const gx0 = cx - Math.cos(angle) * span;
    const gy0 = cy - Math.sin(angle) * span;
    const gx1 = cx + Math.cos(angle) * span;
    const gy1 = cy + Math.sin(angle) * span;

    const boost = 1 + s.lift * 0.48;
    const strength = sp.glossStrength * boost;

    const grad = sctx.createLinearGradient(gx0, gy0, gx1, gy1);
    grad.addColorStop(0.00, 'rgba(255, 255, 255, 0)');
    grad.addColorStop(0.35, `rgba(255, 255, 255, ${(0.04 * strength).toFixed(3)})`);
    grad.addColorStop(0.46, `rgba(255, 255, 255, ${(0.38 * strength).toFixed(3)})`);
    grad.addColorStop(0.50, `rgba(255, 255, 255, ${(0.11 * strength).toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(255, 255, 255, ${(0.20 * strength).toFixed(3)})`);
    grad.addColorStop(0.65, 'rgba(255, 255, 255, 0)');
    grad.addColorStop(1.00, 'rgba(255, 255, 255, 0)');

    sctx.globalCompositeOperation = 'source-in';
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, mw, mh);

    // Blit clipped glossy sheen onto sticker
    ctx.drawImage(this.sheenCanvas, 0, 0, mw, mh, -sp.w * 0.5, -sp.h * 0.5, sp.w, sp.h);
  }
}

new StickerCollage();
