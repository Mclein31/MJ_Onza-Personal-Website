// Hero lab — SIGNAL FROM NOISE
// The hero opens as live analogue static (the page grain tile, jumping every frame). The name is carried inside it
// as a weak signal. A pointer/finger lens denoises the screen locally (with scanline + orange/cobalt chromatic
// fringes on its border) and leaves a trail that the noise slowly re-claims. After ~4 s, on first scroll or key,
// an orange tuning line sweeps across and the whole signal locks. Scrolling away detunes the hero again while the
// five project channels below tune in one by one.
import { gsap } from '/vendor/gsap/index.js';
import { ScrollTrigger } from '/vendor/gsap/ScrollTrigger.js';

gsap.registerPlugin(ScrollTrigger);

const root = document.documentElement;
const hero = document.querySelector('[data-hero]');
const inner = hero.querySelector('.hero__inner');
const canvas = hero.querySelector('[data-gl]');
const nameEl = hero.querySelector('[data-name]');
const statusEl = hero.querySelector('[data-status]');
const pctEl = hero.querySelector('[data-pct]');
const needle = hero.querySelector('[data-needle]');
const needleScale = needle.parentElement;

const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const lite = coarse || Math.min(innerWidth, innerHeight) < 600;
const LOCK_AFTER = 4.0; // seconds

/* ---------- split the name into measured glyph spans (kept inline so their boxes are the font's content area) ---------- */
for (const w of nameEl.querySelectorAll('.w')) {
  const nodes = [...w.childNodes];
  w.textContent = '';
  for (const n of nodes) {
    if (n.nodeType === 3) {
      for (const ch of n.textContent) {
        const s = document.createElement('span');
        s.className = 'c';
        s.textContent = ch;
        w.append(s);
      }
    } else {
      n.classList.add('c');
      w.append(n);
    }
  }
}

/* ---------- needle on the signal-to-noise dial ---------- */
const needleState = { p: 0.04 };
let scaleW = needleScale.clientWidth;
const placeNeedle = () => { needle.style.transform = `translateX(${(needleState.p * scaleW).toFixed(1)}px)`; };
placeNeedle();

let lastPct = -1;
function setStatus(label, pct) {
  if (statusEl.textContent !== label) statusEl.textContent = label;
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  if (p !== lastPct) { pctEl.textContent = String(p).padStart(2, '0') + '%'; lastPct = p; }
}

/* ---------- WebGL ---------- */
const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance' });

const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes;
uniform float uDpr, uTime, uLock, uSnap, uDetune, uHideName, uSweep, uSweepOn, uLite;
uniform vec3 uLens;
uniform sampler2D uName, uGrain, uClar;

const vec3 BG = vec3(0.914, 0.918, 0.925);
const vec3 INK = vec3(0.059, 0.063, 0.071);
const vec3 ORANGE = vec3(1.0, 0.31, 0.0);
const vec3 COBALT = vec3(0.141, 0.282, 0.847);

