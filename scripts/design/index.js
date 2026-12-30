/*
 * Design layer entry (Redesign v6 "Grain").
 *
 * Splits design modules into:
 *   EAGER_AREAS  loaded right after core modules so first paint, reveals, hero WebGL,
 *                dialog transitions and the desktop scrollbar rail are ready immediately.
 *   LAZY_AREAS   below-the-fold sections loaded lazily as the visitor approaches them
 *                (via IntersectionObserver, hash navigation, or nav:change), keeping first paint fast.
 *
 * Each area owns exactly one module; do not edit another area's module.
 */

export const EAGER_AREAS = ['reveal', 'hero', 'contact', 'scrollbar'];

export const LAZY_AREAS = [
  { name: 'work', selector: '#work', rootMargin: '0px 0px -24px 0px' },
  { name: 'about', selector: '#about', rootMargin: '360px 0px' },
  { name: 'journey', selector: '#journey', rootMargin: '360px 0px' },
  { name: 'activity', selector: '#activity, [data-activity]', rootMargin: '480px 0px' },
  { name: 'stack', selector: '#stack, [data-schema]', rootMargin: '360px 0px' },
  { name: 'proof', selector: '#recognition, #training', rootMargin: '420px 0px' },
  { name: 'footer', selector: 'footer, [data-wordmark]', rootMargin: '360px 0px' },
];

const ALL_AREAS = new Set([...EAGER_AREAS, ...LAZY_AREAS.map((a) => a.name)]);
const loaded = new Map();
let watchingScrollbarPointer = false;

const hasFinePointer = () => {
  try { return matchMedia('(pointer: fine)').matches; } catch { return true; }
};

/**
 * Idempotently imports `./${name}.js` and runs its `init()` once.
 * Returns the imported module (or null if `name` is unknown).
 */
export function loadDesignArea(name) {
  if (!ALL_AREAS.has(name)) return Promise.resolve(null);
  if (name === 'scrollbar' && !hasFinePointer()) {
    if (!watchingScrollbarPointer) {
      watchingScrollbarPointer = true;
      try {
        const fineMQ = matchMedia('(pointer: fine)');
        const onFine = (e) => {
          if (!e.matches) return;
          fineMQ.removeEventListener('change', onFine);
          loadDesignArea('scrollbar');
        };
        fineMQ.addEventListener('change', onFine);
      } catch {}
    }
    return Promise.resolve(null);
  }
  if (loaded.has(name)) return loaded.get(name);
  const p = (async () => {
    const mod = await import(`./${name}.js`);
    if (typeof mod.init === 'function') await mod.init();
    try { document.dispatchEvent(new CustomEvent('design:area-ready', { detail: { name } })); } catch {}
    return mod;
  })().catch((err) => {
    loaded.delete(name);
    throw err;
  });
  loaded.set(name, p);
  return p;
}

export const designSteps = EAGER_AREAS.map((name) => [
  `design:${name}`,
  () => loadDesignArea(name),
]);

/**
 * Lazily loads below-the-fold section modules as their DOM hooks approach the viewport
 * or when navigated to by hash / nav:change. Returns a disconnect() cleanup function.
 */
export function observeDesignAreas({ onLoaded, onError } = {}) {
  const observers = [];
  const cleanups = [];
  const pending = new Set();

  const trigger = (name) => {
    if (loaded.has(name) || pending.has(name)) return;
    pending.add(name);
    loadDesignArea(name)
      .then(() => {
        try { onLoaded?.(name); } catch {}
      })
      .catch((err) => {
        try { onError?.(name, err); } catch {}
        console.warn(`[site] design:${name} failed to start:`, err);
      })
      .finally(() => {
        pending.delete(name);
      });
  };

  if (typeof IntersectionObserver !== 'function') {
    for (const area of LAZY_AREAS) {
      if (document.querySelector(area.selector)) trigger(area.name);
    }
    return () => {};
  }

  for (const area of LAZY_AREAS) {
    const target = document.querySelector(area.selector);
    if (!target) continue;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        trigger(area.name);
      },
      { rootMargin: area.rootMargin, threshold: 0 },
    );
    io.observe(target);
    observers.push(io);
  }

  const areaForTarget = (id) => {
    if (!id) return null;
    const target = document.getElementById(id);
    if (!target) return null;
    for (const area of LAZY_AREAS) {
      if (target.matches(area.selector) || target.querySelector(area.selector) || target.closest(area.selector)) {
        return area.name;
      }
    }
    return null;
  };

  const onNav = (e) => {
    const name = areaForTarget(e.detail?.id);
    if (name) trigger(name);
  };
  const onHash = () => {
    const id = decodeURIComponent((location.hash || '').replace(/^#/, ''));
    const name = areaForTarget(id);
    if (name) trigger(name);
  };

  const onClick = (e) => {
    const a = e.target instanceof Element ? e.target.closest('a[href*="#"]') : null;
    if (!a) return;
    const raw = a.getAttribute('href') || '';
    const idx = raw.indexOf('#');
    if (idx < 0) return;
    const id = decodeURIComponent(raw.slice(idx + 1));
    const name = areaForTarget(id);
    if (name) trigger(name);
  };

  const onFirstScrollIntent = () => {
    window.removeEventListener('scroll', onFirstScrollIntent);
    window.removeEventListener('touchstart', onFirstScrollIntent);
    window.removeEventListener('wheel', onFirstScrollIntent);
    trigger('work');
  };
  if (window.scrollY > 8) {
    trigger('work');
  } else {
    window.addEventListener('scroll', onFirstScrollIntent, { passive: true });
    window.addEventListener('touchstart', onFirstScrollIntent, { passive: true });
    window.addEventListener('wheel', onFirstScrollIntent, { passive: true });
    cleanups.push(() => {
      window.removeEventListener('scroll', onFirstScrollIntent);
      window.removeEventListener('touchstart', onFirstScrollIntent);
      window.removeEventListener('wheel', onFirstScrollIntent);
    });
  }

  document.addEventListener('click', onClick, true);
  document.addEventListener('nav:change', onNav);
  window.addEventListener('hashchange', onHash);
  cleanups.push(() => {
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('nav:change', onNav);
    window.removeEventListener('hashchange', onHash);
  });

  if (location.hash.length > 1) onHash();

  return () => {
    observers.forEach((io) => { try { io.disconnect(); } catch {} });
    cleanups.forEach((fn) => { try { fn(); } catch {} });
  };
}
