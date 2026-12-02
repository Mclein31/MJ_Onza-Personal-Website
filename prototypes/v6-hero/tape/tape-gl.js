// Raw WebGL2 renderer for the punch tape: a strip mesh deformed by a path texture,
// a light-space shadow map (holes let light through), a grained ground and fog.

export const mat4 = {
  perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far), o = new Float32Array(16);
    o[0] = f / aspect; o[5] = f; o[10] = (far + near) * nf; o[11] = -1; o[14] = 2 * far * near * nf; return o;
  },
  ortho(l, r, b, t, n, f) {
    const o = new Float32Array(16);
    o[0] = 2 / (r - l); o[5] = 2 / (t - b); o[10] = -2 / (f - n);
    o[12] = -(r + l) / (r - l); o[13] = -(t + b) / (t - b); o[14] = -(f + n) / (f - n); o[15] = 1; return o;
  },
  lookAt(e, c, up) {
    let zx = e[0] - c[0], zy = e[1] - c[1], zz = e[2] - c[2];
    let l = Math.hypot(zx, zy, zz); zx /= l; zy /= l; zz /= l;
    let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
    l = Math.hypot(xx, xy, xz); xx /= l; xy /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    const o = new Float32Array(16);
    o[0] = xx; o[1] = yx; o[2] = zx; o[4] = xy; o[5] = yy; o[6] = zy; o[8] = xz; o[9] = yz; o[10] = zz;
    o[12] = -(xx * e[0] + xy * e[1] + xz * e[2]); o[13] = -(yx * e[0] + yy * e[1] + yz * e[2]); o[14] = -(zx * e[0] + zy * e[1] + zz * e[2]); o[15] = 1;
    return o;
  },
  mul(a, b) {
    const o = new Float32Array(16);
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      o[j * 4 + i] = a[i] * b[j * 4] + a[4 + i] * b[j * 4 + 1] + a[8 + i] * b[j * 4 + 2] + a[12 + i] * b[j * 4 + 3];
    }
    return o;
  },
};

const COMMON = /* glsl */`
float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float vnoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x), f.y); }
uniform sampler2DShadow uShadow;
uniform sampler2D uShadowRaw;
uniform float uShadowTexel;
uniform int uTaps;
const vec2 POISSON[16] = vec2[16](
  vec2(-0.94201624,-0.39906216), vec2(0.94558609,-0.76890725), vec2(-0.09418410,-0.92938870), vec2(0.34495938,0.29387760),
  vec2(-0.91588581,0.45771432), vec2(-0.81544232,-0.87912464), vec2(-0.38277543,0.27676845), vec2(0.97484398,0.75648379),
  vec2(0.44323325,-0.97511554), vec2(0.53742981,-0.47373420), vec2(-0.26496911,-0.41893023), vec2(0.79197514,0.19090188),
  vec2(-0.24188840,0.99706507), vec2(-0.81409955,0.91437590), vec2(0.19984126,0.78641367), vec2(0.14383161,-0.14100790));
// soft shadow with a blocker search: the further the paper is from what it shades, the softer the edge
float softShadow(vec4 lp, float bias, float spread){
  vec3 p = lp.xyz / lp.w * 0.5 + 0.5;
  if (p.x < 0.0 || p.x > 1.0 || p.y < 0.0 || p.y > 1.0 || p.z > 1.0) return 1.0;
  float search = 26.0 * uShadowTexel;
  float bsum = 0.0, bn = 0.0;
  for (int i = 0; i < 8; i++) {
    float d = texture(uShadowRaw, p.xy + POISSON[i*2] * search).r;
    if (d < p.z - bias) { bsum += d; bn += 1.0; }
  }
  if (bn < 0.5) return 1.0;
  float pen = clamp((p.z - bsum / bn) * spread, 1.2 * uShadowTexel, 22.0 * uShadowTexel);
  float s = 0.0;
  float rot = hash(gl_FragCoord.xy) * 6.2831;
  mat2 R = mat2(cos(rot), sin(rot), -sin(rot), cos(rot));
  for (int i = 0; i < 16; i++) {
    if (i >= uTaps) break;
    s += texture(uShadow, vec3(p.xy + R * POISSON[i] * pen, p.z - bias));
  }
  return s / float(uTaps);
}
`;

