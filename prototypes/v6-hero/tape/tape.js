import { gsap } from '/vendor/gsap/index.js';
import { ScrollTrigger } from '/vendor/gsap/ScrollTrigger.js';
import { SplitText } from '/vendor/gsap/SplitText.js';
import { CustomEase } from '/vendor/gsap/CustomEase.js';
import { TapeRenderer, mat4 } from './tape-gl.js';
import { buildMask, buildCards } from './tape-data.js';

gsap.registerPlugin(ScrollTrigger, SplitText, CustomEase);
CustomEase.create('feed', 'M0,0 C0.18,0.6 0.32,0.94 1,1');
CustomEase.create('cine', 'M0,0 C0.7,0 0.16,1 1,1');

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const $ = (s) => document.querySelector(s);
const canvas = $('[data-canvas]');
const PITCH = 0.1; // hole pitch, tape width = 1
const TAU = Math.PI * 2;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// ---------------------------------------------------------------- layouts
function makeLayout(w, h) {
  const aspect = w / h;
  const phone = aspect < 0.85;
  if (!phone) {
    return {
      phone, aspect, fovY: 30 * Math.PI / 180,
      cam: [0, 1.5, 17.5], target: [0, 0.3, 0],
      anchor: [0, 1.4, 0.4], per0: 36, alpha: 0.006, pitchY: 3.0, tw: 1, wob: 0.55,
      tilt: 0.05, yaw: -0.2, q: 4,
      sMin: -72, sMax: 72,
      lines: [{ text: 'McLein Jei Onza.', s: 0 }],
      over: 4.8, feedIn: -16,
      lineTo: [0, 0.8, 4.2],
      cardLen: 2.3, cardH: 2.95, gap: 0.24, arcR: 16, arcMid: [0, -0.55, 0.6],
      groundZ: -9.5, lightHalf: 20, shadowSize: 2048, taps: 12, dprCap: 1.75, nRest: 420, nCard: 36,
    };
  }
  const hfov = 2 * Math.atan(0.226);
  const fovY = 2 * Math.atan(Math.tan(hfov / 2) / aspect);
  // fit the five stacked cards to the visible height (short screens such as 466x678)
  const visH = 2 * 12.7 * Math.tan(fovY / 2), visW = visH * aspect;
  const cardLen = Math.min(1.55, (visH * 0.7 - 0.8) / 5);
  const cardH = Math.min(4.55, cardLen * 3, visW * 0.86);
  return {
    phone, aspect, fovY,
    cam: [0, 1.4, 13], target: [0, 0.6, 0],
    anchor: [0, 3.15, 0.2], per0: 20, alpha: 0.008, pitchY: 2.05, tw: 1, wob: 0.45,
    tilt: 0.05, yaw: -0.22, q: 5,
    sMin: -66, sMax: 66,
    lines: [{ text: 'McLein', s: 0 }, { text: 'Jei Onza.', s: null }], // s of line 2 = one loop later
    over: 2.9, feedIn: -10,
    lineTo: [0, 0.4, 2.2],
    cardLen, cardH, gap: 0.2 * cardLen / 1.55, arcR: 15, arcMid: [0, -0.55 * visH / 12.4, 0.3],
    groundZ: -8, lightHalf: 16, shadowSize: 1024, taps: 8, dprCap: 1.5, nRest: 300, nCard: 28,
  };
}

// phase of the coil at arc length s (loops counted from the anchor)
const phaseAt = (L, s) => (L.alpha ? (1 - Math.exp(-L.alpha * s)) / (L.alpha * L.per0) : s / L.per0);
const dPhase = (L, s) => Math.exp(-L.alpha * s) / L.per0;
const G_MEAN = { 4: 35 / 128, 5: 63 / 256 };

// ---------------------------------------------------------------- state
let L, R, mask, pieces, grid, cardS0;
const st = { u: 0, move: 0, rot: 0, split: 0 };
const feed = { intro: reduced ? 0 : -16, jog: 0, user: 0, userV: 0 };
const ptr = { x: -1e4, y: -1e4, vx: 0, vy: 0, hover: 0, down: false, lastX: 0, lastY: 0, t: 0 };
let time = 0, last = performance.now(), running = false, raf = 0, ready = false;
let vw = innerWidth, vh = innerHeight, dpr = 1;
let viewProj, cam, lightVP, lightDir;
let fedMM = 0, lastFeed = 0, lastCol = 0, tickT = 0, tickB = 0;
let charsState = [];

