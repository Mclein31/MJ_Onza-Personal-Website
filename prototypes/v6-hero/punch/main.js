import gsap from '/vendor/gsap/index.js';
import ScrollTrigger from '/vendor/gsap/ScrollTrigger.js';
import { COLS, ROWS, buildPunchPlan, PROJECT_CARDS } from './punch-bitmap.js';

gsap.registerPlugin(ScrollTrigger);

const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const els = {
  stagePin: document.querySelector('[data-stage-pin]'),
  stageScene: document.querySelector('[data-stage-scene]'),
  cardWrap: document.querySelector('[data-card-wrap]'),
  cardTilt: document.querySelector('[data-card-tilt]'),
  card: document.querySelector('[data-card]'),
  faceCanvas: document.querySelector('[data-face-canvas]'),
  shadowCanvas: document.querySelector('[data-shadow-canvas]'),
  chadsCanvas: document.querySelector('[data-chads-canvas]'),
  cardSheen: document.querySelector('[data-card-sheen]'),
  punchHead: document.querySelector('[data-punch-head]'),
  nameDot: document.querySelector('[data-name-dot]'),
  telemetry: document.querySelector('[data-telemetry]'),
  replayBtn: document.querySelector('[data-replay]'),
  heroBar: document.querySelector('[data-hero-bar]'),
  scrollCue: document.querySelector('[data-scroll-cue]'),
  deckLayer: document.querySelector('.deck-layer'),
  deckHead: document.querySelector('[data-deck-head]'),
  deckGrid: document.querySelector('[data-deck-grid]'),
  toWorkBtn: document.querySelector('[data-to-work]'),
  backTopBtn: document.querySelector('[data-back-top]'),
  openContactBtn: document.querySelector('[data-open-contact]'),
  contactDialog: document.querySelector('[data-contact-dialog]'),
  closeContactBtn: document.querySelector('[data-close-contact]'),
  copyEmailBtn: document.querySelector('[data-copy-email]'),
};

const punchPlan = buildPunchPlan();

// Render the 5 project cards into the deck grid
function renderDeckCards() {
  const fragment = document.createDocumentFragment();
  for (const proj of PROJECT_CARDS) {
    const card = document.createElement('article');
    card.className = 'proj-card';
    card.dataset.projectId = proj.id;

    const bitsMarkup = proj.codeBits
      .map((bit) => `<span class="proj-card__bit${bit ? ' is-punched' : ''}" aria-hidden="true"></span>`)
      .join('');

    card.innerHTML = `
      <div class="proj-card__punch-strip">
        <div class="proj-card__bits" aria-hidden="true">${bitsMarkup}</div>
        <span class="proj-card__no"><strong>${proj.index}</strong>/05</span>
      </div>
      <div class="proj-card__media">
        <img src="${proj.image}" alt="${proj.alt}" loading="lazy" decoding="async">
      </div>
      <div class="proj-card__body">
        <p class="proj-card__field">${proj.field}</p>
        <h3 class="proj-card__title">${proj.title}</h3>
        <p class="proj-card__summary">${proj.summary}</p>
        <p class="proj-card__stack">${proj.stack}</p>
      </div>
    `;
    fragment.appendChild(card);
  }
  els.deckGrid.appendChild(fragment);
}

renderDeckCards();

// Create grain pattern from /assets/texture/grain.png with procedural noise fallback
function createNoiseFallbackCanvas() {
  const off = document.createElement('canvas');
  off.width = 128;
  off.height = 128;
  const octx = off.getContext('2d');
  const imgData = octx.createImageData(128, 128);
  const d = imgData.data;
  let seed = 1337;
  for (let i = 0; i < d.length; i += 4) {
    seed = (seed * 16807) % 2147483647;
    const v = (seed & 0xff);
    d[i] = 28;
    d[i + 1] = 26;
    d[i + 2] = 22;
    d[i + 3] = Math.floor((v / 255) * 42);
  }
  octx.putImageData(imgData, 0, 0);
  return off;
}

let grainSource = createNoiseFallbackCanvas();
let grainPattern = null;

function buildGrainPattern(ctx) {
  if (!grainPattern) {
    grainPattern = ctx.createPattern(grainSource, 'repeat');
  }
  return grainPattern;
}

const grainImg = new Image();
grainImg.src = '/assets/texture/grain.png';
grainImg.onload = () => {
  grainSource = grainImg;
  grainPattern = null;
  cardRenderer.rebuildStockBuffer();
  cardRenderer.draw();
};

function drawClippedRectPath(ctx, x, y, w, h, cut) {
  ctx.beginPath();
  ctx.moveTo(x + cut, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + cut);
  ctx.closePath();
}

function roundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

