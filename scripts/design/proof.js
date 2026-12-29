/*
 * proof.js: calm, one-shot block entrance for Recognition and Training (Redesign v7 "Sticker").
 * Uses a single IntersectionObserver and compositor-only WAAPI (transform + opacity, <=14px, <=360ms):
 * each proof print enters once as a single block with its tapes and award sticker, then stays still.
 * Unobserves immediately once played, never animates elements already above the viewport, and
 * respects prefers-reduced-motion and live preference changes.
 */
import { reducedMotion, onMotionPreferenceChange } from '../core/motion.js';
import { whenIntroDone } from '../core/intro.js';

const EASE_OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
const DURATION_MS = 360;
const SHIFT_Y = 14;

let initialized = false;

function afterIntro(cb) {
  let ran = false;
  const run = () => {
    if (ran) return;
    ran = true;
    cb();
  };
  if (!document.documentElement.classList.contains('is-intro')) {
    run();
    return;
  }
  try { whenIntroDone().then(run); } catch {}
  document.addEventListener('intro:done', run, { once: true });
  setTimeout(run, 4000);
}

export function init() {
  if (initialized) return;
  try {
    const prints = [...document.querySelectorAll('#recognition [data-proof-print], #training [data-proof-print]')];
    if (!prints.length) return;
    initialized = true;
    const failsafeElapsed = typeof performance !== 'undefined' && performance.now() > 4050;
    if (failsafeElapsed) {
      const vh = window.innerHeight || 800;
      for (const p of prints) {
        const r = p.getBoundingClientRect();
        if (r.top < vh && r.bottom > 0) p.classList.add('is-proof-in');
      }
    }
    document.documentElement.classList.add('proof-live');

    let io = null;
    let introArmed = false;
    const played = new WeakSet();
    const anims = new Set();

    const colDelayMs = (print) => {
      try {
        if ((window.innerWidth || 1200) <= 860) return 0;
        const feature = print.closest('.recognition__feature');
        if (feature) {
          const features = [...(feature.parentElement?.querySelectorAll(':scope > .recognition__feature') || [])];
          return features.indexOf(feature) === 1 ? 70 : 0;
        }
        const figure = print.closest('.training__figure');
        if (figure) {
          const figures = [...(figure.parentElement?.querySelectorAll(':scope > .training__figure') || [])];
          return figures.indexOf(figure) === 1 ? 70 : 0;
        }
      } catch {}
      return 0;
    };

    const showPrintInstant = (print) => {
      played.add(print);
      try { io?.unobserve(print); } catch {}
      print.classList.add('is-proof-in');
      print.style.opacity = '';
      print.style.transform = '';
      print.style.willChange = '';
    };

    const showAllInstant = () => {
      if (io) {
        try { io.disconnect(); } catch {}
        io = null;
      }
      for (const a of anims) { try { a.cancel(); } catch {} }
      anims.clear();
      for (const print of prints) showPrintInstant(print);
    };

    const playPrint = (print, withDelay = true) => {
      if (played.has(print)) return;
      played.add(print);
      try { io?.unobserve(print); } catch {}
      print.classList.add('is-proof-in');
      if (reducedMotion() || document.hidden || typeof print.animate !== 'function') {
        print.style.opacity = '';
        print.style.transform = '';
        return;
      }
      try {
        const anim = print.animate(
          [
            { opacity: 0, transform: `translate3d(0, ${SHIFT_Y}px, 0) scale(0.985)` },
            { opacity: 1, transform: 'none' },
          ],
          {
            duration: DURATION_MS,
            delay: withDelay ? colDelayMs(print) : 0,
            easing: EASE_OUT,
            fill: 'backwards',
          },
        );
        anims.add(anim);
        anim.finished.catch(() => {}).finally(() => {
          anims.delete(anim);
        });
      } catch {}
    };

    const setupMotion = () => {
      if (io) {
        try { io.disconnect(); } catch {}
        io = null;
      }

      if (reducedMotion()) {
        showAllInstant();
        return;
      }

      // Single batched read pass before observing
      const vh = window.innerHeight || 800;
      const pending = prints.filter((p) => !played.has(p));
      if (!pending.length) return;
      const rects = pending.map((p) => p.getBoundingClientRect());
      const toObserve = [];

      for (let i = 0; i < pending.length; i++) {
        const print = pending[i];
        const r = rects[i];
        if (r.bottom <= 0) {
          showPrintInstant(print);
        } else if (r.top < vh * 0.92 && r.bottom > 0) {
          playPrint(print, true);
        } else {
          toObserve.push(print);
        }
      }

      if (!toObserve.length) return;

      if (typeof IntersectionObserver !== 'function') {
        for (const print of toObserve) playPrint(print, false);
        return;
      }

      let remaining = toObserve.length;
      io = new IntersectionObserver(
        (entries) => {
          for (let i = 0; i < entries.length; i++) {
            const e = entries[i];
            if (played.has(e.target)) {
              try { io?.unobserve(e.target); } catch {}
              continue;
            }
            if (e.isIntersecting) {
              playPrint(e.target, true);
              remaining -= 1;
            } else if (e.boundingClientRect.bottom <= 0) {
              showPrintInstant(e.target);
              remaining -= 1;
            }
          }
          if (remaining <= 0 && io) {
            try { io.disconnect(); } catch {}
            io = null;
          }
        },
        { rootMargin: '0px 0px -6% 0px', threshold: 0.01 },
      );

      for (const print of toObserve) io.observe(print);
    };

    if (reducedMotion()) {
      showAllInstant();
    } else {
      afterIntro(() => {
        introArmed = true;
        setupMotion();
      });
    }

    onMotionPreferenceChange((isReduced) => {
      if (isReduced) {
        showAllInstant();
      } else if (introArmed || !document.documentElement.classList.contains('is-intro')) {
        setupMotion();
      }
    });
  } catch {
    // Graceful no-op; CSS failsafe ensures visibility.
  }
}