function setup() {
  vw = innerWidth; vh = innerHeight;
  L = makeLayout(vw, vh);
  dpr = Math.min(devicePixelRatio || 1, L.dprCap);
  // grid with the anchor exactly on a sample
  const n = Math.round((L.sMax - L.sMin) / PITCH) + 1;
  grid = {
    n, ds: PITCH, ia: Math.round(-L.sMin / PITCH),
    P: new Float32Array(n * 3), B: new Float32Array(n * 3), N: new Float32Array(n * 3),
    D: new Float32Array(n * 3), V: new Float32Array(n * 3),
  };
  // second text line sits one full loop later
  const s1 = solveLoop(L);
  L.lines.forEach((ln) => { if (ln.s === null) ln.s = s1; });
  L.lineS = L.lines.map((l) => l.s);
  cardS0 = -2.5 * L.cardLen + (L.phone ? 0 : 0);
  const cuts = [L.sMin, cardS0];
  for (let k = 1; k <= 5; k++) cuts.push(cardS0 + k * L.cardLen);
  cuts.push(L.sMax);
  pieces = [];
  for (let p = 0; p < 7; p++) {
    const isCard = p >= 1 && p <= 5;
    pieces.push({ s0: cuts[p], s1: cuts[p + 1], n: isCard ? L.nCard : L.nRest, card: isCard ? p - 1 : -1 });
  }
}

function solveLoop(Lay) {
  // s where phase reaches 1 (next front pass)
  if (!Lay.alpha) return Lay.per0;
  return -Math.log(1 - Lay.alpha * Lay.per0) / Lay.alpha;
}

// ---------------------------------------------------------------- coil
const tmp = { T: [0, 0, 0], B: [0, 0, 0], N: [0, 0, 0] };
function frameAt(theta, sig, tau, out) {
  let tx = Math.cos(theta), ty = sig, tz = -Math.sin(theta);
  const l = Math.hypot(tx, ty, tz); tx /= l; ty /= l; tz /= l;
  // B = up projected off T
  let bx = -tx * ty, by = 1 - ty * ty, bz = -tz * ty;
  const bl = Math.hypot(bx, by, bz); bx /= bl; by /= bl; bz /= bl;
  // N = T x B
  const nx = ty * bz - tz * by, ny = tz * bx - tx * bz, nz = tx * by - ty * bx;
  const c = Math.cos(tau), s = Math.sin(tau);
  out.T[0] = tx; out.T[1] = ty; out.T[2] = tz;
  out.B[0] = bx * c + nx * s; out.B[1] = by * c + ny * s; out.B[2] = bz * c + nz * s;
  out.N[0] = nx * c - bx * s; out.N[1] = ny * c - by * s; out.N[2] = nz * c - bz * s;
}

function curl(s) {
  const un = 1 - st.u;
  const ph = phaseAt(L, s), dph = dPhase(L, s);
  const sn = Math.sin(TAU * ph);
  const g = Math.pow(sn * sn, L.q) / G_MEAN[L.q];
  const flat = (1 - Math.cos(TAU * ph)) * 0.5; // 0 on every front pass
  const kappa = un * TAU * dph * g;
  const sig = -un * L.pitchY * dph * (1 - Math.cos(TAU * ph));
  const tau = un * (TAU * L.tw * (ph - Math.sin(TAU * ph) / TAU) + L.wob * Math.sin(time * 0.42 + ph * 2.4) * flat
    + 0.25 * Math.sin(time * 0.27 - s * 0.05) * flat * flat);
  return { kappa, sig, tau };
}

