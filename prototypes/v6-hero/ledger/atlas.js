// Deterministic data-engineering record generator, monospace texture atlas,
// and letterform row sampler for THE LEDGER.

export const PROJECTS = [
  { key: 'advancare', label: 'AdvanCare', prefix: 'rec', statuses: ['ok', 'sync', 'ack', '200'] },
  { key: 'medcore',   label: 'MedCore',   prefix: 'tx',  statuses: ['200', 'ok', 'ded', 'clr'] },
  { key: 'servio',    label: 'SERVIO',    prefix: 'evt', statuses: ['geo', 'ok', 'eta', '200'] },
  { key: 'medrec',    label: 'MedRec',    prefix: 'doc', statuses: ['qr', 'ok', 'enc', '200'] },
  { key: 'mulat',     label: 'Mulat',     prefix: 'pub', statuses: ['rls', 'ok', 'pub', '200'] },
];

export const ATLAS_W = 1024;
export const ATLAS_H = 1024;
export const ATLAS_ROWS = 64;
export const ATLAS_ROW_H = ATLAS_H / ATLAS_ROWS; // 16px

function createRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates 64 realistic mono ledger records across the 5 portfolio projects.
 */
export function generateRecordCatalog() {
  const rng = createRng(20261130);
  const catalog = [];
  for (let i = 0; i < ATLAS_ROWS; i++) {
    const projectIdx = i % PROJECTS.length;
    const proj = PROJECTS[projectIdx];
    const num = 104 + Math.floor(rng() * 880) + i * 17;
    const id = `${proj.prefix}_${String(num).padStart(4, '0')}`;
    const day = 30 - (i % 26);
    const date = `2026-11-${String(day).padStart(2, '0')}`;
    const status = proj.statuses[i % proj.statuses.length];
    const highlightField = (i + projectIdx) % 4; // 0:id, 1:date, 2:proj, 3:status
    const text = `${id} · ${date} · ${proj.key} · ${status}`;
    catalog.push({
      row: i,
      projectIdx,
      id,
      date,
      proj: proj.key,
      status,
      highlightField,
      text,
      parts: [id, ' · ', date, ' · ', proj.key, ' · ', status],
    });
  }
  return catalog;
}

/**
 * Renders the 64-row monochrome alpha/density texture atlas.
 * White ink on transparent background so WebGL/2D can tint to #0F1012 or #FF4F00 cleanly.
 */
export function buildRecordAtlas() {
  const catalog = generateRecordCatalog();
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = ATLAS_H;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, ATLAS_W, ATLAS_H);
  ctx.font = '500 13px "Geist Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textBaseline = 'alphabetic';

  for (let i = 0; i < ATLAS_ROWS; i++) {
    const rec = catalog[i];
    const y0 = i * ATLAS_ROW_H;
    const repeat = `${rec.text}   ·   ${rec.text}   ·   ${rec.text}`;
    const measuredW = Math.min(ATLAS_W - 8, Math.ceil(ctx.measureText(repeat).width));

    // Subtle internal ink backing gives settled letterforms rich #0F1012 density
    // while keeping crisp monospace character edges and clear horizontal row gaps.
    ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
    ctx.fillRect(1, y0 + 2, measuredW, 11);

    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(repeat, 2, y0 + 12.5);
    rec.sampleSpanPx = Math.min(ATLAS_W, Math.ceil(ctx.measureText(rec.text).width) + 12);
  }

  return { canvas, catalog };
}

/**
 * Samples the computed DOM <h1> glyphs into discrete horizontal monospace record strips.
 * Returns { records, nameBox, dotBox, projectCounts } in hero-local CSS pixel coordinates.
 */