// Punch card + shadow + projected light renderer
const cardRenderer = (() => {
  const faceCtx = els.faceCanvas.getContext('2d');
  const shadowCtx = els.shadowCanvas.getContext('2d');
  const stockBuffer = document.createElement('canvas');
  const stockCtx = stockBuffer.getContext('2d');

  let width = 0;
  let height = 0;
  let dpr = 1;
  let shadowPad = 70;
  let grid = null;

  let punchedHoles = [];
  let orangeDotPunched = false;

  function computeMetrics() {
    const rect = els.cardWrap.getBoundingClientRect();
    width = Math.max(280, Math.round(rect.width));
    height = Math.max(140, Math.round(rect.height));
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    shadowPad = width < 520 ? 14 : 70;

    els.faceCanvas.width = Math.round(width * dpr);
    els.faceCanvas.height = Math.round(height * dpr);

    els.shadowCanvas.width = Math.round((width + shadowPad * 2) * dpr);
    els.shadowCanvas.height = Math.round((height + shadowPad * 2) * dpr);

    stockBuffer.width = Math.round(width * dpr);
    stockBuffer.height = Math.round(height * dpr);

    const cut = width < 520 ? 18 : 28;
    const padX = width * 0.036;
    const topStripH = height * 0.165;
    const bottomStripH = height * 0.095;
    const gridW = width - padX * 2;
    const gridH = height - topStripH - bottomStripH;
    const colStep = gridW / COLS;
    const rowStep = gridH / ROWS;

    grid = {
      cut,
      padX,
      topStripH,
      bottomStripH,
      gridW,
      gridH,
      colStep,
      rowStep,
      holeW: Math.max(2.2, colStep * 0.64),
      holeH: Math.max(5.5, rowStep * 0.72),
    };
  }

  function holeRect(col, row) {
    const cx = grid.padX + (col + 0.5) * grid.colStep;
    const cy = grid.topStripH + (row + 0.5) * grid.rowStep;
    return {
      x: cx - grid.holeW * 0.5,
      y: cy - grid.holeH * 0.5,
      w: grid.holeW,
      h: grid.holeH,
      cx,
      cy,
    };
  }

  function orangeDotRect() {
    const c0 = punchPlan.orangeDot.cols[0];
    const c1 = punchPlan.orangeDot.cols[1];
    const row = punchPlan.orangeDot.row;
    const left = grid.padX + (c0 + 0.14) * grid.colStep;
    const right = grid.padX + (c1 + 0.86) * grid.colStep;
    const cy = grid.topStripH + (row + 0.5) * grid.rowStep;
    const h = grid.holeH * 1.06;
    const w = right - left;
    return {
      x: left,
      y: cy - h * 0.5,
      w,
      h,
      cx: (left + right) * 0.5,
      cy,
    };
  }

  function rebuildStockBuffer() {
    if (!grid) return;
    stockCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    stockCtx.clearRect(0, 0, width, height);

    stockCtx.save();
    drawClippedRectPath(stockCtx, 0, 0, width, height, grid.cut);
    stockCtx.clip();

    // Archival cream-grey card stock with subtle vertical bow highlight
    const baseGrad = stockCtx.createLinearGradient(0, 0, width, height);
    baseGrad.addColorStop(0, '#E9E6DE');
    baseGrad.addColorStop(0.45, '#E4E0D6');
    baseGrad.addColorStop(0.55, '#E7E4DC');
    baseGrad.addColorStop(1, '#DBD6CA');
    stockCtx.fillStyle = baseGrad;
    stockCtx.fillRect(0, 0, width, height);

    const bowGrad = stockCtx.createLinearGradient(0, 0, width, 0);
    bowGrad.addColorStop(0, 'rgba(15, 16, 18, 0.035)');
    bowGrad.addColorStop(0.32, 'rgba(255, 255, 255, 0.16)');
    bowGrad.addColorStop(0.68, 'rgba(255, 255, 255, 0.06)');
    bowGrad.addColorStop(1, 'rgba(15, 16, 18, 0.045)');
    stockCtx.fillStyle = bowGrad;
    stockCtx.fillRect(0, 0, width, height);

    // Paper grain texture
    const pat = buildGrainPattern(stockCtx);
    if (pat) {
      stockCtx.save();
      stockCtx.globalAlpha = 0.085;
      stockCtx.fillStyle = pat;
      stockCtx.fillRect(0, 0, width, height);
      stockCtx.restore();
    }

    // Interpretation header hairline
    stockCtx.strokeStyle = 'rgba(15, 16, 18, 0.14)';
    stockCtx.lineWidth = 1;
    stockCtx.beginPath();
    stockCtx.moveTo(grid.padX, grid.topStripH - 3);
    stockCtx.lineTo(width - grid.padX, grid.topStripH - 3);
    stockCtx.stroke();

    // Printed IBM row digits (12 rows: 12-zone, 11-zone, 0..9)
    const rowLabels = ['12', '11', '0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
    const digitFontSize = Math.max(6, Math.min(10.5, grid.rowStep * 0.48));
    stockCtx.font = `500 ${digitFontSize}px "Geist Mono", ui-monospace, monospace`;
    stockCtx.textAlign = 'center';
    stockCtx.textBaseline = 'middle';

    const colStride = width < 520 ? 2 : 1;
    for (let r = 0; r < ROWS; r += 1) {
      const cy = grid.topStripH + (r + 0.5) * grid.rowStep;
      const isDividerRow = r === 5;
      stockCtx.fillStyle = isDividerRow
        ? 'rgba(15, 16, 18, 0.16)'
        : 'rgba(15, 16, 18, 0.24)';
      for (let c = 0; c < COLS; c += colStride) {
        const cx = grid.padX + (c + 0.5) * grid.colStep;
        stockCtx.fillText(rowLabels[r], cx, cy);
      }
    }

    // Printed column numbers & bottom ruler ticks
    const colFontSize = Math.max(6, Math.min(9.5, grid.colStep * 0.72));
    stockCtx.font = `400 ${colFontSize}px "Geist Mono", ui-monospace, monospace`;
    const rulerY = grid.topStripH + grid.gridH + 3;
    stockCtx.strokeStyle = 'rgba(15, 16, 18, 0.2)';
    stockCtx.lineWidth = 0.8;
    for (let c = 0; c < COLS; c += 1) {
      const cx = grid.padX + (c + 0.5) * grid.colStep;
      const colNum = c + 1;
      const isMajor = colNum === 1 || colNum % 5 === 0;
      stockCtx.beginPath();
      stockCtx.moveTo(cx, rulerY);
      stockCtx.lineTo(cx, rulerY + (isMajor ? 4 : 2));
      stockCtx.stroke();

      if (colNum === 1 || (width < 520 ? colNum % 10 === 0 : colNum % 5 === 0)) {
        stockCtx.fillStyle = 'rgba(15, 16, 18, 0.45)';
        stockCtx.fillText(String(colNum), cx, rulerY + 11);
      }
    }

    // Archival form spec stamp in lower-right unpunched quadrant
    if (width >= 480) {
      stockCtx.font = `500 ${Math.max(7.5, colFontSize * 0.92)}px "Geist Mono", ui-monospace, monospace`;
      stockCtx.textAlign = 'right';
      stockCtx.fillStyle = 'rgba(15, 16, 18, 0.36)';
      const stampX = width - grid.padX;
      const stampY = grid.topStripH + grid.rowStep * 8.2;
      stockCtx.fillText('IBM 5081 · 80-COL ARCHIVAL DECK', stampX, stampY);
      stockCtx.fillStyle = 'rgba(15, 16, 18, 0.25)';
      stockCtx.fillText('COLS 07–74 // EXTRACT · TRANSFORM · LOAD', stampX, stampY + grid.rowStep * 1.15);
    }

    // Subtle crisp inner highlight & shadow border
    drawClippedRectPath(stockCtx, 0.5, 0.5, width - 1, height - 1, grid.cut);
    stockCtx.strokeStyle = 'rgba(15, 16, 18, 0.18)';
    stockCtx.lineWidth = 1;
    stockCtx.stroke();

    stockCtx.beginPath();
    stockCtx.moveTo(grid.cut, 1.5);
    stockCtx.lineTo(width - 1.5, 1.5);
    stockCtx.moveTo(1.5, grid.cut);
    stockCtx.lineTo(1.5, height - 1.5);
    stockCtx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    stockCtx.lineWidth = 1;
    stockCtx.stroke();

    stockCtx.restore();
  }

  function drawFace() {
    if (!grid) return;
    faceCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    faceCtx.clearRect(0, 0, width, height);
    faceCtx.drawImage(stockBuffer, 0, 0, width, height);

    if (punchedHoles.length === 0 && !orangeDotPunched) return;

    // 1. Cut physical transparent holes out of the card face
    faceCtx.save();
    faceCtx.globalCompositeOperation = 'destination-out';
    faceCtx.fillStyle = '#000';

    for (const h of punchedHoles) {
      const r = holeRect(h.col, h.row);
      roundedRectPath(faceCtx, r.x, r.y, r.w, r.h, 1.2);
      faceCtx.fill();
    }

    if (orangeDotPunched) {
      const od = orangeDotRect();
      roundedRectPath(faceCtx, od.x, od.y, od.w, od.h, Math.min(od.w, od.h) * 0.24);
      faceCtx.fill();
    }
    faceCtx.restore();

    // 2. Stroke crisp Bristol-board die-cut bevel edges around each transparent hole
    faceCtx.save();
    const bevelAlpha = width < 520 ? 0.36 : 0.32;
    for (const h of punchedHoles) {
      const r = holeRect(h.col, h.row);
      // Top/left paper caliper shadow edge
      faceCtx.strokeStyle = `rgba(15, 16, 18, ${bevelAlpha})`;
      faceCtx.lineWidth = 1.1;
      roundedRectPath(faceCtx, r.x + 0.35, r.y + 0.35, r.w - 0.7, r.h - 0.7, 1.1);
      faceCtx.stroke();

      // Bottom/right subtle catchlight
      faceCtx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      faceCtx.lineWidth = 0.75;
      faceCtx.beginPath();
      faceCtx.moveTo(r.x + 1, r.y + r.h + 0.4);
      faceCtx.lineTo(r.x + r.w + 0.4, r.y + r.h + 0.4);
      faceCtx.lineTo(r.x + r.w + 0.4, r.y + 1);
      faceCtx.stroke();
    }

    if (orangeDotPunched) {
      const od = orangeDotRect();
      faceCtx.strokeStyle = '#FF4F00';
      faceCtx.lineWidth = width < 520 ? 1.8 : 2.5;
      roundedRectPath(faceCtx, od.x - 1, od.y - 1, od.w + 2, od.h + 2, Math.min(od.w, od.h) * 0.28);
      faceCtx.stroke();
    }
    faceCtx.restore();
  }

  function drawShadow(tiltX = 0, tiltY = 0) {
    if (!grid) return;
    const cw = width + shadowPad * 2;
    const ch = height + shadowPad * 2;
    shadowCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    shadowCtx.clearRect(0, 0, cw, ch);

    const baseOffX = width < 520 ? 3 : 7;
    const baseOffY = width < 520 ? 5 : 12;
    const sx = shadowPad + baseOffX - tiltY * (width < 520 ? 0.6 : 1.4);
    const sy = shadowPad + baseOffY + tiltX * (width < 520 ? 0.6 : 1.4);

    // Deep, soft desk shadow directly beneath the card so holes read cleanly at high contrast
    shadowCtx.save();
    shadowCtx.shadowColor = 'rgba(15, 16, 18, 0.48)';
    shadowCtx.shadowBlur = width < 520 ? 12 : 28;
    shadowCtx.shadowOffsetX = width < 520 ? 2 : 4;
    shadowCtx.shadowOffsetY = width < 520 ? 4 : 9;
    shadowCtx.fillStyle = 'rgba(15, 16, 18, 0.72)';
    drawClippedRectPath(shadowCtx, sx, sy, width, height, grid.cut);
    shadowCtx.fill();
    shadowCtx.restore();

    if (punchedHoles.length === 0 && !orangeDotPunched) return;

    // Projected light shafts passing through the holes onto the shadow below
    const lightDx = (width < 520 ? 5 : 10) - tiltY * (width < 520 ? 1.0 : 2.3);
    const lightDy = (width < 520 ? 4 : 8) + tiltX * (width < 520 ? 1.0 : 2.3);

    shadowCtx.save();
    shadowCtx.globalCompositeOperation = 'destination-out';
    shadowCtx.fillStyle = 'rgba(0, 0, 0, 0.56)';
    for (const h of punchedHoles) {
      const r = holeRect(h.col, h.row);
      roundedRectPath(shadowCtx, sx + r.x + lightDx, sy + r.y + lightDy, r.w, r.h, 1.2);
      shadowCtx.fill();
    }
    shadowCtx.restore();

    // Warm daylight glow spots inside the shadow apertures
    shadowCtx.save();
    shadowCtx.fillStyle = 'rgba(246, 245, 240, 0.44)';
    for (const h of punchedHoles) {
      const r = holeRect(h.col, h.row);
      roundedRectPath(shadowCtx, sx + r.x + lightDx + 0.4, sy + r.y + lightDy + 0.4, Math.max(1, r.w - 0.8), Math.max(2, r.h - 0.8), 1);
      shadowCtx.fill();
    }

    // Orange dot light beam + luminous backing so the orange dot glows cleanly through its hole
    if (orangeDotPunched) {
      const od = orangeDotRect();
      // Solid orange backing + soft glow visible through the card aperture
      const directGrad = shadowCtx.createRadialGradient(
        sx + od.cx,
        sy + od.cy,
        1,
        sx + od.cx,
        sy + od.cy,
        Math.max(od.w, od.h) * 1.1
      );
      directGrad.addColorStop(0, 'rgba(255, 79, 0, 0.98)');
      directGrad.addColorStop(0.6, 'rgba(255, 79, 0, 0.84)');
      directGrad.addColorStop(1, 'rgba(255, 79, 0, 0)');
      shadowCtx.fillStyle = directGrad;
      shadowCtx.beginPath();
      shadowCtx.arc(sx + od.cx, sy + od.cy, Math.max(od.w, od.h) * 1.1, 0, Math.PI * 2);
      shadowCtx.fill();

      // Projected orange spot shifted with light angle
      const projX = sx + od.cx + lightDx;
      const projY = sy + od.cy + lightDy;
      const projGrad = shadowCtx.createRadialGradient(projX, projY, 1, projX, projY, Math.max(od.w, od.h) * 1.0);
      projGrad.addColorStop(0, 'rgba(255, 79, 0, 0.92)');
      projGrad.addColorStop(1, 'rgba(255, 79, 0, 0)');
      shadowCtx.fillStyle = projGrad;
      shadowCtx.beginPath();
      shadowCtx.arc(projX, projY, Math.max(od.w, od.h) * 1.0, 0, Math.PI * 2);
      shadowCtx.fill();
    }
    shadowCtx.restore();
  }

  function resize() {
    computeMetrics();
    rebuildStockBuffer();
    draw();
  }

  function draw(tiltX = 0, tiltY = 0) {
    drawFace();
    drawShadow(tiltX, tiltY);
  }

  function setPunched(holes, orangeDone) {
    punchedHoles = holes;
    orangeDotPunched = orangeDone;
    draw(tiltState.currentX, tiltState.currentY);
  }

  function getHoleViewportPosition(col, row) {
    if (!grid) return null;
    const cardRect = els.cardWrap.getBoundingClientRect();
    const r = holeRect(col, row);
    return {
      x: cardRect.left + r.cx,
      y: cardRect.top + r.cy,
      w: r.w,
      h: r.h,
    };
  }

  function getOrangeDotViewportPosition() {
    if (!grid) return null;
    const cardRect = els.cardWrap.getBoundingClientRect();
    const od = orangeDotRect();
    return {
      x: cardRect.left + od.cx,
      y: cardRect.top + od.cy,
      w: od.w * 0.6,
      h: od.h,
    };
  }

  function getColumnPercent(col) {
    if (!grid) return 50;
    const cx = grid.padX + (col + 0.5) * grid.colStep;
    return (cx / width) * 100;
  }

  return {
    resize,
    rebuildStockBuffer,
    draw,
    drawShadow,
    setPunched,
    getHoleViewportPosition,
    getOrangeDotViewportPosition,
    getColumnPercent,
  };
})();

// Falling rectangular paper chads particle system
const chadSystem = (() => {
  const ctx = els.chadsCanvas.getContext('2d');
  const chads = [];
  let cw = 0;
  let ch = 0;
  let dpr = 1;
  let canvasLeft = 0;
  let canvasTop = 0;

  function resize() {
    const rect = els.chadsCanvas.getBoundingClientRect();
    cw = Math.max(100, Math.round(rect.width));
    ch = Math.max(100, Math.round(rect.height));
    canvasLeft = rect.left;
    canvasTop = rect.top;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    els.chadsCanvas.width = Math.round(cw * dpr);
    els.chadsCanvas.height = Math.round(ch * dpr);
  }

  function refreshOrigin() {
    const rect = els.chadsCanvas.getBoundingClientRect();
    canvasLeft = rect.left;
    canvasTop = rect.top;
  }

  function spawn(vxPos, vyPos, w, h, isOrange = false) {
    if (prefersReducedMotion) return;
    refreshOrigin();
    chads.push({
      x: vxPos - canvasLeft,
      y: vyPos - canvasTop,
      vx: (Math.random() - 0.5) * 76,
      vy: 55 + Math.random() * 95,
      w: Math.max(3.5, w * 1.15),
      h: Math.max(7, h * 0.95),
      rot: (Math.random() - 0.5) * 0.8,
      vrot: (Math.random() - 0.5) * 8.5,
      flip: Math.random() * Math.PI,
      vflip: 6 + Math.random() * 8,
      driftPhase: Math.random() * Math.PI * 2,
      alpha: 1,
      isOrange,
    });
  }

  function update(dt) {
    if (chads.length === 0) return false;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);

    for (let i = chads.length - 1; i >= 0; i -= 1) {
      const p = chads[i];
      p.vy += 580 * dt;
      p.vx *= Math.pow(0.88, dt * 60 * 0.05);
      p.driftPhase += dt * 5.2;
      p.x += (p.vx + Math.sin(p.driftPhase) * 28) * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      p.flip += p.vflip * dt;

      if (p.y > ch * 0.78) {
        p.alpha -= dt * 2.4;
      }

      if (p.y > ch + 40 || p.alpha <= 0) {
        chads.splice(i, 1);
        continue;
      }

      const flipCos = Math.cos(p.flip);
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.scale(1, Math.max(0.18, Math.abs(flipCos)));

      if (p.isOrange) {
        ctx.fillStyle = flipCos >= 0 ? '#FF4F00' : '#D94300';
      } else {
        ctx.fillStyle = flipCos >= 0 ? '#EAE7DF' : '#C8C3B7';
      }
      ctx.fillRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);

      ctx.strokeStyle = 'rgba(15, 16, 18, 0.24)';
      ctx.lineWidth = 0.7;
      ctx.strokeRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
      ctx.restore();
    }

    return chads.length > 0;
  }

  function clear() {
    chads.length = 0;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
  }

  return { resize, spawn, update, clear, hasActive: () => chads.length > 0 };
})();

