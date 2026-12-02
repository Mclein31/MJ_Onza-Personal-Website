import { Texture } from '/vendor/ogl/index.js';

export const PROJECTS = [
  {
    id: 'advancare',
    index: '01',
    name: 'AdvanCare',
    field: 'Community healthcare',
    platforms: 'Web, Android, iOS',
    year: '2026',
    stack: ['React', 'Capacitor', 'Hono', 'Neon Postgres', 'Drizzle', 'Gemini'],
    imgDesktop: '/assets/images/projects/advancare-1-1600.webp',
    imgMobile: '/assets/images/projects/intro-advancare.webp',
    letters: [0, 1, 2], // M c L
  },
  {
    id: 'medcore',
    index: '02',
    name: 'MedCore',
    field: 'Hospital billing',
    platforms: 'Web, Android, iOS',
    year: '2026',
    stack: ['Vercel', 'Expo', 'Hono', 'Neon Postgres'],
    imgDesktop: '/assets/images/projects/medcore-1-1600.webp',
    imgMobile: '/assets/images/projects/intro-medcore.webp',
    letters: [3, 4, 5], // e i n
  },
  {
    id: 'servio',
    index: '03',
    name: 'SERVIO',
    field: 'Local services',
    platforms: 'Web, Android, iOS',
    year: '2026',
    stack: ['Ionic', 'Angular', 'Hono', 'Drizzle', 'Durable Objects'],
    imgDesktop: '/assets/images/projects/servio-1-1600.webp',
    imgMobile: '/assets/images/projects/intro-servio.webp',
    letters: [6, 7, 8], // J e i
  },
  {
    id: 'medrec',
    index: '04',
    name: 'MedRec',
    field: 'Personal health records',
    platforms: 'Web, Android, iOS',
    year: '2026',
    stack: ['Expo', 'Cloudflare Workers', 'Neon Postgres', 'R2', 'Gemini'],
    imgDesktop: '/assets/images/projects/medrec-1-1600.webp',
    imgMobile: '/assets/images/projects/intro-medrec.webp',
    letters: [9, 10], // O n
  },
  {
    id: 'mulat',
    index: '05',
    name: 'Mulat Media',
    field: 'Student publishing',
    platforms: 'Web',
    year: '2026',
    stack: ['JavaScript', 'Supabase Postgres', 'Auth + RLS', 'Storage'],
    imgDesktop: '/assets/images/projects/mulat-1-1600.webp',
    imgMobile: '/assets/images/projects/intro-mulat.webp',
    letters: [11, 12], // z a (+ rivet)
  },
];

function drawBrushedNoise(ctx, w, h, alpha = 0.04, dark = false) {
  ctx.save();
  for (let y = 0; y < h; y += 2) {
    const v = ((Math.sin(y * 12.9898) * 43758.5453) % 1 + 1) % 1;
    const tone = dark ? (v > 0.5 ? 255 : 0) : (v > 0.5 ? 255 : 15);
    ctx.fillStyle = `rgba(${tone},${tone},${tone},${(v * alpha).toFixed(4)})`;
    ctx.fillRect(0, y, w, 1);
  }
  ctx.restore();
}

function drawMachinedScrew(ctx, x, y, r, dark = true) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = dark ? '#0B0C0E' : '#C6C9CF';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y, r * 0.72, 0, Math.PI * 2);
  ctx.fillStyle = dark ? '#2A2D34' : '#DCE0E5';
  ctx.fill();
  ctx.strokeStyle = dark ? '#0E1014' : '#8E939C';
  ctx.lineWidth = Math.max(1.2, r * 0.28);
  ctx.beginPath();
  ctx.moveTo(x - r * 0.48, y - r * 0.25);
  ctx.lineTo(x + r * 0.48, y + r * 0.25);
  ctx.stroke();
  ctx.restore();
}

