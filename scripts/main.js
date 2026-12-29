/**
 * main.js: the single entry module of the site. `<script type="module" src="/scripts/main.js">`.
 *
 * It wires the behaviour modules in scripts/core/ and the design layer in scripts/design/ together.
 * It draws nothing and exports nothing: the design layer talks to the page through hooks, state classes and events.
 *
 * INIT ORDER (every step is isolated in try/catch: one failure is logged and never stops the next step)
 *    1 theme       initTheme()       flash-free bootstrap is inline in <head>; this syncs toggles + theme-color
 *    2 intro       initIntro()       starts the intro gate (non-blocking so motion/nav/reveal boot in parallel)
 *    3 motion      initMotion()      GSAP + ScrollTrigger + SplitText (dynamic import: a missing vendor file
 *                                    cannot take the other modules down with it)
 *    4 nav         initNav()         scroll-spy, header hide/show, phone menu, anchor routing (needs motion)
 *    5 toast       initToast()       live region; showToast() works for every later module
 *    6 page        initPage()        [data-year], [data-copy]
 *    7 galleries   initGalleries()   screenshot carousels (step, dots, count)
 *    8 viewer      initViewer()      screenshot / certificate lightbox
 *    9 video       initVideo()       promo video window
 *   10 contact     initContact()     message dialog + FormSubmit
 *   11 stats       initStats()       visits and likes
 *   12 activity    initActivity()    GitHub calendar (+ mini grid)
 *   13+ design     designSteps       eager design areas (reveal, hero, contact, scrollbar), followed by lazy
 *                                    below-the-fold design areas via observeDesignAreas()
 *
 * After the steps, motion.refresh() runs once fonts, window load and the first batch of images have settled,
 * when the intro gate resolves (whenIntroDone() / intro:done), after the GitHub calendar renders, and when lazy
 * section modules finish loading. motion.js also refreshes by itself on every late <img> / <video> load.
 *
 * THE ONE EVENT THE DESIGN MAY RELY ON
 *   "site:ready"  on document, once, after all core + eager design steps ran (not after the network settled).
 *                 detail { ok: string[], failed: string[], ms: number }  (names are the step names above)
 *                 Also sets html[data-site-ready="true"] so late listeners can check synchronously.
 */

import { initTheme } from './core/theme.js';
import { initIntro, whenIntroDone } from './core/intro.js';
import { initToast } from './core/toast.js';
import { initPage } from './core/page.js';
import { initGalleries } from './core/gallery.js';
import { initViewer } from './core/viewer.js';
import { initVideo } from './core/video.js';
import { initContact } from './core/contact.js';
import { initStats } from './core/stats.js';
import { initActivity } from './core/activity.js';
import { designSteps, observeDesignAreas } from './design/index.js';

const t0 = performance.now();
const ok = [];
const failed = [];
let motion = null; // the motion.js module, once loaded

/** Runs one init step; never throws. Each core init already guards itself, this also covers import failures. */
async function step(name, fn) {
  try {
    await fn();
    ok.push(name);
  } catch (err) {
    failed.push(name);
    console.warn(`[site] ${name} failed to start:`, err);
  }
}

async function boot() {
  const flushDeferredCss = () => {
    try {
      document.querySelectorAll('link[data-defer-css]').forEach((l) => {
        if (l.media !== 'all') l.media = 'all';
      });
    } catch {}
  };
  document.addEventListener('click', (e) => {
    const t = e.target instanceof Element ? e.target.closest('[data-message-open],[data-lightbox],[data-lightbox-target],[data-video-open]') : null;
    if (t) flushDeferredCss();
  }, true);
  if (document.readyState === 'complete') flushDeferredCss();
  else addEventListener('load', flushDeferredCss, { once: true });

  // Start fetching critical dynamic bundles in parallel with steps 1-2.
  const motionImport = import('./core/motion.js').catch((err) => { console.warn('[site] motion.js not available:', err); return null; });
  const navImport = import('./core/nav.js').catch((err) => { console.warn('[site] nav.js not available:', err); return null; });
  const stickersImport = import('./design/stickers.js').catch((err) => { console.warn('[site] stickers.js not available:', err); return null; });
  const materialImport = import('./design/material.js').catch((err) => { console.warn('[site] material.js not available:', err); return null; });

  await step('theme', () => initTheme());
  await step('intro', () => { initIntro(); });
  await step('motion', async () => {
    motion = await motionImport;
    if (!motion) throw new Error('motion.js did not load');
    motion.initMotion();
  });
  await step('nav', async () => {
    if (!motion) throw new Error('needs motion.js');
    const navMod = await navImport;
    if (!navMod) throw new Error('nav.js did not load');
    navMod.initNav();
  });
  await step('toast', () => initToast());
  await step('page', () => initPage());
  await step('galleries', () => initGalleries());
  await step('viewer', () => initViewer());
  await step('video', () => initVideo());
  await step('contact', () => initContact());
  await step('stats', () => initStats());
  await step('activity', () => initActivity());
  await Promise.all([
    step('stickers', async () => {
      const m = await stickersImport;
      if (!m) throw new Error('stickers.js did not load');
      return m.init();
    }),
    ...designSteps.map(([name, fn]) => step(name, fn)),
    step('material', async () => {
      const m = await materialImport;
      if (!m) throw new Error('material.js did not load');
      return m.init();
    }),
  ]);

  observeDesignAreas({
    onLoaded: () => {
      try { motion && motion.refresh(); } catch {}
    },
  });

  settle();

  const root = document.documentElement;
  root.setAttribute('data-site-ready', 'true');
  try {
    document.dispatchEvent(new CustomEvent('site:ready', { detail: { ok, failed, ms: Math.round(performance.now() - t0) } }));
  } catch {}
}

/** motion.refresh() once fonts + load + first images are done, and after late layout changes. */
function settle() {
  const refresh = () => { try { motion && motion.refresh(); } catch {} };
  const loaded = document.readyState === 'complete' ? Promise.resolve() : new Promise((r) => addEventListener('load', r, { once: true }));
  const fonts = (document.fonts && document.fonts.ready) || Promise.resolve();
  const images = Promise.all([...document.images].filter((img) => !img.complete && img.loading !== 'lazy').map((img) => new Promise((r) => {
    img.addEventListener('load', r, { once: true });
    img.addEventListener('error', r, { once: true });
  })));
  Promise.all([loaded, fonts, images]).then(refresh, refresh);
  try { whenIntroDone().then(refresh); } catch {}
  document.addEventListener('activity:ready', refresh);
  document.addEventListener('intro:done', refresh);
}

boot();
