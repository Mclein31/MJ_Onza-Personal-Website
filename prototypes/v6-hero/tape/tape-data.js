// Tape data: a 5x7 dot-matrix font, the hole-mask canvas (one texel per hole cell)
// and the five project card faces, all drawn with canvas 2D.

export const PROJECTS = [
  { name: 'AdvanCare', field: 'Community healthcare', platforms: 'Web · Android · iOS', img: '/assets/images/projects/intro-advancare.webp' },
  { name: 'MedCore', field: 'Hospital billing', platforms: 'Web · Android · iOS', img: '/assets/images/projects/intro-medcore.webp' },
  { name: 'SERVIO', field: 'Local services', platforms: 'Web · Android · iOS', img: '/assets/images/projects/intro-servio.webp' },
  { name: 'MedRec', field: 'Personal health records', platforms: 'Web · Android · iOS', img: '/assets/images/projects/intro-medrec.webp' },
  { name: 'Mulat Media', field: 'Student publishing', platforms: 'Web', img: '/assets/images/projects/intro-mulat.webp' },
];

// 7 rows each, '#' = hole. Variable width.
const GLYPHS = {
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  c: ['....', '....', '.###', '#...', '#...', '#...', '.###'],
  L: ['#...', '#...', '#...', '#...', '#...', '#...', '####'],
  e: ['.....', '.....', '.###.', '#...#', '#####', '#....', '.####'],
  i: ['#', '.', '#', '#', '#', '#', '#'],
  n: ['.....', '.....', '####.', '#...#', '#...#', '#...#', '#...#'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  z: ['.....', '.....', '#####', '...#.', '..#..', '.#...', '#####'],
  a: ['.....', '.....', '.###.', '....#', '.####', '#...#', '.####'],
  '.': ['.', '.', '.', '.', '.', '.', 'o'],
  ' ': ['..', '..', '..', '..', '..', '..', '..'],
};

// glyph row -> tape cell (cell 0 and 9 are margins, cell 4 is the sprocket track)
const ROW_CELL = [1, 2, 3, 5, 6, 7, 8];
export const COLS = 2048;
export const CELLS = 10;

/** Lay a string out as columns: [{bits:[7], orange:[7]}] plus each char's centre column. */
function layoutText(text) {
  const cols = [];
  const chars = [];
  [...text].forEach((ch, idx) => {
    const g = GLYPHS[ch];
    if (!g) return;
    if (idx > 0) cols.push(null); // 1-column gap
    const w = g[0].length;
    const start = cols.length;
    for (let x = 0; x < w; x++) {
      const bits = [], orange = [];
      for (let y = 0; y < 7; y++) { const c = g[y][x]; bits.push(c === '#' ? 1 : 0); orange.push(c === 'o' ? 1 : 0); }
      cols.push({ bits, orange, ch });
    }
    chars.push({ ch, center: start + (w - 1) / 2 });
  });
  return { cols, chars };
}

const FILLER = 'I BUILD FULL-STACK APPS AND TRAIN IN DATA ENGINEERING. OPEN TO DATA ENGINEERING INTERNSHIPS. ADVANCARE MEDCORE SERVIO MEDREC MULAT MEDIA. ';

/**
 * Build the hole mask. placements: [{ text, center }] with center in columns (paper coordinate / pitch).
 * Returns { canvas, info(col) -> {value, ch}, chars:[{ch, col, line}] }.
 */
export function buildMask(placements) {
  const data = new Uint8ClampedArray(COLS * CELLS * 4);
  const colVal = new Int16Array(COLS).fill(-1); // byte shown in readout
  const colCh = new Array(COLS).fill('');
  const used = new Uint8Array(COLS);
  const mod = (c) => ((c % COLS) + COLS) % COLS;
  const set = (col, cell, ch) => { const i = (cell * COLS + mod(col)) * 4; data[i + ch] = 255; data[i + 3] = 255; };
  const chars = [];

  placements.forEach((p, line) => {
    const { cols, chars: cc } = layoutText(p.text);
    const start = Math.round(p.center - cols.length / 2);
    for (let x = -12; x < cols.length + 12; x++) used[mod(start + x)] = 1; // blank leader around the name
    cols.forEach((col, x) => {
      if (!col) return;
      let v = 0;
      for (let y = 0; y < 7; y++) {
        if (col.bits[y]) { set(start + x, ROW_CELL[y], 0); v |= 1 << (6 - y); }
        if (col.orange[y]) { set(start + x, ROW_CELL[y], 1); v |= 1 << (6 - y); }
      }
      colVal[mod(start + x)] = v; colCh[mod(start + x)] = col.ch;
    });
    cc.forEach((c) => chars.push({ ch: c.ch, col: start + c.center, line }));
  });

  // ASCII filler with the odd blank leader, as on a real tape
  let k = 0;
  for (let col = 0; col < COLS; col++) {
    if (used[col]) continue;
    const ch = FILLER[k % FILLER.length]; k++;
    if (ch === ' ') { continue; }
    const v = ch.charCodeAt(0) & 127;
    for (let y = 0; y < 7; y++) if (v & (1 << (6 - y))) set(col, ROW_CELL[y], 0);
    colVal[col] = v; colCh[col] = ch;
  }
  // sprocket track (blue channel), every column
  for (let col = 0; col < COLS; col++) set(col, 4, 2);

  const canvas = document.createElement('canvas');
  canvas.width = COLS; canvas.height = CELLS;
  canvas.getContext('2d').putImageData(new ImageData(data, COLS, CELLS), 0, 0);
  return {
    canvas,
    chars,
    info(col) { const c = mod(col); return { value: colVal[c], ch: colCh[c] }; },
  };
}

function loadImage(src) {
  return new Promise((res) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = src; });
}