// Smooth 3D pointer tilt + physical punch recoil controller
const tiltState = {
  targetX: 2.2,
  targetY: -2.8,
  currentX: 2.2,
  currentY: -2.8,
  recoilY: 0,
  recoilZ: 0,
  rafId: 0,
  lastTime: 0,
};

function applyCardTiltTransform() {
  if (prefersReducedMotion) {
    els.cardTilt.style.transform = 'rotateX(1.5deg) rotateY(-2deg)';
    return;
  }

  els.cardTilt.style.transform = `translate3d(0, ${tiltState.recoilY.toFixed(2)}px, ${tiltState.recoilZ.toFixed(2)}px) rotateX(${tiltState.currentX.toFixed(3)}deg) rotateY(${tiltState.currentY.toFixed(3)}deg)`;

  const sheenX = 50 - tiltState.currentY * 3.2;
  const sheenY = 50 + tiltState.currentX * 3.2;
  els.cardSheen.style.backgroundPosition = `${sheenX.toFixed(1)}% ${sheenY.toFixed(1)}%`;

  // Shift shadow canvas inversely so projected hole light glides across the desk shadow
  const shX = (-tiltState.currentY * 1.9).toFixed(2);
  const shY = (tiltState.currentX * 1.9).toFixed(2);
  els.shadowCanvas.style.transform = `translate3d(${shX}px, ${shY}px, 0)`;
}

