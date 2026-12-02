// Builds the plate's material map on 2D canvases and packs it into one RGBA texture:
//   R = height (1 = plate top, lower = cut), G = orange enamel inlay,
//   B = black paint infill (fine markings), A = plate coverage.

const gray = (v) => {
  const c = Math.round(Math.max(0, Math.min(1, v)) * 255);
  return `rgb(${c},${c},${c})`;
};

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

function seeded(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

export function buildMap(L, scale) {
  const W = Math.max(2, Math.round(L.pw * scale));
  const H = Math.max(2, Math.round(L.ph * scale));
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
    x.setTransform(scale, 0, 0, scale, 0, 0);
    x.lineJoin = 'round'; x.lineCap = 'butt';
    return x;
  };
  const h = mk(), g = mk(), b = mk(), a = mk();
  const canBlur = 'filter' in h;
  const { pw, ph, radius: r, narrow } = L;

  // Coverage + outer machined chamfer (rounded edge falling off to 0.35).
  a.fillStyle = '#fff'; rr(a, 0, 0, pw, ph, r); a.fill();
  const edge = narrow ? 3 : 4.5, N = 7;
  for (let i = 0; i <= N; i++) {
    const k = i / N, ins = edge * k;
    h.fillStyle = gray(0.35 + 0.65 * Math.sqrt(k));
    rr(h, ins, ins, pw - 2 * ins, ph - 2 * ins, Math.max(1, r - ins)); h.fill();
  }

  // Shared helpers: shallow, paint-filled markings go into both H and B.
  const MARK_H = 0.78;
  const mark = (fn) => {
    h.save(); fn(h, gray(MARK_H)); h.restore();
    b.save(); fn(b, '#fff'); b.restore();
  };
  const monoFont = (px, w = 500) => `${w} ${px}px "Geist Mono", ui-monospace, monospace`;
  const spaced = (ctx, text, x, y, px, track, align = 'left') => {
    // Manual tracking so it works where ctx.letterSpacing is unsupported.
    ctx.font = monoFont(px);
    const widths = [...text].map((c) => ctx.measureText(c).width + track);
    const total = widths.reduce((s, w) => s + w, 0) - track;
    let cx = align === 'right' ? x - total : align === 'center' ? x - total / 2 : x;
    [...text].forEach((c, i) => { ctx.fillText(c, cx, y); cx += widths[i]; });
  };

  // Parting groove inset from the edge.
  const gi = L.groove;
  h.save(); h.strokeStyle = gray(0.6); h.lineWidth = 1.1; rr(h, gi, gi, pw - 2 * gi, ph - 2 * gi, Math.max(1, r - gi * 0.5)); h.stroke(); h.restore();
  h.save(); h.strokeStyle = gray(1.0); h.lineWidth = 0.6; rr(h, gi + 1, gi + 1, pw - 2 * gi - 2, ph - 2 * gi - 2, Math.max(1, r - gi * 0.5)); h.stroke(); h.restore();

  // Countersunk slotted screws between the edge and the groove (wide plates only).
  if (!narrow) {
    const rnd = seeded(531);
    const rs = Math.max(4.5, gi * 0.26), c0 = gi * 0.5;
    [[c0, c0], [pw - c0, c0], [c0, ph - c0], [pw - c0, ph - c0]].forEach(([x, y]) => {
      const cs = h.createRadialGradient(x, y, rs * 0.7, x, y, rs * 1.45);
      cs.addColorStop(0, gray(0.5)); cs.addColorStop(1, gray(1));
      h.fillStyle = cs; h.beginPath(); h.arc(x, y, rs * 1.45, 0, Math.PI * 2); h.fill();
      const dome = h.createRadialGradient(x - rs * 0.25, y - rs * 0.25, 0, x, y, rs);
      dome.addColorStop(0, gray(0.97)); dome.addColorStop(1, gray(0.78));
      h.fillStyle = dome; h.beginPath(); h.arc(x, y, rs, 0, Math.PI * 2); h.fill();
      const ang = rnd() * Math.PI;
      h.save(); h.translate(x, y); h.rotate(ang);
      h.fillStyle = gray(0.42); h.fillRect(-rs * 0.92, -rs * 0.15, rs * 1.84, rs * 0.3);
      h.restore();
    });
  }

  // ── Name: engraved with a stepped chamfer down to a dark floor. ──
  const FLOOR = 0.2;
  const steps = 8;
  const cw = L.fs * 0.042; // chamfer width
  h.save();
  h.font = L.font; h.textBaseline = 'alphabetic';
  if (canBlur) h.filter = `blur(${(0.35 * scale).toFixed(2)}px)`;
  for (let i = steps; i >= 1; i--) {
    const k = i / steps;
    h.lineWidth = 2 * cw * k;
    h.strokeStyle = gray(FLOOR + (1 - FLOOR) * Math.pow(k, 0.85));
    h.fillStyle = h.strokeStyle;
    L.glyphs.forEach((ch) => { if (!ch.dot) h.strokeText(ch.c, ch.x, ch.baseline); });
  }
  h.fillStyle = gray(FLOOR);
  L.glyphs.forEach((ch) => { if (!ch.dot) h.fillText(ch.c, ch.x, ch.baseline); });
  h.restore();

  // Orange dot: a round enamel inlay set slightly below the surface.
  const dot = L.glyphs.find((c) => c.dot);
  if (dot) {
    const { bx, by, bw, bh } = dot;
    const rim = cw * 0.7;
    h.save();
    h.fillStyle = gray(0.55); rr(h, bx - rim, by - rim, bw + 2 * rim, bh + 2 * rim, 1.5); h.fill();
    h.fillStyle = gray(0.82); rr(h, bx, by, bw, bh, 1); h.fill();
    h.restore();
    g.fillStyle = '#fff'; rr(g, bx, by, bw, bh, 1); g.fill();
  }

  // ── Calibration ruler along the bottom. ──
  const x0 = L.pad, x1 = pw - L.pad, y = L.rulerY;
  const step = narrow ? 6 : 8;
  const count = Math.floor((x1 - x0) / step);
  const numPx = narrow ? 7.5 : 8.5;
  mark((ctx, fill) => {
    ctx.fillStyle = fill;
    ctx.fillRect(x0, y, count * step + 1, 1);
    for (let i = 0; i <= count; i++) {
      const major = i % 10 === 0, mid = i % 5 === 0;
      const len = major ? (narrow ? 9 : 12) : mid ? (narrow ? 6 : 8) : (narrow ? 3.5 : 5);
      ctx.fillRect(x0 + i * step, y - len, 1, len);
      if (major && (!narrow || i % 20 === 0)) {
        spaced(ctx, String(i), x0 + i * step + 3, y - len + numPx * 0.8, numPx, 0.2);
      }
    }
    // Units + tolerance under the rule.
    spaced(ctx, 'MM · TOL ±0.01', x0, y + numPx + 6, numPx, 1.1);
    spaced(ctx, 'CAL 12·2026', x1, y + numPx + 6, numPx, 1.1, 'right');
  });

  // ── Serial plate labels. ──
  const lab = narrow ? 8 : 9.5;
  const trk = narrow ? 1.2 : 1.6;
  mark((ctx, fill) => {
    ctx.fillStyle = fill;
    if (narrow) {
      const yy = y - (narrow ? 9 : 12) - 14;
      spaced(ctx, 'MODEL MJO-06', x0, yy, lab, trk);
      spaced(ctx, 'S/N 2028-CSU', x1, yy, lab, trk, 'right');
      const vx = pw - L.groove - 7, vy0 = L.pad + 40, vy1 = yy - 22;
      const vc = Math.floor((vy1 - vy0) / 6);
      for (let i = 0; i <= vc; i++) {
        const len = i % 10 === 0 ? 7 : i % 5 === 0 ? 4.5 : 2.5;
        ctx.fillRect(vx - len, vy0 + i * 6, len, 1);
      }
      ctx.fillRect(vx, vy0, 1, vc * 6 + 1);
    } else {
      const top = L.pad + 9;
      spaced(ctx, 'MODEL MJO-06  ·  ETL INSTRUMENT', x1, top, lab, trk, 'right');
      spaced(ctx, 'S/N 2028-CSU-BSCS', x1, top + lab + 8, lab, trk, 'right');
      // Datum brackets around the name block.
      const bx0 = L.nameBox.x0 - 14, bx1 = L.nameBox.x1 + 14;
      const by0 = L.nameBox.y0 - 14, by1 = L.nameBox.y1 + 12;
      const s = 10;
      [[bx0, by0, 1, 1], [bx1, by0, -1, 1], [bx0, by1, 1, -1], [bx1, by1, -1, -1]].forEach(([bx, by, dx, dy]) => {
        ctx.fillRect(dx > 0 ? bx : bx - s, by, s, 1);
        ctx.fillRect(bx, dy > 0 ? by : by - s, 1, s);
      });
      spaced(ctx, 'A', bx0 - 2, by0 - 6, 8, 0);
      // Vertical scale on the right edge.
      const vx = pw - L.groove - 12, vy0 = L.pad + 52, vy1 = y - 34;
      const vc = Math.floor((vy1 - vy0) / 8);
      for (let i = 0; i <= vc; i++) {
        const len = i % 10 === 0 ? 9 : i % 5 === 0 ? 6 : 3.5;
        ctx.fillRect(vx - len, vy0 + i * 8, len, 1);
      }
      ctx.fillRect(vx, vy0, 1, vc * 8 + 1);
    }
  });

  // Pack channels.
  const dh = h.getImageData(0, 0, W, H).data;
  const dg = g.getImageData(0, 0, W, H).data;
  const db = b.getImageData(0, 0, W, H).data;
  const da = a.getImageData(0, 0, W, H).data;
  const out = new Uint8Array(W * H * 4);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = dh[i]; out[i + 1] = dg[i]; out[i + 2] = db[i]; out[i + 3] = da[i];
  }
  return { data: out, W, H };
}
