// GLSL ES 1.00 shaders for MACHINED TYPE (OGL 1.0.11 / WebGL1 & WebGL2 compatible)

const STUDIO_COMMON = /* glsl */ `
float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// High-contrast photographic studio softbox + dark negative-fill environment for believable brushed metal.
vec3 sampleStudioEnv(vec3 R, float t, vec2 lightBias) {
  vec3 dir = normalize(R);
  // Subtle sweeping studio reflection shift
  float sweep = sin(t * 0.42) * 0.28 + lightBias.x * 0.38;
  float tilt = cos(t * 0.31) * 0.14 + lightBias.y * 0.28;

  // Base cool studio cyclorama gradient
  vec3 skyTop = vec3(0.95, 0.96, 0.98);
  vec3 horizon = vec3(0.76, 0.78, 0.81);
  vec3 floorCol = vec3(0.86, 0.87, 0.89);
  vec3 env = dir.y > 0.0
    ? mix(horizon, skyTop, pow(clamp(dir.y, 0.0, 1.0), 0.65))
    : mix(horizon, floorCol, pow(clamp(-dir.y, 0.0, 1.0), 0.5));

  // Negative-fill dark studio flags (critical for genuine metallic sheen!)
  float flagBand = exp(-pow((dir.y + 0.08 - tilt * 0.4) * 5.2, 2.0));
  env = mix(env, vec3(0.11, 0.12, 0.14), flagBand * 0.72);

  float sideFlag = exp(-pow((dir.x + 0.55 - sweep * 0.5) * 4.0, 2.0));
  env = mix(env, vec3(0.15, 0.16, 0.19), sideFlag * 0.45);

  // Primary sweeping diagonal studio softbox strip
  float diag = dir.x * 0.72 + dir.y * 0.69 - sweep * 0.55 - 0.18;
  float softbox1 = smoothstep(0.32, 0.04, abs(diag)) * smoothstep(-0.35, 0.45, dir.z);
  env += vec3(1.18, 1.20, 1.24) * softbox1 * 0.92;

  // Crisp secondary rim softbox on upper-right edge
  float diag2 = dir.x * 0.55 - dir.y * 0.83 + sweep * 0.35 + 0.58;
  float softbox2 = smoothstep(0.22, 0.02, abs(diag2)) * smoothstep(-0.5, 0.6, dir.z);
  env += vec3(0.95, 0.97, 1.0) * softbox2 * 0.62;

  // Overhead zenith specular bar
  float topBar = smoothstep(0.62, 0.94, dir.y);
  env += vec3(0.45, 0.46, 0.48) * topBar;

  return env;
}

float ggxSpec(vec3 N, vec3 V, vec3 L, float rough) {
  vec3 H = normalize(V + L);
  float ndh = max(dot(N, H), 0.0);
  float ndl = max(dot(N, L), 0.0);
  float a = max(rough * rough, 0.008);
  float a2 = a * a;
  float denom = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = a2 / (3.14159265 * denom * denom + 1e-5);
  return D * ndl;
}
`;

export const METAL_VERT = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
attribute float aPart;

uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform mat3 normalMatrix;

varying vec3 vWorldPos;
varying vec3 vLocalPos;
varying vec3 vNormal;
varying vec2 vUv;
varying float vPart;