function tickFrame(now) {
  if (!tiltState.lastTime) tiltState.lastTime = now;
  const dt = Math.min(0.05, Math.max(0.001, (now - tiltState.lastTime) / 1000));
  tiltState.lastTime = now;

  const lerp = 1 - Math.exp(-10 * dt);
  const tiltMoving =
    Math.abs(tiltState.targetX - tiltState.currentX) > 0.02 ||
    Math.abs(tiltState.targetY - tiltState.currentY) > 0.02;

  tiltState.currentX += (tiltState.targetX - tiltState.currentX) * lerp;
  tiltState.currentY += (tiltState.targetY - tiltState.currentY) * lerp;

  tiltState.recoilY *= Math.exp(-18 * dt);
  tiltState.recoilZ *= Math.exp(-18 * dt);
  if (Math.abs(tiltState.recoilY) < 0.02) tiltState.recoilY = 0;
  if (Math.abs(tiltState.recoilZ) < 0.02) tiltState.recoilZ = 0;

  applyCardTiltTransform();
  if (tiltMoving) {
    cardRenderer.drawShadow(tiltState.currentX, tiltState.currentY);
  }
  const chadsActive = chadSystem.update(dt);

  const settled =
    Math.abs(tiltState.targetX - tiltState.currentX) < 0.015 &&
    Math.abs(tiltState.targetY - tiltState.currentY) < 0.015 &&
    tiltState.recoilY === 0 &&
    !chadsActive;

  if (!settled) {
    tiltState.rafId = requestAnimationFrame(tickFrame);
  } else {
    tiltState.rafId = 0;
    tiltState.lastTime = 0;
  }
}