function buildCoil() {
  const { n, ds, ia, P, B, N } = grid;
  const th = new Float32Array(n);
  const pos = new Float32Array(n * 3);
  // integrate heading outwards from the anchor
  for (let i = ia + 1; i < n; i++) {
    const s = L.sMin + (i - 0.5) * ds; const c = curl(s);
    th[i] = th[i - 1] + c.kappa * ds;
    const tm = (th[i] + th[i - 1]) * 0.5;
    let x = Math.cos(tm), y = c.sig, z = -Math.sin(tm); const l = Math.hypot(x, y, z);
    pos[i * 3] = pos[(i - 1) * 3] + x / l * ds; pos[i * 3 + 1] = pos[(i - 1) * 3 + 1] + y / l * ds; pos[i * 3 + 2] = pos[(i - 1) * 3 + 2] + z / l * ds;
  }
  for (let i = ia - 1; i >= 0; i--) {
    const s = L.sMin + (i + 0.5) * ds; const c = curl(s);
    th[i] = th[i + 1] - c.kappa * ds;
    const tm = (th[i] + th[i + 1]) * 0.5;
    let x = Math.cos(tm), y = c.sig, z = -Math.sin(tm); const l = Math.hypot(x, y, z);
    pos[i * 3] = pos[(i + 1) * 3] - x / l * ds; pos[i * 3 + 1] = pos[(i + 1) * 3 + 1] - y / l * ds; pos[i * 3 + 2] = pos[(i + 1) * 3 + 2] - z / l * ds;
  }
  // world placement: tilt and yaw fade as the coil unwinds, then the line comes to the camera
  const un = 1 - st.u;
  const ax = L.tilt * un, ay = L.yaw * un + Math.sin(time * 0.11) * 0.04 * un;
  const cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay);
  const rz = -Math.PI / 2 * (L.phone ? st.rot : 0), cz = Math.cos(rz), sz = Math.sin(rz);
  const m = st.move;
  const ox = lerp(L.anchor[0], L.lineTo[0], m), oy = lerp(L.anchor[1], L.lineTo[1], m), oz = lerp(L.anchor[2], L.lineTo[2], m);
  const rot = (v, o, k) => {
    // Rx(tilt) then Ry(yaw) then Rz(phone)
    let x = v[0], y = v[1] * cx - v[2] * sx, z = v[1] * sx + v[2] * cx;
    let x2 = x * cy + z * sy, z2 = -x * sy + z * cy;
    const x3 = x2 * cz - y * sz, y3 = x2 * sz + y * cz;
    o[k] = x3; o[k + 1] = y3; o[k + 2] = z2;
  };
  const v = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const s = L.sMin + i * ds; const c = curl(s);
    frameAt(th[i], c.sig, c.tau, tmp);
    v[0] = pos[i * 3]; v[1] = pos[i * 3 + 1]; v[2] = pos[i * 3 + 2];
    rot(v, P, i * 3); P[i * 3] += ox; P[i * 3 + 1] += oy; P[i * 3 + 2] += oz;
    rot(tmp.B, B, i * 3); rot(tmp.N, N, i * 3);
  }
}

// ---------------------------------------------------------------- springs
function project(x, y, z, out) {
  const m = viewProj;
  const cx = m[0] * x + m[4] * y + m[8] * z + m[12], cy = m[1] * x + m[5] * y + m[9] * z + m[13], cw = m[3] * x + m[7] * y + m[11] * z + m[15];
  out[0] = (cx / cw * 0.5 + 0.5) * vw; out[1] = (1 - (cy / cw * 0.5 + 0.5)) * vh; out[2] = cw;
  return out;
}

const sp = [0, 0, 0];
function springs(dt) {
  const { n, P, D, V } = grid;
  const dist = Math.hypot(cam[0] - L.anchor[0], cam[1] - L.anchor[1], cam[2] - L.anchor[2]);
  const worldPerPx = 2 * dist * Math.tan(L.fovY / 2) / vh;
  const radius = Math.max(140, Math.min(vw, vh) * 0.28);
  const active = ptr.hover > 0.01 && st.split < 0.98;
  const k = 34, c = 6.5, kc = 260;
  const steps = 1, h = dt / steps;
  for (let it = 0; it < steps; it++) {
    for (let i = 0; i < n; i++) {
      const j = i * 3;
      let fx = 0, fy = 0, fz = 0;
      if (active) {
        project(P[j], P[j + 1], P[j + 2], sp);
        const dx = sp[0] - ptr.x, dy = sp[1] - ptr.y;
        const d = Math.hypot(dx, dy);
        if (d < radius && sp[2] > 0) {
          const f = (1 - d / radius) ** 2 * ptr.hover;
          // push away from the viewer, slide along the pointer's motion
          const ex = P[j] - cam[0], ey = P[j + 1] - cam[1], ez = P[j + 2] - cam[2]; const el = Math.hypot(ex, ey, ez);
          fx += f * (ex / el * 26 + ptr.vx * worldPerPx * 9);
          fy += f * (ey / el * 26 - ptr.vy * worldPerPx * 9 + (-dy / (d + 1)) * 4);
          fz += f * (ez / el * 26);
        }
      }
      const a = i > 0 ? j - 3 : j, b = i < n - 1 ? j + 3 : j;
      for (let q = 0; q < 3; q++) {
        const lap = D[a + q] + D[b + q] - 2 * D[j + q];
        const f = (q === 0 ? fx : q === 1 ? fy : fz) - k * D[j + q] - c * V[j + q] + kc * lap;
        V[j + q] += f * h;
      }
    }
    for (let i = 0; i < n * 3; i++) { D[i] += V[i] * h; D[i] = clamp(D[i], -3, 3); }
  }
}

