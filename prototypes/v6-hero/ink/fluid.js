// fluid.js — a small real-time "stable fluids" solver in raw WebGL (semi-Lagrangian advection,
// vorticity confinement, Jacobi pressure projection, reflective tank walls) that carries two dyes:
// cobalt ink in R and orange ink in G. A relax pass pulls the dye back toward a target image
// (the name), and the display pass renders it as ink suspended in a pale water tank.

const VS = `
precision highp float;
attribute vec2 aPosition;
varying vec2 vUv;
varying vec2 vL;
varying vec2 vR;
varying vec2 vT;
varying vec2 vB;
uniform vec2 uTexel;
void main () {
  vUv = aPosition * 0.5 + 0.5;
  vL = vUv - vec2(uTexel.x, 0.0);
  vR = vUv + vec2(uTexel.x, 0.0);
  vT = vUv + vec2(0.0, uTexel.y);
  vB = vUv - vec2(0.0, uTexel.y);
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

// 2D simplex noise (Ashima Arts / Stefan Gustavson, MIT)
const NOISE = `
vec3 permute (vec3 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
float snoise (vec2 v) {
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod(i, 289.0);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m; m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}`;

const FS = {
  splat: `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTarget;
uniform float uAspect;
uniform vec3 uColor;
uniform vec2 uPoint;
uniform float uRadius;
uniform float uSwirl;
void main () {
  vec2 p = vUv - uPoint;
  p.x *= uAspect;
  float w = exp(-dot(p, p) / (uRadius * uRadius));
  vec3 add = uColor + vec3(-p.y, p.x, 0.0) * (uSwirl / uRadius);
  gl_FragColor = vec4(texture2D(uTarget, vUv).xyz + add * w, 1.0);
}`,

  curl: `
precision highp float;
varying vec2 vUv; varying vec2 vL; varying vec2 vR; varying vec2 vT; varying vec2 vB;
uniform sampler2D uVelocity;
void main () {
  float L = texture2D(uVelocity, vL).y;
  float R = texture2D(uVelocity, vR).y;
  float T = texture2D(uVelocity, vT).x;
  float B = texture2D(uVelocity, vB).x;
  gl_FragColor = vec4(0.5 * (R - L - T + B), 0.0, 0.0, 1.0);
}`,

  // vorticity confinement + an idle curl-noise current + buoyancy (ink is heavier than water)
  forces: `
precision highp float;
varying vec2 vUv; varying vec2 vL; varying vec2 vR; varying vec2 vT; varying vec2 vB;
uniform sampler2D uVelocity;
uniform sampler2D uCurl;
uniform sampler2D uDye;
uniform sampler2D uTarget;
uniform float uHold;
uniform float uCurlStrength;
uniform float uDt;
uniform float uTime;
uniform float uCurrent;
uniform float uGravity;
uniform float uAspect;
uniform float uFloor;
${NOISE}
float psi (vec2 q) {
  return snoise(q + vec2(uTime * 0.031, -uTime * 0.017))
       + 0.45 * snoise(q * 2.07 + vec2(-uTime * 0.043, uTime * 0.027) + 7.3)
       + 0.22 * snoise(q * 4.3 + vec2(uTime * 0.06, uTime * 0.04) - 2.1);
}
void main () {
  float L = texture2D(uCurl, vL).x;
  float R = texture2D(uCurl, vR).x;
  float T = texture2D(uCurl, vT).x;
  float B = texture2D(uCurl, vB).x;
  float C = texture2D(uCurl, vUv).x;
  vec2 force = 0.5 * vec2(abs(T) - abs(B), abs(R) - abs(L));
  force /= length(force) + 0.0001;
  force *= uCurlStrength * C;
  force.y *= -1.0;

  vec2 q = vec2(vUv.x * uAspect, vUv.y) * 1.6;
  const float e = 0.03;
  vec2 cn = vec2(psi(q + vec2(0.0, e)) - psi(q - vec2(0.0, e)),
                 psi(q - vec2(e, 0.0)) - psi(q + vec2(e, 0.0))) / (2.0 * e);
  // inside the letters the ink is thick: the current barely reaches it and motion dies down sooner
  float hold = texture2D(uTarget, vUv).r;
  force += cn * uCurrent * (1.0 - 0.8 * hold);

  vec4 dye = texture2D(uDye, vUv);
  force.y -= uGravity * (dye.r + dye.g * 0.6);

  vec2 vel = (texture2D(uVelocity, vUv).xy + force * uDt) * (1.0 - uHold * hold);
  vel *= mix(uFloor, 1.0, smoothstep(0.0, 0.14, vUv.y));
  vel = clamp(vel, vec2(-1000.0), vec2(1000.0));
  gl_FragColor = vec4(vel, 0.0, 1.0);
}`,

  divergence: `
precision highp float;
varying vec2 vUv; varying vec2 vL; varying vec2 vR; varying vec2 vT; varying vec2 vB;
uniform sampler2D uVelocity;
void main () {
  float L = texture2D(uVelocity, vL).x;
  float R = texture2D(uVelocity, vR).x;
  float T = texture2D(uVelocity, vT).y;
  float B = texture2D(uVelocity, vB).y;
  vec2 C = texture2D(uVelocity, vUv).xy;
  if (vL.x < 0.0) { L = -C.x; }
  if (vR.x > 1.0) { R = -C.x; }
  if (vT.y > 1.0) { T = -C.y; }
  if (vB.y < 0.0) { B = -C.y; }
  gl_FragColor = vec4(0.5 * (R - L + T - B), 0.0, 0.0, 1.0);
}`,

  fade: `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTexture;
uniform float uValue;
void main () { gl_FragColor = uValue * texture2D(uTexture, vUv); }`,

  pressure: `
precision highp float;
varying vec2 vUv; varying vec2 vL; varying vec2 vR; varying vec2 vT; varying vec2 vB;
uniform sampler2D uPressure;
uniform sampler2D uDivergence;
void main () {
  float L = texture2D(uPressure, vL).x;
  float R = texture2D(uPressure, vR).x;
  float T = texture2D(uPressure, vT).x;
  float B = texture2D(uPressure, vB).x;
  float div = texture2D(uDivergence, vUv).x;
  gl_FragColor = vec4((L + R + B + T - div) * 0.25, 0.0, 0.0, 1.0);
}`,

  gradient: `
precision highp float;
varying vec2 vUv; varying vec2 vL; varying vec2 vR; varying vec2 vT; varying vec2 vB;
uniform sampler2D uPressure;
uniform sampler2D uVelocity;
void main () {
  float L = texture2D(uPressure, vL).x;
  float R = texture2D(uPressure, vR).x;
  float T = texture2D(uPressure, vT).x;
  float B = texture2D(uPressure, vB).x;
  vec2 v = texture2D(uVelocity, vUv).xy - vec2(R - L, T - B);
  gl_FragColor = vec4(v, 0.0, 1.0);
}`,

  advect: `
precision highp float;
varying vec2 vUv;
uniform sampler2D uVelocity;
uniform sampler2D uSource;
uniform vec2 uVelTexel;
uniform float uDt;
uniform float uDissipation;
void main () {
  vec2 coord = vUv - uDt * texture2D(uVelocity, vUv).xy * uVelTexel;
  gl_FragColor = texture2D(uSource, coord) / (1.0 + uDissipation * uDt);
}`,

  // pull the ink back toward the name: letters re-condense, strays thin out into the water
  relax: `
precision highp float;
varying vec2 vUv;
uniform sampler2D uDye;
uniform sampler2D uTarget;
uniform float uDt;
uniform float uTime;
uniform float uAspect;
uniform float uReveal;
uniform float uOReveal;
uniform float uRateIn;
uniform float uRateOut;
uniform float uORateIn;
uniform float uORateOut;
uniform float uMarble;
${NOISE}
void main () {
  vec4 d = texture2D(uDye, vUv);
  vec4 t = texture2D(uTarget, vUv);
  vec2 q = vec2(vUv.x * uAspect, vUv.y);
  float m = 0.62 * snoise(q * 2.4 + vec2(uTime * 0.021, uTime * 0.013))
          + 0.38 * snoise(q * 6.3 - vec2(uTime * 0.017, uTime * 0.034) + 3.7);
  float r = snoise(q * 3.1 + 11.7) * 0.5 + 0.5;
  float rv = smoothstep(uReveal, uReveal + 0.3, r);
  float tc = t.r * rv;
  float goal = tc * (1.55 + uMarble * m);
  // thin haze clears quickly, thicker smears linger and curl
  float thin = 1.0 - smoothstep(0.0, 0.75, d.r);
  float k = mix(uRateOut * (1.0 + 1.1 * thin), uRateIn, tc * tc);
  d.r += (goal - d.r) * (1.0 - exp(-k * uDt));
  float to = t.g * uOReveal;
  float ko = mix(uORateOut, uORateIn, to);
  d.g += (to * 1.4 - d.g) * (1.0 - exp(-ko * uDt));
  gl_FragColor = vec4(max(d.r, 0.0), max(d.g, 0.0), 0.0, 1.0);
}`,

  display: `
precision highp float;
varying vec2 vUv;
uniform sampler2D uDye;
uniform sampler2D uVelocity;
uniform vec2 uDyeTexel;
uniform float uAspect;
uniform float uTime;
uniform float uSeed;
uniform float uGrain;
uniform float uCaustic;
uniform vec4 uZone0;
uniform vec4 uZone1;
uniform vec4 uZone2;
uniform vec3 uTop;
uniform vec3 uBottom;
uniform vec3 uCobalt;
uniform vec3 uNavy;
uniform vec3 uOrange;

float hash12 (vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec2 hash22 (vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}
// light focused by the moving surface: the edge network of an animated Voronoi field
float caustic (vec2 p, float t) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  float f1 = 8.0;
  float f2 = 8.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = hash22(i + g);
      o = 0.5 + 0.42 * sin(t * (0.55 + 0.5 * o.yx) + 6.2831 * o);
      float d = length(g + o - f);
      if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) { f2 = d; }
    }
  }
  return f2 - f1;
}
float zone (vec4 z, vec2 uv) {
  vec2 lo = smoothstep(z.xy - vec2(0.05, 0.09), z.xy + vec2(0.0, 0.01), uv);
  vec2 hi = 1.0 - smoothstep(z.zw - vec2(0.0, 0.01), z.zw + vec2(0.05, 0.09), uv);
  return lo.x * lo.y * hi.x * hi.y;
}
void main () {
  vec2 uv = vUv;
  vec2 vel = texture2D(uVelocity, uv).xy;
  vec2 refr = vel * 0.00012;
  vec2 duv = uv + refr;
  vec4 dye = texture2D(uDye, duv);
  float zm = max(max(zone(uZone0, uv), zone(uZone1, uv)), zone(uZone2, uv));
  float d = dye.r * (1.0 - 0.72 * zm);
  float o = dye.g;

  // the back wall of the tank, lit from the surface
  vec3 col = mix(uBottom, uTop, smoothstep(-0.1, 1.05, uv.y));
  vec2 p = vec2(uv.x * uAspect, uv.y);
  float c1 = caustic(p * 5.5 + refr * 30.0 + vec2(0.0, uTime * 0.04), uTime * 0.5);
  float c2 = caustic(p * 9.0 - vec2(uTime * 0.025, 0.0) + 3.1 + refr * 20.0, uTime * 0.65);
  float caus = pow(1.0 - smoothstep(0.0, 0.2, c1), 2.6) * 0.55 + pow(1.0 - smoothstep(0.0, 0.14, c2), 2.4) * 0.45;
  caus *= 0.25 + 0.75 * smoothstep(0.1, 1.0, uv.y);

  // ink floats in front of the wall: a soft offset shadow below it
  float s0 = texture2D(uDye, duv + vec2(0.006, 0.016)).r;
  float s1 = texture2D(uDye, duv + vec2(0.010, 0.026)).r;
  float shadow = 1.0 - exp(-0.9 * (s0 + s1) * (1.0 - 0.72 * zm));
  col *= 1.0 - 0.075 * shadow;
  col += caus * uCaustic * (1.0 - 0.8 * shadow);

  // slow light shafts from the surface
  float sh = sin((p.x + uv.y * 0.32) * 6.0 + 1.6 * sin((p.x * 1.4 - uv.y * 0.25) * 2.6 + uTime * 0.11) + uTime * 0.05);
  col += smoothstep(0.35, 1.0, sh) * 0.022 * smoothstep(0.2, 1.0, uv.y);

  // ink body: density read as a height field lit from the upper left so billows have volume
  float dl = texture2D(uDye, duv - vec2(uDyeTexel.x * 2.0, 0.0)).r;
  float dr = texture2D(uDye, duv + vec2(uDyeTexel.x * 2.0, 0.0)).r;
  float dt = texture2D(uDye, duv + vec2(0.0, uDyeTexel.y * 2.0)).r;
  float db = texture2D(uDye, duv - vec2(0.0, uDyeTexel.y * 2.0)).r;
  vec2 g = vec2(dr - dl, dt - db);
  float lit = clamp(dot(normalize(vec3(-g * 1.6, 1.0)), normalize(vec3(-0.42, 0.62, 0.66))), 0.0, 1.0);
  float a = 1.0 - exp(-2.3 * d);
  vec3 ink = mix(uCobalt, uNavy, smoothstep(1.05, 2.3, d) * 0.88);
  ink *= 0.8 + 0.3 * lit;
  ink += caus * 0.06 * (1.0 - smoothstep(0.3, 1.4, d));
  col = mix(col, ink, a);
  // a faint bright rim where thin ink meets clear water
  col += vec3(0.02, 0.03, 0.05) * smoothstep(0.02, 0.14, d) * (1.0 - smoothstep(0.14, 0.5, d));

  // the orange dot
  float ao = 1.0 - exp(-3.4 * o);
  col = mix(col, uOrange * (0.9 + 0.16 * lit), ao);

  // depth falloff toward the corners of the tank
  vec2 vq = (uv - 0.5) * vec2(1.05, 1.25);
  col *= 1.0 - 0.11 * dot(vq, vq);

  col = pow(max(col, 0.0), vec3(1.0 / 2.2));
  float gr = (hash12(gl_FragCoord.xy + uSeed * 37.0) - 0.5) + (hash12(gl_FragCoord.xy * 1.37 + uSeed * 11.0) - 0.5);
  col += gr * uGrain * (0.6 + 0.4 * (1.0 - a));
  gl_FragColor = vec4(col, 1.0);
}`,
};

const lin = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.pow(c / 255, 2.2));
};

export function createFluid(canvas) {
  const attrs = { alpha: false, depth: false, stencil: false, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' };
  let gl = canvas.getContext('webgl2', attrs);
  const isGL2 = !!gl;
  if (!gl) gl = canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs);
  if (!gl) throw new Error('WebGL unavailable');

  let internal, format, type;
  if (isGL2) {
    gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('EXT_color_buffer_half_float');
    internal = gl.RGBA16F; format = gl.RGBA; type = gl.HALF_FLOAT;
  } else {
    const hf = gl.getExtension('OES_texture_half_float');
    const lf = gl.getExtension('OES_texture_half_float_linear');
    if (!hf || !lf) throw new Error('half-float textures unavailable');
    internal = gl.RGBA; format = gl.RGBA; type = hf.HALF_FLOAT_OES;
  }

  // full-screen quad
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, -1, 1, 1, 1, 1, -1]), gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]), gl.STATIC_DRAW);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.enableVertexAttribArray(0);
  gl.disable(gl.BLEND);

  const compile = (kind, src) => {
    const s = gl.createShader(kind);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
    return s;
  };
  const vs = compile(gl.VERTEX_SHADER, VS);
  const programs = {};
  for (const [name, src] of Object.entries(FS)) {
    const p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, src));
    gl.bindAttribLocation(p, 0, 'aPosition');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name] = gl.getUniformLocation(p, info.name); }
    programs[name] = { p, u };
  }

  const fbo = (w, h, filter) => {
    gl.activeTexture(gl.TEXTURE0);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('float render targets unsupported');
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { tex, fb, w, h, tx: 1 / w, ty: 1 / h };
  };
  const double = (w, h, filter) => {
    let a = fbo(w, h, filter), b = fbo(w, h, filter);
    return { get read () { return a; }, get write () { return b; }, swap () { const t = a; a = b; b = t; } };
  };
  const free = (t) => { if (!t) return; gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); };
  const freeDouble = (d) => { if (!d) return; free(d.read); free(d.write); };

  let vel, dye, pressure, div, curl, target, targetTex;
  let simW = 0, simH = 0, dyeW = 0, dyeH = 0;

  const use = (name) => { const pr = programs[name]; gl.useProgram(pr.p); return pr.u; };
  const bind = (unit, tex) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); return unit; };
  const blit = (out) => {
    if (out) { gl.viewport(0, 0, out.w, out.h); gl.bindFramebuffer(gl.FRAMEBUFFER, out.fb); }
    else { gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight); gl.bindFramebuffer(gl.FRAMEBUFFER, null); }
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
  };

  const C = { top: lin('#F5F7F9'), bottom: lin('#DFE4EB'), cobalt: lin('#2448D8'), navy: lin('#0E1A4F'), orange: lin('#FF4F00') };

  function resize (cssW, cssH, dpr, q) {
    canvas.width = Math.max(1, Math.round(cssW * dpr));
    canvas.height = Math.max(1, Math.round(cssH * dpr));
    const aspect = cssW / cssH;
    const sw = Math.max(16, Math.round(Math.sqrt(q.simArea * aspect)));
    const sh = Math.max(16, Math.round(sw / aspect));
    const dw = Math.max(32, Math.round(Math.sqrt(q.dyeArea * aspect)));
    const dh = Math.max(32, Math.round(dw / aspect));
    if (sw !== simW || sh !== simH) {
      freeDouble(vel); freeDouble(pressure); free(div); free(curl);
      simW = sw; simH = sh;
      vel = double(sw, sh, gl.LINEAR);
      pressure = double(sw, sh, gl.NEAREST);
      div = fbo(sw, sh, gl.NEAREST);
      curl = fbo(sw, sh, gl.NEAREST);
    }
    if (dw !== dyeW || dh !== dyeH) {
      freeDouble(dye);
      dyeW = dw; dyeH = dh;
      dye = double(dw, dh, gl.LINEAR);
    }
    return { simW, simH, dyeW, dyeH };
  }

  function setTarget (src) {
    if (!targetTex) targetTex = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, targetTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    // mipmaps let the coarse velocity grid read a properly filtered copy of the letters (no aliased, furry edges)
    if (isGL2) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }
    target = targetTex;
  }

  const aspect = () => simW / simH;

  function splat (field, x, y, color, radius, swirl = 0) {
    const u = use('splat');
    gl.uniform2f(u.uTexel, field.read.tx, field.read.ty);
    gl.uniform1i(u.uTarget, bind(0, field.read.tex));
    gl.uniform1f(u.uAspect, aspect());
    gl.uniform2f(u.uPoint, x, y);
    gl.uniform3f(u.uColor, color[0], color[1], color[2]);
    gl.uniform1f(u.uRadius, radius);
    gl.uniform1f(u.uSwirl, swirl);
    blit(field.write);
    field.swap();
  }

  function relax (dt, s) {
    const u = use('relax');
    gl.uniform2f(u.uTexel, dye.read.tx, dye.read.ty);
    gl.uniform1i(u.uDye, bind(0, dye.read.tex));
    gl.uniform1i(u.uTarget, bind(1, target));
    gl.uniform1f(u.uDt, dt);
    gl.uniform1f(u.uTime, s.time);
    gl.uniform1f(u.uAspect, aspect());
    gl.uniform1f(u.uReveal, s.reveal);
    gl.uniform1f(u.uOReveal, s.oReveal);
    gl.uniform1f(u.uRateIn, s.rateIn);
    gl.uniform1f(u.uRateOut, s.rateOut);
    gl.uniform1f(u.uORateIn, s.oRateIn);
    gl.uniform1f(u.uORateOut, s.oRateOut);
    gl.uniform1f(u.uMarble, s.marble);
    blit(dye.write);
    dye.swap();
  }

  function step (dt, s) {
    gl.disable(gl.BLEND);
    let u = use('curl');
    gl.uniform2f(u.uTexel, vel.read.tx, vel.read.ty);
    gl.uniform1i(u.uVelocity, bind(0, vel.read.tex));
    blit(curl);

    u = use('forces');
    gl.uniform2f(u.uTexel, vel.read.tx, vel.read.ty);
    gl.uniform1i(u.uVelocity, bind(0, vel.read.tex));
    gl.uniform1i(u.uCurl, bind(1, curl.tex));
    gl.uniform1i(u.uDye, bind(2, dye.read.tex));
    gl.uniform1i(u.uTarget, bind(3, target));
    gl.uniform1f(u.uHold, 1 - Math.pow(1 - s.hold, dt * 60));
    gl.uniform1f(u.uCurlStrength, s.curl);
    gl.uniform1f(u.uDt, dt);
    gl.uniform1f(u.uTime, s.time);
    gl.uniform1f(u.uCurrent, s.current);
    gl.uniform1f(u.uGravity, s.gravity);
    gl.uniform1f(u.uAspect, aspect());
    gl.uniform1f(u.uFloor, Math.pow(s.floor, dt * 60));
    blit(vel.write);
    vel.swap();

    u = use('divergence');
    gl.uniform2f(u.uTexel, vel.read.tx, vel.read.ty);
    gl.uniform1i(u.uVelocity, bind(0, vel.read.tex));
    blit(div);

    u = use('fade');
    gl.uniform2f(u.uTexel, vel.read.tx, vel.read.ty);
    gl.uniform1i(u.uTexture, bind(0, pressure.read.tex));
    gl.uniform1f(u.uValue, 0.8);
    blit(pressure.write);
    pressure.swap();

    u = use('pressure');
    gl.uniform2f(u.uTexel, vel.read.tx, vel.read.ty);
    gl.uniform1i(u.uDivergence, bind(0, div.tex));
    for (let i = 0; i < s.iterations; i++) {
      gl.uniform1i(u.uPressure, bind(1, pressure.read.tex));
      blit(pressure.write);
      pressure.swap();
    }

    u = use('gradient');
    gl.uniform2f(u.uTexel, vel.read.tx, vel.read.ty);
    gl.uniform1i(u.uPressure, bind(0, pressure.read.tex));
    gl.uniform1i(u.uVelocity, bind(1, vel.read.tex));
    blit(vel.write);
    vel.swap();

    u = use('advect');
    gl.uniform2f(u.uTexel, vel.read.tx, vel.read.ty);
    gl.uniform2f(u.uVelTexel, vel.read.tx, vel.read.ty);
    gl.uniform1i(u.uVelocity, bind(0, vel.read.tex));
    gl.uniform1i(u.uSource, bind(0, vel.read.tex));
    gl.uniform1f(u.uDt, dt);
    gl.uniform1f(u.uDissipation, s.velDiss);
    blit(vel.write);
    vel.swap();

    gl.uniform2f(u.uTexel, dye.read.tx, dye.read.ty);
    gl.uniform1i(u.uVelocity, bind(0, vel.read.tex));
    gl.uniform1i(u.uSource, bind(1, dye.read.tex));
    gl.uniform1f(u.uDissipation, s.dyeDiss);
    blit(dye.write);
    dye.swap();

    if (target) relax(dt, s);
  }

  // jump straight to the resolved name (reduced motion, resizes after the intro)
  function settle (s) {
    if (!target) return;
    relax(30, { ...s, reveal: -1, oReveal: 1, rateIn: 1, rateOut: 1, oRateIn: 1, oRateOut: 1 });
  }

  function clearVelocity () {
    for (const t of [vel.read, vel.write, pressure.read, pressure.write]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
      gl.viewport(0, 0, t.w, t.h);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }
  }

  function render (s) {
    const u = use('display');
    gl.uniform2f(u.uTexel, 1 / canvas.width, 1 / canvas.height);
    gl.uniform1i(u.uDye, bind(0, dye.read.tex));
    gl.uniform1i(u.uVelocity, bind(1, vel.read.tex));
    gl.uniform2f(u.uDyeTexel, dye.read.tx, dye.read.ty);
    gl.uniform1f(u.uAspect, canvas.width / canvas.height);
    gl.uniform1f(u.uTime, s.time);
    gl.uniform1f(u.uSeed, s.seed);
    gl.uniform1f(u.uGrain, s.grain);
    gl.uniform1f(u.uCaustic, s.caustic);
    const z = s.zones;
    gl.uniform4f(u.uZone0, ...(z[0] || [2, 2, 2, 2]));
    gl.uniform4f(u.uZone1, ...(z[1] || [2, 2, 2, 2]));
    gl.uniform4f(u.uZone2, ...(z[2] || [2, 2, 2, 2]));
    gl.uniform3f(u.uTop, ...C.top);
    gl.uniform3f(u.uBottom, ...C.bottom);
    gl.uniform3f(u.uCobalt, ...C.cobalt);
    gl.uniform3f(u.uNavy, ...C.navy);
    gl.uniform3f(u.uOrange, ...C.orange);
    blit(null);
  }

  return {
    gl,
    get size () { return { simW, simH, dyeW, dyeH }; },
    resize,
    setTarget,
    step,
    settle,
    render,
    clearVelocity,
    splatVelocity: (x, y, vx, vy, radius, swirl = 0) => splat(vel, x, y, [vx, vy, 0], radius, swirl),
    splatDye: (x, y, cobalt, orange, radius) => splat(dye, x, y, [cobalt, orange, 0], radius, 0),
  };
}
