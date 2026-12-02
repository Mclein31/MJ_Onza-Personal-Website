// Single-draw-call WebGL2 instanced quad renderer for micro ledger records,
// with a transparent 2D canvas fallback if WebGL2 is unavailable.

import { ATLAS_ROWS } from './atlas.js';

export const FLOATS_PER_INSTANCE = 8; // x, y, w, h, atlasRow, alpha, orangeMix, uvWidthRatio

const VERT_SRC = `#version 300 es
precision highp float;

in vec2 aQuad;
in vec4 aRect;     // x, y, w, h (CSS px)
in vec4 aMeta;     // atlasRow, alpha, orangeMix, uvWidthRatio

uniform vec2 uViewport;

out vec2 vUv;
out float vAlpha;
out float vOrange;

void main() {
  vec2 pos = aRect.xy + aQuad * aRect.zw;
  vec2 ndc = (pos / uViewport) * 2.0 - 1.0;
  ndc.y = -ndc.y;
  gl_Position = vec4(ndc, 0.0, 1.0);

  float row = aMeta.x;
  float v0 = row / ${ATLAS_ROWS.toFixed(1)};
  float v1 = (row + 1.0) / ${ATLAS_ROWS.toFixed(1)};
  // Flip V inside atlas strip because texImage2D uploads top-down at y=0
  vUv = vec2(aQuad.x * aMeta.w, mix(v0, v1, aQuad.y));
  vAlpha = aMeta.y;
  vOrange = aMeta.z;
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec2 vUv;
in float vAlpha;
in float vOrange;

uniform sampler2D uAtlas;

out vec4 outColor;

const vec3 INK = vec3(0.0588, 0.0627, 0.0706);      // #0F1012
const vec3 ORANGE = vec3(1.0, 0.3098, 0.0);         // #FF4F00

void main() {
  float mask = texture(uAtlas, vUv).a;
  float a = mask * vAlpha;
  if (a < 0.01) discard;
  vec3 col = mix(INK, ORANGE, vOrange);
  outColor = vec4(col * a, a);
}
`;

function compileShader(gl, type, src) {
  const sh = gl.createShader(type);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(info || 'Shader compile failed');
  }
  return sh;
}

function create2DFallback(canvas, atlasCanvas) {
  const ctx = canvas.getContext('2d');
  const buildTinted = (color) => {
    const c = document.createElement('canvas');
    c.width = atlasCanvas.width;
    c.height = atlasCanvas.height;
    const x = c.getContext('2d');
    x.drawImage(atlasCanvas, 0, 0);
    x.globalCompositeOperation = 'source-in';
    x.fillStyle = color;
    x.fillRect(0, 0, c.width, c.height);
    return c;
  };
  const inkAtlas = buildTinted('#0F1012');
  const orangeAtlas = buildTinted('#FF4F00');
  const rowH = atlasCanvas.height / ATLAS_ROWS;

  return {
    mode: '2d',
    resize(w, h, dpr) {
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    },
    render(data, count, w, h) {
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < count; i++) {
        const base = i * FLOATS_PER_INSTANCE;
        const alpha = data[base + 5];
        if (alpha <= 0.01) continue;
        const x = data[base];
        const y = data[base + 1];
        const rw = data[base + 2];
        const rh = data[base + 3];
        const row = Math.round(data[base + 4]);
        const orangeMix = data[base + 6];
        const uvRatio = data[base + 7];
        const src = orangeMix > 0.5 ? orangeAtlas : inkAtlas;
        ctx.globalAlpha = Math.min(1, alpha);
        ctx.drawImage(
          src,
          0,
          row * rowH,
          atlasCanvas.width * uvRatio,
          rowH,
          x,
          y,
          rw,
          rh
        );
      }
      ctx.globalAlpha = 1;
    },
    destroy() {},
  };
}

export function createLedgerRenderer(canvas, atlasCanvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    powerPreference: 'high-performance',
  });

  if (!gl) {
    return create2DFallback(canvas, atlasCanvas);
  }

  let prog;
  try {
    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog) || 'Program link failed');
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
  } catch (err) {
    console.warn('WebGL2 fallback:', err);
    return create2DFallback(canvas, atlasCanvas);
  }

  gl.useProgram(prog);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);

  // Unit quad (triangle strip)
  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const aQuad = gl.getAttribLocation(prog, 'aQuad');
  gl.enableVertexAttribArray(aQuad);
  gl.vertexAttribPointer(aQuad, 2, gl.FLOAT, false, 0, 0);

  // Interleaved per-instance buffer
  const instBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
  const stride = FLOATS_PER_INSTANCE * 4;

  const aRect = gl.getAttribLocation(prog, 'aRect');
  gl.enableVertexAttribArray(aRect);
  gl.vertexAttribPointer(aRect, 4, gl.FLOAT, false, stride, 0);
  gl.vertexAttribDivisor(aRect, 1);

  const aMeta = gl.getAttribLocation(prog, 'aMeta');
  gl.enableVertexAttribArray(aMeta);
  gl.vertexAttribPointer(aMeta, 4, gl.FLOAT, false, stride, 16);
  gl.vertexAttribDivisor(aMeta, 1);

  // Upload monospace atlas texture
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlasCanvas);

  const uViewport = gl.getUniformLocation(prog, 'uViewport');
  const uAtlas = gl.getUniformLocation(prog, 'uAtlas');
  gl.uniform1i(uAtlas, 0);

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  let capacity = 0;

  return {
    mode: 'webgl2',
    resize(w, h, dpr) {
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    },
    render(data, count, w, h) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      if (count <= 0) return;

      gl.useProgram(prog);
      gl.bindVertexArray(vao);
      gl.uniform2f(uViewport, w, h);

      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      const view = data.subarray(0, count * FLOATS_PER_INSTANCE);
      if (count > capacity) {
        capacity = count + 256;
        gl.bufferData(gl.ARRAY_BUFFER, capacity * stride, gl.DYNAMIC_DRAW);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, view);

      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    },
    destroy() {
      gl.deleteBuffer(quadBuf);
      gl.deleteBuffer(instBuf);
      gl.deleteTexture(tex);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(prog);
    },
  };
}
