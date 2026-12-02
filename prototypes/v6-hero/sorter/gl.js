// THE SORTER — raw WebGL2 renderer.
// One instanced box draw for every card (record cards, the orange dot card, the five project cards),
// a top-down MAX-blended soft shadow map splatted from the same instance buffer, and a fogged floor.

export const FLOATS = 12; // pos3, rot3 (euler XYZ), size3, seed, kind, glow

const CARD_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNor;
layout(location=2) in vec3 iPos;
layout(location=3) in vec3 iRot;
layout(location=4) in vec3 iSize;
layout(location=5) in vec3 iMeta;
uniform mat4 uProj;
uniform mat4 uView;
out vec3 vLocal;     // local position, already scaled (world units)
out vec3 vSize;
out vec3 vNorL;      // local face normal
out vec3 vWorld;
out float vDepth;
out vec3 vMeta;
out mat3 vRot;
mat3 rotXYZ(vec3 r){
  float cx=cos(r.x), sx=sin(r.x), cy=cos(r.y), sy=sin(r.y), cz=cos(r.z), sz=sin(r.z);
  mat3 X = mat3(1.,0.,0., 0.,cx,sx, 0.,-sx,cx);
  mat3 Y = mat3(cy,0.,-sy, 0.,1.,0., sy,0.,cy);
  mat3 Z = mat3(cz,sz,0., -sz,cz,0., 0.,0.,1.);
  return Y * X * Z;
}
void main(){
  mat3 R = rotXYZ(iRot);
  vec3 lp = aPos * iSize;
  vec3 wp = R * lp + iPos;
  vec4 vp = uView * vec4(wp, 1.);
  vLocal = lp; vSize = iSize; vNorL = aNor; vWorld = wp; vDepth = -vp.z; vMeta = iMeta; vRot = R;
  gl_Position = uProj * vp;
}`;

const CARD_FS = `#version 300 es
precision highp float;
in vec3 vLocal; in vec3 vSize; in vec3 vNorL; in vec3 vWorld; in float vDepth; in vec3 vMeta; in mat3 vRot;
uniform sampler2D uCard;    // generic record-card face (portrait: u = short side, v = long side)
uniform sampler2D uAtlas;   // five project faces stacked vertically
uniform vec3 uCam;
uniform vec3 uBg;
uniform vec2 uFog;          // start, end
uniform float uTime;
out vec4 frag;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