float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main() {
  vec2 fc = gl_FragCoord.xy;
  vec2 uv = fc / uRes;
  float css = uDpr;
  float tick = floor(uTime * (uLite > 0.5 ? 24.0 : 30.0));

  /* clarity: trail grid, live lens, the lock sweep; detune lets the static back in (except under the lens) */
  float grid = texture2D(uClar, vec2(uv.x, 1.0 - uv.y)).r;
  float d = distance(fc, uLens.xy);
  float lens = 1.0 - smoothstep(uLens.z * 0.42, uLens.z, d);
  float swept = uSweepOn * (1.0 - smoothstep(uSweep - 110.0 * css, uSweep, fc.x));
  float local = max(max(grid, lens), swept);            /* what the lens/sweep is resolving right now */
  float clar = max(max(grid, uLock), swept);
  clar = max(min(clar, 1.0 - uDetune), lens);

  /* analogue static: fine hash noise + the page grain tile jumping every frame + rolling bar + torn lines */
  vec2 cell = floor(fc / (css * (uLite > 0.5 ? 2.0 : 1.5)));
  float n = hash(cell + tick * vec2(37.1, 17.3));
  vec2 goff = vec2(hash(vec2(tick, 3.1)), hash(vec2(tick, 7.7)));
  float g = texture2D(uGrain, fc / (256.0 * css) + goff).a;
  float row = floor(fc.y / (3.0 * css));
  float tear = step(0.962, hash(vec2(row * 0.37, tick))) * (hash(vec2(row, tick + 9.0)) - 0.5) * 48.0 * css;
  tear += sin(fc.y * 0.013 / css + uTime * 2.1) * 2.0 * css;
  vec4 Q = texture2D(uName, uv);
  float amp = mix(1.0, 0.3, Q.g);                       /* quiet zones under the UI copy */
  float roll = exp(-pow((fract(uv.y * 0.8 - uTime * 0.045) - 0.5) * 7.0, 2.0));
  float s = 0.87 + (n - 0.5) * 0.44 * amp - (g - 0.23) * 0.6 * amp + roll * 0.045 * amp;
  float ghost = texture2D(uName, (fc + vec2(tear, 0.0)) / uRes).r;
  ghost *= step(0.12, hash(cell * 1.7 + tick));         /* the signal drops pixels */
  s = mix(s, 0.15 + n * 0.36, ghost * 0.8);
  vec3 stat = clamp(vec3(s) * vec3(0.985, 0.99, 1.0), 0.0, 1.0);

  /* clean picture; the lens border band gets chromatic fringes, scanlines and a little tear */
  /* artefacts live only on the moving borders (lens, trail, sweep), never on the global lock/detune level */
  float e = smoothstep(0.0, 0.5, local) * (1.0 - smoothstep(0.5, 1.0, local)) * mix(1.0, uDetune, uLock);
  vec2 dir = normalize(fc - uLens.xy + vec2(0.001));
  dir = mix(dir, vec2(1.0, 0.0), swept * (1.0 - swept) * 4.0);
  float rowS = floor(fc.y / (4.0 * css));
  vec2 jit = vec2((hash(vec2(rowS, floor(uTime * 60.0))) - 0.5) * 30.0 * css * uSnap, 0.0);
  vec2 tuv = (fc + jit + vec2(tear * e, 0.0)) / uRes;
  vec2 off = dir * e * 8.0 * css / uRes;
  float show = 1.0 - uHideName;
  float mC = texture2D(uName, tuv).r * show;
  vec3 clean = mix(BG, INK, mC);
  float fr;
  if (uLite > 0.5) {
    fr = (texture2D(uName, tuv + off).r * show - mC) * 1.4;
  } else {
    fr = (texture2D(uName, tuv + off).r - texture2D(uName, tuv - off).r) * show;
  }
  clean = mix(clean, ORANGE, clamp(fr, 0.0, 1.0) * 0.85);
  clean = mix(clean, COBALT, clamp(-fr, 0.0, 1.0) * 0.7);

  float th = n * 0.55 + 0.2;                            /* grainy, creeping border */
  float t = smoothstep(th - 0.2, th + 0.2, clar);
  vec3 col = mix(stat, clean, t);
  float sl = step(0.5, fract(fc.y / (3.0 * css)));
  col *= 1.0 - e * 0.2 * sl;

  /* the orange full stop is the carrier: always clear */
  col = mix(col, ORANGE, Q.b * show);

  /* tuning marker */
  float dx = abs(fc.x - uSweep);
  float line = uSweepOn * (1.0 - smoothstep(0.6 * css, 1.6 * css, dx));
  float glow = uSweepOn * exp(-dx / (28.0 * css)) * 0.14;
  col = mix(col, ORANGE, clamp(line + glow, 0.0, 1.0));
  col += uSnap * 0.03;

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

function boot() {
  root.classList.add('gl-wait');

  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const aPos = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(aPos);
  gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

  const loc = {};
  for (const n of ['uRes', 'uDpr', 'uTime', 'uLock', 'uSnap', 'uDetune', 'uHideName', 'uSweep', 'uSweepOn', 'uLite', 'uLens', 'uName', 'uGrain', 'uClar']) {
    loc[n] = gl.getUniformLocation(prog, n);
  }

  const mkTex = (unit, wrap) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 60]));
    return t;
  };
  const texName = mkTex(0, gl.CLAMP_TO_EDGE);
  const texGrain = mkTex(1, gl.REPEAT);
  const texClar = mkTex(2, gl.CLAMP_TO_EDGE);
  gl.uniform1i(loc.uName, 0);
  gl.uniform1i(loc.uGrain, 1);
  gl.uniform1i(loc.uClar, 2);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);

  // the page grain tile (black with alpha); our own noise if it is missing
  const grainImg = new Image();
  grainImg.onload = () => {
    gl.activeTexture(gl.TEXTURE1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, grainImg);
    kick();
  };
  grainImg.onerror = () => {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const x = c.getContext('2d');
    const id = x.createImageData(256, 256);
    for (let i = 0; i < id.data.length; i += 4) id.data[i + 3] = Math.random() * 120;
    x.putImageData(id, 0, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    kick();
  };
  grainImg.src = '/assets/texture/grain.png';

  /* ---------- state ---------- */
  const U = { time: 0, lock: 0, snap: 0, detune: 0, hideName: 0, sweep: -1e4, sweepOn: 0 };
  let W = 0, H = 0, dpr = 1, quality = 1;
  let GW = 0, GH = 0, gridF = null, gridU8 = null, nameCells = [];
  const nameBox = { x: 0, y: 0, w: 1, h: 1 };
  const lensPos = { x: 0, y: 0 }, target = { x: 0, y: 0 };
  let lensAmt = 0, lensR = 160;
  const pointer = { last: -1e9 };
  let heroTop = 0;
  let locked = false, locking = false, started = false, elapsed = 0, signal = 0;
  let heroVisible = true;
  let raf = 0, lastNow = 0;
  const nameCanvas = document.createElement('canvas');

  function measure() {
    const r = hero.getBoundingClientRect();
    heroTop = r.top + scrollY;
    W = r.width; H = r.height;
    const cap = lite ? 1.5 : 2;
    dpr = Math.min(window.devicePixelRatio || 1, cap);
    const budget = (lite ? 1.5e6 : 3.8e6) * quality;
    if (W * H * dpr * dpr > budget) dpr = Math.sqrt(budget / (W * H));
    dpr = Math.max(0.75, dpr);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    lensR = lite ? Math.max(96, Math.min(W, H) * 0.3) : Math.max(140, Math.min(260, W * 0.15));
    scaleW = needleScale.clientWidth;
    placeNeedle();
  }

  function drawName() {
    const cw = canvas.width, ch = canvas.height;
    nameCanvas.width = cw; nameCanvas.height = ch;
    const x = nameCanvas.getContext('2d');
    const hr = hero.getBoundingClientRect();
    x.globalCompositeOperation = 'source-over';
    x.fillStyle = '#000';
    x.fillRect(0, 0, cw, ch);
    x.globalCompositeOperation = 'lighter';

    // G: quiet zones under UI copy, soft-edged
    const blur = 'filter' in x;
    for (const el of hero.querySelectorAll('[data-quiet]')) {
      const r = el.getBoundingClientRect();
      const rx = (r.left - hr.left) * dpr, ry = (r.top - hr.top) * dpr, rw = r.width * dpr, rh = r.height * dpr;
      if (blur) {
        x.filter = `blur(${14 * dpr}px)`;
        x.fillStyle = 'rgb(0,255,0)';
        const p = 14 * dpr;
        x.fillRect(rx - p, ry - p, rw + 2 * p, rh + 2 * p);
        x.filter = 'none';
      } else {
        for (const p of [24, 16, 9, 3]) {
          x.fillStyle = 'rgba(0,255,0,.25)';
          x.fillRect(rx - p * dpr, ry - p * dpr, rw + 2 * p * dpr, rh + 2 * p * dpr);
        }
      }
    }

    // R: the name, glyph by glyph at the DOM's own positions; B: the orange full stop
    const cs = getComputedStyle(nameEl);
    const fs = parseFloat(cs.fontSize);
    const weight = cs.fontWeight;
    x.font = `${weight} ${fs}px Geist`;
    const asc = x.measureText('M').fontBoundingBoxAscent || fs * 0.92;
    x.font = `${weight} ${fs * dpr}px Geist`;
    x.textBaseline = 'alphabetic';
    let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
    for (const c of nameEl.querySelectorAll('.c')) {
      const r = c.getBoundingClientRect();
      const left = r.left - hr.left, top = r.top - hr.top;
      x.fillStyle = c.classList.contains('dot') ? 'rgb(0,0,255)' : 'rgb(255,0,0)';
      x.fillText(c.textContent, left * dpr, (top + asc) * dpr);
      bx0 = Math.min(bx0, left); by0 = Math.min(by0, top); bx1 = Math.max(bx1, left + r.width); by1 = Math.max(by1, top + r.height);
    }
    Object.assign(nameBox, { x: bx0, y: by0 + fs * 0.12, w: bx1 - bx0, h: by1 - by0 - fs * 0.24 });

    gl.activeTexture(gl.TEXTURE0);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, nameCanvas);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  }

  function setupGrid() {
    GW = lite ? 56 : 96;
    GH = Math.max(8, Math.round(GW * H / W));
    gridF = new Float32Array(GW * GH);
    gridU8 = new Uint8Array(GW * GH);
    nameCells = [];
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
      const cx = (i + 0.5) * W / GW, cy = (j + 0.5) * H / GH;
      if (cx > nameBox.x && cx < nameBox.x + nameBox.w && cy > nameBox.y && cy < nameBox.y + nameBox.h) nameCells.push(j * GW + i);
    }
    if (reduced) {
      // a still frame: the signal is locked; a last band of static lingers in the far corner, away from all copy
      for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
        const u = i / (GW - 1), v = j / (GH - 1);
        const k = u * 0.55 + (1 - v) * -0.1 + v * 0.45;
        gridF[j * GW + i] = 1 - smooth(0.78, 1.02, k);
      }
    }
    uploadGrid();
  }
  const smooth = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

  function uploadGrid() {
    for (let i = 0; i < gridF.length; i++) gridU8[i] = Math.round(gridF[i] * 255);
    gl.activeTexture(gl.TEXTURE2);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, GW, GH, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, gridU8);
  }

  function updateGrid(dt) {
    const decay = dt * 0.42;
    for (let i = 0; i < gridF.length; i++) gridF[i] = Math.max(0, gridF[i] - decay);
    const R = lensR * lensAmt;
    if (R > 2) {
      const cw = W / GW, chh = H / GH;
      const i0 = Math.max(0, Math.floor((lensPos.x - R) / cw)), i1 = Math.min(GW - 1, Math.ceil((lensPos.x + R) / cw));
      const j0 = Math.max(0, Math.floor((lensPos.y - R) / chh)), j1 = Math.min(GH - 1, Math.ceil((lensPos.y + R) / chh));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const dx = (i + 0.5) * cw - lensPos.x, dy = (j + 0.5) * chh - lensPos.y;
        const v = 1 - smooth(R * 0.3, R * 0.95, Math.hypot(dx, dy));
        const k = j * GW + i;
        if (v > gridF[k]) gridF[k] = v;
      }
    }
    let sum = 0;
    for (const k of nameCells) sum += gridF[k];
    signal = nameCells.length ? sum / nameCells.length : 0;
    uploadGrid();
  }

  function updateLens(dt, now) {
    const idle = now - pointer.last > 1600;
    if (idle) {
      // slow wander across the name; on phones the scroll position nudges it along
      const t = U.time, s = scrollY;
      target.x = nameBox.x + nameBox.w * (0.5 + (lite ? 0.3 : 0.42) * Math.sin(t * 0.31 + s * 0.0021 + 0.6));
      target.y = nameBox.y + nameBox.h * (0.5 + 0.4 * Math.sin(t * 0.53 + 1.3 + s * 0.0034)) + s * 0.35;
    }
    const k = 1 - Math.exp(-dt * (idle ? 2.4 : 14));
    lensPos.x += (target.x - lensPos.x) * k;
    lensPos.y += (target.y - lensPos.y) * k;
    // the first ~0.6 s is pure static; then the lens opens
    if (started && !reduced && elapsed > 0.6) lensAmt = Math.min(1, lensAmt + dt * 1.6);
  }

  function render() {
    gl.uniform2f(loc.uRes, canvas.width, canvas.height);
    gl.uniform1f(loc.uDpr, dpr);
    gl.uniform1f(loc.uTime, U.time);
    gl.uniform1f(loc.uLock, U.lock);
    gl.uniform1f(loc.uSnap, U.snap);
    gl.uniform1f(loc.uDetune, U.detune);
    gl.uniform1f(loc.uHideName, U.hideName);
    gl.uniform1f(loc.uSweep, U.sweep);
    gl.uniform1f(loc.uSweepOn, U.sweepOn);
    gl.uniform1f(loc.uLite, lite ? 1 : 0);
    gl.uniform3f(loc.uLens, lensPos.x * dpr, (H - lensPos.y) * dpr, lensR * lensAmt * dpr);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /* ---------- frame loop: runs only while something on the hero is alive ---------- */
  let slowFrames = 0, frames = 0;
  function tick(now) {
    raf = 0;
    const dt = Math.min(0.05, (now - lastNow) / 1000 || 0.016);
    lastNow = now;
    U.time += dt;
    if (!locked && !locking && started) {
      elapsed += dt;
      if (elapsed > LOCK_AFTER || signal > 0.62) lock();
    }
    updateLens(dt, now);
    updateGrid(dt);
    render();
    hud(now);

    // adaptive quality: if the GPU cannot hold ~45 fps while the static runs, drop resolution once or twice
    if (!locked) {
      frames++;
      if (dt > 0.024) slowFrames++;
      if (frames === 90) {
        if (slowFrames > 40 && quality > 0.45) { quality *= 0.7; measure(); drawName(); }
        frames = 0; slowFrames = 0;
      }
    }
    if (needsFrames()) raf = requestAnimationFrame(tick);
  }
  const needsFrames = () => heroVisible && !document.hidden && (!locked || locking || U.detune > 0.001 || U.snap > 0.001);
  function kick() {
    if (!raf && started && !reduced) {
      lastNow = performance.now();
      raf = requestAnimationFrame(tick);
    } else if (reduced && started) render();
  }

  let hudT = 0;
  function hud(now) {
    if (now - hudT < 90) return;
    hudT = now;
    if (locking) return;
    if (!locked) {
      const sig = Math.min(1, signal * 1.25);
      setStatus('Searching', 6 + sig * 80 + Math.sin(U.time * 9) * 2);
      needleState.p = 0.04 + sig * 0.62 + Math.sin(U.time * 3.3) * 0.012 + Math.sin(U.time * 7.1) * 0.006;
      placeNeedle();
    } else if (U.detune > 0.02) {
      setStatus('Handoff', 100 - U.detune * 100);
      needleState.p = 0.94 - U.detune * 0.5;
      placeNeedle();
    } else {
      setStatus('Locked', 100);
      needleState.p = 0.94;
      placeNeedle();
    }
  }

  /* ---------- the lock: orange tuning line sweeps across, the picture snaps, the DOM name takes over ---------- */
  function lock() {
    if (locked || locking) return;
    locking = true;
    const sweepDur = lite ? 0.6 : 0.72;
    U.sweepOn = 1;
    U.sweep = -40 * dpr;
    const tl = gsap.timeline({ onUpdate: kick });
    tl.to(U, { sweep: canvas.width + 120 * dpr, duration: sweepDur, ease: 'power2.inOut' }, 0);
    tl.to(needleState, { p: 0.94, duration: sweepDur, ease: 'power3.inOut', onUpdate: placeNeedle }, 0);
    tl.call(() => setStatus('Locking', 96), null, sweepDur * 0.5);
    tl.add(() => {
      U.lock = 1; U.sweepOn = 0; U.snap = 1;
      setStatus('Locked', 100);
      root.classList.add('is-locked');
    }, sweepDur);
    tl.to(U, { snap: 0, duration: 0.42, ease: 'power3.out' }, sweepDur);
    tl.fromTo(inner, { y: -5 }, { y: 0, duration: 0.55, ease: 'elastic.out(1, 0.42)', clearProps: 'transform' }, sweepDur);
    tl.fromTo(needle, { scaleY: 1.5 }, { scaleY: 1, duration: 0.5, ease: 'elastic.out(1, 0.35)' }, sweepDur);
    tl.call(() => { if (U.detune < 0.002) root.classList.add('show-name'); }, null, sweepDur + 0.16);
    tl.call(() => {
      locking = false; locked = true;
      if (U.detune < 0.002) U.hideName = 1;
      kick();
    }, null, sweepDur + 0.5);
  }

  /* ---------- input ---------- */
  const setTarget = (cx, cy, now) => {
    target.x = cx;
    target.y = cy + scrollY - heroTop;
    pointer.last = now;
  };
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    setTarget(e.clientX, e.clientY, performance.now());
    if (U.detune > 0 || !locked) kick();
  }, { passive: true });
  const onTouch = (e) => {
    const t = e.touches[0];
    if (!t) return;
    setTarget(t.clientX, t.clientY, performance.now());
    kick();
  };
  hero.addEventListener('touchstart', onTouch, { passive: true });
  hero.addEventListener('touchmove', onTouch, { passive: true });

  window.addEventListener('scroll', () => { if (scrollY > 12 && started) lock(); }, { passive: true });
  window.addEventListener('wheel', (e) => { if (e.deltaY > 0 && started) lock(); }, { passive: true });
  window.addEventListener('keydown', (e) => { if (!e.metaKey && !e.ctrlKey && started) lock(); });
  hero.addEventListener('focusin', () => { if (started) lock(); });

  new IntersectionObserver(([en]) => { heroVisible = en.isIntersecting; kick(); }).observe(hero);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });

  let rzT = 0, lastW = innerWidth;
  const onResize = () => {
    clearTimeout(rzT);
    rzT = setTimeout(() => {
      // phones fire resize when the URL bar moves; only re-layout on a real width or large height change
      if (lite && innerWidth === lastW && Math.abs(hero.clientHeight - H) < 120) return;
      lastW = innerWidth;
      measure(); drawName(); setupGrid();
      if (reduced) render(); else kick();
      ScrollTrigger.refresh();
    }, 140);
  };
  window.addEventListener('resize', onResize);

  /* ---------- scroll handoff: the hero detunes as it leaves ---------- */
  ScrollTrigger.create({
    trigger: hero,
    start: 'top top',
    end: 'bottom top',
    onUpdate: (self) => {
      if (reduced) return;
      const d = Math.min(1, self.progress * 1.25) * 0.92;
      U.detune = d;
      if (d > 0.002) {
        if (U.hideName) { U.hideName = 0; root.classList.remove('show-name'); }
      } else if (locked && !U.hideName) {
        root.classList.add('show-name');
        setTimeout(() => { if (U.detune < 0.002) { U.hideName = 1; kick(); } }, 300);
      }
      kick();
    },
  });

  /* ---------- start once Geist is ready (the texture is drawn from real glyphs) ---------- */
  const fontReady = Promise.race([
    Promise.all([document.fonts.load(`600 100px Geist`), document.fonts.ready]),
    new Promise((r) => setTimeout(r, 1800)),
  ]);
  fontReady.then(() => {
    measure();
    drawName();
    setupGrid();
    lensPos.x = target.x = nameBox.x + nameBox.w * 0.3;
    lensPos.y = target.y = nameBox.y + nameBox.h * 0.5;
    started = true;
    root.classList.add('gl-on');
    root.classList.remove('gl-wait');
    if (reduced) {
      U.lock = 0; U.hideName = 1; U.time = 7.3;
      root.classList.add('is-locked', 'show-name');
      setStatus('Locked', 100);
      needleState.p = 0.94; placeNeedle();
      locked = true;
      render();
    } else {
      setStatus('Searching', 6);
      kick();
    }
    initWork();
  });

  // test hook (Playwright): freeze or force the lock
  window.__signal = { lock: () => lock(), state: () => ({ locked, locking, signal, dpr, quality, w: canvas.width, h: canvas.height }) };
}

