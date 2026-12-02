// HiDPI offscreen sprite bakers for the Sticker Collage hero.
// Produces tactile die-cut vinyl letters, orange dot stickers, torn paper scraps,
// translucent washi tape strips, and project screenshot stickers with peeling corners.

export const COLORS = {
  cobalt: '#2448D8',
  cobaltLight: '#345BF0',
  cobaltDeep: '#1935AE',
  navy: '#0E1A4F',
  navyLight: '#182A75',
  navyDeep: '#091136',
  orange: '#FF4F00',
  orangeLight: '#FF6B26',
  orangeDeep: '#DB3E00',
  vinylWhite: '#FAFBFD',
  vinylEdge: '#CDD4E2',
};

// Deterministic pseudo-random generator for consistent organic tears & fibers
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

// Bake a soft ambient shadow canvas + tight contact shadow canvas from an alpha mask.
// Pre-baking shadows makes every frame pure GPU drawImage() at locked 60fps.
function bakeShadowsFromMask(maskCanvas, padPx, dpr, ambientBlur, contactBlur) {
  const w = maskCanvas.width + Math.round(padPx * 2 * dpr);
  const h = maskCanvas.height + Math.round(padPx * 2 * dpr);
  const ox = Math.round(padPx * dpr);
  const oy = Math.round(padPx * dpr);

  const make = (blur, color) => {
    const c = makeCanvas(w, h);
    const ctx = c.getContext('2d');
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = blur * dpr;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    // Draw off-screen mask then offset so only the blurred shadow remains
    const shift = w + 100;
    ctx.shadowOffsetX = shift;
    ctx.drawImage(maskCanvas, ox - shift, oy);
    ctx.restore();
    return c;
  };

  return {
    ambient: make(ambientBlur, 'rgba(14, 26, 79, 0.28)'),
    contact: make(contactBlur, 'rgba(14, 26, 79, 0.22)'),
    pad: padPx,
  };
}

/**
 * Die-cut vinyl letter sticker sprite.
 * Variants: 'cobalt' (#2448D8), 'navy' (#0E1A4F), 'outline' (white face + cobalt outline).
 */