void main(){
  float seed = vMeta.x;
  float kind = vMeta.y;      // 0 record, 1 orange dot, 2..6 project cards
  vec3 h = vSize * 0.5;
  vec3 a = abs(vLocal);
  vec3 n = vNorL;
  // bevel: bend the normal toward the two tangential edges it is close to
  float bev = min(h.y * 0.9, 0.06);
  vec3 e = smoothstep(h - bev, h, a) * sign(vLocal) * (1.0 - abs(vNorL));
  n = normalize(n + e * 1.35);
  float edge = max(max(e.x*e.x, e.y*e.y), e.z*e.z);

  vec3 stock = vec3(0.905, 0.895, 0.862);
  vec3 col = stock;
  bool face = abs(vNorL.y) > 0.5;
  float hole = 0.0;
  if (kind < 0.5) {
    // record card: printed face, a handful of punched holes
    if (face) {
      vec2 uv = vec2(vLocal.x / vSize.x + 0.5, vLocal.z / vSize.z + 0.5);
      if (vNorL.y < 0.) uv.x = 1.0 - uv.x;
      vec4 t = texture(uCard, uv);
      col = mix(stock, t.rgb, t.a);
      float c = floor(uv.y * 40.0);
      float r = floor(uv.x * 12.0);
      float pick = hash(vec2(c + seed * 17.0, seed * 3.1));
      float row = floor(hash(vec2(seed * 9.7, c)) * 12.0);
      vec2 cell = fract(vec2(uv.x * 12.0, uv.y * 40.0));
      float inR = step(0.22, cell.x) * step(cell.x, 0.78) * step(0.18, cell.y) * step(cell.y, 0.62);
      hole = step(pick, 0.11) * step(abs(r - row), 0.5) * inR * step(0.06, uv.x) * step(uv.x, 0.94);
      col = mix(col, vec3(0.30, 0.30, 0.31), hole);
    } else {
      col = stock * 0.97;
    }
  } else if (kind < 1.5) {
    vec3 orange = vec3(1.0, 0.31, 0.0);
    col = orange * 1.08;
    if (face) {
      vec2 uv = vec2(vLocal.x / vSize.x + 0.5, vLocal.z / vSize.z + 0.5);
      vec2 g = uv * vec2(6.0, 6.0);
      vec2 cell = fract(g);
      float pick = hash(floor(g) + 3.0);
      float inR = step(0.3, cell.x) * step(cell.x, 0.7) * step(0.2, cell.y) * step(cell.y, 0.8);
      hole = step(pick, 0.18) * inR * step(0.1, uv.x) * step(uv.x, 0.9) * step(0.1, uv.y) * step(uv.y, 0.9);
      col = mix(col, vec3(0.42, 0.12, 0.0), hole);
    } else {
      col = orange * 0.85;
    }
  } else {
    // project card: screenshot on the front face, stock elsewhere
    if (face) {
      vec2 uv = vec2(vLocal.x / vSize.x + 0.5, 0.5 - vLocal.z / vSize.z);
      if (vNorL.y < 0.) uv.x = 1.0 - uv.x;
      float idx = kind - 2.0;
      vec4 t = texture(uAtlas, vec2(uv.x, (idx + uv.y) / 5.0));
      col = t.rgb;
    } else {
      col = stock * 0.96;
    }
  }

  vec3 N = normalize(vRot * n);
  vec3 V = normalize(uCam - vWorld);
  vec3 L = normalize(vec3(-0.4, 0.75, 0.75));
  vec3 L2 = normalize(vec3(0.75, 0.2, 0.45));
  float dif = max(dot(N, L), 0.0);
  float dif2 = max(dot(N, L2), 0.0);
  float hemi = 0.5 + 0.5 * N.y;
  vec3 H = normalize(L + V);
  float shin = kind > 1.5 ? 90.0 : (kind > 0.5 ? 60.0 : 28.0);
  float specK = kind > 1.5 ? 0.35 : (kind > 0.5 ? 0.55 : 0.22);
  float spec = pow(max(dot(N, H), 0.0), shin) * specK * (1.0 - hole);
  float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
  // fake AO: crevices between stacked cards and the underside
  float ao = 1.0 - 0.42 * edge;
  ao *= mix(0.8, 1.0, smoothstep(-1.0, 0.4, N.y));
  float amb = kind > 0.5 ? 0.62 : 0.5;
  vec3 lit = col * (amb + 0.14 * hemi + 0.36 * dif + 0.12 * dif2) * ao + vec3(spec) + fres * 0.05;
  if (kind > 0.5 && kind < 1.5) lit = mix(lit, col, 0.35);
  lit += vMeta.z * vec3(1.0, 0.31, 0.0) * 0.35;
  float fog = smoothstep(uFog.x, uFog.y, vDepth);
  frag = vec4(mix(lit, uBg, fog), 1.0);
}`;

// shadow splat: one soft quad per instance, rendered top-down with MAX blending
const SH_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aQuad;
layout(location=2) in vec3 iPos;
layout(location=3) in vec3 iRot;
layout(location=4) in vec3 iSize;
uniform vec4 uBounds;   // minX, minZ, sizeX, sizeZ
uniform float uFloor;
out vec2 vQ;
out float vStr;
void main(){
  float hgt = max(iPos.y - uFloor, 0.0);
  vec2 shear = vec2(0.45, -0.55) / 0.85;    // light direction projected onto the floor
  vec2 c = iPos.xz + shear * hgt * 0.35;
  // footprint: rotated extent approximated by the larger horizontal size for upright cards
  float upright = abs(sin(iRot.x));
  vec2 ext = vec2(iSize.x, mix(iSize.z, iSize.y + iSize.z * 0.15, upright));
  float blur = 0.12 + hgt * 0.22;
  vec2 s = ext * 0.5 + blur;
  vec2 p = c + aQuad * s;
  vQ = aQuad * s / (ext * 0.5 + 0.0001);
  vQ = aQuad * (1.0 + blur / (ext * 0.5 + 0.0001));
  vStr = exp(-hgt * 0.32) * (upright > 0.5 ? 0.9 : 0.55);
  vec2 ndc = (p - uBounds.xy) / uBounds.zw * 2.0 - 1.0;
  gl_Position = vec4(ndc, 0.0, 1.0);
}`;
const SH_FS = `#version 300 es
precision highp float;
in vec2 vQ; in float vStr;
out vec4 frag;
void main(){
  vec2 q = abs(vQ);
  float d = length(max(q - 0.55, 0.0)) / 0.9;
  float a = (1.0 - smoothstep(0.0, 1.0, d)) * vStr;
  frag = vec4(a, a, a, a);
}`;

