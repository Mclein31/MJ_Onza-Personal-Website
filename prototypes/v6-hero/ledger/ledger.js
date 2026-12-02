// Hero lab — THE LEDGER
// Streams thousands of monospace data records from the left edge through an intake
// pipeline and sort gate into the giant letterforms of McLein Jei Onza., inspects
// live rows via a pointer Query Lens (auto-sweep on phones), and drains down a
// manifold pipeline into the five project cards on scroll.

import { gsap } from '/vendor/gsap/index.js';
import { ScrollTrigger } from '/vendor/gsap/ScrollTrigger.js';
import { buildRecordAtlas, sampleNameRecords, PROJECTS } from './atlas.js';
import { createLedgerRenderer, FLOATS_PER_INSTANCE } from './gl.js';

gsap.registerPlugin(ScrollTrigger);

const glCanvas = document.querySelector('[data-gl]');
const uiCanvas = document.querySelector('[data-ui]');
const uiCtx = uiCanvas.getContext('2d');

const trackEl = document.querySelector('[data-track]');
const heroEl = document.querySelector('[data-hero]');
const nameEl = document.querySelector('[data-name]');
const footEl = document.querySelector('[data-foot]');
const hintEl = document.querySelector('[data-hint]');
const statusEl = document.querySelector('[data-status]');
const countEl = document.querySelector('[data-count]');
const workEl = document.querySelector('[data-work]');
const workTotalEl = document.querySelector('[data-work-total]');
const cardsContainer = document.querySelector('[data-cards]');
const cardEls = [...document.querySelectorAll('[data-card]')];

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarseQuery = matchMedia('(hover: none), (pointer: coarse)');

const INTRO_DURATION = 1.35; // seconds

const state = {
  vw: window.innerWidth,
  vh: window.innerHeight,
  dpr: Math.min(window.devicePixelRatio || 1, 2),
  isMobileLayout: window.innerWidth < 640,
  isTouchAuto: coarseQuery.matches || window.innerWidth <= 768,
  introTime: reduced ? INTRO_DURATION : 0.24, // start mid-stream on frame 0
  settled: reduced,
  drain: 0,
  elapsed: 0,
  pointerX: -9999,
  pointerY: -9999,
  smoothLensX: -9999,
  smoothLensY: -9999,
  lensStrength: 0,
  pointerOverName: false,
  touchOverrideUntil: 0,
  manualTimeOverride: null,
  lastHeartbeatAt: 1.5,
  pulses: [],
  records: [],
  projectCounts: [0, 0, 0, 0, 0],
  nameBox: { x: 0, y: 0, w: 0, h: 0 },
  dotBox: { x: 0, y: 0, w: 0, h: 0 },
  cardMetrics: [],
  workDocTop: 0,
  cardsDocTop: 0,
  footOffsetTop: 0,
  barBottom: 58,
  instanceData: new Float32Array(0),
};

let atlas = null;
let renderer = null;
let scrollTrigger = null;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function easeOutCubic(t) {
  const u = 1 - t;
  return 1 - u * u * u;
}