const TAPE_VS = /* glsl */`#version 300 es
precision highp float;
layout(location=0) in vec3 aV; // sample index, piece, across (-0.5..0.5)
uniform sampler2D uPath;
uniform mat4 uViewProj;
uniform mat4 uLightVP;
out vec3 vPos; out vec3 vN; out vec2 vSV; out float vCard; out float vPiece; out float vWidth;
void main(){
  int i = int(aV.x + 0.5); int p = int(aV.y + 0.5);
  vec4 P = texelFetch(uPath, ivec2(i, p*3), 0);
  vec4 B = texelFetch(uPath, ivec2(i, p*3+1), 0);
  vec4 N = texelFetch(uPath, ivec2(i, p*3+2), 0);
  float v = aV.z;
  float cup = 0.07 * (1.0 - N.w);
  vec3 pos = P.xyz + B.xyz * v * B.w + N.xyz * (v*v - 0.083) * cup * B.w;
  vN = normalize(N.xyz - B.xyz * 2.0 * v * cup);
  vPos = pos; vSV = vec2(P.w, v); vCard = N.w; vPiece = aV.y; vWidth = B.w;
  gl_Position = uViewProj * vec4(pos, 1.0);
}`;

const TAPE_FS = (shadowPass) => /* glsl */`#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vPos; in vec3 vN; in vec2 vSV; in float vCard; in float vPiece; in float vWidth;
uniform sampler2D uMask;
uniform sampler2D uCards;
uniform float uFeed, uPitch, uCols;
uniform vec3 uCam, uLightDir, uGround;
uniform mat4 uLightVP;
uniform vec2 uCardDims; // along length, across height of a card (world)
uniform float uCardS0, uPhone, uFogNear, uFogFar, uTime;
${shadowPass ? '' : COMMON}
out vec4 outColor;

// returns hole coverage (1 = open hole), orange flag in y, rim in z
vec3 holes(){
  float c = vSV.x + uFeed;
  float colf = c / uPitch;
  float cellf = (0.5 - vSV.y) * 10.0;
  float col = floor(colf), cell = clamp(floor(cellf), 0.0, 9.0);
  vec2 local = vec2(fract(colf), fract(cellf)) - 0.5;
  local.y *= vWidth; // keep holes round if the strip is widened
  vec4 m = texelFetch(uMask, ivec2(int(mod(col, uCols)), int(cell)), 0);
  float has = max(max(m.r, m.g), m.b);
  float r = m.b > 0.5 ? 0.19 : 0.41;
  float d = length(local);
  float aa = max(length(fwidth(vec2(colf, cellf))) * 0.6, 0.02);
  float hole = has * (1.0 - smoothstep(r - aa, r + aa, d));
  float rim = has * smoothstep(r + 0.07 + aa, r, d) * (1.0 - hole);
  return vec3(hole, m.g, rim);
}

vec2 cardUV(out float inCard, out float spr){
  float k = vPiece - 1.0;
  float u01 = (vSV.x - uCardS0) / uCardDims.x - k;
  float v01 = vSV.y + 0.5;
  inCard = step(0.0, k) * step(k, 4.0);
  // sprocket track along the card edge that faces +B
  float pc = min(uCardDims.x, uCardDims.y) * 0.06;
  float fromEdge = (1.0 - v01) * uCardDims.y;
  float along = u01 * uCardDims.x;
  vec2 q = vec2(mod(along, pc * 1.7) - pc * 0.85, fromEdge - pc * 1.1);
  float aa = length(fwidth(q)) * 0.7 + 1e-4;
  spr = 1.0 - smoothstep(pc * 0.36 - aa, pc * 0.36 + aa, length(q));
  vec2 uv = uPhone > 0.5 ? vec2(v01, u01) : vec2(u01, 1.0 - v01);
  return vec2(uv.x, (k + clamp(uv.y, 0.001, 0.999)) / 5.0);
}

void main(){
  vec3 h = holes();
  float inCard = 0.0, spr = 0.0;
  vec2 cuv = cardUV(inCard, spr);
  float cardMix = vCard * inCard;
  float hole = mix(h.x * (1.0 - h.y), spr, cardMix);
#ifdef SHADOW_PASS
  if (hole > 0.5) discard;
  outColor = vec4(1.0);
#else
  vec3 n = normalize(vN);
  bool back = !gl_FrontFacing;
  if (back) n = -n;
  vec3 V = normalize(uCam - vPos);
  vec3 L = normalize(uLightDir);
  float c = vSV.x + uFeed;
  // paper: cream-grey with fibres running along the tape
  float fib = vnoise(vec2(c * 6.0, vSV.y * 60.0)) * 0.65 + vnoise(vec2(c * 15.0, vSV.y * 140.0)) * 0.35;
  float mott = vnoise(vec2(c * 1.3, vSV.y * 3.0 + 4.0));
  vec3 paper = vec3(0.872, 0.846, 0.79) * (0.96 + fib * 0.06 + mott * 0.03);
  if (back) paper *= vec3(0.955, 0.958, 0.965);
  vec4 card = texture(uCards, cuv);
  vec3 base = mix(paper, mix(paper, card.rgb, card.a), cardMix);

  float sh = softShadow(uLightVP * vec4(vPos + n * 0.1, 1.0), 0.003 + 0.006 * (1.0 - abs(dot(n, normalize(uLightDir)))), 0.09);
  float ndl = dot(n, L);
  float diff = max(ndl, 0.0);
  float trans = max(-ndl, 0.0) * 0.22; // thin paper glows when lit from behind
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(n, H), 0.0), 48.0) * 0.32 + pow(max(dot(n, H), 0.0), 9.0) * 0.06;
  float rimL = pow(1.0 - max(dot(n, V), 0.0), 3.0) * 0.12;
  float amb = 0.6 + 0.08 * n.y;
  vec3 col = base * (amb + diff * 0.5 * sh + trans) + vec3(1.0, 0.98, 0.95) * spec * sh + rimL * 0.5;
  // punched edge: a thin darker wall around every hole
  col *= 1.0 - h.z * 0.32 * (1.0 - cardMix);
  // the one orange hole
  float orange = h.x * h.y * (1.0 - cardMix);
  col = mix(col, vec3(1.0, 0.31, 0.0) * (0.92 + 0.12 * diff), orange);
  // depth falloff into the grey ground
  float dist = length(uCam - vPos);
  float fog = smoothstep(uFogNear, uFogFar, dist);
  col = mix(col, uGround, fog * 0.82);
  col += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) * 0.022;
  outColor = vec4(col, 1.0 - hole);
#endif
}`;

