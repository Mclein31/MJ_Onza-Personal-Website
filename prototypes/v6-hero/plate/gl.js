// Raw WebGL renderer for the machined plate: normal-from-height, brushed anisotropic
// specular, painted markings, orange enamel inlay. One full-screen triangle, one texture.

const VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5);
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uMap;
uniform vec2 uTexel;
uniform vec2 uSize;
uniform vec3 uLight;
uniform mat3 uRot;
uniform float uDepth;
uniform float uLift;
uniform float uHQ;
uniform float uCam;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i), b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
  vec4 t = texture2D(uMap, vUv);
  float a = t.a;
  if (a < 0.004) { gl_FragColor = vec4(0.0); return; }
  float h = t.r;
  float hl = texture2D(uMap, vUv - vec2(uTexel.x, 0.0)).r;
  float hr = texture2D(uMap, vUv + vec2(uTexel.x, 0.0)).r;
  float hu = texture2D(uMap, vUv - vec2(0.0, uTexel.y)).r;
  float hd = texture2D(uMap, vUv + vec2(0.0, uTexel.y)).r;

  // Brushed grain: long along x, tight along y.
  vec2 px = vUv * uSize;
  float g = vnoise(vec2(px.x * 0.010, px.y * 1.6));
  if (uHQ > 0.5) g = g * 0.55 + vnoise(vec2(px.x * 0.045 + 17.0, px.y * 3.7)) * 0.3 + hash(floor(px * 1.3)) * 0.15;

  vec3 n = normalize(vec3((hl - hr) * uDepth, (hu - hd) * uDepth, 1.0));
  n = normalize(n + vec3(0.0, (g - 0.5) * 0.07, 0.0));

  float aspect = uSize.x / uSize.y;
  vec3 P = uRot * vec3((vUv.x - 0.5) * aspect, vUv.y - 0.5, 0.0);
  vec3 N = normalize(uRot * n);
  vec3 T = normalize(uRot * vec3(1.0, 0.0, 0.0));
  vec3 Lv = uLight - P;
  float dist = length(Lv);
  vec3 L = Lv / dist;
  vec3 V = normalize(vec3(0.0, 0.0, uCam) - P);
  vec3 H = normalize(L + V);
  float ndl = max(dot(N, L), 0.0);
  vec3 B = normalize(cross(N, T));
  vec3 T2 = cross(B, N);
  float ht = dot(H, T2), hb = dot(H, B), hn = max(dot(H, N), 0.05);
  float ax = 0.14, ay = 0.5;
  float spec = exp(-((ht * ht) / (ax * ax) + (hb * hb) / (ay * ay)) / (hn * hn)) * ndl;
  float fall = 1.0 / (1.0 + dist * dist * 0.9);

  // Albedo: bead-blasted aluminium, darker in cuts, painted marks, orange enamel.
  vec3 base = vec3(0.80, 0.815, 0.835) * (0.965 + (g - 0.5) * 0.09);
  float cav = smoothstep(0.16, 0.97, h);
  vec3 alb = base * mix(0.27, 1.0, cav);
  alb = mix(alb, vec3(0.10, 0.105, 0.115), t.b);
  alb = mix(alb, vec3(1.0, 0.31, 0.0), t.g);

  // Fixed soft key from upper-left keeps the engraving legible wherever the probe light is.
  vec3 K = normalize(uRot * vec3(-0.45, -0.75, 0.55));
  float key = max(dot(N, K), 0.0);
  vec3 col = alb * (0.66 + 0.26 * key + 0.30 * ndl * fall);
  float specAmt = mix(0.42, 0.9, t.g) * (1.0 - t.b * 0.75);
  col += vec3(1.0, 0.985, 0.96) * spec * fall * specAmt;
  // Wall glint: steep chamfers catch the light as a thin bright line.
  float wall = 1.0 - N.z;
  col += vec3(1.0, 0.97, 0.92) * pow(max(dot(reflect(-L, N), V), 0.0), 18.0) * wall * 2.2 * fall;
  col *= 1.0 - uLift * 0.28 * (1.0 - cav) * (1.0 - t.b);
  gl_FragColor = vec4(min(col, vec3(1.0)) * a, a);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}

export function createRenderer(canvas, { lite = false, onLost } = {}) {
  let gl = null;
  try {
    gl = canvas.getContext('webgl', {
      alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false,
      powerPreference: lite ? 'low-power' : 'high-performance',
    });
  } catch { gl = null; }
  if (!gl) return null;

  let prog;
  try {
    prog = gl.createProgram();
    gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  } catch (e) {
    console.warn('[plate] shader failed', e);
    return null;
  }
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const U = {};
  ['uMap', 'uTexel', 'uSize', 'uLight', 'uRot', 'uDepth', 'uLift', 'uHQ', 'uCam'].forEach((n) => { U[n] = gl.getUniformLocation(prog, n); });

  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.uniform1i(U.uMap, 0);
  gl.uniform1f(U.uHQ, lite ? 0 : 1);

  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); onLost && onLost(); });

  const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
  let size = [1, 1];

  return {
    maxTex,
    setMap({ data, W, H }, mapScale) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
      gl.uniform2f(U.uTexel, 1 / W, 1 / H);
      // Height slope per texel → normal tilt; keep the look constant across map scales.
      gl.uniform1f(U.uDepth, 5.5 / mapScale);
    },
    resize(w, h, dpr) {
      const cw = Math.max(1, Math.round(w * dpr)), ch = Math.max(1, Math.round(h * dpr));
      if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
      gl.viewport(0, 0, cw, ch);
      size = [w, h];
      gl.uniform2f(U.uSize, w, h);
    },
    draw({ light, rot, lift, cam }) {
      gl.uniform3f(U.uLight, light[0], light[1], light[2]);
      gl.uniformMatrix3fv(U.uRot, false, rot);
      gl.uniform1f(U.uLift, lift);
      gl.uniform1f(U.uCam, cam);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    get size() { return size; },
  };
}