function roundRectPath(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function paintSplitFlapCanvas(canvas, project) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  const s = w / 1024;

  // Dark anodized brushed aluminum flap ground
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#1D2025');
  grad.addColorStop(0.49, '#15181C');
  grad.addColorStop(0.51, '#101216');
  grad.addColorStop(1, '#1B1E23');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  drawBrushedNoise(ctx, w, h, 0.045, true);

  // Subtle recessed metallic inner frame
  const pad = Math.round(30 * s);
  ctx.strokeStyle = 'rgba(255,255,255,0.11)';
  ctx.lineWidth = Math.max(1.5, 2 * s);
  roundRectPath(ctx, pad, pad, w - pad * 2, h - pad * 2, 18 * s);
  ctx.stroke();

  // Four corner micro-bolts
  const bOff = 54 * s;
  const bR = 8 * s;
  drawMachinedScrew(ctx, bOff, bOff, bR, true);
  drawMachinedScrew(ctx, w - bOff, bOff, bR, true);
  drawMachinedScrew(ctx, bOff, h - bOff, bR, true);
  drawMachinedScrew(ctx, w - bOff, h - bOff, bR, true);

  // Top telemetry header
  const topY = 98 * s;
  ctx.fillStyle = '#FF4F00';
  ctx.fillRect(92 * s, topY - 14 * s, 14 * s, 14 * s);

  ctx.fillStyle = '#D2D6DC';
  ctx.font = `500 ${Math.round(28 * s)}px "Geist Mono", ui-monospace, monospace`;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillText(`${project.index} / 05`, 124 * s, topY);

  ctx.fillStyle = '#7E848E';
  ctx.textAlign = 'right';
  ctx.fillText(`SPLIT-FLAP · ${project.year}`, w - 92 * s, topY);

  // Monumental centered project name crossing the split-flap hinge
  ctx.fillStyle = '#F5F6F8';
  const nameSize = project.name.length > 9 ? 112 * s : 138 * s;
  ctx.font = `700 ${Math.round(nameSize)}px "Geist", ui-sans-serif, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(project.name, w * 0.5, h * 0.51);

  // Crisp mechanical Solari center split-flap gap & hinge pins
  const midY = Math.round(h * 0.5);
  ctx.fillStyle = '#07080A';
  ctx.fillRect(0, midY - Math.round(4 * s), w, Math.round(8 * s));
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(0, midY + Math.round(4 * s), w, Math.max(1, Math.round(2 * s)));

  // Left & right machined steel split-flap hinge brackets
  const hw = 42 * s, hh = 56 * s;
  for (const hx of [24 * s, w - 24 * s - hw]) {
    const hg = ctx.createLinearGradient(hx, midY - hh * 0.5, hx, midY + hh * 0.5);
    hg.addColorStop(0, '#6B7079');
    hg.addColorStop(0.5, '#353941');
    hg.addColorStop(1, '#555A63');
    ctx.fillStyle = hg;
    roundRectPath(ctx, hx, midY - hh * 0.5, hw, hh, 6 * s);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = Math.max(1, 1.5 * s);
    ctx.stroke();
  }

  // Bottom field & stack readout
  const botY = h - 78 * s;
  ctx.fillStyle = '#9EA4AE';
  ctx.font = `500 ${Math.round(26 * s)}px "Geist Mono", ui-monospace, monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(project.field.toUpperCase(), 92 * s, botY);

  ctx.fillStyle = '#6F757F';
  ctx.textAlign = 'right';
  ctx.fillText(project.platforms.toUpperCase(), w - 92 * s, botY);
}