// ---------------------------------------------------------------- pieces into the path texture
function sampleGrid(arr, s, o) {
  const f = clamp((s - L.sMin) / grid.ds, 0, grid.n - 1.0001);
  const i = Math.floor(f), t = f - i, j = i * 3;
  o[0] = arr[j] + (arr[j + 3] - arr[j]) * t; o[1] = arr[j + 1] + (arr[j + 4] - arr[j + 1]) * t; o[2] = arr[j + 2] + (arr[j + 5] - arr[j + 2]) * t;
  return o;
}
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; v[0] /= l; v[1] /= l; v[2] /= l; return v; };
const cross = (a, b, o) => { o[0] = a[1] * b[2] - a[2] * b[1]; o[1] = a[2] * b[0] - a[0] * b[2]; o[2] = a[0] * b[1] - a[1] * b[0]; return o; };

function cardEase(k) {
  const order = [3, 1, 0, 2, 4][k]; // middle card first, then outwards
  const t = clamp((st.split - 0.08 - order * 0.07) / 0.58);
  return gsap.parseEase('cine')(t);
}

function writePieces() {
  const D = R.pathData, W = R.texW;
  const p = [0, 0, 0], b = [0, 0, 0], nn = [0, 0, 0], d = [0, 0, 0], t = [0, 0, 0];
  const ap = [0, 0, 0], at = [0, 0, 0], ab = [0, 0, 0], an = [0, 0, 0];
  const tempP = new Float32Array(W * 3), tempB = new Float32Array(W * 3);
  const slide = gsap.parseEase('power2.in')(clamp(st.split / 0.45));
  pieces.forEach((pc, pi) => {
    const e = pc.card >= 0 ? cardEase(pc.card) : 0;
    const spin = smooth(0.06, 0.92, e);
    const ang = TAU * spin;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const widthScale = lerp(1, L.cardH, smooth(0.3, 0.85, e));
    const cardMix = smooth(0.7, 0.8, spin);
    const dispW = 1 - smooth(0, 0.3, e);
    for (let i = 0; i < pc.n; i++) {
      const s = pc.s0 + (pc.s1 - pc.s0) * i / (pc.n - 1);
      sampleGrid(grid.P, s, p); sampleGrid(grid.B, s, b); sampleGrid(grid.D, s, d);
      p[0] += d[0] * dispW; p[1] += d[1] * dispW; p[2] += d[2] * dispW;
      norm(b);
      if (pc.card < 0 && slide > 0) {
        // the rest of the tape is pulled away to either side
        const dir = pi === 0 ? -1 : 1;
        sampleGrid(grid.P, s + dir * 0.2, t); t[0] -= p[0]; t[1] -= p[1]; t[2] -= p[2]; norm(t);
        p[0] += t[0] * slide * 26 * dir * dir; p[1] += t[1] * slide * 26; p[2] += t[2] * slide * 26 - slide * 4;
      }
      if (e > 0) {
        // curved ribbon pose
        const q = (pc.card - 2) * (L.cardLen + L.gap) + (s - (cardS0 + (pc.card + 0.5) * L.cardLen));
        const a = q / L.arcR, c = Math.cos(a), sn = Math.sin(a);
        const C = [L.arcMid[0], L.arcMid[1], L.arcMid[2] + L.arcR];
        if (!L.phone) { ap[0] = C[0] + L.arcR * sn; ap[1] = C[1]; ap[2] = C[2] - L.arcR * c; ab[0] = 0; ab[1] = 1; ab[2] = 0; }
        else { ap[0] = C[0]; ap[1] = C[1] - L.arcR * sn; ap[2] = C[2] - L.arcR * c; ab[0] = 1; ab[1] = 0; ab[2] = 0; }
        const lift = Math.sin(Math.PI * e) * 1.6;
        p[0] = lerp(p[0], ap[0], e); p[1] = lerp(p[1], ap[1], e); p[2] = lerp(p[2], ap[2], e) + lift;
        b[0] = lerp(b[0], ab[0], e); b[1] = lerp(b[1], ab[1], e); b[2] = lerp(b[2], ab[2], e); norm(b);
      }
      tempP[i * 3] = p[0]; tempP[i * 3 + 1] = p[1]; tempP[i * 3 + 2] = p[2];
      tempB[i * 3] = b[0]; tempB[i * 3 + 1] = b[1]; tempB[i * 3 + 2] = b[2];
    }
    // frames from the final positions, then the card spin about the tangent
    for (let i = 0; i < pc.n; i++) {
      const a = Math.max(0, i - 1), c2 = Math.min(pc.n - 1, i + 1);
      t[0] = tempP[c2 * 3] - tempP[a * 3]; t[1] = tempP[c2 * 3 + 1] - tempP[a * 3 + 1]; t[2] = tempP[c2 * 3 + 2] - tempP[a * 3 + 2]; norm(t);
      b[0] = tempB[i * 3]; b[1] = tempB[i * 3 + 1]; b[2] = tempB[i * 3 + 2];
      const dt = b[0] * t[0] + b[1] * t[1] + b[2] * t[2];
      b[0] -= t[0] * dt; b[1] -= t[1] * dt; b[2] -= t[2] * dt; norm(b);
      cross(t, b, nn);
      if (spin > 0) {
        const bx = b[0] * ca + nn[0] * sa, by = b[1] * ca + nn[1] * sa, bz = b[2] * ca + nn[2] * sa;
        nn[0] = nn[0] * ca - b[0] * sa; nn[1] = nn[1] * ca - b[1] * sa; nn[2] = nn[2] * ca - b[2] * sa;
        b[0] = bx; b[1] = by; b[2] = bz;
      }
      const s = pc.s0 + (pc.s1 - pc.s0) * i / (pc.n - 1);
      const r0 = ((pi * 3) * W + i) * 4, r1 = ((pi * 3 + 1) * W + i) * 4, r2 = ((pi * 3 + 2) * W + i) * 4;
      D[r0] = tempP[i * 3]; D[r0 + 1] = tempP[i * 3 + 1]; D[r0 + 2] = tempP[i * 3 + 2]; D[r0 + 3] = s;
      D[r1] = b[0]; D[r1 + 1] = b[1]; D[r1 + 2] = b[2]; D[r1 + 3] = widthScale;
      D[r2] = nn[0]; D[r2 + 1] = nn[1]; D[r2 + 2] = nn[2]; D[r2 + 3] = cardMix;
    }
  });
}