/* ---------- the five channels tune in one by one ---------- */
function initWork() {
  const cards = [...document.querySelectorAll('[data-card]')];
  const bandNeedle = document.querySelector('[data-band-needle]');
  const bandSpans = [...document.querySelectorAll('.band__scale span')];
  const centre = (i) => {
    const s = bandSpans[i];
    return s.offsetLeft + s.offsetWidth / 2;
  };
  gsap.set(bandNeedle, { x: 0 });

  if (reduced) {
    cards.forEach((c) => c.classList.add('is-tuned'));
    for (const c of cards) c.querySelector('.card__static').style.opacity = '0';
    gsap.set(bandNeedle, { x: centre(4) });
    return;
  }

  let nextStart = 0;
  const tune = (card) => {
    if (card.dataset.tuned) return;
    card.dataset.tuned = '1';
    const i = cards.indexOf(card);
    const st = card.querySelector('.card__static');
    const scan = card.querySelector('.card__scan');
    const media = card.querySelector('.card__media');
    const now = performance.now() / 1000;
    nextStart = Math.max(now, nextStart) + 0.16;
    const delay = nextStart - now;
    const tl = gsap.timeline({ delay });
    tl.to(bandNeedle, { x: centre(i), duration: 0.42, ease: 'power3.inOut' }, 0);
    tl.set(scan, { opacity: 1, x: 0 }, 0.08);
    tl.to(scan, { x: () => media.clientWidth, duration: 0.5, ease: 'power2.inOut' }, 0.08);
    tl.fromTo(st, { clipPath: 'inset(0 0 0 0%)' }, { clipPath: 'inset(0 0 0 100%)', duration: 0.5, ease: 'power2.inOut' }, 0.08);
    tl.to(scan, { opacity: 0, duration: 0.14 }, 0.52);
    tl.call(() => card.classList.add('is-tuned'), null, 0.58);
  };
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) { tune(en.target); io.unobserve(en.target); }
  }, { threshold: 0.6 });
  cards.forEach((c) => io.observe(c));
}

/* ---------- go ---------- */
if (!gl) {
  // no WebGL: the DOM name and the static page grain carry the hero; everything is already readable
  root.classList.remove('gl-wait');
  root.classList.add('is-locked');
  setStatus('Locked', 100);
  needleState.p = 0.94; placeNeedle();
  initWork();
} else {
  boot();
}