const FLOOR_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aQuad;
uniform mat4 uProj; uniform mat4 uView;
uniform vec4 uBounds; uniform float uFloor;
out vec3 vWorld; out float vDepth; out vec2 vUv;
void main(){
  vec2 xz = uBounds.xy + (aQuad * 0.5 + 0.5) * uBounds.zw;
  vec3 wp = vec3(xz.x, uFloor, xz.y);
  vec4 vp = uView * vec4(wp, 1.0);
  vWorld = wp; vDepth = -vp.z; vUv = aQuad * 0.5 + 0.5;
  gl_Position = uProj * vp;
}`;
const FLOOR_FS = `#version 300 es
precision highp float;
in vec3 vWorld; in float vDepth; in vec2 vUv;
uniform sampler2D uShadow;
uniform vec3 uBg; uniform vec2 uFog; uniform vec2 uTexel;
uniform float uGrid;
out vec4 frag;
void main(){
  float s = 0.0;
  s += texture(uShadow, vUv).r * 0.4;
  s += texture(uShadow, vUv + vec2(uTexel.x, 0.)).r * 0.15;
  s += texture(uShadow, vUv - vec2(uTexel.x, 0.)).r * 0.15;
  s += texture(uShadow, vUv + vec2(0., uTexel.y)).r * 0.15;
  s += texture(uShadow, vUv - vec2(0., uTexel.y)).r * 0.15;
  vec3 col = uBg * 0.985;
  // machine bed: hairline grid every 1 unit, finer ticks every 0.25
  vec2 g = abs(fract(vWorld.xz + 0.5) - 0.5) / fwidth(vWorld.xz);
  float line = 1.0 - min(min(g.x, g.y), 1.0);
  col = mix(col, vec3(0.66, 0.675, 0.70), line * 0.22 * uGrid * (1.0 - smoothstep(6.0, 30.0, vDepth)));
  col *= 1.0 - s * 0.42;
  float fog = smoothstep(uFog.x, uFog.y, vDepth);
  vec2 edge = smoothstep(0.0, 0.12, vUv) * smoothstep(1.0, 0.88, vUv);
  fog = max(fog, 1.0 - edge.x * edge.y);
  frag = vec4(mix(col, uBg, fog), 1.0);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    u[info.name] = gl.getUniformLocation(p, info.name);
  }
  return { p, u };
}

function boxGeometry() {
  const P = [], N = [], I = [];
  const faces = [
    [[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]],
    [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [0, 0, -1], [1, 0, 0]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ];
  faces.forEach(([n, u, v], f) => {
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      P.push(0.5 * (n[0] + a * u[0] + b * v[0]), 0.5 * (n[1] + a * u[1] + b * v[1]), 0.5 * (n[2] + a * u[2] + b * v[2]));
      N.push(...n);
    }
    const o = f * 4;
    // wind counter-clockwise when seen from outside
    const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const ccw = cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] > 0;
    if (ccw) I.push(o, o + 1, o + 2, o, o + 2, o + 3);
    else I.push(o, o + 2, o + 1, o, o + 3, o + 2);
  });
  return { P: new Float32Array(P), N: new Float32Array(N), I: new Uint16Array(I) };
}