// ---------------------------------------------------------------- camera, light
function updateCamera() {
  const aspect = vw / vh;
  const px = (ptr.hover > 0 && !reduced ? (ptr.x / vw - 0.5) : 0) * 0.5;
  const py = (ptr.hover > 0 && !reduced ? (ptr.y / vh - 0.5) : 0) * 0.3;
  cam = [L.cam[0] + px, L.cam[1] - py, L.cam[2]];
  const proj = mat4.perspective(L.fovY, aspect, 0.5, 120);
  const view = mat4.lookAt(cam, L.target, [0, 1, 0]);
  viewProj = mat4.mul(proj, view);
  lightDir = [-0.42, 0.62, 0.66];
  const ll = Math.hypot(...lightDir); lightDir = lightDir.map((v) => v / ll);
  const c = [0, -1, -3];
  const eye = [c[0] + lightDir[0] * 40, c[1] + lightDir[1] * 40, c[2] + lightDir[2] * 40];
  const h = L.lightHalf;
  lightVP = mat4.mul(mat4.ortho(-h, h, -h, h, 1, 90), mat4.lookAt(eye, c, [0, 1, 0]));
}

// ---------------------------------------------------------------- DOM sync
const head = $('[data-head]'), tickTop = $('[data-tick-top]'), tickBot = $('[data-tick-bot]'), byteEl = $('[data-byte]'), meter = $('[data-meter]');
const pa = [0, 0, 0], pb = [0, 0, 0], q1 = [0, 0, 0], q2 = [0, 0, 0];
function syncDom(dt) {
  const f = feedValue();
  // read head at the anchor: ticks just outside the tape edges
  const j = grid.ia * 3;
  const P = grid.P, B = grid.B, Dd = grid.D;
  pa[0] = P[j] + Dd[j]; pa[1] = P[j + 1] + Dd[j + 1]; pa[2] = P[j + 2] + Dd[j + 2];
  const off = 0.62;
  project(pa[0] + B[j] * off, pa[1] + B[j + 1] * off, pa[2] + B[j + 2] * off, q1);
  project(pa[0] - B[j] * off, pa[1] - B[j + 1] * off, pa[2] - B[j + 2] * off, q2);
  tickTop.style.transform = `translate3d(${q1[0].toFixed(1)}px, ${q1[1].toFixed(1)}px, 0)`;
  tickBot.style.transform = `translate3d(${q2[0].toFixed(1)}px, ${q2[1].toFixed(1)}px, 0)`;
  byteEl.style.transform = `translate3d(${q2[0].toFixed(1)}px, ${q2[1].toFixed(1)}px, 0)`;
  const col = Math.floor(f / PITCH + 0.5);
  if (col !== lastCol) {
    const steps = Math.min(Math.abs(col - lastCol), 3);
    const info = mask.info(col);
    if (info.value > 0) { tickT = 1; tickB = steps > 1 ? 1 : (info.value & 1 ? 1 : 0.45); }
    byteEl.textContent = info.value >= 0 ? `0x${info.value.toString(16).toUpperCase().padStart(2, '0')} ${info.value.toString(2).padStart(7, '0')}` : '0x00 0000000';
    lastCol = col;
  }
  tickT = Math.max(0.28, tickT - dt * 7); tickB = Math.max(0.28, tickB - dt * 6);
  tickTop.style.opacity = tickT.toFixed(2); tickBot.style.opacity = tickB.toFixed(2);
  head.style.opacity = (ready ? clamp(1 - st.u * 4) : 0).toFixed(2);

  // meter: millimetres of tape fed (1 world unit = one inch of tape)
  fedMM += Math.abs(f - lastFeed) * 25.4; lastFeed = f;
  meter.textContent = String(Math.round(fedMM + st.u * (L.sMax - L.sMin) * 25.4 * 0.5)).padStart(5, '0');

  // decode the name: each h1 letter lands when its punched column crosses the read line
  charsState.forEach((c) => {
    if (c.done) return;
    const sGeo = c.col * PITCH - f;
    if (sGeo <= L.lineS[c.line] + 0.05) { c.done = true; revealChar(c.el); }
  });
}