function ensureLoop() {
  if (!tiltState.rafId && !prefersReducedMotion) {
    tiltState.lastTime = 0;
    tiltState.rafId = requestAnimationFrame(tickFrame);
  }
}

function bindPointerTilt() {
  if (prefersReducedMotion) return;

  const updateFromClient = (clientX, clientY) => {
    const rect = els.stageScene.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((clientY - rect.top) / rect.height) * 2 - 1;
    const clampedX = Math.max(-1, Math.min(1, nx));
    const clampedY = Math.max(-1, Math.min(1, ny));
    tiltState.targetX = -clampedY * 6.5;
    tiltState.targetY = clampedX * 9.5;
    ensureLoop();
  };

  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    updateFromClient(e.clientX, e.clientY);
  }, { passive: true });

  document.addEventListener('pointerleave', () => {
    tiltState.targetX = 2.2;
    tiltState.targetY = -2.8;
    ensureLoop();
  });

  // Gentle touch tilt on the card without blocking vertical scroll
  els.cardTilt.addEventListener('touchmove', (e) => {
    if (e.touches && e.touches[0]) {
      updateFromClient(e.touches[0].clientX, e.touches[0].clientY);
    }
  }, { passive: true });
}

// Rhythmic punch head sequencer
let punchTimer = 0;
let punchComplete = false;

