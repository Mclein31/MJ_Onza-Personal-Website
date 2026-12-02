import {
  Renderer,
  Camera,
  Transform,
  Geometry,
  Program,
  Mesh,
  Plane,
  Vec3,
} from '/vendor/ogl/index.js';
import { GLYPH_DATA } from './glyph-data.js';
import {
  buildGlyphGeometry,
  buildGlyphShadowGeometry,
  buildRivetGeometry,
  buildDiscShadowGeometry,
  buildPanelGeometry,
} from './geometry.js';
import {
  METAL_VERT,
  METAL_FRAG,
  PLATEN_VERT,
  PLATEN_FRAG,
  SHADOW_VERT,
  SHADOW_FRAG,
  PARTICLE_VERT,
  PARTICLE_FRAG,
  PANEL_VERT,
  PANEL_FRAG,
  FLOOR_SHADOW_VERT,
  FLOOR_SHADOW_FRAG,
} from './shaders.js';
import { PROJECTS, createProjectTextures } from './textures.js';

const LETTERS_SPEC = [
  // Row 0 on desktop ("McLein Jei"), Row 0 ("McLein") + Row 1 ("Jei") on portrait phone
  { ch: 'M', group: 0, word: 0 },
  { ch: 'c', group: 0, word: 0 },
  { ch: 'L', group: 0, word: 0 },
  { ch: 'e', group: 1, word: 0 },
  { ch: 'i', group: 1, word: 0 },
  { ch: 'n', group: 1, word: 0 },
  { ch: 'J', group: 2, word: 1 },
  { ch: 'e', group: 2, word: 1 },
  { ch: 'i', group: 2, word: 1 },
  // Row 1 on desktop ("Onza"), Row 2 on portrait phone
  { ch: 'O', group: 3, word: 2 },
  { ch: 'n', group: 3, word: 2 },
  { ch: 'z', group: 4, word: 2 },
  { ch: 'a', group: 4, word: 2 },
];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

// Punch-press hydraulic stamp curve: crisp acceleration up, decisive small mechanical overshoot, solid lock-in.
function punchEase(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  if (t < 0.62) {
    const u = t / 0.62;
    return 1.16 * (1 - Math.pow(1 - u, 3.4));
  }
  const u = (t - 0.62) / 0.38;
  // Critically damped micro-settle from 1.16 back to 1.00
  return 1.0 + 0.16 * Math.exp(-5.8 * u) * Math.cos(u * Math.PI * 1.45);
}

// Heavy pneumatic hammer drop curve for the hot orange rivet.
function rivetDropEase(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  if (t < 0.72) {
    const u = t / 0.72;
    return Math.pow(u, 2.8);
  }
  const u = (t - 0.72) / 0.28;
  return 1.0 - 0.045 * Math.sin(u * Math.PI) * Math.exp(-3.0 * u);
}

// Crisp mechanical split-flap detent curve (gentle start, swift magnetic snap past 90°, settled click).
function flapEase(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5
    ? 4 * x * x * x
    : 1 - Math.pow(-2 * x + 2, 3) * 0.5;
}