function revealChar(el) {
  gsap.fromTo(el, { yPercent: 70, opacity: 0, filter: 'blur(6px)' }, { yPercent: 0, opacity: 1, filter: 'blur(0px)', duration: 0.7, ease: 'expo.out', overwrite: true });
}

// ---------------------------------------------------------------- feed
function feedValue() { return feed.intro + feed.jog + feed.user; }
function feedPhysics(dt) {
  if (!ptr.down) {
    const a = -feed.user * 22 - feed.userV * 8.5;
    feed.userV += a * dt; feed.user += feed.userV * dt;
  }
}

// ---------------------------------------------------------------- loop
function frame(now) {
  raf = running ? requestAnimationFrame(frame) : 0;
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (reduced) dt = 0;
  time += dt;
  ptr.hover = ptr.down ? 1 : Math.max(0, ptr.hover - dt * 0.6);
  ptr.vx *= Math.exp(-dt * 8); ptr.vy *= Math.exp(-dt * 8);
  feedPhysics(dt);
  updateCamera();
  buildCoil();
  if (!reduced) springs(dt);
  writePieces();
  R.render({
    viewProj, lightVP, cam, lightDir, ground: [0.913, 0.918, 0.925], groundZ: L.groundZ,
    feed: feedValue(), pitch: PITCH, cardLen: L.cardLen, cardH: L.cardH, cardS0, phone: L.phone,
    fogNear: 14, fogFar: L.phone ? 36 : 42, time,
  });
  syncDom(dt);
  perf(dt);
}
let perfAcc = 0, perfN = 0;
function perf(dt) {
  if (reduced || dt === 0) return;
  perfAcc += dt; perfN++;
  if (perfN === 90) {
    if (perfAcc / perfN > 0.024 && dpr > 1) { dpr = Math.max(1, dpr - 0.25); R.resize(vw, vh, dpr); }
    perfAcc = 0; perfN = 0;
  }
}
function start() { if (running) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); }
function stop() { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
function renderOnce() { last = performance.now(); frame(last); }

// ---------------------------------------------------------------- input
function bindInput() {
  canvas.addEventListener('pointermove', (e) => {
    const now = performance.now(), dt = Math.max(8, now - ptr.t) / 1000;
    const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
    if (ptr.t && Math.abs(dx) < 300) { ptr.vx = lerp(ptr.vx, dx / dt, 0.5); ptr.vy = lerp(ptr.vy, dy / dt, 0.5); }
    ptr.x = e.clientX; ptr.y = e.clientY; ptr.t = now;
    if (e.pointerType === 'mouse') ptr.hover = 1;
    if (ptr.down) {
      const wpp = 2 * Math.hypot(cam[0] - L.anchor[0], cam[1] - L.anchor[1], cam[2] - L.anchor[2]) * Math.tan(L.fovY / 2) / vh;
      feed.user = clamp(feed.user - dx * wpp * (L.phone ? 1.2 : 1), -6, 6); feed.userV = -ptr.vx * wpp;
    }
  });
  canvas.addEventListener('pointerdown', (e) => {
    ptr.down = true; ptr.x = e.clientX; ptr.y = e.clientY; ptr.t = performance.now(); ptr.hover = 1;
    canvas.setPointerCapture?.(e.pointerId);
  });
  const up = () => { ptr.down = false; };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', () => { if (!ptr.down) ptr.hover = Math.min(ptr.hover, 0.5); });
}

// ---------------------------------------------------------------- choreography
function intro(nameChars) {
  const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });
  tl.fromTo(canvas, { opacity: 0 }, { opacity: 1, duration: 0.9, ease: 'power2.out' }, 0);
  tl.fromTo(feed, { intro: L.feedIn }, { intro: L.over, duration: 2.5, ease: 'feed' }, 0.05);
  tl.to(feed, { intro: 0, duration: 1.25, ease: 'power3.inOut' }, 2.55);
  tl.from('.bar > *', { y: -12, opacity: 0, duration: 0.8, stagger: 0.08 }, 0.3);
  const lede = SplitText.create('[data-lede]', { type: 'words', mask: 'words', aria: 'auto' });
  tl.from(lede.words, { yPercent: 110, duration: 0.9, stagger: 0.035 }, 1.7);
  tl.from('[data-cta] > *', { y: 16, opacity: 0, duration: 0.8, stagger: 0.08 }, 2.1);
  tl.call(() => { charsState.forEach((c) => { if (!c.done) { c.done = true; revealChar(c.el); } }); }, null, 3.9);
  tl.call(() => { ready = true; }, null, 0.4);
  // a stepper jog every few seconds keeps the read head alive
  const jog = () => {
    if (st.u > 0.02 || ptr.down) return;
    gsap.timeline()
      .to(feed, { jog: PITCH * 6, duration: 0.55, ease: 'steps(6)' })
      .to(feed, { jog: 0, duration: 0.7, ease: 'power2.inOut' }, '+=0.35');
  };
  gsap.delayedCall(6.2, function rep() { jog(); gsap.delayedCall(6.5, rep); });
  return tl;
}