function paintProjectCardCanvas(canvas, project, img) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  const s = w / 1024;

  // Machined brushed aluminum card surface (#F2F3F5 -> #E3E5E9)
  const bg = ctx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, '#F4F5F7');
  bg.addColorStop(0.65, '#EAECEF');
  bg.addColorStop(1, '#E0E3E8');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  drawBrushedNoise(ctx, w, h, 0.032, false);

  // Outer machined 1px bevel highlight + edge rule
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = Math.max(2, 3 * s);
  ctx.strokeRect(4 * s, 4 * s, w - 8 * s, h - 8 * s);

  // Recessed screen display well (top 61%)
  const padX = Math.round(34 * s);
  const padTop = Math.round(32 * s);
  const wellW = w - padX * 2;
  const wellH = Math.round(h * 0.59);
  const wellR = Math.round(14 * s);

  ctx.save();
  roundRectPath(ctx, padX, padTop, wellW, wellH, wellR);
  ctx.clip();

  if (img && img.naturalWidth > 0) {
    // Cover-fit real project screenshot cleanly
    const ir = img.naturalWidth / img.naturalHeight;
    const wr = wellW / wellH;
    let dw = wellW, dh = wellH, dx = padX, dy = padTop;
    if (ir > wr) {
      dw = wellH * ir;
      dx = padX - (dw - wellW) * 0.5;
    } else {
      dh = wellW / ir;
      dy = padTop - (dh - wellH) * 0.5;
    }
    ctx.drawImage(img, dx, dy, dw, dh);
  } else {
    // Crisp architectural fallback grid before screenshot finishes decoding
    ctx.fillStyle = '#D5D8DD';
    ctx.fillRect(padX, padTop, wellW, wellH);
    ctx.strokeStyle = 'rgba(15,16,18,0.08)';
    ctx.lineWidth = Math.max(1, s);
    for (let gx = padX; gx < padX + wellW; gx += 48 * s) {
      ctx.beginPath(); ctx.moveTo(gx, padTop); ctx.lineTo(gx, padTop + wellH); ctx.stroke();
    }
    for (let gy = padTop; gy < padTop + wellH; gy += 48 * s) {
      ctx.beginPath(); ctx.moveTo(padX, gy); ctx.lineTo(padX + wellW, gy); ctx.stroke();
    }
  }

  // Subtle recessed inner bezel vignette inside screen well
  const vig = ctx.createLinearGradient(0, padTop, 0, padTop + wellH);
  vig.addColorStop(0, 'rgba(15,16,18,0.16)');
  vig.addColorStop(0.10, 'rgba(15,16,18,0.0)');
  vig.addColorStop(0.88, 'rgba(15,16,18,0.0)');
  vig.addColorStop(1, 'rgba(15,16,18,0.18)');
  ctx.fillStyle = vig;
  ctx.fillRect(padX, padTop, wellW, wellH);

  // Crisp top-left machined index stamp over screen corner
  const badgeW = 122 * s, badgeH = 42 * s;
  ctx.fillStyle = 'rgba(15,16,18,0.88)';
  roundRectPath(ctx, padX + 18 * s, padTop + 18 * s, badgeW, badgeH, 6 * s);
  ctx.fill();
  ctx.fillStyle = '#FF4F00';
  ctx.fillRect(padX + 32 * s, padTop + 33 * s, 10 * s, 10 * s);
  ctx.fillStyle = '#F2F4F7';
  ctx.font = `500 ${Math.round(21 * s)}px "Geist Mono", ui-monospace, monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${project.index}/05`, padX + 52 * s, padTop + 39 * s);

  ctx.restore();

  // Crisp machined lip around display well
  ctx.strokeStyle = 'rgba(15,16,18,0.22)';
  ctx.lineWidth = Math.max(1.5, 2 * s);
  roundRectPath(ctx, padX, padTop, wellW, wellH, wellR);
  ctx.stroke();

  // Embossed hairline separator below well
  const sepY = padTop + wellH + Math.round(26 * s);
  ctx.fillStyle = '#C4C7CD';
  ctx.fillRect(padX, sepY, wellW, Math.max(1, Math.round(1.5 * s)));
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(padX, sepY + Math.round(2 * s), wellW, Math.max(1, Math.round(1.5 * s)));

  // Lower aluminum spec nameplate typography
  const titleY = sepY + Math.round(64 * s);
  ctx.fillStyle = '#0F1012';
  ctx.font = `700 ${Math.round(58 * s)}px "Geist", ui-sans-serif, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(project.name, padX, titleY);

  // Right-aligned year + orange accent bar
  ctx.fillStyle = '#62666D';
  ctx.font = `500 ${Math.round(24 * s)}px "Geist Mono", ui-monospace, monospace`;
  ctx.textAlign = 'right';
  ctx.fillText(project.year, w - padX, titleY - 12 * s);
  ctx.fillStyle = '#FF4F00';
  ctx.fillRect(w - padX - 64 * s, titleY + 2 * s, 64 * s, 5 * s);

  // Field + platforms line
  const subY = titleY + Math.round(42 * s);
  ctx.fillStyle = '#3A3D42';
  ctx.font = `500 ${Math.round(27 * s)}px "Geist", ui-sans-serif, sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText(`${project.field}  ·  ${project.platforms}`, padX, subY);

  // Etched machined tech-spec chips row
  let chipX = padX;
  const chipY = subY + Math.round(24 * s);
  const chipH = Math.round(36 * s);
  ctx.font = `500 ${Math.round(20 * s)}px "Geist Mono", ui-monospace, monospace`;
  for (const label of project.stack.slice(0, 4)) {
    const tw = ctx.measureText(label).width;
    const cw = tw + 26 * s;
    if (chipX + cw > w - padX) break;
    ctx.fillStyle = '#DCDFE4';
    roundRectPath(ctx, chipX, chipY, cw, chipH, 5 * s);
    ctx.fill();
    ctx.strokeStyle = '#C0C4CA';
    ctx.lineWidth = Math.max(1, 1.2 * s);
    ctx.stroke();
    ctx.fillStyle = '#25282D';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, chipX + 13 * s, chipY + chipH * 0.53);
    chipX += cw + 12 * s;
  }

  // Tiny precision machined rivets at bottom corners
  drawMachinedScrew(ctx, w - padX - 10 * s, h - 28 * s, 6 * s, false);
}