function easeInOutQuad(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function measureCardMetrics() {
  const sy = window.scrollY;
  const workRect = workEl.getBoundingClientRect();
  const cardsRect = cardsContainer.getBoundingClientRect();
  state.workDocTop = workRect.top + sy;
  state.cardsDocTop = cardsRect.top + sy;

  const barEl = heroEl.querySelector('.bar');
  state.barBottom = barEl ? barEl.getBoundingClientRect().height : 58;
  state.footOffsetTop = footEl.getBoundingClientRect().top - heroEl.getBoundingClientRect().top;

  state.cardMetrics = cardEls.map((card, idx) => {
    const portEl = card.querySelector('[data-port]');
    const ledgerEl = card.querySelector('[data-ledger]');
    const countNode = card.querySelector('[data-card-count]');
    const sqNode = card.querySelector('[data-card-sq]');

    const portR = portEl.getBoundingClientRect();
    const bayR = ledgerEl.getBoundingClientRect();
    const pad = 4;
    const innerW = Math.max(40, bayR.width - pad * 2);
    const innerH = Math.max(20, bayR.height - pad * 2);

    const cellW = state.isMobileLayout ? 16 : 18;
    const rows = state.isMobileLayout ? 7 : 10;
    const cellH = innerH / rows;
    const cols = Math.max(4, Math.floor(innerW / cellW));
    const maxSlots = cols * rows;

    return {
      idx,
      portEl,
      countNode,
      sqNode,
      portX: portR.left + portR.width * 0.5,
      portDocY: portR.top + sy + portR.height * 0.5,
      bayLeft: bayR.left + pad,
      bayDocTop: bayR.top + sy + pad,
      bayW: innerW,
      bayH: innerH,
      cols,
      rows,
      maxSlots,
      stripW: Math.max(10, innerW / cols - 2.2),
      stripH: Math.max(2.3, cellH - 1.25),
      lastShownCount: -1,
    };
  });
}

function rebuildLayout() {
  state.vw = window.innerWidth;
  state.vh = window.innerHeight;
  state.dpr = Math.min(window.devicePixelRatio || 1, 2);
  state.isMobileLayout = state.vw < 640;
  state.isTouchAuto = coarseQuery.matches || state.vw <= 768;

  uiCanvas.width = Math.max(1, Math.round(state.vw * state.dpr));
  uiCanvas.height = Math.max(1, Math.round(state.vh * state.dpr));
  uiCtx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);

  if (renderer) {
    renderer.resize(state.vw, state.vh, state.dpr);
  }

  // Temporarily ensure hero is un-offset while measuring if needed
  const sampled = sampleNameRecords(nameEl, heroEl, atlas.catalog, state.isMobileLayout);
  state.records = sampled.records;
  state.projectCounts = sampled.projectCounts;
  state.nameBox = sampled.nameBox;
  state.dotBox = sampled.dotBox;

  const needed = (state.records.length + 12) * FLOATS_PER_INSTANCE;
  if (state.instanceData.length < needed) {
    state.instanceData = new Float32Array(needed);
  }

  measureCardMetrics();

  if (hintEl) {
    hintEl.textContent = state.isTouchAuto
      ? 'Auto-scanning query lens · Touch letters to inspect · Scroll to pack'
      : 'Move pointer across letters to query rows · Scroll to partition into 5 tables';
  }

  if (reduced) {
    nameEl.classList.add('is-settled');
    updateCardDomCounters(state.projectCounts, false);
  }
}

function updateStatusReadout(sortedCount, packedTotal, t) {
  const total = state.records.length;
  if (reduced) {
    statusEl.textContent = 'LEDGER // INDEX READY';
    countEl.textContent = `${String(total).padStart(4, '0')} / ${String(total).padStart(4, '0')} ROWS`;
    workTotalEl.textContent = `${String(total).padStart(4, '0')} / ${String(total).padStart(4, '0')} PACKED`;
    return;
  }

  if (state.drain > 0.04) {
    statusEl.textContent = state.drain > 0.92 ? 'LEDGER // PARTITIONED' : 'LEDGER // PARTITIONING';
  } else if (t < INTRO_DURATION) {
    statusEl.textContent = 'LEDGER // STREAMING';
  } else {
    statusEl.textContent = state.lensStrength > 0.25 ? 'LEDGER // QUERY LENS' : 'LEDGER // SETTLED';
  }

  const shownHero = state.drain > 0.04 ? Math.max(0, total - packedTotal) : sortedCount;
  countEl.textContent = `${String(shownHero).padStart(4, '0')} / ${String(total).padStart(4, '0')} ROWS`;
  workTotalEl.textContent = `${String(packedTotal).padStart(4, '0')} / ${String(total).padStart(4, '0')} PACKED`;
}

function updateCardDomCounters(counts, isActiveDrain) {
  for (let i = 0; i < state.cardMetrics.length; i++) {
    const cm = state.cardMetrics[i];
    const c = counts[i] || 0;
    if (c !== cm.lastShownCount) {
      cm.countNode.textContent = `${String(c).padStart(3, '0')} ROWS`;
      cm.lastShownCount = c;
    }
    const active = isActiveDrain && c > 0 && c < state.projectCounts[i];
    cm.sqNode.classList.toggle('is-receiving', active);
    cm.portEl.classList.toggle('is-active', active || (state.drain > 0.88 && c > 0));
  }
}

function computeAutoSweepPoint(t) {
  const nb = state.nameBox;
  // Smooth continuous horizontal sweep across each line of McLein Jei Onza
  const phase = ((t - INTRO_DURATION) * 0.14) % 1;
  const xWave = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
  const yWave = state.isMobileLayout
    ? 0.2 + 0.6 * (0.5 - 0.5 * Math.cos(phase * Math.PI * 3))
    : 0.28 + 0.44 * (0.5 + 0.5 * Math.sin(phase * Math.PI * 2));
  return {
    x: nb.x + nb.w * (0.1 + 0.8 * xWave),
    y: nb.y + nb.h * yWave,
  };
}