function scrollSequence() {
  const caption = SplitText.create('[data-caption-t]', { type: 'words', mask: 'words', aria: 'none' });
  const work = SplitText.create('[data-work-t]', { type: 'chars,words', mask: 'chars', aria: 'auto' });
  const tl = gsap.timeline({
    defaults: { ease: 'none' },
    scrollTrigger: { trigger: '[data-runway]', start: 'top top', end: 'bottom bottom', scrub: reduced ? false : 1.1 },
  });
  tl.to(st, { u: 1, duration: 0.38, ease: 'power2.inOut' }, 0.05);
  tl.to(st, { move: 1, duration: 0.3, ease: 'power2.inOut' }, 0.2);
  tl.to(st, { rot: 1, duration: 0.24, ease: 'power3.inOut' }, 0.28);
  tl.to(st, { split: 1, duration: 0.4, ease: 'none' }, 0.55);
  tl.to('[data-hero]', { yPercent: 18, autoAlpha: 0, duration: 0.09, ease: 'power2.in' }, 0.02);
  tl.to('[data-cue]', { autoAlpha: 0, duration: 0.03 }, 0);
  tl.set('[data-caption]', { visibility: 'visible' }, 0.24);
  tl.fromTo(caption.words, { yPercent: 115 }, { yPercent: 0, duration: 0.1, stagger: 0.012, ease: 'power3.out' }, 0.25);
  tl.to(caption.words, { yPercent: -115, duration: 0.07, stagger: 0.008, ease: 'power3.in' }, 0.5);
  tl.set('[data-caption]', { visibility: 'hidden' }, 0.62);
  tl.set('[data-work]', { visibility: 'visible' }, 0.7);
  tl.fromTo('.work__k', { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.06 }, 0.72);
  tl.fromTo(work.chars, { yPercent: 110, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 0.12, stagger: 0.004, ease: 'power3.out' }, 0.74);
  tl.to({}, { duration: 0.001 }, 0.999);
  return tl;
}

