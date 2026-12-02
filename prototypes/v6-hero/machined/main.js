import { gsap } from '/vendor/gsap/index.js';
import { ScrollTrigger } from '/vendor/gsap/ScrollTrigger.js';
import { SplitText } from '/vendor/gsap/SplitText.js';
import { CustomEase } from '/vendor/gsap/CustomEase.js';
import { MachinedScene } from './scene.js';
import { PROJECTS } from './textures.js';

gsap.registerPlugin(ScrollTrigger, SplitText, CustomEase);

const machinedOut = CustomEase.create('machinedOut', 'M0,0 C0.12,0.88 0.22,1 1,1');
const reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

const canvas = document.querySelector('[data-canvas]');
const runway = document.querySelector('[data-runway]');
const layerHero = document.querySelector('[data-layer-hero]');
const layerFlap = document.querySelector('[data-layer-flap]');
const layerRibbon = document.querySelector('[data-layer-ribbon]');
const phaseLabel = document.querySelector('[data-phase-label]');
const scrollFill = document.querySelector('[data-scroll-fill]');
const scrollPct = document.querySelector('[data-scroll-pct]');
const heroLede = document.querySelector('[data-split-hero]');
const heroActions = document.querySelector('[data-hero-actions]');
const flapCaption = document.querySelector('[data-split-flap]');
const ribbonTitle = document.querySelector('[data-split-ribbon]');

const ribbonNum = document.querySelector('[data-ribbon-num]');
const ribbonName = document.querySelector('[data-ribbon-name]');
const ribbonRole = document.querySelector('[data-ribbon-role]');
const ribbonTicks = [...document.querySelectorAll('[data-ribbon-tick]')];
const ribbonPrev = document.querySelector('[data-ribbon-prev]');
const ribbonNext = document.querySelector('[data-ribbon-next]');

function updateRibbonHUD(idx) {
  const proj = PROJECTS[idx] || PROJECTS[2];
  if (ribbonNum) ribbonNum.textContent = proj.index;
  if (ribbonName) ribbonName.textContent = proj.name;
  if (ribbonRole) ribbonRole.textContent = `${proj.field} · ${proj.platforms}`;
  ribbonTicks.forEach((btn, i) => {
    const active = i === idx;
    btn.classList.toggle('is-active', active);
    if (active) btn.setAttribute('aria-current', 'true');
    else btn.removeAttribute('aria-current');
  });
}

// ---- Initialize WebGL Scene ----
let scene = null;
try {
  scene = new MachinedScene(canvas, {
    reducedMotion,
    onActiveChange: updateRibbonHUD,
  });
  document.documentElement.classList.add('has-webgl');
  if (!reducedMotion) scene.start();
} catch (err) {
  console.warn('WebGL unavailable, falling back to semantic HTML:', err);
}

// Resize handling (debounced via rAF)
let resizeRaf = 0;
window.addEventListener('resize', () => {
  if (resizeRaf) cancelAnimationFrame(resizeRaf);
  resizeRaf = requestAnimationFrame(() => {
    resizeRaf = 0;
    if (scene) scene.resize(window.innerWidth, window.innerHeight);
    ScrollTrigger.refresh();
  });
});

// Pause WebGL render loop cleanly when tab is hidden
document.addEventListener('visibilitychange', () => {
  if (!scene || reducedMotion) return;
  if (document.hidden) scene.pause();
  else scene.start();
});

// ---- Kinetic Typography (GSAP SplitText) & Intro Choreography ----
let heroSplit = null;
let flapSplit = null;
let ribbonSplit = null;