export function makeLetterSprite(char, fontSize, variant, dpr) {
  const border = Math.max(10, Math.round(fontSize * 0.21));
  const probe = makeCanvas(8, 8).getContext('2d');
  probe.font = `400 ${fontSize}px "Anton", Impact, sans-serif`;
  const metrics = probe.measureText(char);
  const glyphW = Math.ceil(metrics.width);
  const ascent = Math.ceil(metrics.actualBoundingBoxAscent || fontSize * 0.78);
  const descent = Math.ceil(metrics.actualBoundingBoxDescent || fontSize * 0.04);
  const glyphH = ascent + descent;

  const pad = Math.ceil(border * 0.78) + 6;
  const cssW = glyphW + pad * 2;
  const cssH = glyphH + pad * 2;

  const canvas = makeCanvas(cssW * dpr, cssH * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const tx = cssW / 2;
  const ty = pad + ascent;

  ctx.font = `400 ${fontSize}px "Anton", Impact, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 1. Subtle 3D PVC cut rim (bottom-right edge depth)
  ctx.save();
  ctx.strokeStyle = COLORS.vinylEdge;
  ctx.lineWidth = border + 2.4;
  ctx.strokeText(char, tx + 0.7, ty + 1.0);
  ctx.restore();

  // 2. Crisp white die-cut vinyl silhouette
  ctx.strokeStyle = COLORS.vinylWhite;
  ctx.lineWidth = border;
  ctx.strokeText(char, tx, ty);
  ctx.fillStyle = COLORS.vinylWhite;
  ctx.fillText(char, tx, ty);

  // Subtle top-left kiss-cut specular rim
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.lineWidth = 1.2;
  ctx.globalCompositeOperation = 'source-atop';
  ctx.strokeText(char, tx - 0.5, ty - 0.5);
  ctx.restore();

  // 3. Build exact silhouette mask (before interior glyph fill) for pointer-driven gloss + shadows
  const mask = makeCanvas(canvas.width, canvas.height);
  const mctx = mask.getContext('2d');
  mctx.drawImage(canvas, 0, 0);
  mctx.globalCompositeOperation = 'source-in';
  mctx.fillStyle = '#FFFFFF';
  mctx.fillRect(0, 0, mask.width, mask.height);

  // 4. Inner die-cut letter graphic
  if (variant === 'cobalt') {
    const grad = ctx.createLinearGradient(tx - glyphW * 0.4, ty - ascent, tx + glyphW * 0.4, ty);
    grad.addColorStop(0, COLORS.cobaltLight);
    grad.addColorStop(0.45, COLORS.cobalt);
    grad.addColorStop(1, COLORS.cobaltDeep);
    ctx.fillStyle = grad;
    ctx.fillText(char, tx, ty);
  } else if (variant === 'navy') {
    const grad = ctx.createLinearGradient(tx - glyphW * 0.4, ty - ascent, tx + glyphW * 0.4, ty);
    grad.addColorStop(0, COLORS.navyLight);
    grad.addColorStop(0.5, COLORS.navy);
    grad.addColorStop(1, COLORS.navyDeep);
    ctx.fillStyle = grad;
    ctx.fillText(char, tx, ty);
  } else {
    // 'outline': crisp white vinyl face with bold cobalt outline + faint outer kiss-cut keyline
    ctx.save();
    ctx.strokeStyle = 'rgba(36, 72, 216, 0.28)';
    ctx.lineWidth = border + 1.4;
    ctx.globalCompositeOperation = 'destination-over';
    ctx.strokeText(char, tx, ty);
    ctx.restore();

    const outlineW = Math.max(3.6, fontSize * 0.058);
    ctx.strokeStyle = COLORS.cobalt;
    ctx.lineWidth = outlineW;
    ctx.lineJoin = 'round';
    ctx.strokeText(char, tx, ty);

    // Subtle cool paper-white interior so the cobalt outline reads unmistakably crisp
    const innerGrad = ctx.createLinearGradient(tx, ty - ascent, tx, ty);
    innerGrad.addColorStop(0, '#FFFFFF');
    innerGrad.addColorStop(1, '#EFF3FA');
    ctx.fillStyle = innerGrad;
    ctx.fillText(char, tx, ty);

    // Crisp inner hairline definition for razor edges at every scale
    ctx.strokeStyle = COLORS.cobalt;
    ctx.lineWidth = outlineW * 0.52;
    ctx.strokeText(char, tx, ty);
  }

  // 5. Subtle baked base satin highlight along top edge of vinyl
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  const rimGrad = ctx.createLinearGradient(0, 0, 0, cssH);
  rimGrad.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
  rimGrad.addColorStop(0.28, 'rgba(255, 255, 255, 0.0)');
  rimGrad.addColorStop(0.85, 'rgba(14, 26, 79, 0.0)');
  rimGrad.addColorStop(1, 'rgba(14, 26, 79, 0.09)');
  ctx.fillStyle = rimGrad;
  ctx.fillRect(0, 0, cssW, cssH);
  ctx.restore();

  const shadows = bakeShadowsFromMask(mask, 22, dpr, 13, 3.2);

  return {
    canvas,
    mask,
    shadows,
    w: cssW,
    h: cssH,
    hitW: glyphW + border * 0.72,
    hitH: glyphH + border * 0.72,
    glyphW,
    glyphH,
    glossStrength: variant === 'outline' ? 0.55 : 0.85,
  };
}

/**
 * Circular die-cut glossy ORANGE (#FF4F00) vinyl dot sticker.
 * Used ONLY for the period after ONZA. and the small round separator dot(s) between words.
 */
export function makeOrangeDotSprite(radius, dpr) {
  const border = Math.max(4.5, radius * 0.34);
  const outerR = radius + border;
  const pad = 6;
  const cssSize = Math.ceil((outerR + pad) * 2);

  const canvas = makeCanvas(cssSize * dpr, cssSize * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const cx = cssSize / 2;
  const cy = cssSize / 2;

  // Vinyl cut thickness rim
  ctx.beginPath();
  ctx.arc(cx + 0.6, cy + 0.9, outerR + 0.9, 0, Math.PI * 2);
  ctx.fillStyle = COLORS.vinylEdge;
  ctx.fill();

  // White die-cut ring
  ctx.beginPath();
  ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
  ctx.fillStyle = COLORS.vinylWhite;
  ctx.fill();

  const mask = makeCanvas(canvas.width, canvas.height);
  const mctx = mask.getContext('2d');
  mctx.drawImage(canvas, 0, 0);
  mctx.globalCompositeOperation = 'source-in';
  mctx.fillStyle = '#FFFFFF';
  mctx.fillRect(0, 0, mask.width, mask.height);

  // Juicy glossy international orange fill (#FF4F00)
  const grad = ctx.createRadialGradient(
    cx - radius * 0.32,
    cy - radius * 0.35,
    radius * 0.08,
    cx,
    cy,
    radius * 1.15
  );
  grad.addColorStop(0, COLORS.orangeLight);
  grad.addColorStop(0.55, COLORS.orange);
  grad.addColorStop(1, COLORS.orangeDeep);

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  // Subtle crisp specular glint on the orange dot
  ctx.beginPath();
  ctx.ellipse(
    cx - radius * 0.28,
    cy - radius * 0.32,
    radius * 0.32,
    radius * 0.16,
    -0.55,
    0,
    Math.PI * 2
  );
  ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.fill();

  const shadows = bakeShadowsFromMask(mask, 16, dpr, 10, 2.5);

  return {
    canvas,
    mask,
    shadows,
    w: cssSize,
    h: cssSize,
    hitW: outerR * 2.1,
    hitH: outerR * 2.1,
    glossStrength: 0.95,
  };
}

/**
 * Torn archival paper scrap with realistic deckle/fibrous white pulp edges.
 * Styles: 'grid' (cool blueprint grid), 'navy' (deep navy kraft), 'ruled' (ledger paper), 'wash' (pale cobalt vellum).
 */
export function makePaperScrapSprite(w, h, style, seed, dpr) {
  const rand = mulberry32(seed);
  const pad = 12;
  const cssW = w + pad * 2;
  const cssH = h + pad * 2;

  const canvas = makeCanvas(cssW * dpr, cssH * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  // Generate jagged organic deckle polygon around (pad, pad, w, h)
  const buildEdgePoints = (inset = 0, jitterScale = 1) => {
    const pts = [];
    const step = 6;
    const x0 = pad + inset;
    const y0 = pad + inset;
    const x1 = pad + w - inset;
    const y1 = pad + h - inset;

    const jitter = (n) => (rand() - 0.5) * n * jitterScale;

    // Top edge (left -> right)
    for (let x = x0; x <= x1; x += step) {
      pts.push([x, y0 + jitter(5.5) + Math.sin(x * 0.08 + seed) * 1.4]);
    }
    // Right edge (top -> bottom)
    for (let y = y0; y <= y1; y += step) {
      pts.push([x1 + jitter(6.5) + Math.cos(y * 0.09 + seed) * 1.6, y]);
    }
    // Bottom edge (right -> left)
    for (let x = x1; x >= x0; x -= step) {
      pts.push([x, y1 + jitter(6.0) + Math.sin(x * 0.07 - seed) * 1.5]);
    }
    // Left edge (bottom -> top)
    for (let y = y1; y >= y0; y -= step) {
      pts.push([x0 + jitter(6.0) + Math.cos(y * 0.08 - seed) * 1.4, y]);
    }
    return pts;
  };

  const tracePoly = (c, pts) => {
    c.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? c.moveTo(x, y) : c.lineTo(x, y)));
    c.closePath();
  };

  const outerPts = buildEdgePoints(0, 1.0);
  const innerPts = buildEdgePoints(2.6, 0.72);

  // Outer fibrous torn white pulp edge
  tracePoly(ctx, outerPts);
  ctx.fillStyle = style === 'navy' ? '#D6DCE8' : '#F8F9FC';
  ctx.fill();

  const mask = makeCanvas(canvas.width, canvas.height);
  const mctx = mask.getContext('2d');
  mctx.drawImage(canvas, 0, 0);
  mctx.globalCompositeOperation = 'source-in';
  mctx.fillStyle = '#FFFFFF';
  mctx.fillRect(0, 0, mask.width, mask.height);

  // Inner colored paper surface
  ctx.save();
  tracePoly(ctx, innerPts);
  ctx.clip();

  if (style === 'grid') {
    const g = ctx.createLinearGradient(pad, pad, pad + w, pad + h);
    g.addColorStop(0, '#E4E9F4');
    g.addColorStop(1, '#D5DDEC');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cssW, cssH);

    // Subtle cobalt drafting grid lines
    ctx.strokeStyle = 'rgba(36, 72, 216, 0.14)';
    ctx.lineWidth = 0.85;
    const cell = 14;
    for (let x = pad; x < pad + w; x += cell) {
      ctx.beginPath();
      ctx.moveTo(x, pad);
      ctx.lineTo(x, pad + h);
      ctx.stroke();
    }
    for (let y = pad; y < pad + h; y += cell) {
      ctx.beginPath();
      ctx.moveTo(pad, y);
      ctx.lineTo(pad + w, y);
      ctx.stroke();
    }
  } else if (style === 'navy') {
    const g = ctx.createLinearGradient(pad, pad, pad + w, pad + h);
    g.addColorStop(0, '#162564');
    g.addColorStop(1, '#0C1644');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cssW, cssH);

    // Subtle technical dot matrix
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    for (let x = pad + 10; x < pad + w - 6; x += 14) {
      for (let y = pad + 10; y < pad + h - 6; y += 14) {
        ctx.fillRect(x, y, 1.3, 1.3);
      }
    }
  } else if (style === 'ruled') {
    const g = ctx.createLinearGradient(pad, pad, pad + w, pad + h);
    g.addColorStop(0, '#F7F8FB');
    g.addColorStop(1, '#EAEFF7');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cssW, cssH);

    // Horizontal ledger rules
    ctx.strokeStyle = 'rgba(36, 72, 216, 0.15)';
    ctx.lineWidth = 0.9;
    for (let y = pad + 14; y < pad + h; y += 13) {
      ctx.beginPath();
      ctx.moveTo(pad, y);
      ctx.lineTo(pad + w, y);
      ctx.stroke();
    }
    // Left vertical margin rule
    ctx.strokeStyle = 'rgba(36, 72, 216, 0.28)';
    ctx.beginPath();
    ctx.moveTo(pad + 22, pad);
    ctx.lineTo(pad + 22, pad + h);
    ctx.stroke();
  } else {
    // 'wash': pale cobalt archival paper swatch
    const g = ctx.createLinearGradient(pad, pad, pad + w, pad + h);
    g.addColorStop(0, '#CDD9F6');
    g.addColorStop(1, '#BACBF1');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cssW, cssH);
  }

  // Fine organic paper speckles
  const speckCount = Math.floor((w * h) / 48);
  for (let i = 0; i < speckCount; i++) {
    const sx = pad + rand() * w;
    const sy = pad + rand() * h;
    ctx.fillStyle =
      style === 'navy'
        ? `rgba(255,255,255,${(rand() * 0.05).toFixed(3)})`
        : `rgba(14,26,79,${(rand() * 0.045).toFixed(3)})`;
    ctx.fillRect(sx, sy, 1.2, 1.2);
  }
  ctx.restore();

  const shadows = bakeShadowsFromMask(mask, 14, dpr, 8, 2.0);

  return {
    canvas,
    mask,
    shadows,
    w: cssW,
    h: cssH,
    hitW: w * 0.92,
    hitH: h * 0.92,
    glossStrength: 0.0, // matte archival paper
  };
}

/**
 * Translucent Japanese washi tape strip with serrated ripped ends and delicate paper fibers.
 * Variants: 'cobalt' (sheer cobalt tint), 'stripe' (frosted white with fine cobalt stripes), 'navy' (sheer indigo).
 */
export function makeWashiTapeSprite(w, h, variant, seed, dpr) {
  const rand = mulberry32(seed);
  const pad = 8;
  const cssW = w + pad * 2;
  const cssH = h + pad * 2;

  const canvas = makeCanvas(cssW * dpr, cssH * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const x0 = pad;
  const y0 = pad;
  const x1 = pad + w;
  const y1 = pad + h;

  // Build strip with crisp long edges and jagged ripped left/right ends
  const traceTape = (c) => {
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(x1, y0);
    // Right ripped edge
    const teeth = Math.max(6, Math.round(h / 4));
    for (let i = 1; i < teeth; i++) {
      const y = y0 + (h * i) / teeth;
      const dx = (i % 2 === 0 ? 1 : -1) * (2.2 + rand() * 3.4);
      c.lineTo(x1 + dx, y);
    }
    c.lineTo(x1, y1);
    c.lineTo(x0, y1);
    // Left ripped edge
    for (let i = teeth - 1; i >= 1; i--) {
      const y = y0 + (h * i) / teeth;
      const dx = (i % 2 === 0 ? -1 : 1) * (2.2 + rand() * 3.4);
      c.lineTo(x0 + dx, y);
    }
    c.closePath();
  };

  ctx.save();
  traceTape(ctx);
  ctx.clip();

  if (variant === 'cobalt') {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(44, 82, 232, 0.29)');
    g.addColorStop(0.5, 'rgba(36, 72, 216, 0.24)');
    g.addColorStop(1, 'rgba(36, 72, 216, 0.31)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cssW, cssH);

    // Subtle sheer diagonal fiber lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 1;
    for (let x = -h; x < cssW + h; x += 9) {
      ctx.beginPath();
      ctx.moveTo(x, y0);
      ctx.lineTo(x + h * 0.7, y1);
      ctx.stroke();
    }
  } else if (variant === 'stripe') {
    ctx.fillStyle = 'rgba(244, 247, 253, 0.62)';
    ctx.fillRect(0, 0, cssW, cssH);

    // Fine cobalt drafting stripes on frosted rice-paper tape
    ctx.strokeStyle = 'rgba(36, 72, 216, 0.28)';
    ctx.lineWidth = 1.6;
    for (let x = -h; x < cssW + h; x += 10) {
      ctx.beginPath();
      ctx.moveTo(x, y0 - 2);
      ctx.lineTo(x + h * 0.6, y1 + 2);
      ctx.stroke();
    }
  } else {
    // 'navy': translucent cool indigo tape
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(14, 26, 79, 0.24)');
    g.addColorStop(1, 'rgba(24, 42, 117, 0.20)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, cssW, cssH);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 0.9;
    for (let y = y0 + 5; y < y1; y += 6) {
      ctx.beginPath();
      ctx.moveTo(x0 - 4, y);
      ctx.lineTo(x1 + 4, y);
      ctx.stroke();
    }
  }

  // Rice-paper micro-fibers
  for (let i = 0; i < 42; i++) {
    const fx = x0 + rand() * w;
    const fy = y0 + rand() * h;
    const len = 3 + rand() * 8;
    const ang = rand() * Math.PI;
    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.12 + rand() * 0.18).toFixed(2)})`;
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + Math.cos(ang) * len, fy + Math.sin(ang) * len);
    ctx.stroke();
  }

  // Crisp translucent adhesive edge glints
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(x0, y0 + 0.6);
  ctx.lineTo(x1, y0 + 0.6);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(14, 26, 79, 0.11)';
  ctx.beginPath();
  ctx.moveTo(x0, y1 - 0.6);
  ctx.lineTo(x1, y1 - 0.6);
  ctx.stroke();
  ctx.restore();

  // Soft minimal shadow (tape sits nearly flush on the surface)
  const mask = makeCanvas(canvas.width, canvas.height);
  const mctx = mask.getContext('2d');
  mctx.scale(dpr, dpr);
  traceTape(mctx);
  mctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  mctx.fill();

  const shadows = bakeShadowsFromMask(mask, 8, dpr, 4, 1.2);

  return {
    canvas,
    mask,
    shadows,
    w: cssW,
    h: cssH,
    hitW: w * 0.96,
    hitH: h * 1.15,
    glossStrength: 0.18,
  };
}

