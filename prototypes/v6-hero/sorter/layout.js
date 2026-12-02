// THE SORTER — layout and textures.
// Rasterises the name in Geist and turns every filled cell into one record card's home slot.

export const PROJECTS = [
  { name: 'AdvanCare', role: 'Community healthcare', plat: 'Web, Android, iOS', img: 'advancare' },
  { name: 'MedCore', role: 'Hospital billing', plat: 'Web, Android, iOS', img: 'medcore' },
  { name: 'SERVIO', role: 'Local services', plat: 'Web, Android, iOS', img: 'servio' },
  { name: 'MedRec', role: 'Personal health records', plat: 'Web, Android, iOS', img: 'medrec' },
  { name: 'Mulat Media', role: 'Student publishing', plat: 'Web', img: 'mulat' },
];

const FONT = (px) => `600 ${px}px Geist, ui-sans-serif, system-ui, sans-serif`;

/**
 * @param {string[]} lines   name split into display lines (last line gets the dot)
 * @param {number} cols      cells across the widest line
 * @param {number} worldW    world width of the widest line
 * @param {number} cellAspect cell height / cell width
 */
export function sampleName(lines, cols, worldW, cellAspect) {
  const pc = 8; // canvas px per cell (horizontal)
  const probe = document.createElement('canvas').getContext('2d');
  probe.font = FONT(200);
  probe.letterSpacing = '-6px';
  const widths = lines.map((l) => probe.measureText(l).width);
  const dotW200 = 200 * 0.2;
  const widest = Math.max(...widths.map((w, i) => w + (i === lines.length - 1 ? dotW200 + 200 * 0.05 : 0)));
  const F = (200 * cols * pc) / widest;
  const m = probe.measureText('MJlbdO');
  const asc = (m.actualBoundingBoxAscent / 200) * F;
  const desc = (Math.max(0, probe.measureText('J').actualBoundingBoxDescent) / 200) * F;
  const lineH = asc + desc + F * 0.14;
  const cw = cols * pc;
  const ch = Math.ceil(lineH * lines.length);
  const cv = document.createElement('canvas');
  cv.width = cw + pc * 2; cv.height = ch + pc * 2;
  const ctx = cv.getContext('2d', { willReadFrequently: true });
  ctx.font = FONT(F);
  ctx.letterSpacing = `${(-6 / 200) * F}px`;
  ctx.fillStyle = '#000';
  ctx.textBaseline = 'alphabetic';
  const baselines = lines.map((_, i) => pc + asc + i * lineH);
  lines.forEach((l, i) => ctx.fillText(l, pc, baselines[i]));
  const img = ctx.getImageData(0, 0, cv.width, cv.height).data;
  const alpha = (x, y) => {
    const xi = Math.min(cv.width - 1, Math.max(0, x | 0)), yi = Math.min(cv.height - 1, Math.max(0, y | 0));
    return img[(yi * cv.width + xi) * 4 + 3] / 255;
  };

  const cellPxH = pc * cellAspect;
  const w = worldW / cols;           // world per cell (x)
  const h = w * cellAspect;          // world per cell (y)
  const pxToWorld = w / pc;
  const cards = [];
  const words = [];
  lines.forEach((line, li) => {
    const top = baselines[li] - asc - cellPxH * 0.5;
    const bottom = baselines[li] + desc;
    const rows = Math.ceil((bottom - top) / cellPxH);
    // word extents along the line (for annotations)
    const parts = line.split(' ');
    let cursor = pc;
    const spaceW = ctx.measureText(' ').width;
    const wordSpans = parts.map((p) => {
      const ww = ctx.measureText(p).width;
      const span = { text: p, x0: cursor, x1: cursor + ww };
      cursor += ww + spaceW;
      return span;
    });
    wordSpans.forEach((s) => words.push({ text: s.text, line: li, x0: s.x0, x1: s.x1, ids: [] }));
    const firstWord = words.length - wordSpans.length;
    for (let c = 0; c < cols + 2; c++) {
      for (let r = 0; r < rows; r++) {
        const x0 = pc * 0.5 + c * pc, y0 = top + r * cellPxH;
        let s = 0;
        for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) s += alpha(x0 + (a + 0.5) * pc / 3, y0 + (b + 0.5) * cellPxH / 3);
        if (s / 9 < 0.5) continue;
        const cx = x0 + pc * 0.5, cy = y0 + cellPxH * 0.5;
        let wi = firstWord;
        wordSpans.forEach((sp, k) => { if (cx >= sp.x0 - pc && cx <= sp.x1 + pc) wi = firstWord + k; });
        const id = cards.length;
        cards.push({ px: cx, py: cy, col: c, row: rows - 1 - r, line: li, word: wi });
        words[wi].ids.push(id);
      }
    }
  });

  // the dot: one orange card standing on the last line's baseline
  const last = lines.length - 1;
  const dotSize = F * 0.2;
  // place the dot after the last line's real ink (measured from pixels, not font metrics)
  let inkRight = pc;
  const lt = Math.max(0, Math.floor(baselines[last] - asc)), lb = Math.min(cv.height - 1, Math.ceil(baselines[last]));
  for (let x = cv.width - 1; x > 0 && inkRight === pc; x--) {
    for (let y = lt; y <= lb; y += 2) if (alpha(x, y) > 0.5) { inkRight = x; break; }
  }
  const dotX = inkRight + F * 0.07 + dotSize / 2;
  const dotY = baselines[last] - dotSize / 2;

  const cx0 = pc + (cols * pc) / 2;
  const cy0 = pc + ch / 2;
  const toW = (px, py) => [(px - cx0) * pxToWorld, -(py - cy0) * pxToWorld];
  cards.forEach((c) => { [c.x, c.y] = toW(c.px, c.py); });
  words.forEach((wd) => {
    const li = wd.line;
    const [xa, ya] = toW(wd.x0, baselines[li] - asc);
    const [xb, yb] = toW(wd.x1, baselines[li]);
    Object.assign(wd, { wx0: xa, wx1: xb, wyTop: ya, wyBot: yb });
  });
  const [dx, dy] = toW(dotX, dotY);
  const minY = Math.min(...cards.map((c) => c.y)) - h * 0.5;
  const maxY = Math.max(...cards.map((c) => c.y)) + h * 0.5;
  return {
    cards, words,
    dot: { x: dx, y: dy, s: dotSize * pxToWorld },
    cellW: w, cellH: h,
    minY, maxY,
    minX: Math.min(...cards.map((c) => c.x)) - w * 0.5, maxX: Math.max(dx + (dotSize * pxToWorld) / 2, Math.max(...cards.map((c) => c.x)) + w * 0.5),
  };
}