// ---------------------------------------------------------------- boot
async function boot() {
  setup();
  try {
    R = new TapeRenderer(canvas, { pieces, width: Math.max(L.nRest, L.nCard), shadowSize: L.shadowSize, taps: L.taps });
  } catch (err) {
    console.warn(err);
    $('[data-fallback]').hidden = false;
    return;
  }
  R.resize(vw, vh, dpr);
  mask = buildMask(L.lines.map((l) => ({ text: l.text, center: l.s / PITCH })));
  R.setMask(mask.canvas);

  // h1 letters, matched one-to-one with the punched letters
  const nameSplit = SplitText.create('[data-name]', { type: 'words,chars', charsClass: 'char', aria: 'auto' });
  const visible = nameSplit.chars.filter((c) => c.textContent.trim());
  charsState = mask.chars.filter((c) => c.ch !== ' ').map((c, i) => ({ ...c, el: visible[i], done: reduced }));
  if (!reduced) gsap.set(visible, { opacity: 0 });

  if (reduced) { feed.intro = 0; ready = true; }
  bindInput();
  updateCamera();
  if (!reduced) { intro(); start(); } else renderOnce();
  scrollSequence();
  if (reduced) ScrollTrigger.addEventListener('scrollEnd', renderOnce);
  if (reduced) ScrollTrigger.create({ trigger: '[data-runway]', start: 'top top', end: 'bottom bottom', onUpdate: renderOnce });

  const tile = L.phone ? [900, Math.round(900 * L.cardLen / L.cardH)] : [640, Math.round(640 * L.cardH / L.cardLen)];
  buildCards(tile[0], tile[1]).then((c) => { R.setCards(c); if (reduced) renderOnce(); });

  document.addEventListener('visibilitychange', () => { if (reduced) return; if (document.hidden) stop(); else start(); });
  let rt = 0;
  addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      const wasPhone = L.phone;
      vw = innerWidth; vh = innerHeight;
      const next = makeLayout(vw, vh);
      if (next.phone !== wasPhone) { location.reload(); return; }
      L = { ...next, lines: L.lines, lineS: L.lineS };
      dpr = Math.min(devicePixelRatio || 1, L.dprCap);
      R.resize(vw, vh, dpr);
      if (reduced) renderOnce();
    }, 120);
  });
  $('[data-see-work]').addEventListener('click', (e) => {
    e.preventDefault();
    const r = $('[data-runway]');
    const y = r.offsetTop + r.offsetHeight - innerHeight;
    window.scrollTo({ top: y, behavior: reduced ? 'auto' : 'smooth' });
  });
}

boot();