function stopPunchSequence() {
  if (punchTimer) {
    clearTimeout(punchTimer);
    punchTimer = 0;
  }
}

function applyAllPunchesImmediately() {
  stopPunchSequence();
  chadSystem.clear();
  const allHoles = [];
  for (const colObj of punchPlan.columns) {
    allHoles.push(...colObj.holes);
  }
  cardRenderer.setPunched(allHoles, true);
  els.nameDot.classList.add('is-orange-punched');
  els.punchHead.classList.remove('is-active');
  els.telemetry.textContent = 'IBM-5081 · 80/80 · DECK READY';
  punchComplete = true;
}

function runPunchSequence() {
  if (prefersReducedMotion) {
    applyAllPunchesImmediately();
    return;
  }

  stopPunchSequence();
  chadSystem.clear();
  punchComplete = false;
  els.nameDot.classList.remove('is-orange-punched');

  const activeColumns = punchPlan.columns.filter((c) => c.holes.length > 0);
  const collectedHoles = [];
  let idx = 0;
  const isCompact = window.innerWidth <= 768;

  els.punchHead.classList.add('is-active');
  els.telemetry.textContent = 'IBM-5081 · PUNCHING COL 01/80';

  function stepNextColumn() {
    if (idx < activeColumns.length) {
      const colObj = activeColumns[idx];
      collectedHoles.push(...colObj.holes);
      cardRenderer.setPunched(collectedHoles, false);

      const pct = cardRenderer.getColumnPercent(colObj.col);
      els.punchHead.style.left = `${pct.toFixed(2)}%`;
      const colStr = String(colObj.col + 1).padStart(2, '0');
      els.telemetry.textContent = `IBM-5081 · COL ${colStr}/80`;

      // Micro physical recoil on the card stock
      tiltState.recoilY = 1.6;
      tiltState.recoilZ = -4;

      // Spawn paper chads for each punched hole (thinned slightly on phone)
      colObj.holes.forEach((h, hIdx) => {
        if (isCompact && hIdx % 2 === 1) return;
        const pos = cardRenderer.getHoleViewportPosition(h.col, h.row);
        if (pos) {
          chadSystem.spawn(pos.x, pos.y, pos.w, pos.h, false);
        }
      });

      ensureLoop();

      const prevCol = colObj.col;
      idx += 1;
      const nextCol = idx < activeColumns.length ? activeColumns[idx].col : 75;
      const gap = Math.max(1, nextCol - prevCol);
      const delay = gap > 2 ? 32 : 24;
      punchTimer = setTimeout(stepNextColumn, delay);
      return;
    }

    // Pause one beat, then punch the final signature orange dot
    const dotPct = cardRenderer.getColumnPercent(punchPlan.orangeDot.cols[0] + 0.5);
    els.punchHead.style.left = `${dotPct.toFixed(2)}%`;
    els.telemetry.textContent = 'IBM-5081 · FINAL BIT · COL 42';

    punchTimer = setTimeout(() => {
      cardRenderer.setPunched(collectedHoles, true);
      els.nameDot.classList.add('is-orange-punched');
      tiltState.recoilY = 2.8;
      tiltState.recoilZ = -7;

      const dotPos = cardRenderer.getOrangeDotViewportPosition();
      if (dotPos) {
        chadSystem.spawn(dotPos.x, dotPos.y, dotPos.w, dotPos.h, true);
      }
      ensureLoop();

      punchComplete = true;
      els.telemetry.textContent = 'IBM-5081 · 80/80 · DECK READY';
      punchTimer = setTimeout(() => {
        els.punchHead.classList.remove('is-active');
      }, 220);
    }, 180);
  }

  punchTimer = setTimeout(stepNextColumn, 140);
}