function getQueryMatches(lx, ly, heroTop, radius) {
  const matches = [];
  const r2 = radius * radius;
  const seenText = new Set();
  for (let i = 0; i < state.records.length; i++) {
    const rec = state.records[i];
    const rx = rec.tx + rec.w * 0.5;
    const ry = heroTop + rec.ty + rec.h * 0.5;
    const dx = rx - lx;
    const dy = ry - ly;
    const d2 = dx * dx + dy * dy;
    if (d2 <= r2) {
      matches.push({ rec, d2, rx, ry });
    }
  }
  matches.sort((a, b) => a.d2 - b.d2);
  const maxMatches = state.isMobileLayout ? 5 : 7;
  const unique = [];
  for (let i = 0; i < matches.length && unique.length < maxMatches; i++) {
    const m = matches[i];
    if (!seenText.has(m.rec.catalog.id)) {
      seenText.add(m.rec.catalog.id);
      unique.push(m);
    }
  }
  return unique;
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.rect(x, y, w, h);
  }
}

function drawUiOverlay(heroTop, scrollY, intakeY, gateX, collectorY, trunkX, manifoldY, lensCenter, matches, lensRect) {
  const ctx = uiCtx;
  ctx.clearRect(0, 0, state.vw, state.vh);

  const nb = state.nameBox;
  const introP = clamp(state.introTime / INTRO_DURATION, 0, 1);

  // 1. Left intake pipeline + vertical sort gate (fades gently when drained)
  const intakeAlpha = (1 - smoothStep(0.05, 0.35, state.drain)) * (introP < 1 ? 0.85 : 0.24);
  if (intakeAlpha > 0.01 && nb.w > 0) {
    ctx.save();
    ctx.strokeStyle = `rgba(15, 16, 18, ${intakeAlpha.toFixed(3)})`;
    ctx.lineWidth = 1;

    // Horizontal intake rail from left edge to sort gate
    ctx.beginPath();
    ctx.moveTo(0, Math.round(intakeY) + 0.5);
    ctx.lineTo(Math.round(gateX) + 0.5, Math.round(intakeY) + 0.5);

    // Vertical sort gate just left of name
    const gateTop = Math.round(heroTop + nb.y - 6) + 0.5;
    const gateBot = Math.round(heroTop + nb.y + nb.h + 6) + 0.5;
    ctx.moveTo(Math.round(gateX) + 0.5, gateTop);
    ctx.lineTo(Math.round(gateX) + 0.5, gateBot);

    // Short horizontal gate tick markers
    ctx.moveTo(Math.round(gateX) - 4, gateTop);
    ctx.lineTo(Math.round(gateX) + 5, gateTop);
    ctx.moveTo(Math.round(gateX) - 4, gateBot);
    ctx.lineTo(Math.round(gateX) + 5, gateBot);
    ctx.stroke();

    // Active orange intake head while streaming
    if (introP < 1 && !reduced) {
      const scanY = mix(gateTop, gateBot, (introP * 2.4) % 1);
      ctx.fillStyle = '#FF4F00';
      ctx.fillRect(Math.round(gateX) - 2, Math.round(scanY) - 6, 5, 12);
    }
    ctx.restore();
  }

  // 2. Scroll drain collector rail + trunk + 5-card orthogonal manifold
  if (state.drain > 0.015 && !reduced) {
    const pipeAlpha = clamp(state.drain * 2.4, 0, 0.55);
    ctx.save();
    ctx.strokeStyle = `rgba(15, 16, 18, ${pipeAlpha.toFixed(3)})`;
    ctx.lineWidth = 1;
    ctx.beginPath();

    // Hero collector rail beneath name
    const railL = Math.max(14, nb.x);
    const railR = Math.min(state.vw - 14, nb.x + nb.w);
    if (collectorY > -20 && collectorY < state.vh + 20) {
      ctx.moveTo(railL, Math.round(collectorY) + 0.5);
      ctx.lineTo(railR, Math.round(collectorY) + 0.5);
    }

    // Trunk from collectorY down to manifold / last port
    const lastPortY = state.cardMetrics.length
      ? state.cardMetrics[state.cardMetrics.length - 1].portDocY - scrollY
      : state.vh;
    const trunkEnd = state.isMobileLayout ? lastPortY : manifoldY;
    if (trunkEnd > collectorY) {
      ctx.moveTo(Math.round(trunkX) + 0.5, Math.round(collectorY) + 0.5);
      ctx.lineTo(Math.round(trunkX) + 0.5, Math.round(trunkEnd) + 0.5);
    }

    // Manifold branches into each card's intake port
    for (let i = 0; i < state.cardMetrics.length; i++) {
      const cm = state.cardMetrics[i];
      const py = cm.portDocY - scrollY;
      if (state.isMobileLayout) {
        ctx.moveTo(Math.round(trunkX) + 0.5, Math.round(py) + 0.5);
        ctx.lineTo(Math.round(cm.portX), Math.round(py) + 0.5);
      } else {
        ctx.moveTo(Math.round(trunkX) + 0.5, Math.round(manifoldY) + 0.5);
        ctx.lineTo(Math.round(cm.portX) + 0.5, Math.round(manifoldY) + 0.5);
        ctx.lineTo(Math.round(cm.portX) + 0.5, Math.round(py));
      }
    }
    ctx.stroke();

    // Flowing orange pulse dot on trunk during active drain
    if (state.drain > 0.06 && state.drain < 0.94 && trunkEnd > collectorY + 20) {
      const pulseY = mix(collectorY, trunkEnd, (state.drain * 1.65) % 1);
      ctx.fillStyle = '#FF4F00';
      ctx.fillRect(Math.round(trunkX) - 2, Math.round(pulseY) - 4, 5, 8);
    }
    ctx.restore();
  }

  // 3. Query Lens loupe + expanded mono ledger table
  if (state.lensStrength > 0.04 && matches.length > 0 && lensRect) {
    const a = state.lensStrength;
    ctx.save();
    ctx.globalAlpha = a;

    // Small capture reticle right at pointer / sweep focus over the letters
    const retW = state.isMobileLayout ? 36 : 46;
    const retH = state.isMobileLayout ? 24 : 28;
    const rx = Math.round(lensCenter.x - retW * 0.5) + 0.5;
    const ry = Math.round(lensCenter.y - retH * 0.5) + 0.5;

    ctx.strokeStyle = '#FF4F00';
    ctx.lineWidth = 1.25;
    const corner = 7;
    ctx.beginPath();
    // TL
    ctx.moveTo(rx, ry + corner); ctx.lineTo(rx, ry); ctx.lineTo(rx + corner, ry);
    // TR
    ctx.moveTo(rx + retW - corner, ry); ctx.lineTo(rx + retW, ry); ctx.lineTo(rx + retW, ry + corner);
    // BR
    ctx.moveTo(rx + retW, ry + retH - corner); ctx.lineTo(rx + retW, ry + retH); ctx.lineTo(rx + retW - corner, ry + retH);
    // BL
    ctx.moveTo(rx + corner, ry + retH); ctx.lineTo(rx, ry + retH); ctx.lineTo(rx, ry + retH - corner);
    ctx.stroke();

    // Leader line from reticle to lens table
    const { x: lx, y: ly, w: lw, h: lh } = lensRect;
    ctx.strokeStyle = 'rgba(15, 16, 18, 0.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(Math.round(lensCenter.x), Math.round(lensCenter.y));
    ctx.lineTo(Math.round(lx + lw * 0.5), Math.round(ly + 10));
    ctx.stroke();

    // Paper card surface
    ctx.fillStyle = '#F3F4F5';
    drawRoundedRect(ctx, lx, ly, lw, lh, 2);
    ctx.fill();
    ctx.strokeStyle = '#0F1012';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Header strip
    const headH = 22;
    ctx.fillStyle = '#0F1012';
    ctx.fillRect(lx, ly, lw, headH);
    ctx.fillStyle = '#FF4F00';
    ctx.fillRect(lx + 8, ly + 8, 6, 6);

    ctx.fillStyle = '#E9EAEC';
    ctx.font = '500 10px "Geist Mono", ui-monospace, monospace';
    ctx.textBaseline = 'middle';
    ctx.fillText(`QUERY LENS · ${String(matches.length).padStart(2, '0')} ROWS`, lx + 20, ly + headH * 0.5 + 0.5);
    const rightTag = state.isTouchAuto ? 'AUTO SCAN' : 'LIVE';
    const tagW = ctx.measureText(rightTag).width;
    ctx.fillStyle = '#9EA3AB';
    ctx.fillText(rightTag, lx + lw - tagW - 8, ly + headH * 0.5 + 0.5);

    // Rows
    const rowH = state.isMobileLayout ? 17 : 18;
    const fontSize = state.isMobileLayout ? 10 : 10.5;
    ctx.textBaseline = 'middle';
    const startY = ly + headH + 6;

    for (let i = 0; i < matches.length; i++) {
      const cat = matches[i].rec.catalog;
      const rowY = startY + i * rowH;

      if (i === 0) {
        ctx.fillStyle = '#E3E5E8';
        ctx.fillRect(lx + 1, rowY, lw - 2, rowH);
        ctx.fillStyle = '#FF4F00';
        ctx.fillRect(lx + 1, rowY, 2.5, rowH);
      }

      let cx = lx + 10;
      const cy = rowY + rowH * 0.5 + 0.5;

      // Render fields: [id, ' · ', date, ' · ', proj, ' · ', status]
      const fields = [
        { txt: cat.id, fieldIdx: 0 },
        { txt: ' · ', fieldIdx: -1 },
        { txt: cat.date, fieldIdx: 1 },
        { txt: ' · ', fieldIdx: -1 },
        { txt: cat.proj, fieldIdx: 2 },
        { txt: ' · ', fieldIdx: -1 },
        { txt: cat.status, fieldIdx: 3 },
      ];

      for (const f of fields) {
        const isHi = f.fieldIdx === cat.highlightField;
        if (isHi) {
          ctx.font = `500 ${fontSize}px "Geist Mono", ui-monospace, monospace`;
          ctx.fillStyle = '#FF4F00';
        } else if (f.fieldIdx === -1) {
          ctx.font = `400 ${fontSize}px "Geist Mono", ui-monospace, monospace`;
          ctx.fillStyle = '#9499A2';
        } else {
          ctx.font = `400 ${fontSize}px "Geist Mono", ui-monospace, monospace`;
          ctx.fillStyle = i === 0 ? '#0F1012' : '#3A3D42';
        }
        ctx.fillText(f.txt, cx, cy);
        cx += ctx.measureText(f.txt).width;
      }
    }

    ctx.restore();
  }
}