export class MachinedScene {
  constructor(canvas, { reducedMotion = false, onActiveChange = null } = {}) {
    this.canvas = canvas;
    this.reducedMotion = reducedMotion;
    this.onActiveChange = onActiveChange;

    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.isPortrait = this.width / Math.max(1, this.height) < 0.88;
    this.isPhone = this.width <= 720 || (window.matchMedia && matchMedia('(pointer: coarse)').matches);
    this.dpr = Math.min(window.devicePixelRatio || 1, this.isPhone ? 1.5 : 2);

    this.renderer = new Renderer({
      canvas,
      dpr: this.dpr,
      alpha: false,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.gl = this.renderer.gl;
    this.gl.clearColor(0.9137, 0.9176, 0.9255, 1.0); // #E9EAEC

    this.camera = new Camera(this.gl, {
      fov: this.isPortrait ? 38 : 35,
      aspect: this.width / Math.max(1, this.height),
      near: 0.1,
      far: 60,
    });
    this.scene = new Transform();

    // Runtime state
    this.scrollProgress = 0;
    this.smoothScroll = 0;
    this.elapsed = reducedMotion ? 4.0 : 0.0;
    this.introDone = reducedMotion;
    this.rivetStruck = reducedMotion;
    this.lastTime = 0;
    this.running = false;
    this.rafId = 0;

    // Interactive pointer / touch drag state (normalized -1..1)
    this.pointerTarget = { x: 0.16, y: 0.18 };
    this.pointer = { x: 0.16, y: 0.18 };
    this.dragActive = false;
    this.dragStartX = 0;
    this.dragStartY = 0;
    this.ribbonOffsetTarget = 2.0; // Default center card: 03 SERVIO (index 2)
    this.ribbonOffset = 2.0;
    this.lastReportedIndex = 2;

    // Camera impulse on rivet strike
    this.camShake = 0;
    this.shockTime = -1;

    // Shared vectors
    this.camPos = new Vec3(0, 0.7, 7);
    this.camTarget = new Vec3(0, 0.05, 0);
    this.lightPos = new Vec3(-1.8, 2.4, 4.6);

    // Build all scene layers
    this._buildPlaten();
    this._buildLettersAndRivet();
    this._buildPanels();
    this._buildParticles();

    this.resize(this.width, this.height);
    this._bindInteractions();

    // Render initial frame immediately (crucial for reduced-motion & instant paint)
    this.update(0);
    this.render();
  }

  _buildPlaten() {
    const gl = this.gl;
    this.platenUniforms = {
      uLightPos: { value: this.lightPos },
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uShockOrigin: { value: [0, 0] },
      uShockRadius: { value: 0 },
      uShockStrength: { value: 0 },
      uGridFade: { value: 1 },
    };
    const prog = new Program(gl, {
      vertex: PLATEN_VERT,
      fragment: PLATEN_FRAG,
      uniforms: this.platenUniforms,
      transparent: true,
      depthWrite: false,
    });
    this.platenMesh = new Mesh(gl, {
      geometry: new Plane(gl, { width: 28, height: 22 }),
      program: prog,
    });
    this.platenMesh.renderOrder = 1;
    this.platenMesh.position.set(0, 0, -0.004);
    this.platenMesh.setParent(this.scene);
  }

  _buildLettersAndRivet() {
    const gl = this.gl;
    this.letterRoot = new Transform();
    this.letterRoot.setParent(this.scene);

    // Build unique glyph geometries once and share across repeated letters (e, i, n)
    this.glyphCache = new Map();
    const depth = 0.32;
    for (const ch of Object.keys(GLYPH_DATA)) {
      const built = buildGlyphGeometry(gl, GLYPH_DATA[ch], { scale: 1.0, depth, bevel: 0.010 });
      const shadowGeo = buildGlyphShadowGeometry(gl, GLYPH_DATA[ch], { scale: 1.0 });
      this.glyphCache.set(ch, { ...built, shadowGeo, data: GLYPH_DATA[ch] });
    }

    const shadowLayers = this.isPhone ? 1 : 3;

    this.letters = LETTERS_SPEC.map((spec, idx) => {
      const cached = this.glyphCache.get(spec.ch);
      const uniforms = {
        uCameraPos: { value: this.camPos },
        uLightPos: { value: this.lightPos },
        uLightBias: { value: [0, 0] },
        uTime: { value: 0 },
        uHeat: { value: 0 },
        uIsRivet: { value: 0 },
        uClipPlaten: { value: 1 },
        uPlatenZ: { value: 0 },
        uOpacity: { value: 1 },
        uFogStart: { value: 9.5 },
        uFogEnd: { value: 21.0 },
      };

      const program = new Program(gl, {
        vertex: METAL_VERT,
        fragment: METAL_FRAG,
        uniforms,
        transparent: true,
        depthWrite: true,
      });

      const mesh = new Mesh(gl, { geometry: cached.geometry, program });
      mesh.renderOrder = 5;
      mesh.setParent(this.letterRoot);

      // Fixed recessed die cavity on the platen directly beneath the letter's home footprint
      const dieUniforms = {
        uColor: { value: [0.73, 0.75, 0.78] },
        uAlpha: { value: 0.68 },
      };
      const dieMesh = new Mesh(gl, {
        geometry: cached.shadowGeo,
        program: new Program(gl, {
          vertex: SHADOW_VERT,
          fragment: SHADOW_FRAG,
          uniforms: dieUniforms,
          transparent: true,
          depthWrite: false,
        }),
      });
      dieMesh.renderOrder = 2;
      dieMesh.setParent(this.scene);

      // Dynamic projected soft contact shadows (multi-offset soft penumbra on desktop)
      const castShadows = [];
      for (let s = 0; s < shadowLayers; s++) {
        const sUniforms = {
          uColor: { value: [0.055, 0.062, 0.08] },
          uAlpha: { value: 0.0 },
        };
        const sm = new Mesh(gl, {
          geometry: cached.shadowGeo,
          program: new Program(gl, {
            vertex: SHADOW_VERT,
            fragment: SHADOW_FRAG,
            uniforms: sUniforms,
            transparent: true,
            depthWrite: false,
          }),
        });
        sm.renderOrder = 3;
        sm.setParent(this.scene);
        castShadows.push({ mesh: sm, uniforms: sUniforms, layer: s });
      }

      return {
        index: idx,
        ch: spec.ch,
        group: spec.group,
        word: spec.word,
        cached,
        mesh,
        uniforms,
        dieMesh,
        dieUniforms,
        castShadows,
        homeX: 0,
        homeY: 0,
        letterScale: 1,
        punchStart: 0.02 + idx * 0.074, // Rhythmic punch cadence: 0.02s -> 0.91s
        sparked: this.reducedMotion,
        heat: 0,
        leanX: 0,
        leanY: 0,
      };
    });

    // Hot forged orange rivet (.)
    const rivetBuilt = buildRivetGeometry(gl, { radius: 0.115, depth: 0.32, radialSegs: this.isPhone ? 24 : 36 });
    const rivetShadowGeo = buildDiscShadowGeometry(gl, 0.12, 24);
    this.rivetUniforms = {
      uCameraPos: { value: this.camPos },
      uLightPos: { value: this.lightPos },
      uLightBias: { value: [0, 0] },
      uTime: { value: 0 },
      uHeat: { value: 0 },
      uIsRivet: { value: 1 },
      uClipPlaten: { value: 0 },
      uPlatenZ: { value: 0 },
      uOpacity: { value: 1 },
      uFogStart: { value: 9.5 },
      uFogEnd: { value: 21.0 },
    };
    this.rivetMesh = new Mesh(gl, {
      geometry: rivetBuilt.geometry,
      program: new Program(gl, {
        vertex: METAL_VERT,
        fragment: METAL_FRAG,
        uniforms: this.rivetUniforms,
        transparent: true,
        depthWrite: true,
      }),
    });
    this.rivetMesh.renderOrder = 7;
    this.rivetMesh.setParent(this.letterRoot);

    this.rivetDieUniforms = {
      uColor: { value: [0.65, 0.67, 0.71] },
      uAlpha: { value: 0.72 },
    };
    this.rivetDieMesh = new Mesh(gl, {
      geometry: rivetShadowGeo,
      program: new Program(gl, {
        vertex: SHADOW_VERT,
        fragment: SHADOW_FRAG,
        uniforms: this.rivetDieUniforms,
        transparent: true,
        depthWrite: false,
      }),
    });
    this.rivetDieMesh.renderOrder = 2;
    this.rivetDieMesh.setParent(this.scene);

    this.rivetShadowUniforms = {
      uColor: { value: [0.08, 0.05, 0.04] },
      uAlpha: { value: 0.0 },
    };
    this.rivetShadowMesh = new Mesh(gl, {
      geometry: rivetShadowGeo,
      program: new Program(gl, {
        vertex: SHADOW_VERT,
        fragment: SHADOW_FRAG,
        uniforms: this.rivetShadowUniforms,
        transparent: true,
        depthWrite: false,
      }),
    });
    this.rivetShadowMesh.renderOrder = 3;
    this.rivetShadowMesh.setParent(this.scene);

    this.rivet = {
      homeX: 0,
      homeY: 0,
      scale: 1,
      edgeSamples: rivetBuilt.edgeSamples,
      dropStart: 1.06,
      dropDur: 0.27, // Hammers home cleanly around t = 1.25s with active spark bloom at 1.5s wall-clock!
      heat: 0,
    };
  }

  _buildPanels() {
    const gl = this.gl;
    this.panelGeo = buildPanelGeometry(gl, {
      width: 2.02,
      height: 1.47,
      depth: 0.082,
      radius: 0.052,
      bevel: 0.017,
      cornerSegs: this.isPhone ? 4 : 6,
    });
    const floorShadowGeo = new Plane(gl, { width: 2.35, height: 0.72 });

    this.projectTextures = createProjectTextures(gl, {
      isMobile: this.isPhone,
      onUpdate: () => {
        if (!this.running) this.render();
      },
    });

    this.panels = this.projectTextures.map((texEntry, idx) => {
      const uniforms = {
        tFlap: { value: texEntry.flapTex },
        tCard: { value: texEntry.cardTex },
        uMorph: { value: 0 },
        uActive: { value: idx === 2 ? 1 : 0 },
        uOpacity: { value: 0 },
        uTime: { value: 0 },
        uCameraPos: { value: this.camPos },
        uLightPos: { value: this.lightPos },
        uLightBias: { value: [0, 0] },
        uFogStart: { value: 9.5 },
        uFogEnd: { value: 21.5 },
      };

      const program = new Program(gl, {
        vertex: PANEL_VERT,
        fragment: PANEL_FRAG,
        uniforms,
        transparent: true,
        depthWrite: true,
      });

      const mesh = new Mesh(gl, { geometry: this.panelGeo, program });
      mesh.renderOrder = 6;
      mesh.visible = false;
      mesh.setParent(this.scene);

      // Soft studio floor contact shadow beneath each panel in the curved ribbon
      const fUniforms = { uAlpha: { value: 0 } };
      const floorShadow = new Mesh(gl, {
        geometry: floorShadowGeo,
        program: new Program(gl, {
          vertex: FLOOR_SHADOW_VERT,
          fragment: FLOOR_SHADOW_FRAG,
          uniforms: fUniforms,
          transparent: true,
          depthWrite: false,
        }),
      });
      floorShadow.renderOrder = 3;
      floorShadow.rotation.x = -Math.PI * 0.5;
      floorShadow.visible = false;
      floorShadow.setParent(this.scene);

      return {
        index: idx,
        project: PROJECTS[idx],
        mesh,
        uniforms,
        floorShadow,
        floorShadowUniforms: fUniforms,
        flapX: 0,
        flapY: 0,
      };
    });
  }

  _buildParticles() {
    const gl = this.gl;
    this.maxParticles = this.isPhone ? 220 : 480;
    this.pPos = new Float32Array(this.maxParticles * 3);
    this.pVel = new Float32Array(this.maxParticles * 3);
    this.pSize = new Float32Array(this.maxParticles);
    this.pAlpha = new Float32Array(this.maxParticles);
    this.pKind = new Float32Array(this.maxParticles); // 0 = orange spark, 1 = grey grain dust
    this.pLife = new Float32Array(this.maxParticles);
    this.pMaxLife = new Float32Array(this.maxParticles);
    this.pCursor = 0;

    this.particleGeo = new Geometry(gl, {
      position: { size: 3, data: this.pPos, usage: gl.DYNAMIC_DRAW },
      aSize: { size: 1, data: this.pSize, usage: gl.DYNAMIC_DRAW },
      aAlpha: { size: 1, data: this.pAlpha, usage: gl.DYNAMIC_DRAW },
      aKind: { size: 1, data: this.pKind, usage: gl.DYNAMIC_DRAW },
    });

    this.particleUniforms = { uDpr: { value: this.dpr } };
    const program = new Program(gl, {
      vertex: PARTICLE_VERT,
      fragment: PARTICLE_FRAG,
      uniforms: this.particleUniforms,
      transparent: true,
      depthWrite: false,
    });

    this.particleMesh = new Mesh(gl, {
      mode: gl.POINTS,
      geometry: this.particleGeo,
      program,
    });
    this.particleMesh.renderOrder = 12;
    this.particleMesh.setParent(this.scene);
  }

  _spawnBurst(originX, originY, originZ, edgeSamples, scale, sparkCount, dustCount, power = 1.0) {
    if (this.reducedMotion || !edgeSamples.length) return;

    const emit = (kind, count) => {
      for (let i = 0; i < count; i++) {
        const id = this.pCursor;
        this.pCursor = (this.pCursor + 1) % this.maxParticles;
        const s = edgeSamples[(i * 7 + Math.floor(Math.random() * edgeSamples.length)) % edgeSamples.length];
        const jx = (Math.random() - 0.5) * 0.04;
        const jy = (Math.random() - 0.5) * 0.04;

        this.pPos[id * 3 + 0] = originX + s.x * scale + jx;
        this.pPos[id * 3 + 1] = originY + s.y * scale + jy;
        this.pPos[id * 3 + 2] = originZ + 0.02 + Math.random() * 0.08;

        const tang = (Math.random() - 0.5) * 0.9;
        const dirX = s.nx - s.ny * tang;
        const dirY = s.ny + s.nx * tang;

        if (kind === 0) {
          // Fast incandescent orange punch spark
          const spd = (0.95 + Math.random() * 2.1) * power;
          this.pVel[id * 3 + 0] = dirX * spd;
          this.pVel[id * 3 + 1] = dirY * spd + 0.35 * power;
          this.pVel[id * 3 + 2] = (0.55 + Math.random() * 1.45) * power;
          this.pSize[id] = (1.6 + Math.random() * 2.4) * (power > 1.2 ? 1.25 : 1.0);
          this.pMaxLife[id] = 0.34 + Math.random() * 0.42;
        } else {
          // Fine cool-grey metallic grain dust puff hugging the platen
          const spd = (0.35 + Math.random() * 0.95) * power;
          this.pVel[id * 3 + 0] = dirX * spd;
          this.pVel[id * 3 + 1] = dirY * spd;
          this.pVel[id * 3 + 2] = (0.08 + Math.random() * 0.32) * power;
          this.pSize[id] = 1.9 + Math.random() * 3.1;
          this.pMaxLife[id] = 0.48 + Math.random() * 0.55;
        }
        this.pKind[id] = kind;
        this.pLife[id] = 0.0001;
        this.pAlpha[id] = 1.0;
      }
    };

    emit(0, sparkCount);
    emit(1, dustCount);
  }

  _updateParticles(dt) {
    let anyAlive = false;
    for (let i = 0; i < this.maxParticles; i++) {
      if (this.pLife[i] <= 0) {
        this.pAlpha[i] = 0;
        continue;
      }
      this.pLife[i] += dt;
      const t = this.pLife[i] / this.pMaxLife[i];
      if (t >= 1) {
        this.pLife[i] = 0;
        this.pAlpha[i] = 0;
        continue;
      }
      anyAlive = true;
      const isSpark = this.pKind[i] < 0.5;
      const drag = isSpark ? Math.pow(0.24, dt) : Math.pow(0.08, dt);
      this.pVel[i * 3 + 0] *= drag;
      this.pVel[i * 3 + 1] = this.pVel[i * 3 + 1] * drag - (isSpark ? 2.6 * dt : 0.25 * dt);
      this.pVel[i * 3 + 2] *= drag;

      this.pPos[i * 3 + 0] += this.pVel[i * 3 + 0] * dt;
      this.pPos[i * 3 + 1] += this.pVel[i * 3 + 1] * dt;
      this.pPos[i * 3 + 2] = Math.max(0.015, this.pPos[i * 3 + 2] + this.pVel[i * 3 + 2] * dt);

      this.pAlpha[i] = isSpark
        ? Math.pow(1 - t, 1.35)
        : Math.sin(Math.min(1, t * 4.0) * Math.PI * 0.5) * Math.pow(1 - t, 1.45);
    }

    if (anyAlive || this.elapsed < 2.8) {
      this.particleGeo.attributes.position.needsUpdate = true;
      this.particleGeo.attributes.aSize.needsUpdate = true;
      this.particleGeo.attributes.aAlpha.needsUpdate = true;
      this.particleGeo.attributes.aKind.needsUpdate = true;
    }
  }

  _layoutTypography() {
    const tracking = -0.024;
    const wordGap = 0.34;

    if (this.isPortrait) {
      // 3 stacked monumental rows on portrait phones: "McLein" / "Jei" / "Onza."
      const rows = [
        { indices: [0, 1, 2, 3, 4, 5], y: 1.06 },
        { indices: [6, 7, 8], y: 0.22 },
        { indices: [9, 10, 11, 12], y: -0.62, hasRivet: true },
      ];
      const scale = 1.04;
      // Compute width of row 0 ("McLein") to center the left-aligned architectural block
      let maxRowW = 0;
      for (const r of rows) {
        let w = 0;
        for (let k = 0; k < r.indices.length; k++) {
          w += this.letters[r.indices[k]].cached.data.adv * scale;
          if (k < r.indices.length - 1) w += tracking * scale;
        }
        if (w > maxRowW) maxRowW = w;
      }
      const leftX = -maxRowW * 0.5;

      for (const r of rows) {
        let penX = leftX;
        for (let k = 0; k < r.indices.length; k++) {
          const lt = this.letters[r.indices[k]];
          const [cxOff, cyOff] = lt.cached.centerOffset;
          lt.homeX = penX + cxOff * scale;
          lt.homeY = r.y + (cyOff - 0.35) * scale;
          lt.letterScale = scale;
          penX += (lt.cached.data.adv + tracking) * scale;
        }
        if (r.hasRivet) {
          this.rivet.homeX = penX + 0.145 * scale;
          this.rivet.homeY = r.y + (0.095 - 0.35) * scale;
          this.rivet.scale = scale;
        }
      }

      // Split-flap 5-panel vertical cascade positions for portrait phone (scroll ~50%)
      const flapYs = [2.14, 1.07, 0.00, -1.07, -2.14];
      for (let g = 0; g < 5; g++) {
        this.panels[g].flapX = (g % 2 === 0 ? -0.14 : 0.14);
        this.panels[g].flapY = flapYs[g];
      }
    } else {
      // Desktop / landscape: 2 monumental rows ("McLein Jei" / "Onza.")
      const scale = 1.04;
      const row0 = [0, 1, 2, 3, 4, 5, 6, 7, 8];
      let row0W = 0;
      for (let k = 0; k < row0.length; k++) {
        row0W += this.letters[row0[k]].cached.data.adv * scale;
        if (k === 5) row0W += wordGap * scale;
        else if (k < row0.length - 1) row0W += tracking * scale;
      }

      const leftX = -row0W * 0.5;
      const y0 = 0.62;
      const y1 = -0.32;

      let penX = leftX;
      for (let k = 0; k < row0.length; k++) {
        const lt = this.letters[row0[k]];
        const [cxOff, cyOff] = lt.cached.centerOffset;
        lt.homeX = penX + cxOff * scale;
        lt.homeY = y0 + (cyOff - 0.35) * scale;
        lt.letterScale = scale;
        penX += lt.cached.data.adv * scale + (k === 5 ? wordGap : tracking) * scale;
      }

      const row1 = [9, 10, 11, 12];
      penX = leftX;
      for (let k = 0; k < row1.length; k++) {
        const lt = this.letters[row1[k]];
        const [cxOff, cyOff] = lt.cached.centerOffset;
        lt.homeX = penX + cxOff * scale;
        lt.homeY = y1 + (cyOff - 0.35) * scale;
        lt.letterScale = scale;
        penX += (lt.cached.data.adv + tracking) * scale;
      }
      this.rivet.homeX = penX + 0.155 * scale;
      this.rivet.homeY = y1 + (0.098 - 0.35) * scale;
      this.rivet.scale = scale;

      // Split-flap 5-panel architectural 3+2 grid matching the 5 letter groups (scroll ~50%)
      const desktopFlaps = [
        [-2.14,  0.70], // 01 AdvanCare (M c L)
        [ 0.00,  0.70], // 02 MedCore   (e i n)
        [ 2.14,  0.70], // 03 SERVIO    (J e i)
        [-1.08, -0.70], // 04 MedRec    (O n)
        [ 1.08, -0.70], // 05 Mulat     (z a .)
      ];
      for (let g = 0; g < 5; g++) {
        this.panels[g].flapX = desktopFlaps[g][0];
        this.panels[g].flapY = desktopFlaps[g][1];
      }
    }

    // Position fixed platen die pockets under home footprints
    for (const lt of this.letters) {
      lt.dieMesh.position.set(lt.homeX, lt.homeY, 0.002);
      lt.dieMesh.scale.set(lt.letterScale * 1.015, lt.letterScale * 1.015, 1);
    }
    this.rivetDieMesh.position.set(this.rivet.homeX, this.rivet.homeY, 0.002);
    this.rivetDieMesh.scale.set(this.rivet.scale * 1.12, this.rivet.scale * 1.12, 1);
  }

  resize(w, h) {
    this.width = Math.max(1, w);
    this.height = Math.max(1, h);
    const aspect = this.width / this.height;
    this.isPortrait = aspect < 0.88;
    this.isPhone = this.width <= 720 || (window.matchMedia && matchMedia('(pointer: coarse)').matches);
    this.dpr = Math.min(window.devicePixelRatio || 1, this.isPhone ? 1.5 : 2);

    this.renderer.dpr = this.dpr;
    this.renderer.setSize(this.width, this.height);
    this.camera.perspective({
      fov: this.isPortrait ? 38 : 35,
      aspect,
      near: 0.1,
      far: 60,
    });
    if (this.particleUniforms) this.particleUniforms.uDpr.value = this.dpr;
    this._layoutTypography();
    if (!this.running) {
      this.update(0);
      this.render();
    }
  }

  _bindInteractions() {
    const onPointerMove = (e) => {
      if (e.pointerType === 'mouse' || this.dragActive) {
        const nx = (e.clientX / Math.max(1, this.width)) * 2 - 1;
        const ny = 1 - (e.clientY / Math.max(1, this.height)) * 2;
        this.pointerTarget.x = clamp(nx, -1, 1);
        this.pointerTarget.y = clamp(ny, -1, 1);

        if (this.dragActive && this.smoothScroll > 0.72) {
          const dx = e.clientX - this.dragStartX;
          this.dragStartX = e.clientX;
          this.ribbonOffsetTarget = clamp(this.ribbonOffsetTarget - dx / (this.width * 0.34), 0, 4);
        }
      }
    };

    const onPointerDown = (e) => {
      if (e.target.closest && e.target.closest('button, a, dialog')) return;
      this.dragActive = true;
      this.dragStartX = e.clientX;
      this.dragStartY = e.clientY;
    };

    const onPointerUp = () => {
      if (this.dragActive && this.smoothScroll > 0.72) {
        // Snap gently to nearest card on release
        this.ribbonOffsetTarget = Math.round(this.ribbonOffsetTarget);
      }
      this.dragActive = false;
    };

    // Passive touch sway on mobile without EVER blocking native vertical scroll
    const onTouchMove = (e) => {
      if (!e.touches || !e.touches.length) return;
      const t = e.touches[0];
      const nx = (t.clientX / Math.max(1, this.width)) * 2 - 1;
      const ny = 1 - (t.clientY / Math.max(1, this.height)) * 2;
      this.pointerTarget.x = clamp(nx, -1, 1);
      this.pointerTarget.y = clamp(ny, -1, 1);
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    window.addEventListener('pointercancel', onPointerUp, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });

    this._cleanupEvents = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('touchmove', onTouchMove);
    };
  }

  setScrollProgress(p) {
    this.scrollProgress = clamp(p, 0, 1);
    if (this.reducedMotion) {
      this.smoothScroll = this.scrollProgress;
      this.update(0);
      this.render();
    }
  }

  stepRibbon(delta) {
    const next = clamp(Math.round(this.ribbonOffsetTarget) + delta, 0, PROJECTS.length - 1);
    this.ribbonOffsetTarget = next;
    if (this.reducedMotion) {
      this.ribbonOffset = next;
      this.update(0);
      this.render();
    }
    return next;
  }

  setRibbonIndex(idx) {
    const next = clamp(idx, 0, PROJECTS.length - 1);
    this.ribbonOffsetTarget = next;
    if (this.reducedMotion) {
      this.ribbonOffset = next;
      this.update(0);
      this.render();
    }
  }

  start() {
    if (this.reducedMotion || this.running) return;
    this.running = true;
    this.lastTime = performance.now();
    const tick = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.update(dt);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  pause() {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  update(dt) {
    if (!this.reducedMotion) {
      this.elapsed += dt;
      // Smooth spring-damped interpolation for pointer, scroll & ribbon
      const pAlpha = 1 - Math.exp(-7.5 * dt);
      this.pointer.x = lerp(this.pointer.x, this.pointerTarget.x, pAlpha);
      this.pointer.y = lerp(this.pointer.y, this.pointerTarget.y, pAlpha);

      const sAlpha = 1 - Math.exp(-12.0 * dt);
      this.smoothScroll = lerp(this.smoothScroll, this.scrollProgress, sAlpha);
      if (Math.abs(this.smoothScroll - this.scrollProgress) < 0.0004) {
        this.smoothScroll = this.scrollProgress;
      }

      const rAlpha = 1 - Math.exp(-8.0 * dt);
      this.ribbonOffset = lerp(this.ribbonOffset, this.ribbonOffsetTarget, rAlpha);
      this.camShake *= Math.exp(-14.0 * dt);
    }

    const t = this.elapsed;
    const p = this.smoothScroll;
    const aspect = this.width / Math.max(1, this.height);

    // Report active ribbon card index to HUD
    const activeIdx = clamp(Math.round(this.ribbonOffset), 0, PROJECTS.length - 1);
    if (activeIdx !== this.lastReportedIndex) {
      this.lastReportedIndex = activeIdx;
      if (this.onActiveChange) this.onActiveChange(activeIdx);
    }

    // ---- 1. Studio Light (follows pointer / touch drag + gentle continuous reflection orbit) ----
    const idleOrbitX = this.reducedMotion ? 0.25 : Math.sin(t * 0.55) * 0.55;
    const idleOrbitY = this.reducedMotion ? 0.15 : Math.cos(t * 0.41) * 0.28;
    const lx = -0.8 + this.pointer.x * 3.1 + idleOrbitX;
    const ly = 2.0 + this.pointer.y * 2.1 + idleOrbitY;
    const lz = 4.6 + (1 - p) * 0.4;
    this.lightPos.set(lx, ly, lz);

    // ---- 2. Perspective Camera Framing & Pullback Choreography ----
    // Hero framing -> Mid split-flap framing -> Wide curved 3D ribbon pullback
    const heroCamZ = this.isPortrait
      ? clamp(4.15 / (Math.tan(19 * Math.PI / 180) * 2 * aspect), 7.6, 13.4)
      : clamp(6.95 / Math.max(1.0, aspect / 1.58), 6.2, 7.6);
    const heroCamX = this.isPortrait ? -0.22 : -0.44;
    const heroCamY = this.isPortrait ? 0.92 : 0.84;
    const heroTargetY = this.isPortrait ? 0.20 : 0.08;

    const midCamZ = this.isPortrait ? heroCamZ * 0.96 : 7.85;
    const midCamY = this.isPortrait ? 0.14 : 0.26;

    const ribbonCamZ = this.isPortrait
      ? clamp(2.68 / (Math.tan(19 * Math.PI / 180) * 2 * aspect), 7.0, 9.2)
      : clamp(11.6 / Math.max(0.95, aspect / 1.58), 10.6, 12.2);
    const ribbonCamY = this.isPortrait ? 0.12 : 0.24;

    const tMid = smoothstep(0.08, 0.48, p);
    const tEnd = smoothstep(0.52, 1.00, p);

    let cx = lerp(lerp(heroCamX, 0.0, tMid), this.pointer.x * 0.34, tEnd);
    let cy = lerp(lerp(heroCamY, midCamY, tMid), ribbonCamY + this.pointer.y * 0.18, tEnd);
    let cz = lerp(lerp(heroCamZ, midCamZ, tMid), ribbonCamZ, tEnd);

    // Subtle pointer camera parallax during Hero
    const heroWeight = 1 - smoothstep(0.0, 0.22, p);
    cx += this.pointer.x * 0.24 * heroWeight;
    cy += this.pointer.y * 0.15 * heroWeight;

    // Crisp damped micro-jolt right when the hot orange rivet hammers home
    if (this.camShake > 0.001) {
      cy -= Math.sin(t * 62.0) * this.camShake * 0.05;
      cz -= this.camShake * 0.08;
    }

    const ty = lerp(heroTargetY, 0.02, smoothstep(0.10, 0.95, p));
    this.camPos.set(cx, cy, cz);
    this.camTarget.set(0, ty, 0);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);

    // Camera-relative depth fog so foreground letters & center panel stay 100% razor contrast on every viewport
    const fogStart = cz + 2.4;
    const fogEnd = cz + 12.0;

    // ---- 3. Machined Platen & Rivet Impact Shockwave ----
    const platenFade = 1 - smoothstep(0.05, 0.36, p);
    const platenZ = lerp(-0.004, -2.2, smoothstep(0.05, 0.45, p));
    this.platenMesh.position.z = platenZ;
    this.platenMesh.visible = platenFade > 0.01;
    this.platenUniforms.uTime.value = t;
    this.platenUniforms.uOpacity.value = platenFade;
    this.platenUniforms.uGridFade.value = platenFade;

    if (this.shockTime >= 0) {
      const st = t - this.shockTime;
      if (st < 1.25) {
        this.platenUniforms.uShockOrigin.value = [this.rivet.homeX, this.rivet.homeY];
        this.platenUniforms.uShockRadius.value = st * 2.45;
        this.platenUniforms.uShockStrength.value = Math.pow(1 - st / 1.25, 1.6) * platenFade;
      } else {
        this.platenUniforms.uShockStrength.value = 0;
      }
    }

    // ---- 4. Update the 13 Extruded Steel Letters ----
    // Scroll phases:
    //  - 0.00..0.06: flush on platen, leaning toward pointer
    //  - 0.05..0.38: each letter flips around its own X-axis like a mechanical split-flap;
    //                past 90° it folds smoothly behind its parent split-flap nameplate so all 5 names read cleanly!
    const heroInteract = 1 - smoothstep(0.0, 0.14, p);
    const clipActive = p < 0.025 ? 1.0 : 0.0;

    for (let i = 0; i < this.letters.length; i++) {
      const lt = this.letters[i];
      const panel = this.panels[lt.group];

      // Intro punch-press emergence
      const rawPunch = this.reducedMotion ? 1.0 : clamp((t - lt.punchStart) / 0.34, 0, 1);
      const punch = punchEase(rawPunch);

      // Fire punch spark & dust burst at shear breakout!
      if (!lt.sparked && rawPunch >= 0.32) {
        lt.sparked = true;
        lt.heat = 1.05;
        this._spawnBurst(
          lt.homeX,
          lt.homeY,
          0.10,
          lt.cached.edgeSamples,
          lt.letterScale,
          this.isPhone ? 12 : 26,
          this.isPhone ? 10 : 20,
          1.12
        );
      }
      lt.heat = Math.max(0, lt.heat - dt * 1.95);

      // Base elevation from beneath the plate (-0.38) to flush proud relief (+0.16 = halfDepth)
      const baseZ = lerp(-0.38, 0.16, punch);

      // Pointer lean (distance-weighted so nearest letters respond dynamically, others follow!)
      const pWorldX = this.pointer.x * 2.8;
      const pWorldY = this.pointer.y * 1.6;
      const dx = pWorldX - lt.homeX;
      const dy = pWorldY - lt.homeY;
      const proximity = Math.exp(-(dx * dx + dy * dy) * 0.11);
      const swayStrength = (0.14 + 0.22 * proximity) * heroInteract * clamp(rawPunch * 2, 0, 1);
      const targetLeanY = clamp(dx * 0.11, -0.26, 0.26) * swayStrength;
      const targetLeanX = clamp(-dy * 0.11, -0.22, 0.22) * swayStrength;

      // Subtle continuous living micro-tilt when idle (shows off moving reflections)
      const breathX = this.reducedMotion ? 0 : Math.sin(t * 0.9 + i * 0.45) * 0.018 * heroInteract;
      const breathY = this.reducedMotion ? 0 : Math.cos(t * 0.72 + i * 0.6) * 0.024 * heroInteract;

      // Per-letter staggered split-flap X-rotation (0 -> PI) handing off cleanly at 90° to the split-flap blade!
      const gStart = 0.04 + lt.group * 0.042 + (i % 3) * 0.012;
      const gEnd = gStart + 0.20;
      const flipT = flapEase((p - gStart) / (gEnd - gStart));

      // Past 90° (flipT > 0.48), letter folds behind its panel chassis & fades cleanly so the split-flap reads 100% unobstructed!
      const foldBehind = smoothstep(0.45, 0.96, flipT);
      const letterAlpha = 1 - smoothstep(0.54, 0.92, flipT);

      const posX = lerp(lt.homeX, panel.flapX, foldBehind);
      const posY = lerp(lt.homeY, panel.flapY, foldBehind);
      const posZ = lerp(baseZ + Math.sin(flipT * Math.PI) * 0.28, -0.22, foldBehind);

      const scaleXY = lt.letterScale * lerp(1.0, 0.42, foldBehind);
      const scaleZ = lt.letterScale * lerp(1.0, 0.12, foldBehind);

      lt.mesh.position.set(posX, posY, posZ);
      lt.mesh.rotation.set(
        targetLeanX + breathX + flipT * Math.PI,
        targetLeanY + breathY + Math.sin(flipT * Math.PI) * 0.10,
        0
      );
      lt.mesh.scale.set(scaleXY, scaleXY, scaleZ);
      lt.mesh.visible = rawPunch > 0.005 && letterAlpha > 0.015;

      lt.uniforms.uTime.value = t;
      lt.uniforms.uLightBias.value = [this.pointer.x, this.pointer.y];
      lt.uniforms.uHeat.value = lt.heat;
      lt.uniforms.uClipPlaten.value = clipActive;
      lt.uniforms.uPlatenZ.value = platenZ;
      lt.uniforms.uOpacity.value = letterAlpha;
      lt.uniforms.uFogStart.value = fogStart;
      lt.uniforms.uFogEnd.value = fogEnd;

      // Update die cavity pocket & dynamic projected contact shadows
      const shadowVis = platenFade * (1 - smoothstep(0.015, 0.16, p));
      lt.dieMesh.visible = shadowVis > 0.01;
      lt.dieUniforms.uAlpha.value = 0.64 * shadowVis;

      // Projected shadow offset directly opposite the live interactive studio light!
      const elev = Math.max(0, (baseZ + 0.16) / 0.32);
      const shDx = -(lx - lt.homeX) * 0.036 * elev;
      const shDy = -(ly - lt.homeY) * 0.036 * elev;

      for (const cs of lt.castShadows) {
        const show = shadowVis > 0.01 && elev > 0.04;
        cs.mesh.visible = show;
        if (show) {
          const mul = cs.layer === 0 ? 0.55 : cs.layer === 1 ? 1.18 : 1.92;
          const sc = lt.letterScale * (1.0 + cs.layer * 0.030);
          cs.mesh.position.set(lt.homeX + shDx * mul, lt.homeY + shDy * mul, 0.003 + cs.layer * 0.0005);
          cs.mesh.scale.set(sc, sc, 1);
          const layerAlpha = this.isPhone ? 0.25 : (cs.layer === 0 ? 0.22 : cs.layer === 1 ? 0.12 : 0.06);
          cs.uniforms.uAlpha.value = layerAlpha * elev * shadowVis;
        }
      }
    }

    // ---- 5. Update the Hot Forged Orange Rivet (.) ----
    const rawRivet = this.reducedMotion ? 1.0 : clamp((t - this.rivet.dropStart) / this.rivet.dropDur, 0, 1);
    const rivetDrop = rivetDropEase(rawRivet);

    if (!this.rivetStruck && rawRivet >= 0.70) {
      this.rivetStruck = true;
      this.rivet.heat = 1.45;
      this.camShake = 1.0;
      this.shockTime = t;
      this._spawnBurst(
        this.rivet.homeX,
        this.rivet.homeY,
        0.18,
        this.rivet.edgeSamples,
        this.rivet.scale,
        this.isPhone ? 34 : 78,
        this.isPhone ? 20 : 46,
        1.65
      );
    }
    this.rivet.heat = Math.max(0, this.rivet.heat - dt * 1.35);

    const rivetFlipT = flapEase((p - 0.22) / 0.20);
    const rivetFold = smoothstep(0.45, 0.95, rivetFlipT);
    const rivetAlpha = 1 - smoothstep(0.55, 0.90, rivetFlipT);
    const rivetVisible = rawRivet > 0.001 && rivetAlpha > 0.015;

    const rivetStartZ = 3.6;
    const rivetBaseZ = lerp(rivetStartZ, 0.165, rivetDrop);
    const rivetBaseY = lerp(this.rivet.homeY + 0.55, this.rivet.homeY, rivetDrop);

    const p4 = this.panels[4];
    const rPosX = lerp(this.rivet.homeX, p4.flapX, rivetFold);
    const rPosY = lerp(rivetBaseY, p4.flapY, rivetFold);
    const rPosZ = lerp(rivetBaseZ + Math.sin(rivetFlipT * Math.PI) * 0.25, -0.20, rivetFold);
    const rScale = this.rivet.scale * lerp(1.0, 0.45, rivetFold);

    this.rivetMesh.position.set(rPosX, rPosY, rPosZ);
    this.rivetMesh.rotation.set(
      rivetFlipT * Math.PI + this.pointer.y * -0.14 * heroInteract,
      this.pointer.x * 0.16 * heroInteract,
      t * (1 - rivetDrop) * 2.5
    );
    this.rivetMesh.scale.set(rScale, rScale, rScale);
    this.rivetMesh.visible = rivetVisible;
    this.rivetUniforms.uTime.value = t;
    this.rivetUniforms.uLightBias.value = [this.pointer.x, this.pointer.y];
    this.rivetUniforms.uHeat.value = this.rivet.heat + (1 - rivetDrop) * 1.25;
    this.rivetUniforms.uOpacity.value = rivetAlpha;
    this.rivetUniforms.uFogStart.value = fogStart;
    this.rivetUniforms.uFogEnd.value = fogEnd;

    const rShadowVis = platenFade * (1 - smoothstep(0.015, 0.16, p));
    this.rivetDieMesh.visible = rShadowVis > 0.01;
    this.rivetDieUniforms.uAlpha.value = 0.68 * rShadowVis;

    const rivetShowShadow = rShadowVis > 0.01 && rawRivet > 0.05;
    this.rivetShadowMesh.visible = rivetShowShadow;
    if (rivetShowShadow) {
      const hFact = clamp(1 - (rivetBaseZ - 0.165) / 2.2, 0.18, 1.0);
      const rShX = -(lx - this.rivet.homeX) * 0.038;
      const rShY = -(ly - this.rivet.homeY) * 0.038;
      this.rivetShadowMesh.position.set(this.rivet.homeX + rShX, this.rivet.homeY + rShY, 0.0035);
      this.rivetShadowMesh.scale.set(this.rivet.scale * (1.85 - 0.72 * hFact), this.rivet.scale * (1.85 - 0.72 * hFact), 1);
      this.rivetShadowUniforms.uAlpha.value = 0.30 * hFact * rShadowVis;
    }

    // ---- 6. Update the 5 Split-Flap -> Curved 3D Ribbon Project Panels ----
    const ribbonPhase = smoothstep(0.54, 0.98, p);
    const morphPhase = smoothstep(0.55, 0.86, p);
    const floorShadowAlpha = smoothstep(0.66, 0.94, p);

    const arcRadius = this.isPortrait ? 4.4 : 6.0;
    const arcStep = this.isPortrait ? (28.5 * Math.PI) / 180 : (23.5 * Math.PI) / 180;

    for (let g = 0; g < this.panels.length; g++) {
      const panel = this.panels[g];
      // Panel flips cleanly forward right as its letter group passes 90°!
      const pStart = 0.11 + g * 0.042;
      const pEnd = pStart + 0.20;
      const revealT = flapEase((p - pStart) / (pEnd - pStart));

      const panelOpacity = smoothstep(0.16, 0.40, revealT);
      panel.mesh.visible = panelOpacity > 0.01;

      if (panel.mesh.visible) {
        // Stage 1 (Split-Flap Nameplate): crisp un-squashed Solari proportions angled slightly in 3D!
        const flapRotX = lerp(-Math.PI * 0.52, (g < 3 ? 0.08 : -0.06), revealT);
        const flapRotY = (panel.flapX * -0.065) + (this.isPortrait ? (g % 2 === 0 ? 0.07 : -0.07) : 0)
                       + this.pointer.x * 0.08 * (1 - ribbonPhase);
        const flapScaleX = this.isPortrait ? 0.96 : 0.90;
        const flapScaleY = this.isPortrait ? 0.66 : 0.72;

        // Stage 2 (Curved 3D Cylindrical Ribbon): sweeping concave amphitheater arc wrapping gently around viewer
        const rel = g - this.ribbonOffset;
        const theta = rel * arcStep;
        const ribX = Math.sin(theta) * arcRadius;
        const ribZ = this.isPortrait
          ? (Math.cos(theta) - 1.0) * arcRadius + 0.15
          : (1.0 - Math.cos(theta)) * 1.65 - 0.12;
        const ribY = -Math.abs(rel) * (this.isPortrait ? 0.08 : 0.05) + 0.04;
        const ribRotY = -theta * (this.isPortrait ? 0.88 : 0.72) + this.pointer.x * 0.06;
        const ribRotX = this.pointer.y * -0.05;

        const px = lerp(panel.flapX, ribX, ribbonPhase);
        const py = lerp(panel.flapY, ribY, ribbonPhase);
        const pz = lerp(lerp(-0.10, 0.16, revealT), ribZ, ribbonPhase);

        const rx = lerp(flapRotX, ribRotX, ribbonPhase);
        const ry = lerp(flapRotY, ribRotY, ribbonPhase);
        const rz = lerp(0, -rel * 0.014, ribbonPhase);

        const sx = lerp(flapScaleX, 1.0, ribbonPhase);
        const sy = lerp(flapScaleY, 1.0, ribbonPhase);

        panel.mesh.position.set(px, py, pz);
        panel.mesh.rotation.set(rx, ry, rz);
        panel.mesh.scale.set(sx, sy, 1.0);

        const activeWeight = clamp(1 - Math.abs(rel) * 0.85, 0, 1);
        panel.uniforms.uMorph.value = morphPhase;
        panel.uniforms.uActive.value = activeWeight;
        panel.uniforms.uOpacity.value = panelOpacity;
        panel.uniforms.uTime.value = t;
        panel.uniforms.uLightBias.value = [this.pointer.x, this.pointer.y];
        panel.uniforms.uFogStart.value = fogStart;
        panel.uniforms.uFogEnd.value = fogEnd;

        // Grounded soft shadow under each panel on the studio floor
        panel.floorShadow.visible = floorShadowAlpha > 0.02;
        if (panel.floorShadow.visible) {
          panel.floorShadow.position.set(px, py - 0.94, pz - 0.05);
          panel.floorShadow.rotation.y = ry;
          panel.floorShadowUniforms.uAlpha.value = floorShadowAlpha * lerp(0.16, 0.28, activeWeight);
        }
      } else {
        panel.floorShadow.visible = false;
      }
    }

    // ---- 7. Update GPU Spark & Grain Dust Particle Physics ----
    this._updateParticles(dt);
  }

  render() {
    this.renderer.render({ scene: this.scene, camera: this.camera });
  }

  destroy() {
    this.pause();
    if (this._cleanupEvents) this._cleanupEvents();
  }
}