// GSAP ScrollTrigger flip & fan into the 5 project cards
let desktopScrollTrigger = null;

function setupScrollHandoff() {
  const cards = gsap.utils.toArray('.proj-card');
  const mm = gsap.matchMedia();

  // Desktop: pinned stage flips the punch card, deals 5 cards into a fanned arc, and squares them into the 5-card row
  mm.add('(min-width: 769px) and (prefers-reduced-motion: no-preference)', () => {
    const computeOffsets = () => {
      const stageRect = els.stagePin.getBoundingClientRect();
      const centerX = stageRect.left + stageRect.width * 0.5;
      const centerY = stageRect.top + stageRect.height * 0.48;

      return cards.map((card) => {
        const prevTransform = card.style.transform;
        card.style.transform = 'none';
        const r = card.getBoundingClientRect();
        card.style.transform = prevTransform;
        return {
          dx: centerX - (r.left + r.width * 0.5),
          dy: centerY - (r.top + r.height * 0.5),
        };
      });
    };

    const fanRotations = [-14, -7, 0, 7, 14];
    const fanOffsetsX = [-140, -70, 0, 70, 140];
    const fanOffsetsY = [22, 4, -6, 4, 22];

    const tl = gsap.timeline({
      scrollTrigger: {
        trigger: '.hero-stage',
        start: 'top top',
        end: '+=155%',
        pin: els.stagePin,
        scrub: 0.45,
        invalidateOnRefresh: true,
        onUpdate: (self) => {
          const p = self.progress;
          if (p > 0.04 && els.deckLayer) {
            els.deckLayer.style.pointerEvents = p > 0.72 ? 'auto' : 'none';
          }
          if (p < 0.04 && punchComplete) {
            els.telemetry.textContent = 'IBM-5081 · 80/80 · DECK READY';
          } else if (p >= 0.04 && p < 0.45) {
            els.telemetry.textContent = 'DECK HANDOFF · FLIPPING CARD';
          } else if (p >= 0.45 && p < 0.85) {
            els.telemetry.textContent = 'DEALING DECK · 05 PROJECTS';
          } else if (p >= 0.85) {
            els.telemetry.textContent = 'SELECTED WORK · 05/05 READY';
          }
        },
      },
    });

    desktopScrollTrigger = tl.scrollTrigger;

    // 0.00 -> 0.22: Hero lede, actions & scroll cue clear out cleanly
    tl.to([els.heroBar, els.scrollCue], {
      y: 26,
      opacity: 0,
      ease: 'power2.in',
      duration: 0.22,
    }, 0);

    // 0.04 -> 0.48: Punch card lifts, scales down to card size and flips 180deg
    tl.to(els.shadowCanvas, {
      opacity: 0,
      scale: 0.72,
      ease: 'power2.out',
      duration: 0.34,
    }, 0.04);

    tl.to(els.card, {
      rotateY: 180,
      rotateZ: -4,
      scale: 0.42,
      ease: 'power2.inOut',
      duration: 0.44,
    }, 0.04);

    // 0.26 -> 0.48: Deck layer surfaces and 5 cards emerge at center stack
    tl.set(els.deckLayer, { opacity: 1 }, 0.24);
    tl.fromTo(els.deckHead, { y: -16, opacity: 0 }, { y: 0, opacity: 1, duration: 0.26, ease: 'power2.out' }, 0.62);

    cards.forEach((card, i) => {
      tl.fromTo(
        card,
        {
          x: () => computeOffsets()[i].dx,
          y: () => computeOffsets()[i].dy,
          scale: 0.72,
          rotateY: -180,
          rotateZ: (i - 2) * 1.5,
          opacity: 0,
        },
        {
          x: () => computeOffsets()[i].dx * 0.55 + fanOffsetsX[i],
          y: () => computeOffsets()[i].dy * 0.45 + fanOffsetsY[i],
          scale: 0.92,
          rotateY: 0,
          rotateZ: fanRotations[i],
          opacity: 1,
          ease: 'power2.out',
          duration: 0.34,
        },
        0.34 + i * 0.025
      );
    });

    // Fade out the flipped master punch card once the 5 cards are emerging
    tl.to(els.cardWrap, {
      opacity: 0,
      scale: 0.85,
      ease: 'power2.in',
      duration: 0.2,
    }, 0.42);

    // 0.72 -> 1.00: Fan squares up neatly into the 5-column horizontal row
    tl.to(cards, {
      x: 0,
      y: 0,
      scale: 1,
      rotateZ: 0,
      rotateY: 0,
      ease: 'power3.out',
      stagger: 0.02,
      duration: 0.28,
    }, 0.72);

    return () => {
      desktopScrollTrigger = null;
      gsap.set([els.heroBar, els.scrollCue, els.card, els.cardWrap, els.shadowCanvas, els.deckLayer, els.deckHead, ...cards], {
        clearProps: 'all',
      });
    };
  });

  // Mobile & Foldable (<= 768px): non-pinned natural scroll deal for the 5 project cards
  mm.add('(max-width: 768px) and (prefers-reduced-motion: no-preference)', () => {
    gsap.to(els.card, {
      rotateX: 10,
      rotateY: 16,
      scale: 0.94,
      ease: 'none',
      scrollTrigger: {
        trigger: '.stage-scene',
        start: 'top 12%',
        end: 'bottom top',
        scrub: true,
      },
    });

    cards.forEach((card, i) => {
      gsap.from(card, {
        y: 28,
        rotateZ: i % 2 === 0 ? -3 : 3,
        opacity: 0,
        duration: 0.55,
        ease: 'power3.out',
        scrollTrigger: {
          trigger: card,
          start: 'top 88%',
          once: true,
        },
      });
    });

    return () => {
      gsap.set([els.card, ...cards], { clearProps: 'all' });
    };
  });
}