/** Portrait record-card face: u across the short side, v along the long side. */
export function makeCardTexture(size = 1) {
  const L = Math.round(640 * size), S = Math.round(288 * size);
  const land = document.createElement('canvas');
  land.width = L; land.height = S;
  const g = land.getContext('2d');
  g.clearRect(0, 0, L, S);
  const cols = 40, rows = 12;
  const mx = L * 0.035, my = S * 0.06;
  const cw = (L - mx * 2) / cols, rh = (S - my * 2) / rows;
  g.fillStyle = 'rgba(120, 112, 98, 0.85)';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `400 ${Math.round(rh * 0.62)}px 'Geist Mono', ui-monospace, monospace`;
  for (let r = 2; r < rows; r++) {
    for (let c = 0; c < cols; c++) g.fillText(String(r - 2), mx + (c + 0.5) * cw, my + (r + 0.5) * rh);
  }
  // column numbers along the lower margin and a printed ruling under the header rows
  g.font = `400 ${Math.round(rh * 0.38)}px 'Geist Mono', ui-monospace, monospace`;
  g.fillStyle = 'rgba(120, 112, 98, 0.7)';
  for (let c = 0; c < cols; c += 1) g.fillText(String(c + 1), mx + (c + 0.5) * cw, S - my * 0.45);
  g.fillRect(mx, my + rh * 2 - 1, L - mx * 2, 1.2);
  // one orange-free accent: a faint ink header band
  g.fillStyle = 'rgba(15, 16, 18, 0.08)';
  g.fillRect(mx, my, cw * 6, rh * 1.6);
  // rotate into portrait (u = short side)
  const out = document.createElement('canvas');
  out.width = S; out.height = L;
  const o = out.getContext('2d');
  o.translate(S, 0);
  o.rotate(Math.PI / 2);
  o.drawImage(land, 0, 0);
  return out;
}

/** Five project faces stacked vertically, project 0 at the bottom (GL v = 0 after the flip). */
export async function makeProjectAtlas(tileW, imgSize) {
  const tileH = Math.round(tileW * 9 / 16);
  const cv = document.createElement('canvas');
  cv.width = tileW; cv.height = tileH * 5;
  const g = cv.getContext('2d');
  const imgs = await Promise.all(PROJECTS.map((p) => new Promise((res) => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = imgSize === 'intro' ? `/assets/images/projects/intro-${p.img}.webp` : `/assets/images/projects/${p.img}-1-1600.webp`;
  })));
  PROJECTS.forEach((p, i) => {
    const y = (4 - i) * tileH;
    g.fillStyle = '#E8E5DD';
    g.fillRect(0, y, tileW, tileH);
    const pad = tileW * 0.03;
    const head = tileH * 0.11;
    // punched header row
    g.fillStyle = '#4A4B4E';
    for (let k = 0; k < 40; k++) {
      if ((k * 7 + i * 3) % 5 === 0) g.fillRect(pad + k * (tileW - pad * 2) / 40 + 2, y + pad * 0.6, (tileW - pad * 2) / 40 * 0.5, head * 0.34);
    }
    g.fillStyle = '#0F1012';
    g.font = `500 ${Math.round(head * 0.38)}px 'Geist Mono', ui-monospace, monospace`;
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.fillText(`${String(i + 1).padStart(2, '0')} / 05`, pad, y + head * 0.78);
    g.textAlign = 'right';
    g.fillText(p.name.toUpperCase(), tileW - pad, y + head * 0.78);
    const ix = pad, iy = y + head * 1.15, iw = tileW - pad * 2, ih = tileH - head * 1.15 - pad;
    const im = imgs[i];
    if (im) {
      const s = Math.max(iw / im.width, ih / im.height);
      const sw = iw / s, sh = ih / s;
      g.drawImage(im, (im.width - sw) / 2, 0, sw, sh, ix, iy, iw, ih);
    } else {
      g.fillStyle = '#D5D7DA';
      g.fillRect(ix, iy, iw, ih);
    }
    g.strokeStyle = 'rgba(15,16,18,0.25)';
    g.lineWidth = 1;
    g.strokeRect(ix + 0.5, iy + 0.5, iw - 1, ih - 1);
  });
  return cv;
}