export function sampleNameRecords(nameEl, heroEl, catalog, isCompact) {
  const heroRect = heroEl.getBoundingClientRect();
  const nameRect = nameEl.getBoundingClientRect();

  const offLeft = nameRect.left - heroRect.left;
  const offTop = nameRect.top - heroRect.top;
  const W = Math.max(4, Math.ceil(nameRect.width));
  const H = Math.max(4, Math.ceil(nameRect.height));

  const cs = getComputedStyle(nameEl);
  const fontSize = parseFloat(cs.fontSize) || 120;
  const fontWeight = cs.fontWeight || '700';
  const fontFamily = cs.fontFamily || '"Geist", sans-serif';

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = W;
  maskCanvas.height = H;
  const ctx = maskCanvas.getContext('2d', { willReadFrequently: true });
  ctx.clearRect(0, 0, W, H);
  ctx.font = `${fontWeight} ${fontSize}px ${fontFamily}`;
  ctx.textBaseline = 'alphabetic';

  const metrics = ctx.measureText('Hg');
  const fontAscent = metrics.fontBoundingBoxAscent ?? fontSize * 0.79;
  const fontDescent = metrics.fontBoundingBoxDescent ?? fontSize * 0.21;
  const emH = fontAscent + fontDescent;

  // Measure every glyph via Range for exact CSS kerning/letter-spacing alignment.
  const range = document.createRange();
  const dotEl = nameEl.querySelector('[data-dot]');
  let dotBox = null;

  const drawTextNode = (node, isDot) => {
    const str = node.textContent;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === ' ' || ch === '\n' || ch === '\t') continue;
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const r = range.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;

      const x = r.left - nameRect.left;
      const boxTop = r.top - nameRect.top;
      const baseline = boxTop + (r.height - emH) * 0.5 + fontAscent;

      // Paint body glyphs in R=255, dot glyph in G=255 so we separate them cleanly.
      ctx.fillStyle = isDot ? 'rgb(0, 255, 0)' : 'rgb(255, 0, 0)';
      ctx.fillText(ch, x, baseline);

      if (isDot) {
        dotBox = {
          x: offLeft + x,
          y: offTop + boxTop,
          w: r.width,
          h: r.height,
        };
      }
    }
  };

  const walk = (el, inDot) => {
    for (const child of el.childNodes) {
      if (child.nodeType === 3) {
        drawTextNode(child, inDot);
      } else if (child.nodeType === 1) {
        walk(child, inDot || child === dotEl);
      }
    }
  };
  walk(nameEl, false);

  const img = ctx.getImageData(0, 0, W, H).data;
  const targetMax = isCompact ? 820 : 2300;
  const targetMin = isCompact ? 540 : 1550;
  let rowStep = isCompact ? 3.5 : 3.9;

  const extractAtStep = (step) => {
    const list = [];
    const rng = createRng(1337 + Math.round(W));
    const stripGap = isCompact ? 1.2 : 1.4;
    const minStripW = isCompact ? 9 : 11;
    const maxStripW = isCompact ? 19 : 25;
    const stripH = Math.max(2.2, step - (isCompact ? 0.9 : 1.05));

    let rowIdx = 0;
    for (let y = 1; y < H - 1; y += step, rowIdx++) {
      const py = Math.min(H - 1, Math.round(y + step * 0.35));
      const rowOffset = py * W * 4;

      // Scan runs for both body (R) and dot (G)
      let x = 0;
      while (x < W) {
        const idx = rowOffset + x * 4;
        const rVal = img[idx];
        const gVal = img[idx + 1];
        const aVal = img[idx + 3];
        if (aVal < 78 || (rVal < 60 && gVal < 60)) {
          x++;
          continue;
        }
        const isDot = gVal > rVal ? 1 : 0;
        const runStart = x;
        while (x < W) {
          const i2 = rowOffset + x * 4;
          const a2 = img[i2 + 3];
          const dot2 = img[i2 + 1] > img[i2] ? 1 : 0;
          if (a2 < 78 || dot2 !== isDot) break;
          x++;
        }
        const runW = x - runStart;
        if (runW < (isDot ? 3 : 5)) continue;

        let cursor = runStart;
        while (cursor < x) {
          const rem = x - cursor;
          let sw = minStripW + rng() * (maxStripW - minStripW);
          if (rem <= maxStripW + 4) {
            sw = rem;
          } else if (rem - sw < 8) {
            sw = rem * 0.52;
          }
          const clampedW = Math.max(isDot ? 3.5 : 6, Math.min(rem, sw - (cursor + sw < x ? stripGap : 0)));
          if (clampedW >= (isDot ? 3.5 : 5.5)) {
            const tx = offLeft + cursor;
            const ty = offTop + y;
            list.push({
              tx,
              ty,
              w: clampedW,
              h: stripH,
              rowIdx,
              isDot,
              atlasRow: Math.floor(rng() * ATLAS_ROWS),
              projectIdx: 0,
              drainOrder: 0,
              slotCol: 0,
              slotRow: 0,
              introDelay: 0,
              streamLane: rowIdx,
              uvRatio: Math.min(1, clampedW / 54),
              pulse: 0,
            });
          }
          cursor += sw;
        }
      }
    }
    return list;
  };

  let records = extractAtStep(rowStep);
  let tries = 0;
  while (records.length > targetMax && tries < 8) {
    rowStep *= 1.12;
    records = extractAtStep(rowStep);
    tries++;
  }
  while (records.length < targetMin && rowStep > 2.4 && tries < 8) {
    rowStep *= 0.86;
    records = extractAtStep(rowStep);
    tries++;
  }

  // Compute name bounding box from actual records
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const r of records) {
    if (r.tx < minX) minX = r.tx;
    if (r.ty < minY) minY = r.ty;
    if (r.tx + r.w > maxX) maxX = r.tx + r.w;
    if (r.ty + r.h > maxY) maxY = r.ty + r.h;
  }
  if (!Number.isFinite(minX)) {
    minX = offLeft; minY = offTop; maxX = offLeft + W; maxY = offTop + H;
  }
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);

  // Assign deterministic project partition (0..4) + intro/drain timings.
  const rng = createRng(90210);
  const projectCounts = [0, 0, 0, 0, 0];
  const orderIndices = records.map((_, idx) => idx);
  // Deterministic shuffle so all 5 projects pull evenly across the full name
  for (let i = orderIndices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = orderIndices[i];
    orderIndices[i] = orderIndices[j];
    orderIndices[j] = tmp;
  }

  for (let k = 0; k < orderIndices.length; k++) {
    const rec = records[orderIndices[k]];
    const pIdx = k % PROJECTS.length;
    rec.projectIdx = pIdx;
    rec.atlasRow = (rec.atlasRow - (rec.atlasRow % PROJECTS.length) + pIdx + ATLAS_ROWS) % ATLAS_ROWS;
    rec.slotIndex = projectCounts[pIdx];
    projectCounts[pIdx]++;

    const nx = (rec.tx - minX) / spanX;
    const ny = (rec.ty - minY) / spanY;
    // Left-to-right + slight row wave for intro sort
    rec.introDelay = Math.min(0.42, nx * 0.28 + ny * 0.08 + rng() * 0.06);
    // Drain starts from bottom/right slightly earlier into collector rail
    rec.drainDelay = Math.min(0.36, (1 - ny) * 0.20 + nx * 0.09 + rng() * 0.07);
    rec.catalog = catalog[rec.atlasRow];
  }

  return {
    records,
    projectCounts,
    nameBox: { x: minX, y: minY, w: spanX, h: spanY },
    dotBox: dotBox || { x: maxX - 18, y: maxY - 18, w: 18, h: 18 },
    rowStep,
  };
}