// Smooth button actions & contact dialog
function bindActions() {
  els.replayBtn.addEventListener('click', () => {
    if (desktopScrollTrigger && window.scrollY > 40) {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
      setTimeout(runPunchSequence, 360);
    } else {
      runPunchSequence();
    }
  });

  els.toWorkBtn.addEventListener('click', (e) => {
    if (desktopScrollTrigger && window.innerWidth > 768 && !prefersReducedMotion) {
      e.preventDefault();
      window.scrollTo({
        top: desktopScrollTrigger.end,
        behavior: 'smooth',
      });
    }
  });

  els.backTopBtn.addEventListener('click', (e) => {
    e.preventDefault();
    window.scrollTo({
      top: 0,
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  });

  els.openContactBtn.addEventListener('click', () => {
    els.contactDialog.showModal();
  });

  els.closeContactBtn.addEventListener('click', () => {
    els.contactDialog.close();
  });

  els.contactDialog.addEventListener('click', (e) => {
    if (e.target === els.contactDialog) {
      els.contactDialog.close();
    }
  });

  els.copyEmailBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText('mcleinjeionza06@gmail.com');
      els.copyEmailBtn.textContent = 'Copied';
      setTimeout(() => {
        els.copyEmailBtn.textContent = 'Copy email';
      }, 1800);
    } catch {
      els.copyEmailBtn.textContent = 'mcleinjeionza06@gmail.com';
    }
  });
}

// Initialize
cardRenderer.resize();
chadSystem.resize();
applyCardTiltTransform();
bindPointerTilt();
bindActions();
setupScrollHandoff();

if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(() => {
    cardRenderer.rebuildStockBuffer();
    cardRenderer.draw(tiltState.currentX, tiltState.currentY);
  });
}

runPunchSequence();

let resizeTimer = 0;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    cardRenderer.resize();
    chadSystem.resize();
    ScrollTrigger.refresh();
  }, 120);
});