void main() {
  vLocalPos = position;
  vUv = uv;
  vPart = aPart;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const METAL_FRAG = /* glsl */ `
precision highp float;

uniform vec3 uCameraPos;
uniform vec3 uLightPos;
uniform vec2 uLightBias;
uniform float uTime;
uniform float uHeat;
uniform float uIsRivet;
uniform float uClipPlaten;
uniform float uPlatenZ;
uniform float uOpacity;
uniform float uFogStart;
uniform float uFogEnd;

varying vec3 vWorldPos;
varying vec3 vLocalPos;
varying vec3 vNormal;
varying vec2 vUv;
varying float vPart;

${STUDIO_COMMON}

void main() {
  // Clean physical emergence up through the solid machined plate during punch-press intro
  if (uClipPlaten > 0.5 && vWorldPos.z < uPlatenZ - 0.003) {
    discard;
  }

  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCameraPos - vWorldPos);
  vec3 L = normalize(uLightPos - vWorldPos);
  vec3 L2 = normalize(vec3(-4.2, -2.5, 4.8) - vWorldPos);

  float isFront = 1.0 - step(0.5, vPart);
  float isBevel = step(0.5, vPart) * (1.0 - step(1.5, vPart));
  float isSide  = step(1.5, vPart) * (1.0 - step(2.5, vPart));
  float isBack  = step(2.5, vPart);

  // Fine anisotropic CNC brushed grain + milling toolpath flutes
  float brushH = vnoise(vec2(vLocalPos.x * 16.0, vLocalPos.y * 195.0)) * 0.65
               + vnoise(vec2(vLocalPos.x * 42.0, vLocalPos.y * 420.0)) * 0.35;
  float radialBrush = vnoise(vec2(length(vLocalPos.xy) * 260.0, atan(vLocalPos.y, vLocalPos.x) * 4.0));
  float millFlute = sin(vUv.x * 110.0) * 0.5 + 0.5;
  float grain = mix(brushH, radialBrush, uIsRivet * isFront);

  // Perturb normal subtly along brushed streaks / milling marks
  vec3 nPerturb = vec3(
    (grain - 0.5) * 0.055 * (isFront + isBack),
    (grain - 0.5) * 0.085 * isFront + (millFlute - 0.5) * 0.06 * isSide,
    0.0
  );
  N = normalize(N + nPerturb);

  // Base metallic albedo & roughness per machined surface region
  vec3 baseMetal = mix(vec3(0.42, 0.44, 0.47), vec3(0.54, 0.56, 0.60), grain);
  vec3 bevelMetal = vec3(0.76, 0.78, 0.81);
  vec3 sideMetal = mix(vec3(0.24, 0.26, 0.29), vec3(0.35, 0.37, 0.41), millFlute * 0.6 + 0.2);
  vec3 backMetal = mix(vec3(0.10, 0.11, 0.13), vec3(0.15, 0.16, 0.19), grain);

  // Sidewall ambient occlusion (darker toward the platen base, brighter near front bevel)
  float sideAO = mix(0.62, 1.06, clamp(vUv.y, 0.0, 1.0));
  sideMetal *= sideAO;

  vec3 albedo = baseMetal * isFront + bevelMetal * isBevel + sideMetal * isSide + backMetal * isBack;
  float rough = 0.27 * isFront + 0.11 * isBevel + 0.36 * isSide + 0.42 * isBack;

  // Hot Forged International Orange Rivet (.)
  if (uIsRivet > 0.5) {
    vec3 orangeBase = mix(vec3(0.95, 0.28, 0.01), vec3(1.0, 0.35, 0.04), grain);
    vec3 orangeSide = vec3(0.68, 0.18, 0.01) * sideAO;
    vec3 orangeBevel = vec3(1.0, 0.44, 0.14);
    albedo = orangeBase * isFront + orangeBevel * isBevel + orangeSide * isSide + vec3(0.32, 0.10, 0.03) * isBack;
    rough = 0.22 * isFront + 0.09 * isBevel + 0.32 * isSide + 0.38 * isBack;
  }

  // Reflections & PBR-inspired studio lighting
  vec3 R = reflect(-V, N);
  vec3 env = sampleStudioEnv(R, uTime, uLightBias);

  float ndv = max(dot(N, V), 0.0);
  float fresnel = pow(1.0 - ndv, 3.6);
  float ndl1 = max(dot(N, L), 0.0);
  float ndl2 = max(dot(N, L2), 0.0);

  // Key + fill diffuse + studio environment reflection
  float metalness = uIsRivet > 0.5 ? 0.52 : (0.86 - isBack * 0.35);
  vec3 diffuse = albedo * (0.28 + 0.68 * ndl1 + 0.22 * ndl2);
  vec3 specTint = mix(vec3(1.0), albedo * 1.15 + 0.18, metalness);

  float spec1 = ggxSpec(N, V, L, rough);
  float spec2 = ggxSpec(N, V, L2, rough * 1.35) * 0.35;

  // Extra razor-sharp studio glint along the 45° diamond-cut bevels
  float bevelGlint = isBevel * pow(max(dot(N, normalize(V + L)), 0.0), 36.0) * 1.35;

  vec3 refl = env * mix(albedo * 1.12, vec3(1.0), fresnel * 0.72 + isBevel * 0.35);
  vec3 col = mix(diffuse, refl, mix(0.38, 0.78, metalness))
           + specTint * (spec1 * 0.55 + spec2 * 0.25 + bevelGlint);

  // Subtle rim light separating silhouette cleanly from grey platen
  col += vec3(0.88, 0.90, 0.94) * fresnel * (0.16 + isBevel * 0.32) * (1.0 - uIsRivet * 0.4);

  // Incandescent punch-press friction heat along sheared bevel (or glowing hot rivet strike)
  if (uHeat > 0.001) {
    vec3 hotCol = mix(vec3(1.0, 0.31, 0.0), vec3(1.0, 0.76, 0.32), clamp(uHeat * 0.9, 0.0, 1.0));
    float heatMask = uIsRivet > 0.5 ? (0.45 + 0.55 * (1.0 - ndv) + isBevel * 0.5) : (isBevel * 1.1 + isSide * 0.35);
    col += hotCol * uHeat * heatMask * 1.15;
  }

  // Subtle filmic tone compression so highlights gleam without harsh clipping
  col = col / (1.0 + col * 0.18);

  // Atmospheric studio depth fog -> #E9EAEC
  float dist = length(uCameraPos - vWorldPos);
  float fog = smoothstep(uFogStart, uFogEnd, dist);
  vec3 bgCol = vec3(0.9137, 0.9176, 0.9255); // #E9EAEC
  col = mix(col, bgCol, fog * 0.88);

  gl_FragColor = vec4(col, uOpacity);
}
`;

export const PLATEN_VERT = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;

uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;

varying vec3 vWorldPos;
varying vec2 vUv;

void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const PLATEN_FRAG = /* glsl */ `
precision highp float;

uniform vec3 uLightPos;
uniform float uTime;
uniform float uOpacity;
uniform vec2 uShockOrigin;
uniform float uShockRadius;
uniform float uShockStrength;
uniform float uGridFade;

varying vec3 vWorldPos;
varying vec2 vUv;

${STUDIO_COMMON}

void main() {
  vec2 p = vWorldPos.xy;
  vec3 bgCol = vec3(0.9137, 0.9176, 0.9255); // #E9EAEC

  // Fine bead-blasted grey steel grain + subtle horizontal machining brush
  float fineGrain = hash21(floor(p * 115.0)) - 0.5;
  float brush = (vnoise(vec2(p.x * 12.0, p.y * 140.0)) - 0.5) * 0.022;

  // Soft overhead studio lighting falloff across the platen
  vec3 L = uLightPos - vWorldPos;
  float lDist = length(L);
  vec3 lDir = L / max(lDist, 0.001);
  float lightPool = clamp(dot(vec3(0.0, 0.0, 1.0), lDir), 0.0, 1.0);
  float radialPool = exp(-dot(p - uLightPos.xy * 0.25, p - uLightPos.xy * 0.25) * 0.045);

  vec3 col = bgCol
    + vec3(0.032, 0.032, 0.035) * radialPool * lightPool
    - vec3(0.026, 0.026, 0.024) * (1.0 - radialPool)
    + vec3(fineGrain * 0.024 + brush);

  // Subtle precision CNC fixture grid & registration ticks (fades near outer studio edge)
  float edgeMask = smoothstep(5.8, 2.2, length(p * vec2(0.75, 1.05)));
  vec2 cell = abs(fract(p * 1.25 + 0.5) - 0.5) / 1.25;
  float lineX = 1.0 - smoothstep(0.003, 0.007, cell.x);
  float lineY = 1.0 - smoothstep(0.003, 0.007, cell.y);
  float grid = max(lineX, lineY) * 0.038 * edgeMask * uGridFade;
  // Crisp hairline crosshairs at grid intersections
  float crossTick = (1.0 - smoothstep(0.003, 0.006, min(cell.x, cell.y)))
                  * (1.0 - smoothstep(0.045, 0.06, max(cell.x, cell.y)))
                  * 0.085 * edgeMask * uGridFade;
  col -= vec3(grid + crossTick);

  // Expanding hydraulic / thermal shockwave ring when the hot orange rivet drops in
  if (uShockStrength > 0.001) {
    float d = length(p - uShockOrigin);
    float ring = exp(-pow((d - uShockRadius) * 14.0, 2.0));
    float innerGlow = exp(-d * d * 7.0) * 0.35;
    vec3 shockOrange = vec3(1.0, 0.31, 0.0);
    col = mix(col, shockOrange, clamp((ring * 0.55 + innerGlow) * uShockStrength, 0.0, 0.65));
    // Crisp mechanical pressure bevel on shock front
    col -= vec3(0.06) * exp(-pow((d - uShockRadius - 0.06) * 20.0, 2.0)) * uShockStrength;
  }

  // Seamless outer fade into #E9EAEC studio cyclorama (no harsh rectangle edge)
  float outerFade = smoothstep(10.5, 4.4, length(p * vec2(0.68, 0.92)));
  col = mix(bgCol, col, outerFade);

  gl_FragColor = vec4(col, uOpacity * outerFade);
}
`;

export const SHADOW_VERT = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;

uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;

varying vec2 vUv;
varying vec3 vWorldPos;

void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const SHADOW_FRAG = /* glsl */ `
precision highp float;

uniform vec3 uColor;
uniform float uAlpha;

varying vec2 vUv;
varying vec3 vWorldPos;

void main() {
  // Subtle gradient inside recessed die pocket or cast contact shadow
  float grad = mix(0.85, 1.08, clamp(vUv.y, 0.0, 1.0));
  gl_FragColor = vec4(uColor * grad, uAlpha);
}
`;

export const PARTICLE_VERT = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute float aSize;
attribute float aAlpha;
attribute float aKind;

uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform float uDpr;

varying float vAlpha;
varying float vKind;

void main() {
  vAlpha = aAlpha;
  vKind = aKind;
  vec4 mv = viewMatrix * vec4(position, 1.0);
  float dist = max(-mv.z, 0.5);
  gl_PointSize = clamp((aSize * uDpr * 46.0) / dist, 1.5, 28.0);
  gl_Position = projectionMatrix * mv;
}
`;

export const PARTICLE_FRAG = /* glsl */ `
precision highp float;

varying float vAlpha;
varying float vKind;

void main() {
  if (vAlpha <= 0.005) discard;
  vec2 c = gl_PointCoord - 0.5;
  float r = length(c) * 2.0;
  if (r > 1.0) discard;

  if (vKind < 0.5) {
    // Crisp incandescent orange punch spark (fiery #FF4F00 body + bright amber-gold core)
    float core = exp(-r * r * 9.0);
    float body = pow(1.0 - r, 1.55);
    vec3 col = mix(vec3(0.98, 0.27, 0.0), vec3(1.0, 0.80, 0.36), core);
    gl_FragColor = vec4(col, clamp((body * 0.95 + core * 0.55) * vAlpha, 0.0, 1.0));
  } else {
    // Tactile cool-slate metallic grain dust speck
    float soft = pow(1.0 - r, 1.35);
    vec3 dustCol = vec3(0.28, 0.30, 0.34);
    gl_FragColor = vec4(dustCol, soft * vAlpha * 0.68);
  }
}
`;

export const PANEL_VERT = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec2 uv;
attribute float aPart;

uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;

varying vec3 vWorldPos;
varying vec3 vLocalPos;
varying vec3 vNormal;
varying vec2 vUv;
varying float vPart;

void main() {
  vLocalPos = position;
  vUv = uv;
  vPart = aPart;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;

export const PANEL_FRAG = /* glsl */ `
precision highp float;

uniform sampler2D tFlap;
uniform sampler2D tCard;
uniform float uMorph;       // 0 = split-flap nameplate, 1 = full machined project card
uniform float uActive;      // 1 = center hero card, 0 = outer curved ribbon card
uniform float uOpacity;
uniform float uTime;
uniform vec3 uCameraPos;
uniform vec3 uLightPos;
uniform vec2 uLightBias;
uniform float uFogStart;
uniform float uFogEnd;

varying vec3 vWorldPos;
varying vec3 vLocalPos;
varying vec3 vNormal;
varying vec2 vUv;
varying float vPart;

${STUDIO_COMMON}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCameraPos - vWorldPos);
  vec3 L = normalize(uLightPos - vWorldPos);

  float isFront = 1.0 - step(0.5, vPart);
  float isBevel = step(0.5, vPart) * (1.0 - step(1.5, vPart));
  float isSide  = step(1.5, vPart) * (1.0 - step(2.5, vPart));
  float isBack  = step(2.5, vPart);

  vec3 col;

  if (isFront > 0.5) {
    // OGL Texture defaults flipY=true, so vUv.y=1 maps directly to canvas top (y=0)
    vec2 tuv = vUv;
    vec3 flapTex = texture2D(tFlap, tuv).rgb;
    vec3 cardTex = texture2D(tCard, tuv).rgb;

    // Mechanical vertical shutter/reveal wipe from center split-flap seam outward!
    float distFromMid = abs(vUv.y - 0.5) * 2.0;
    float wipe = smoothstep(distFromMid - 0.14, distFromMid + 0.14, uMorph * 1.18 - 0.04);
    vec3 texCol = mix(flapTex, cardTex, wipe);

    // Subtle orange laser-scan seam flash right along the mechanical transition edge
    float edgeFlash = exp(-pow((uMorph * 1.14 - distFromMid) * 16.0, 2.0)) * sin(clamp(uMorph, 0.0, 1.0) * 3.14159);
    texCol += vec3(1.0, 0.34, 0.04) * edgeFlash * 0.28;

    // Controlled satin sheen (matte anodized on split-flaps -> zero white glare blowout; subtle glass reflection on unfolded screenshots)
    float ndl = max(dot(N, L), 0.0);
    float ndv = max(dot(N, V), 0.0);
    vec3 R = reflect(-V, N);
    vec3 env = min(sampleStudioEnv(R, uTime, uLightBias), vec3(1.15));
    float specRough = mix(0.44, 0.28, wipe);
    float spec = min(ggxSpec(N, V, L, specRough), 0.85);
    float fresnel = pow(1.0 - ndv, 3.6);

    // Upper region of full project card is recessed display glass; lower is matte satin aluminum
    float screenMask = smoothstep(0.32, 0.37, vUv.y) * smoothstep(0.95, 0.92, vUv.y)
                     * smoothstep(0.04, 0.07, vUv.x) * smoothstep(0.96, 0.93, vUv.x);
    float gloss = mix(0.032, mix(0.045, 0.11, screenMask), wipe);

    float lightGain = mix(0.90, 1.03, ndl * 0.55 + 0.45) * mix(0.93, 1.03, uActive);
    col = texCol * lightGain + env * gloss * (0.28 + fresnel * 0.75) + vec3(0.95, 0.97, 1.0) * spec * mix(0.055, mix(0.06, 0.14, screenMask), wipe);

    // Crisp mechanical center hinge shadow when in split-flap state
    float hingeLine = exp(-pow((vUv.y - 0.5) * 95.0, 2.0)) * (1.0 - wipe);
    col *= 1.0 - hingeLine * 0.58;
  } else {
    // Milled aluminum frame bevel, sidewalls & dark anodized rear chassis
    float grain = vnoise(vec2(vLocalPos.x * 24.0, vLocalPos.y * 180.0));
    vec3 R = reflect(-V, N);
    vec3 env = sampleStudioEnv(R, uTime, uLightBias);
    float ndl = max(dot(N, L), 0.0);
    float spec = ggxSpec(N, V, L, isBevel > 0.5 ? 0.11 : 0.34);

    vec3 metalBase = vec3(0.74, 0.76, 0.80) * isBevel
                   + mix(vec3(0.42, 0.44, 0.48), vec3(0.56, 0.58, 0.62), grain) * isSide
                   + mix(vec3(0.11, 0.12, 0.14), vec3(0.16, 0.17, 0.20), grain) * isBack;

    // Subtle machined backplate ribs
    if (isBack > 0.5) {
      float rib = smoothstep(0.4, 0.6, sin(vUv.y * 55.0));
      metalBase *= 0.86 + rib * 0.22;
    }

    col = mix(metalBase * (0.35 + 0.65 * ndl), env * (metalBase + 0.12), 0.58)
        + vec3(1.0) * spec * (isBevel > 0.5 ? 0.85 : 0.30);
  }

  // Soft studio depth fog into #E9EAEC
  float dist = length(uCameraPos - vWorldPos);
  float fog = smoothstep(uFogStart, uFogEnd, dist);
  vec3 bgCol = vec3(0.9137, 0.9176, 0.9255);
  col = mix(col, bgCol, fog * 0.82);

  gl_FragColor = vec4(col, uOpacity);
}
`;

export const FLOOR_SHADOW_VERT = /* glsl */ `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}
`;

export const FLOOR_SHADOW_FRAG = /* glsl */ `
precision highp float;
uniform float uAlpha;
varying vec2 vUv;
void main() {
  vec2 d = (vUv - 0.5) * 2.0;
  float r2 = dot(d, d);
  float soft = exp(-r2 * 3.4) * smoothstep(1.0, 0.15, sqrt(r2));
  gl_FragColor = vec4(0.06, 0.065, 0.08, soft * uAlpha);
}
`;