export function createProjectTextures(gl, { isMobile = false, onUpdate = null } = {}) {
  const tw = isMobile ? 640 : 1024;
  const th = isMobile ? 466 : 746;

  const entries = PROJECTS.map((project) => {
    const flapCanvas = document.createElement('canvas');
    flapCanvas.width = tw;
    flapCanvas.height = th;
    paintSplitFlapCanvas(flapCanvas, project);

    const cardCanvas = document.createElement('canvas');
    cardCanvas.width = tw;
    cardCanvas.height = th;
    paintProjectCardCanvas(cardCanvas, project, null);

    const flapTex = new Texture(gl, {
      image: flapCanvas,
      generateMipmaps: true,
      minFilter: gl.LINEAR_MIPMAP_LINEAR,
      magFilter: gl.LINEAR,
    });

    const cardTex = new Texture(gl, {
      image: cardCanvas,
      generateMipmaps: true,
      minFilter: gl.LINEAR_MIPMAP_LINEAR,
      magFilter: gl.LINEAR,
    });

    const entry = { project, flapCanvas, cardCanvas, flapTex, cardTex, img: null };

    // Load real project screenshot asynchronously & upgrade card texture smoothly
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      entry.img = img;
      paintProjectCardCanvas(cardCanvas, project, img);
      cardTex.image = cardCanvas;
      cardTex.needsUpdate = true;
      if (onUpdate) onUpdate();
    };
    img.src = isMobile ? project.imgMobile : project.imgDesktop;

    return entry;
  });

  // Once custom Geist fonts finish loading, crisp-redraw all textures once
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      for (const e of entries) {
        paintSplitFlapCanvas(e.flapCanvas, e.project);
        e.flapTex.image = e.flapCanvas;
        e.flapTex.needsUpdate = true;
        paintProjectCardCanvas(e.cardCanvas, e.project, e.img);
        e.cardTex.image = e.cardCanvas;
        e.cardTex.needsUpdate = true;
      }
      if (onUpdate) onUpdate();
    });
  }

  return entries;
}