/**
 * Project screenshot die-cut vinyl print sticker with crisp white border,
 * monospace caption stamp, and a realistic curled peeling corner.
 * peelCorner: 'br' | 'tr' | 'bl'
 */
export function makePhotoStickerSprite(img, w, label, peelCorner, dpr) {
  const border = Math.max(6, Math.round(w * 0.048));
  const captionH = Math.max(16, Math.round(w * 0.115));
  const aspect = img && img.naturalWidth ? img.naturalHeight / img.naturalWidth : 293 / 520;
  const imgW = w - border * 2;
  const imgH = Math.round(imgW * aspect);
  const totalH = imgH + border + captionH;

  const pad = 10;
  const cssW = w + pad * 2;
  const cssH = totalH + pad * 2;

  const canvas = makeCanvas(cssW * dpr, cssH * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const x0 = pad;
  const y0 = pad;
  const x1 = pad + w;
  const y1 = pad + totalH;
  const r = 4; // crisp vinyl sticker corner radius
  const peel = Math.max(18, Math.min(30, w * 0.17));

  // Build sticker contour WITH the peeled corner cut away so the real paper shows underneath!
  const traceCutBody = (c) => {
    c.beginPath();
    if (peelCorner === 'br') {
      c.moveTo(x0 + r, y0);
      c.lineTo(x1 - r, y0);
      c.quadraticCurveTo(x1, y0, x1, y0 + r);
      c.lineTo(x1, y1 - peel);
      c.lineTo(x1 - peel, y1);
      c.lineTo(x0 + r, y1);
      c.quadraticCurveTo(x0, y1, x0, y1 - r);
      c.lineTo(x0, y0 + r);
      c.quadraticCurveTo(x0, y0, x0 + r, y0);
    } else if (peelCorner === 'tr') {
      c.moveTo(x0 + r, y0);
      c.lineTo(x1 - peel, y0);
      c.lineTo(x1, y0 + peel);
      c.lineTo(x1, y1 - r);
      c.quadraticCurveTo(x1, y1, x1 - r, y1);
      c.lineTo(x0 + r, y1);
      c.quadraticCurveTo(x0, y1, x0, y1 - r);
      c.lineTo(x0, y0 + r);
      c.quadraticCurveTo(x0, y0, x0 + r, y0);
    } else {
      // 'bl'
      c.moveTo(x0 + r, y0);
      c.lineTo(x1 - r, y0);
      c.quadraticCurveTo(x1, y0, x1, y0 + r);
      c.lineTo(x1, y1 - r);
      c.quadraticCurveTo(x1, y1, x1 - r, y1);
      c.lineTo(x0 + peel, y1);
      c.lineTo(x0, y1 - peel);
      c.lineTo(x0, y0 + r);
      c.quadraticCurveTo(x0, y0, x0 + r, y0);
    }
    c.closePath();
  };

  // Subtle shadow directly underneath the curled-up flap on the cut body & paper
  ctx.save();
  traceCutBody(ctx);
  ctx.fillStyle = COLORS.vinylWhite;
  ctx.fill();
  ctx.strokeStyle = COLORS.vinylEdge;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Clip photo & caption inside cut body
  ctx.clip();

  // Screenshot thumbnail
  const ix = x0 + border;
  const iy = y0 + border;
  if (img && img.complete && img.naturalWidth > 0) {
    ctx.drawImage(img, ix, iy, imgW, imgH);
  } else {
    ctx.fillStyle = '#D7DFEF';
    ctx.fillRect(ix, iy, imgW, imgH);
  }

  // Crisp inner screenshot frame hairline
  ctx.strokeStyle = 'rgba(14, 26, 79, 0.14)';
  ctx.lineWidth = 1;
  ctx.strokeRect(ix + 0.5, iy + 0.5, imgW - 1, imgH - 1);

  // Caption stamp along bottom white margin
  ctx.fillStyle = COLORS.navy;
  ctx.font = `500 ${Math.max(8.5, Math.round(captionH * 0.44))}px "Geist Mono", monospace`;
  ctx.textBaseline = 'middle';
  ctx.textAlign = peelCorner === 'bl' ? 'right' : 'left';
  const labelX = peelCorner === 'bl' ? x1 - border : x0 + border;
  const labelY = y0 + border + imgH + captionH * 0.52;
  ctx.fillText(label, labelX, labelY);

  // Soft ambient shadow cast onto the sticker face by the curled flap
  ctx.save();
  if (peelCorner === 'br') {
    const sg = ctx.createLinearGradient(x1 - peel * 1.15, y1 - peel * 1.15, x1 - peel * 0.3, y1 - peel * 0.3);
    sg.addColorStop(0, 'rgba(14, 26, 79, 0)');
    sg.addColorStop(0.65, 'rgba(14, 26, 79, 0.16)');
    sg.addColorStop(1, 'rgba(14, 26, 79, 0.28)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(x1, y1 - peel);
    ctx.lineTo(x1 - peel, y1);
    ctx.lineTo(x1 - peel * 1.25, y1 - peel * 1.25);
    ctx.closePath();
    ctx.fill();
  } else if (peelCorner === 'tr') {
    const sg = ctx.createLinearGradient(x1 - peel * 1.15, y0 + peel * 1.15, x1 - peel * 0.3, y0 + peel * 0.3);
    sg.addColorStop(0, 'rgba(14, 26, 79, 0)');
    sg.addColorStop(0.65, 'rgba(14, 26, 79, 0.16)');
    sg.addColorStop(1, 'rgba(14, 26, 79, 0.28)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(x1 - peel, y0);
    ctx.lineTo(x1, y0 + peel);
    ctx.lineTo(x1 - peel * 1.25, y0 + peel * 1.25);
    ctx.closePath();
    ctx.fill();
  } else {
    const sg = ctx.createLinearGradient(x0 + peel * 1.15, y1 - peel * 1.15, x0 + peel * 0.3, y1 - peel * 0.3);
    sg.addColorStop(0, 'rgba(14, 26, 79, 0)');
    sg.addColorStop(0.65, 'rgba(14, 26, 79, 0.16)');
    sg.addColorStop(1, 'rgba(14, 26, 79, 0.28)');
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.moveTo(x0, y1 - peel);
    ctx.lineTo(x0 + peel, y1);
    ctx.lineTo(x0 + peel * 1.25, y1 - peel * 1.25);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.restore(); // end cut-body clip

  // Now draw the curled-back white matte vinyl underside flap!
  ctx.save();
  ctx.shadowColor = 'rgba(14, 26, 79, 0.24)';
  ctx.shadowBlur = 7;
  ctx.shadowOffsetX = peelCorner === 'bl' ? -2 : 2;
  ctx.shadowOffsetY = peelCorner === 'tr' ? -1.5 : 3;

  ctx.beginPath();
  let foldGrad;
  if (peelCorner === 'br') {
    const tipX = x1 - peel * 0.92;
    const tipY = y1 - peel * 0.88;
    ctx.moveTo(x1, y1 - peel);
    ctx.quadraticCurveTo(x1 - peel * 0.32, y1 - peel * 0.72, tipX, tipY);
    ctx.quadraticCurveTo(x1 - peel * 0.74, y1 - peel * 0.34, x1 - peel, y1);
    ctx.closePath();
    foldGrad = ctx.createLinearGradient(x1 - peel * 0.5, y1 - peel * 0.5, tipX, tipY);
  } else if (peelCorner === 'tr') {
    const tipX = x1 - peel * 0.9;
    const tipY = y0 + peel * 0.9;
    ctx.moveTo(x1 - peel, y0);
    ctx.quadraticCurveTo(x1 - peel * 0.72, y0 + peel * 0.34, tipX, tipY);
    ctx.quadraticCurveTo(x1 - peel * 0.34, y0 + peel * 0.74, x1, y0 + peel);
    ctx.closePath();
    foldGrad = ctx.createLinearGradient(x1 - peel * 0.5, y0 + peel * 0.5, tipX, tipY);
  } else {
    const tipX = x0 + peel * 0.9;
    const tipY = y1 - peel * 0.88;
    ctx.moveTo(x0, y1 - peel);
    ctx.quadraticCurveTo(x0 + peel * 0.34, y1 - peel * 0.72, tipX, tipY);
    ctx.quadraticCurveTo(x0 + peel * 0.74, y1 - peel * 0.34, x0 + peel, y1);
    ctx.closePath();
    foldGrad = ctx.createLinearGradient(x0 + peel * 0.5, y1 - peel * 0.5, tipX, tipY);
  }
  foldGrad.addColorStop(0, '#DFE4EE');
  foldGrad.addColorStop(0.45, '#FFFFFF');
  foldGrad.addColorStop(1, '#E7ECF4');
  ctx.fillStyle = foldGrad;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = 'rgba(14, 26, 79, 0.14)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.restore();

  // Mask & shadows for glossy sheen + dynamic elevation shadow
  const mask = makeCanvas(canvas.width, canvas.height);
  const mctx = mask.getContext('2d');
  mctx.scale(dpr, dpr);
  traceCutBody(mctx);
  mctx.fillStyle = '#FFFFFF';
  mctx.fill();

  const shadows = bakeShadowsFromMask(mask, 18, dpr, 12, 3.0);

  return {
    canvas,
    mask,
    shadows,
    w: cssW,
    h: cssH,
    hitW: w,
    hitH: totalH,
    glossStrength: 0.42,
  };
}