function smoothStep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function computeLensRect(lx, ly, matchCount) {
  const w = state.isMobileLayout ? Math.min(286, state.vw - 24) : 316;
  const rowH = state.isMobileLayout ? 17 : 18;
  const h = 22 + 12 + matchCount * rowH;

  // Offset panel slightly below/right of the reticle so the underlying glyphs remain visible
  let px = lx + 26;
  let py = ly + 22;
  if (px + w > state.vw - 12) px = lx - w - 22;
  if (px < 12) px = Math.max(12, Math.round((state.vw - w) * 0.5));

  const maxY = Math.max(state.barBottom + 10, state.footOffsetTop - h - 10);
  if (py > maxY) py = ly - h - 22;
  py = clamp(py, state.barBottom + 8, maxY);

  return { x: Math.round(px), y: Math.round(py), w, h };
}

function renderFrame(dt) {
  state.elapsed += dt;
  const t = state.manualTimeOverride !== null ? state.manualTimeOverride : state.introTime;

  if (!reduced && state.manualTimeOverride === null) {
    state.introTime = Math.min(INTRO_DURATION + 10, state.introTime + dt);
  }

  const scrollY = window.scrollY;
  const heroTop = heroEl.getBoundingClientRect().top;
  const nb = state.nameBox;
  const intakeY = heroTop + nb.y + nb.h * 0.5;
  const gateX = Math.max(state.isMobileLayout ? 10 : 18, nb.x - (state.isMobileLayout ? 14 : 24));
  const collectorY = heroTop + nb.y + nb.h + (state.isMobileLayout ? 14 : 22);
  const trunkX = state.isMobileLayout ? 14 : Math.round(state.vw * 0.5);
  const cardsTop = state.cardsDocTop - scrollY;
  const manifoldY = cardsTop - 22;

  const introNorm = reduced ? 1 : clamp(t / INTRO_DURATION, 0, 1);
  if (introNorm > 0.85 && !state.settled) {
    state.settled = true;
    nameEl.classList.add('is-settled');
  } else if (introNorm <= 0.35 && state.settled && !reduced) {
    state.settled = false;
    nameEl.classList.remove('is-settled');
  }

  // Subtle live reconciliation pulse every ~1.4s once settled and un-drained
  if (!reduced && state.manualTimeOverride === null && introNorm >= 1 && state.drain < 0.06) {
    if (state.elapsed - state.lastHeartbeatAt > 1.4) {
      state.lastHeartbeatAt = state.elapsed;
      const baseIdx = Math.floor((state.elapsed * 37) % Math.max(1, state.records.length));
      for (let k = 0; k < 3; k++) {
        const rec = state.records[(baseIdx + k * 73) % state.records.length];
        if (rec) {
          state.pulses.push({ rec, p: 0 });
        }
      }
    }
  }

  // Query Lens targeting
  let targetActive = false;
  let targetX = state.smoothLensX;
  let targetY = state.smoothLensY;

  if (reduced) {
    // Still, readable reduced-motion showcase: gentle static sample lens on right edge of name
    targetActive = true;
    targetX = nb.x + nb.w * 0.68;
    targetY = heroTop + nb.y + nb.h * 0.36;
    state.smoothLensX = targetX;
    state.smoothLensY = targetY;
    state.lensStrength = 1;
  } else if (state.drain < 0.14 && introNorm > 0.72) {
    if (state.isTouchAuto && state.elapsed > state.touchOverrideUntil) {
      const sw = computeAutoSweepPoint(t);
      targetX = sw.x;
      targetY = heroTop + sw.y;
      targetActive = true;
    } else if (state.pointerOverName) {
      targetX = state.pointerX;
      targetY = state.pointerY;
      targetActive = true;
    }
  }

  if (!reduced) {
    if (state.drain > 0.05) {
      state.lensStrength = 0;
    } else {
      const targetStrength = targetActive ? 1 : 0;
      state.lensStrength += (targetStrength - state.lensStrength) * Math.min(1, dt * 10);
    }
    if (state.smoothLensX < -1000 && targetActive) {
      state.smoothLensX = targetX;
      state.smoothLensY = targetY;
    } else if (targetActive) {
      state.smoothLensX += (targetX - state.smoothLensX) * Math.min(1, dt * 12);
      state.smoothLensY += (targetY - state.smoothLensY) * Math.min(1, dt * 12);
    }
  }

  if (hintEl) {
    hintEl.style.opacity = state.isMobileLayout && state.lensStrength > 0.2 ? '0.15' : '';
  }

  const lensRadius = state.isMobileLayout ? 68 : 96;
  const matches =
    state.lensStrength > 0.04
      ? getQueryMatches(state.smoothLensX, state.smoothLensY, heroTop, lensRadius)
      : [];
  const lensRect =
    matches.length > 0 ? computeLensRect(state.smoothLensX, state.smoothLensY, matches.length) : null;

  const data = state.instanceData;
  const count = state.records.length;
  const cardPacked = [0, 0, 0, 0, 0];
  let sortedCount = 0;
  let packedTotal = 0;
  let activeInstances = 0;

  for (let i = 0; i < count; i++) {
    const rec = state.records[i];
    const cm = state.cardMetrics[rec.projectIdx];

    // Calculate card target slot in viewport coordinates
    const visSlot = rec.slotIndex % cm.maxSlots;
    const col = visSlot % cm.cols;
    const row = Math.floor(visSlot / cm.cols);
    const packX = cm.bayLeft + col * (cm.stripW + 2.2);
    const packY = cm.bayDocTop - scrollY + row * (cm.stripH + 1.25);
    const isDuplicateSlot = rec.slotIndex >= cm.maxSlots;

    let x = rec.tx;
    let y = heroTop + rec.ty;
    let w = rec.w;
    let h = rec.h;
    let alpha = 1;
    let orangeMix = rec.isDot ? 1 : 0;

    if (reduced) {
      // Static hero + static packed card bays simultaneously
      alpha = 1;
      sortedCount++;
      if (!isDuplicateSlot) {
        // Also emit packed static card instance below
        const b2 = activeInstances * FLOATS_PER_INSTANCE;
        if (b2 + FLOATS_PER_INSTANCE <= data.length) {
          data[b2] = packX;
          data[b2 + 1] = packY;
          data[b2 + 2] = cm.stripW;
          data[b2 + 3] = cm.stripH;
          data[b2 + 4] = rec.atlasRow;
          data[b2 + 5] = 0.92;
          data[b2 + 6] = rec.isDot ? 1 : 0;
          data[b2 + 7] = Math.min(1, cm.stripW / 54);
          activeInstances++;
        }
      }
      cardPacked[rec.projectIdx]++;
      packedTotal++;
    } else if (state.drain > 0.005) {
      // Scroll drain path from letter -> collector -> trunk -> manifold -> card bay
      const localD = clamp((state.drain - rec.drainDelay) / 0.64, 0, 1);
      const portY = cm.portDocY - scrollY;
      const laneOffset = ((i % 7) - 3) * (state.isMobileLayout ? 2.2 : 4.2);
      const highlightRunner = i % 7 === 0;

      if (localD <= 0) {
        sortedCount++;
      } else if (localD < 0.22) {
        const s = easeInOutQuad(localD / 0.22);
        x = rec.tx;
        y = mix(heroTop + rec.ty, collectorY, s);
      } else if (localD < 0.42) {
        const s = easeInOutQuad((localD - 0.22) / 0.20);
        x = mix(rec.tx, trunkX - w * 0.35 + laneOffset, s);
        y = collectorY;
        orangeMix = rec.isDot || highlightRunner ? 0.85 : 0;
      } else if (localD < 0.68) {
        const s = easeInOutQuad((localD - 0.42) / 0.26);
        const targetTrunkY = state.isMobileLayout ? portY : manifoldY;
        x = trunkX - w * 0.35 + laneOffset;
        y = mix(collectorY, targetTrunkY, s);
        orangeMix = rec.isDot || highlightRunner ? 0.9 : 0;
      } else if (localD < 0.86) {
        const s = easeInOutQuad((localD - 0.68) / 0.18);
        if (state.isMobileLayout) {
          x = mix(trunkX, cm.portX, s);
          y = portY;
        } else {
          if (s < 0.65) {
            x = mix(trunkX + laneOffset, cm.portX, s / 0.65);
            y = manifoldY;
          } else {
            x = cm.portX - cm.stripW * 0.5;
            y = mix(manifoldY, portY, (s - 0.65) / 0.35);
          }
        }
        w = mix(rec.w, cm.stripW, s);
        h = mix(rec.h, cm.stripH, s);
        orangeMix = rec.isDot || highlightRunner ? 0.95 : 0;
      } else {
        const s = easeOutCubic((localD - 0.86) / 0.14);
        x = mix(cm.portX - cm.stripW * 0.5, packX, s);
        y = mix(portY, packY, s);
        w = cm.stripW;
        h = cm.stripH;
        orangeMix = rec.isDot ? 1 : (highlightRunner ? (1 - s) * 0.8 : 0);
        if (isDuplicateSlot) {
          alpha = 1 - s;
        } else {
          alpha = 0.94;
        }
        if (s > 0.6) {
          cardPacked[rec.projectIdx]++;
          packedTotal++;
        }
      }
    } else {
      // Intro stream from left edge through intake rail & vertical sort gate
      const localI = clamp((introNorm - rec.introDelay) / 0.58, 0, 1);
      if (localI <= 0) {
        alpha = 0;
      } else if (localI < 0.36) {
        const s = localI / 0.36;
        x = mix(-46, gateX - w * 0.5, s);
        y = intakeY + ((rec.rowIdx % 5) - 2) * 0.8;
        orangeMix = rec.isDot ? 1 : 0.15;
      } else if (localI < 0.60) {
        const s = easeInOutQuad((localI - 0.36) / 0.24);
        x = gateX - w * 0.25;
        y = mix(intakeY, heroTop + rec.ty, s);
        orangeMix = 1; // highlight active sort transition in orange
      } else {
        const s = easeOutCubic((localI - 0.60) / 0.40);
        x = mix(gateX, rec.tx, s);
        y = heroTop + rec.ty;
        orangeMix = rec.isDot ? 1 : Math.max(0, 1 - s * 1.35);
        if (s > 0.85) sortedCount++;
      }
    }

    // Dim records lying underneath the Query Lens card so expanded rows stay crisp
    if (lensRect && alpha > 0.01 && state.lensStrength > 0.1) {
      if (
        x + w > lensRect.x - 4 &&
        x < lensRect.x + lensRect.w + 4 &&
        y + h > lensRect.y - 4 &&
        y < lensRect.y + lensRect.h + 4
      ) {
        alpha *= 1 - 0.92 * state.lensStrength;
      }
    }

    // Also softly highlight records inside the capture reticle
    if (state.lensStrength > 0.15 && state.drain < 0.1 && !rec.isDot) {
      const dx = x + w * 0.5 - state.smoothLensX;
      const dy = y + h * 0.5 - state.smoothLensY;
      if (dx * dx + dy * dy < 32 * 32) {
        orangeMix = Math.max(orangeMix, 0.8 * state.lensStrength);
      }
    }

    if (alpha > 0.01 && activeInstances * FLOATS_PER_INSTANCE + FLOATS_PER_INSTANCE <= data.length) {
      const base = activeInstances * FLOATS_PER_INSTANCE;
      data[base] = x;
      data[base + 1] = y;
      data[base + 2] = w;
      data[base + 3] = h;
      data[base + 4] = rec.atlasRow;
      data[base + 5] = alpha;
      data[base + 6] = orangeMix;
      data[base + 7] = Math.min(1, w / 54);
      activeInstances++;
    }
  }

  // Update active subtle reconciliation pulses along the intake rail
  for (let i = state.pulses.length - 1; i >= 0; i--) {
    const pulse = state.pulses[i];
    pulse.p += dt * 1.1;
    if (pulse.p >= 1) {
      state.pulses.splice(i, 1);
      continue;
    }
    const rec = pulse.rec;
    let px = 0;
    let py = intakeY;
    if (pulse.p < 0.4) {
      px = mix(-24, gateX, pulse.p / 0.4);
    } else if (pulse.p < 0.65) {
      px = gateX;
      py = mix(intakeY, heroTop + rec.ty, (pulse.p - 0.4) / 0.25);
    } else {
      px = mix(gateX, rec.tx, easeOutCubic((pulse.p - 0.65) / 0.35));
      py = heroTop + rec.ty;
    }
    const b = activeInstances * FLOATS_PER_INSTANCE;
    if (b + FLOATS_PER_INSTANCE <= data.length) {
      data[b] = px;
      data[b + 1] = py;
      data[b + 2] = rec.w;
      data[b + 3] = rec.h;
      data[b + 4] = rec.atlasRow;
      data[b + 5] = Math.sin(pulse.p * Math.PI);
      data[b + 6] = 1;
      data[b + 7] = rec.uvRatio;
      activeInstances++;
    }
  }

  renderer.render(data, activeInstances, state.vw, state.vh);
  drawUiOverlay(
    heroTop,
    scrollY,
    intakeY,
    gateX,
    collectorY,
    trunkX,
    manifoldY,
    { x: state.smoothLensX, y: state.smoothLensY },
    matches,
    lensRect
  );

  updateStatusReadout(sortedCount, packedTotal, t);
  if (!reduced) {
    updateCardDomCounters(cardPacked, state.drain > 0.05 && state.drain < 0.96);
  }
}