async function initTypographyAndScroll() {
  if (document.fonts && document.fonts.ready) {
    await Promise.race([
      document.fonts.ready,
      new Promise((r) => setTimeout(r, 250)),
    ]);
  }

  try {
    if (heroLede) heroSplit = SplitText.create(heroLede, { type: 'words', mask: 'words', tag: 'span', aria: 'auto' });
    if (flapCaption) flapSplit = SplitText.create(flapCaption, { type: 'words', mask: 'words', tag: 'span', aria: 'none' });
    if (ribbonTitle) ribbonSplit = SplitText.create(ribbonTitle, { type: 'words', mask: 'words', tag: 'span', aria: 'auto' });
  } catch {
    heroSplit = null;
    flapSplit = null;
    ribbonSplit = null;
  }

  // Hero editorial intro timed right after the hot orange rivet lands (~1.26s)
  if (!reducedMotion && window.scrollY < 40) {
    if (heroSplit && heroSplit.words.length) {
      gsap.set(heroSplit.words, { yPercent: 115, opacity: 0 });
      gsap.to(heroSplit.words, {
        yPercent: 0,
        opacity: 1,
        duration: 0.70,
        stagger: 0.036,
        ease: machinedOut,
        delay: 1.36,
      });
    }
    if (heroActions) {
      gsap.set(heroActions, { y: 16, opacity: 0 });
      gsap.to(heroActions, {
        y: 0,
        opacity: 1,
        duration: 0.62,
        ease: machinedOut,
        delay: 1.52,
      });
    }
  }

  // ---- Native Scroll-Driven Choreography (GSAP ScrollTrigger scrub) ----
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const smooth = (a, b, x) => {
    const t = clamp01((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  };

  let lastPhase = '';

  const applyScrollState = (p) => {
    if (scene) scene.setScrollProgress(p);

    // Progress rail & telemetry readout
    if (scrollFill) scrollFill.style.transform = `scaleX(${p.toFixed(4)})`;
    if (scrollPct) scrollPct.textContent = `${String(Math.round(p * 100)).padStart(2, '0')}%`;

    const phase = p < 0.28 ? '00 · MACHINED TYPE' : p < 0.70 ? '01 · SPLIT-FLAP' : '02 · 3D RIBBON';
    if (phase !== lastPhase && phaseLabel) {
      lastPhase = phase;
      phaseLabel.textContent = phase;
    }

    // Layer 1: Hero editorial copy glides softly away as split-flap starts
    const heroOut = smooth(0.03, 0.24, p);
    const heroAlpha = 1 - heroOut;
    if (layerHero) {
      layerHero.style.opacity = heroAlpha.toFixed(3);
      layerHero.style.visibility = heroAlpha > 0.01 ? 'visible' : 'hidden';
      layerHero.style.transform = `translate3d(0, ${(-heroOut * 28).toFixed(1)}px, 0)`;
    }

    // Layer 2: Split-Flap kinetic typography enters around 28%..50%, exits 60%..76%
    const flapIn = smooth(0.24, 0.42, p);
    const flapOut = smooth(0.60, 0.76, p);
    const flapAlpha = flapIn * (1 - flapOut);
    if (layerFlap) {
      layerFlap.style.opacity = flapAlpha.toFixed(3);
      layerFlap.style.visibility = flapAlpha > 0.01 ? 'visible' : 'hidden';
      if (flapSplit && flapSplit.words.length) {
        const words = flapSplit.words;
        for (let i = 0; i < words.length; i++) {
          const wt = smooth(0.26 + i * 0.022, 0.42 + i * 0.022, p);
          const wy = (1 - wt) * 110 - flapOut * 40;
          words[i].style.transform = `translate3d(0, ${wy.toFixed(1)}%, 0)`;
        }
      }
    }

    // Layer 3: Curved 3D Ribbon editorial head & interactive instrument bar (74%..100%)
    const ribIn = smooth(0.72, 0.90, p);
    if (layerRibbon) {
      layerRibbon.style.opacity = ribIn.toFixed(3);
      layerRibbon.style.visibility = ribIn > 0.01 ? 'visible' : 'hidden';
      layerRibbon.style.pointerEvents = ribIn > 0.5 ? 'auto' : 'none';
      if (ribbonSplit && ribbonSplit.words.length) {
        const words = ribbonSplit.words;
        for (let i = 0; i < words.length; i++) {
          const wt = smooth(0.74 + i * 0.03, 0.90 + i * 0.03, p);
          words[i].style.transform = `translate3d(0, ${((1 - wt) * 105).toFixed(1)}%, 0)`;
        }
      }
    }
  };

  ScrollTrigger.create({
    trigger: runway,
    start: 'top top',
    end: 'bottom bottom',
    scrub: true,
    onUpdate(self) {
      applyScrollState(self.progress);
    },
  });

  // Sync initial scroll position if page loaded mid-scroll
  const maxY = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  applyScrollState(clamp01(window.scrollY / maxY));
}

initTypographyAndScroll();

// ---- Interactive Controls ----
const seeWorkBtn = document.querySelector('[data-see-work]');
if (seeWorkBtn) {
  seeWorkBtn.addEventListener('click', (e) => {
    e.preventDefault();
    const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    window.scrollTo({ top: maxY, behavior: reducedMotion ? 'auto' : 'smooth' });
  });
}

if (ribbonPrev) {
  ribbonPrev.addEventListener('click', () => {
    if (!scene) return;
    const idx = scene.stepRibbon(-1);
    updateRibbonHUD(idx);
  });
}
if (ribbonNext) {
  ribbonNext.addEventListener('click', () => {
    if (!scene) return;
    const idx = scene.stepRibbon(1);
    updateRibbonHUD(idx);
  });
}
ribbonTicks.forEach((btn, idx) => {
  btn.addEventListener('click', () => {
    if (!scene) return;
    scene.setRibbonIndex(idx);
    updateRibbonHUD(idx);
  });
});

window.addEventListener('keydown', (e) => {
  if (!scene || scene.scrollProgress < 0.72) return;
  if (document.querySelector('dialog[open]')) return;
  if (e.key === 'ArrowLeft') updateRibbonHUD(scene.stepRibbon(-1));
  else if (e.key === 'ArrowRight') updateRibbonHUD(scene.stepRibbon(1));
});

// ---- Contact Dialog ----
const msgDialog = document.querySelector('[data-msg-dialog]');
const msgOpenBtn = document.querySelector('[data-message-open]');
const msgCloseBtn = document.querySelector('[data-message-close]');
const copyEmailBtn = document.querySelector('[data-copy-email]');
const msgForm = document.querySelector('[data-msg-form]');
const msgStatus = document.querySelector('[data-msg-status]');

if (msgOpenBtn && msgDialog) {
  msgOpenBtn.addEventListener('click', () => {
    if (msgStatus) msgStatus.textContent = '';
    msgDialog.showModal();
  });
}
if (msgCloseBtn && msgDialog) {
  msgCloseBtn.addEventListener('click', () => msgDialog.close());
}
if (msgDialog) {
  msgDialog.addEventListener('click', (e) => {
    if (e.target === msgDialog) msgDialog.close();
  });
}
if (copyEmailBtn) {
  copyEmailBtn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText('mcleinjeionza06@gmail.com');
      copyEmailBtn.textContent = 'Copied';
      setTimeout(() => { copyEmailBtn.textContent = 'Copy email'; }, 1800);
    } catch {
      copyEmailBtn.textContent = 'mcleinjeionza06@gmail.com';
    }
  });
}
if (msgForm) {
  msgForm.addEventListener('submit', (e) => {
    e.preventDefault();
    if (msgStatus) msgStatus.textContent = 'PROTOTYPE · READY TO WIRE TO FORMSUBMIT';
    msgForm.reset();
  });
}