const GROUND_VS = /* glsl */`#version 300 es
precision highp float;
layout(location=0) in vec2 aP;
uniform mat4 uViewProj; uniform mat4 uLightVP; uniform float uZ;
out vec3 vPos; out vec4 vLight;
void main(){ vec3 p = vec3(aP.x * 120.0, aP.y * 120.0, uZ); vPos = p; vLight = uLightVP * vec4(p, 1.0); gl_Position = uViewProj * vec4(p, 1.0); }`;

const GROUND_FS = /* glsl */`#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 vPos; in vec4 vLight;
uniform vec3 uGround; uniform vec2 uRes; uniform float uTime;
${COMMON}
out vec4 outColor;
void main(){
  float sh = softShadow(vLight, 0.0015, 0.08);
  vec2 uv = gl_FragCoord.xy / uRes;
  vec3 col = uGround;
  float g = vnoise(vPos.xy * 3.0) * 0.6 + vnoise(vPos.xy * 11.0) * 0.4;
  col *= 0.985 + g * 0.025;
  float vig = smoothstep(1.25, 0.25, length((uv - vec2(0.5, 0.55)) * vec2(uRes.x / uRes.y * 0.75, 1.0)));
  col *= 0.9 + 0.1 * vig;
  col = mix(col * vec3(0.845, 0.86, 0.885), col, sh);
  col += (hash(gl_FragCoord.xy + fract(uTime) * 37.0) - 0.5) * 0.03;
  outColor = vec4(col, 1.0);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src.split('\n').map((l, i) => `${i + 1}: ${l}`).join('\n'));
  return s;
}
function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name); }
  return { p, u };
}

export class TapeRenderer {
  constructor(canvas, { pieces, width, shadowSize, taps }) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    if (!gl) throw new Error('WebGL2 unavailable');
    this.gl = gl; this.canvas = canvas;
    this.pieces = pieces; this.texW = width; this.taps = taps;
    gl.getExtension('EXT_color_buffer_float');
    this.tape = program(gl, TAPE_VS, TAPE_FS(false));
    this.shadow = program(gl, TAPE_VS, TAPE_FS(true).replace('out vec4 outColor;', '#define SHADOW_PASS\nout vec4 outColor;'));
    this.ground = program(gl, GROUND_VS, GROUND_FS);

    // path texture: rows piece*3 + {pos+s, B+width, N+cardMix}
    this.pathData = new Float32Array(width * pieces.length * 3 * 4);
    this.pathTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.pathTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, pieces.length * 3, 0, gl.RGBA, gl.FLOAT, this.pathData);
    this.nearest();

    // strip mesh
    const C = 5; const verts = []; const idx = [];
    let base = 0;
    pieces.forEach((pc, p) => {
      for (let i = 0; i < pc.n; i++) for (let j = 0; j < C; j++) verts.push(i, p, -0.5 + j / (C - 1));
      for (let i = 0; i < pc.n - 1; i++) for (let j = 0; j < C - 1; j++) {
        const a = base + i * C + j, b = a + C;
        idx.push(a, b, a + 1, a + 1, b, b + 1);
      }
      base += pc.n * C;
    });
    this.count = idx.length;
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    this.gvao = gl.createVertexArray(); gl.bindVertexArray(this.gvao);
    const gb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, gb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    // shadow map with two samplers: hardware compare and raw depth
    this.shadowSize = shadowSize;
    this.shadowTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadowTex);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, shadowSize, shadowSize);
    this.shadowFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadowTex, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.cmpSampler = gl.createSampler();
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.samplerParameteri(this.cmpSampler, k, v);
    this.rawSampler = gl.createSampler();
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.samplerParameteri(this.rawSampler, k, v);

    this.maskTex = gl.createTexture();
    this.cardTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.cardTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 0]));
  }

  nearest() {
    const gl = this.gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  setMask(canvas) {
    const gl = this.gl; this.cols = canvas.width;
    gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    this.nearest();
  }

  setCards(canvas) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.cardTex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const ext = gl.getExtension('EXT_texture_filter_anisotropic');
    if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 4);
  }

  uploadPath() {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.pathTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.texW, this.pieces.length * 3, gl.RGBA, gl.FLOAT, this.pathData);
  }

  resize(w, h, dpr) {
    const c = this.canvas; const W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  }

  bindCommon(prog, s) {
    const gl = this.gl, u = prog.u;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.pathTex); gl.uniform1i(u.uPath, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.maskTex); gl.uniform1i(u.uMask, 1);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.cardTex); gl.uniform1i(u.uCards, 4);
    gl.uniform1f(u.uFeed, s.feed); gl.uniform1f(u.uPitch, s.pitch); gl.uniform1f(u.uCols, this.cols || 2048);
    gl.uniform2f(u.uCardDims, s.cardLen, s.cardH); gl.uniform1f(u.uCardS0, s.cardS0); gl.uniform1f(u.uPhone, s.phone ? 1 : 0);
  }

  bindShadowTex(u) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.shadowTex); gl.bindSampler(2, this.cmpSampler); gl.uniform1i(u.uShadow, 2);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.shadowTex); gl.bindSampler(3, this.rawSampler); gl.uniform1i(u.uShadowRaw, 3);
    gl.uniform1f(u.uShadowTexel, 1 / this.shadowSize); gl.uniform1i(u.uTaps, this.taps);
  }

  render(s) {
    const gl = this.gl;
    this.uploadPath();
    // shadow pass (unbind the depth texture first so it never feeds back)
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowFbo);
    gl.viewport(0, 0, this.shadowSize, this.shadowSize);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.shadow.p);
    gl.bindSampler(2, null); gl.bindSampler(3, null);
    this.bindCommon(this.shadow, s);
    gl.uniformMatrix4fv(this.shadow.u.uViewProj, false, s.lightVP);
    gl.uniformMatrix4fv(this.shadow.u.uLightVP, false, s.lightVP);
    gl.bindVertexArray(this.vao); gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);

    // main pass
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(s.ground[0], s.ground[1], s.ground[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.useProgram(this.ground.p);
    const gu = this.ground.u;
    this.bindShadowTex(gu);
    gl.uniformMatrix4fv(gu.uViewProj, false, s.viewProj); gl.uniformMatrix4fv(gu.uLightVP, false, s.lightVP);
    gl.uniform1f(gu.uZ, s.groundZ); gl.uniform3fv(gu.uGround, s.ground); gl.uniform2f(gu.uRes, this.canvas.width, this.canvas.height); gl.uniform1f(gu.uTime, s.time);
    gl.depthMask(false);
    gl.bindVertexArray(this.gvao); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);

    gl.useProgram(this.tape.p);
    const u = this.tape.u;
    this.bindCommon(this.tape, s);
    this.bindShadowTex(u);
    gl.uniformMatrix4fv(u.uViewProj, false, s.viewProj); gl.uniformMatrix4fv(u.uLightVP, false, s.lightVP);
    gl.uniform3fv(u.uCam, s.cam); gl.uniform3fv(u.uLightDir, s.lightDir); gl.uniform3fv(u.uGround, s.ground);
    gl.uniform1f(u.uFogNear, s.fogNear); gl.uniform1f(u.uFogFar, s.fogFar); gl.uniform1f(u.uTime, s.time);
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.bindVertexArray(this.vao); gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.bindVertexArray(null);
    gl.bindSampler(2, null); gl.bindSampler(3, null);
  }
}