/**
 * Draw the five card faces into one atlas (tiles stacked vertically).
 * tileW x tileH is the card as seen on screen (landscape on phones, portrait on desktop).
 * Alpha = printed coverage; the shader keeps paper where alpha is 0.
 */
export async function buildCards(tileW, tileH) {
  await Promise.all([
    document.fonts.load('600 40px Geist'), document.fonts.load('400 20px Geist'), document.fonts.load('400 16px "Geist Mono"'),
  ]).catch(() => {});
  const imgs = await Promise.all(PROJECTS.map((p) => loadImage(p.img)));
  const canvas = document.createElement('canvas');
  canvas.width = tileW; canvas.height = tileH * 5;
  const ctx = canvas.getContext('2d');
  const ink = '#0F1012', ink2 = 'rgba(15,16,18,0.62)';
  const landscape = tileW > tileH;

  PROJECTS.forEach((p, i) => {
    ctx.save();
    ctx.translate(0, i * tileH);
    const u = tileW / 100; // 1 unit = 1% of width
    const pad = landscape ? tileH * 0.13 : u * 7;
    const top = landscape ? pad : tileH * 0.11; // clear of the sprocket track

    // image
    let ix, iy, iw, ih;
    if (landscape) { ih = tileH - top - pad; iw = ih * 16 / 9; ix = pad; iy = top; }
    else { iw = tileW - pad * 2; ih = iw * 9 / 16; ix = pad; iy = top + u * 9; }
    const im = imgs[i];
    if (im) {
      ctx.save();
      ctx.beginPath(); ctx.rect(ix, iy, iw, ih); ctx.clip();
      const s = Math.max(iw / im.width, ih / im.height);
      ctx.drawImage(im, ix + (iw - im.width * s) / 2, iy + (ih - im.height * s) / 2, im.width * s, im.height * s);
      ctx.restore();
    } else { ctx.fillStyle = 'rgba(15,16,18,0.08)'; ctx.fillRect(ix, iy, iw, ih); }
    ctx.strokeStyle = 'rgba(15,16,18,0.5)'; ctx.lineWidth = Math.max(1, u * 0.25); ctx.strokeRect(ix, iy, iw, ih);

    const num = String(i + 1).padStart(2, '0');
    if (landscape) {
      const tx = ix + iw + pad * 0.9, tw = tileW - tx - pad - tileW * 0.05;
      ctx.fillStyle = ink2; ctx.font = `400 ${tileH * 0.07}px "Geist Mono"`; ctx.textBaseline = 'top';
      ctx.fillText(`${num} / 05`, tx, top);
      ctx.textAlign = 'right'; ctx.fillText('2026', tx + tw, top); ctx.textAlign = 'left';
      ctx.fillStyle = ink; ctx.font = `600 ${tileH * 0.17}px Geist`;
      ctx.fillText(p.name, tx, top + tileH * 0.16, tw);
      ctx.fillStyle = ink2; ctx.font = `400 ${tileH * 0.085}px Geist`;
      ctx.fillText(p.field, tx, top + tileH * 0.37, tw);
      ctx.font = `400 ${tileH * 0.065}px "Geist Mono"`;
      ctx.fillText(p.platforms.toUpperCase(), tx, top + tileH * 0.52, tw);
      if (i === 0) { ctx.fillStyle = '#FF4F00'; ctx.beginPath(); ctx.arc(tx + tw - tileH * 0.04, top + tileH * 0.56, tileH * 0.03, 0, Math.PI * 2); ctx.fill(); }
    } else {
      const tx = pad, tw = tileW - pad * 2;
      ctx.fillStyle = ink2; ctx.font = `400 ${u * 3.6}px "Geist Mono"`; ctx.textBaseline = 'top';
      ctx.fillText(`${num} / 05`, tx, top);
      ctx.textAlign = 'right'; ctx.fillText('2026', tx + tw, top); ctx.textAlign = 'left';
      let y = iy + ih + u * 7;
      ctx.fillStyle = ink; ctx.font = `600 ${u * 10}px Geist`;
      ctx.fillText(p.name, tx, y, tw); y += u * 13.5;
      ctx.fillStyle = ink2; ctx.font = `400 ${u * 4.8}px Geist`;
      ctx.fillText(p.field, tx, y, tw); y += u * 8;
      ctx.font = `400 ${u * 3.4}px "Geist Mono"`;
      ctx.fillText(p.platforms.toUpperCase(), tx, y, tw);
      // index punched as a small dot row at the foot of the card
      const by = tileH - pad * 0.9;
      for (let b = 0; b < 5; b++) {
        ctx.fillStyle = b === i ? '#FF4F00' : 'rgba(15,16,18,0.22)';
        ctx.beginPath(); ctx.arc(tx + u * 1.4 + b * u * 4.2, by, u * 1.2, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  });
  return canvas;
}