function setupScroll() {
  if (scrollTrigger) scrollTrigger.kill();
  if (reduced) {
    state.drain = 0;
    return;
  }

  scrollTrigger = ScrollTrigger.create({
    trigger: trackEl,
    start: 'top top',
    endTrigger: workEl,
    end: 'top 18%',
    scrub: true,
    onUpdate(self) {
      state.drain = self.progress;
    },
  });
}

function setupPointer() {
  const onMove = (e) => {
    if (e.pointerType === 'touch') return;
    const heroTop = heroEl.getBoundingClientRect().top;
    const nb = state.nameBox;
    const pad = 44;
    const over =
      e.clientX >= nb.x - pad &&
      e.clientX <= nb.x + nb.w + pad &&
      e.clientY >= heroTop + nb.y - pad &&
      e.clientY <= heroTop + nb.y + nb.h + pad;
    state.pointerOverName = over;
    if (over) {
      state.pointerX = e.clientX;
      state.pointerY = e.clientY;
    }
  };

  const onTouchStart = (e) => {
    const t = e.touches && e.touches[0];
    if (!t) return;
    const heroTop = heroEl.getBoundingClientRect().top;
    const nb = state.nameBox;
    if (
      t.clientX >= nb.x - 24 &&
      t.clientX <= nb.x + nb.w + 24 &&
      t.clientY >= heroTop + nb.y - 24 &&
      t.clientY <= heroTop + nb.y + nb.h + 24
    ) {
      state.pointerX = t.clientX;
      state.pointerY = t.clientY;
      state.smoothLensX = t.clientX;
      state.smoothLensY = t.clientY;
      state.pointerOverName = true;
      state.touchOverrideUntil = state.elapsed + 2.6;
    }
  };

  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerleave', () => {
    state.pointerOverName = false;
  });
  heroEl.addEventListener('touchstart', onTouchStart, { passive: true });
}