export function createRenderer(canvas, { maxInstances, shadowSize = 512 }) {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  if (!gl) return null;

  const card = program(gl, CARD_VS, CARD_FS);
  const shadow = program(gl, SH_VS, SH_FS);
  const floor = program(gl, FLOOR_VS, FLOOR_FS);

  const geo = boxGeometry();
  const inst = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, inst);
  gl.bufferData(gl.ARRAY_BUFFER, maxInstances * FLOATS * 4, gl.DYNAMIC_DRAW);

  function instAttribs() {
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    const stride = FLOATS * 4;
    [[2, 0], [3, 3], [4, 6], [5, 9]].forEach(([loc, off]) => {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, stride, off * 4);
      gl.vertexAttribDivisor(loc, 1);
    });
  }

  const cardVao = gl.createVertexArray();
  gl.bindVertexArray(cardVao);
  const pb = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, pb);
  gl.bufferData(gl.ARRAY_BUFFER, geo.P, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  const nb = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, nb);
  gl.bufferData(gl.ARRAY_BUFFER, geo.N, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
  const ib = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.I, gl.STATIC_DRAW);
  instAttribs();

  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const shVao = gl.createVertexArray();
  gl.bindVertexArray(shVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  instAttribs();
  const flVao = gl.createVertexArray();
  gl.bindVertexArray(flVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);

  // shadow target
  const shTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, shTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, shadowSize, shadowSize, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shTex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  function texture(source) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([231, 228, 220, 255]));
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return t;
  }
  let cardTex = texture(null);
  let atlasTex = texture(null);

  return {
    gl,
    setCardTexture(src) { cardTex = texture(src); },
    setAtlas(src) { atlasTex = texture(src); },
    resize(w, h) {
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    },
    draw({ data, count, proj, view, cam, bg, fog, floorY, bounds, time, grid = 1 }) {
      gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * FLOATS);

      // 1. shadow splats (top-down, MAX blend)
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.viewport(0, 0, shadowSize, shadowSize);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.disable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      gl.useProgram(shadow.p);
      gl.uniform4fv(shadow.u.uBounds, bounds);
      gl.uniform1f(shadow.u.uFloor, floorY);
      gl.bindVertexArray(shVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      gl.disable(gl.BLEND);
      gl.blendEquation(gl.FUNC_ADD);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);

      // 2. scene
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(bg[0], bg[1], bg[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);

      gl.useProgram(floor.p);
      gl.uniformMatrix4fv(floor.u.uProj, false, proj);
      gl.uniformMatrix4fv(floor.u.uView, false, view);
      gl.uniform4fv(floor.u.uBounds, bounds);
      gl.uniform1f(floor.u.uFloor, floorY);
      gl.uniform3fv(floor.u.uBg, bg);
      gl.uniform2fv(floor.u.uFog, fog);
      gl.uniform2f(floor.u.uTexel, 1.5 / shadowSize, 1.5 / shadowSize);
      gl.uniform1f(floor.u.uGrid, grid);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, shTex);
      gl.uniform1i(floor.u.uShadow, 0);
      gl.bindVertexArray(flVao);
      gl.depthMask(false);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.depthMask(true);

      gl.enable(gl.CULL_FACE);
      gl.useProgram(card.p);
      gl.uniformMatrix4fv(card.u.uProj, false, proj);
      gl.uniformMatrix4fv(card.u.uView, false, view);
      gl.uniform3fv(card.u.uCam, cam);
      gl.uniform3fv(card.u.uBg, bg);
      gl.uniform2fv(card.u.uFog, fog);
      gl.uniform1f(card.u.uTime, time);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, cardTex);
      gl.uniform1i(card.u.uCard, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, atlasTex);
      gl.uniform1i(card.u.uAtlas, 1);
      gl.bindVertexArray(cardVao);
      gl.drawElementsInstanced(gl.TRIANGLES, 36, gl.UNSIGNED_SHORT, 0, count);
      gl.disable(gl.CULL_FACE);
      gl.bindVertexArray(null);
    },
  };
}

// --- tiny mat4 helpers (column-major) ---
export function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}
export function lookAt(e, c, up = [0, 1, 0]) {
  let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2];
  let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0,
    -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1,
  ]);
}
export function project(m4proj, m4view, p, w, h) {
  const v = m4view, q = m4proj;
  const x = v[0] * p[0] + v[4] * p[1] + v[8] * p[2] + v[12];
  const y = v[1] * p[0] + v[5] * p[1] + v[9] * p[2] + v[13];
  const z = v[2] * p[0] + v[6] * p[1] + v[10] * p[2] + v[14];
  const cx = q[0] * x + q[8] * z, cy = q[5] * y + q[9] * z, cw = -z;
  return { x: (cx / cw * 0.5 + 0.5) * w, y: (0.5 - cy / cw * 0.5) * h, behind: cw <= 0, depth: cw };
}