async function boot() {
  try {
    await document.fonts.ready;
  } catch {
    // proceed with fallback metrics if font readiness rejects
  }

  atlas = buildRecordAtlas();
  renderer = createLedgerRenderer(glCanvas, atlas.canvas);
  rebuildLayout();
  setupScroll();
  setupPointer();

  // Render frame 0 immediately
  renderFrame(0);

  let resizeTimer = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      rebuildLayout();
      ScrollTrigger.refresh();
      renderFrame(0);
    }, 120);
  });

  if (!reduced) {
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      renderFrame(dt);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  } else {
    // Re-render on scroll under reduced-motion so static packed cards align with viewport
    window.addEventListener('scroll', () => renderFrame(0), { passive: true });
  }

  // Non-intrusive inspection hook for Playwright deterministic screenshots
  window.__ledger = {
    getStats: () => ({
      mode: renderer.mode,
      recordCount: state.records.length,
      projectCounts: [...state.projectCounts],
      drain: state.drain,
      introTime: state.introTime,
      lensStrength: state.lensStrength,
      vw: state.vw,
      vh: state.vh,
    }),
    setIntroTime: (sec) => {
      if (sec === null || sec === undefined) {
        state.manualTimeOverride = null;
      } else {
        state.introTime = sec;
        state.manualTimeOverride = sec;
      }
      renderFrame(0);
    },
    setPointerOnName: (nx = 0.45, ny = 0.45) => {
      const heroTop = heroEl.getBoundingClientRect().top;
      state.pointerX = state.nameBox.x + state.nameBox.w * nx;
      state.pointerY = heroTop + state.nameBox.y + state.nameBox.h * ny;
      state.smoothLensX = state.pointerX;
      state.smoothLensY = state.pointerY;
      state.pointerOverName = true;
      state.lensStrength = 1;
      renderFrame(0);
    },
  };
}

boot();
