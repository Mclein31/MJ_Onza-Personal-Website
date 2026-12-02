/*
 * activity.js: design-layer motion for the activity area (Sticker redesign v7). Owner: activity+stack.
 * Called once from scripts/design/index.js after the core modules are up. Must never throw; no-op if hooks are absent.
 * Respects reduced motion via ../core/motion.js.
 */
import { ScrollTrigger, reducedMotion, calmMotion, onMotionPreferenceChange } from '../core/motion.js';

const POP_MS = 320;
const PEAK_STEP_MS = 170;
const PEAK_LAND_MS = 640;
const TICK_DURATION_MS = 640;
const PEAK_COUNT = 5;

function markPeakDays(cells) {
  const ranked = [];
  for (const cell of cells) {
    cell.classList.remove('is-peak');
    const count = Number(cell.dataset.count) || 0;
    if (count > 0) {
      ranked.push({ cell, count, index: Number(cell.dataset.index) || 0 });
    }
  }
  ranked.sort((a, b) => (b.count - a.count) || (b.index - a.index));
  // the earliest peak lands first, the latest last (--pk drives the stagger)
  const peaks = ranked.slice(0, PEAK_COUNT).sort((a, b) => a.index - b.index);
  peaks.forEach((p, i) => {
    p.cell.classList.add('is-peak');
    p.cell.style.setProperty('--pk', String(i));
  });
}

function assignColumnVars(weeks) {
  if (!weeks.length) return;
  // weeks hidden by CSS on narrow screens do not take part in the sweep
  let firstVisibleWeek = weeks.findIndex((w) => w.offsetParent !== null);
  if (firstVisibleWeek < 0) firstVisibleWeek = 0;
  weeks.forEach((w, idx) => {
    w.style.setProperty('--col', String(Math.max(0, idx - firstVisibleWeek)));
  });
}

export function init() {
  try {
    const root = document.querySelector('[data-activity]');
    if (!root) return;

    let runId = 0;
    let pendingTrigger = null;
    let sweepTimer = 0;
    let hasAnimated = false;
    let statsObserver = null;
    let slapTimer = 0;
    const finalTexts = new Map();

    const restoreFinalNumbers = () => {
      for (const [el, text] of finalTexts) {
        if (el.isConnected) el.textContent = text;
      }
    };

    const clearCellMotion = () => {
      if (sweepTimer) {
        clearTimeout(sweepTimer);
        sweepTimer = 0;
      }
      root.classList.remove('is-cells-pending', 'is-sweeping', 'is-stats-pending');
      if (statsObserver) {
        statsObserver.disconnect();
        statsObserver = null;
      }
    };

    const cancelAnimations = () => {
      runId += 1;
      if (pendingTrigger) {
        try { pendingTrigger.kill(); } catch {}
        pendingTrigger = null;
      }
      clearCellMotion();
      restoreFinalNumbers();
    };

    const animateReady = () => {
      cancelAnimations();
      finalTexts.clear();

      const nums = [...root.querySelectorAll('[data-act][data-tick]')];
      const targets = nums.map((el) => {
        const val = Number(el.dataset.value);
        const text = Number.isFinite(val) ? val.toLocaleString('en-US') : el.textContent;
        finalTexts.set(el, text);
        // Prevent reveal.js's global [data-tick] observer from double-counting on later scroll
        if (Number.isFinite(val)) el.setAttribute('data-tick-from', String(val));
        return { el, target: Number.isFinite(val) ? val : NaN, finalText: text };
      });

      const cells = [...root.querySelectorAll('[data-activity-calendar] [data-day]:not([data-pad])')];
      const weeks = [...root.querySelectorAll('[data-activity-calendar] [data-week]')];
      markPeakDays(cells);

      if (calmMotion() || hasAnimated) {
        clearCellMotion();
        restoreFinalNumbers();
        return;
      }

      if (!cells.length && !targets.length) return;

      const play = () => {
        if (hasAnimated || calmMotion()) {
          clearCellMotion();
          restoreFinalNumbers();
          return;
        }
        hasAnimated = true;
        const myRun = ++runId;

        if (weeks.length) {
          assignColumnVars(weeks);
          root.classList.remove('is-cells-pending');
          root.classList.add('is-sweeping');
          const step = parseFloat(getComputedStyle(root).getPropertyValue('--act-col-step')) || 9;
          const lastCol = weeks.reduce((m, w) => Math.max(m, Number(w.style.getPropertyValue('--col')) || 0), 0);
          const peakCount = root.querySelectorAll('.is-peak').length;
          const peakAt = Math.round(lastCol * step + POP_MS + 120);
          root.style.setProperty('--act-peak-at', `${peakAt}ms`);
          const sweepEndMs = peakAt + Math.max(0, peakCount - 1) * PEAK_STEP_MS + PEAK_LAND_MS + 80;
          sweepTimer = window.setTimeout(() => {
            sweepTimer = 0;
            root.classList.remove('is-sweeping');
          }, sweepEndMs);
        } else {
          root.classList.remove('is-cells-pending');
        }

        const animatables = targets.filter((item) => Number.isFinite(item.target) && item.target > 0);
        const statList = root.querySelector('[data-activity-stats]');

        // Numbers count up once, and the label stickers slap on, when the stat row itself scrolls into view
        const countUp = () => {
          if (myRun !== runId) return;
          root.classList.remove('is-stats-pending');
          if (statList) {
            [...statList.children].forEach((li, i) => li.style.setProperty('--i', String(i)));
            statList.classList.add('is-slap');
            slapTimer = window.setTimeout(() => statList.classList.remove('is-slap'), 1000);
          }
          if (!animatables.length) return;
          const t0 = performance.now();
          for (const item of animatables) item.el.textContent = '0';
          const step = (now) => {
            if (myRun !== runId || reducedMotion()) {
              restoreFinalNumbers();
              return;
            }
            const p = Math.min(1, Math.max(0, (now - t0) / TICK_DURATION_MS));
            const eased = 1 - (1 - p) ** 3;
            for (const item of animatables) {
              item.el.textContent = p >= 1
                ? item.finalText
                : Math.round(item.target * eased).toLocaleString('en-US');
            }
            if (p < 1) requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        };

        if (statList && 'IntersectionObserver' in window) {
          const r = statList.getBoundingClientRect();
          if (r.top < window.innerHeight * 0.9 && r.bottom > 0) {
            countUp();
          } else {
            root.classList.add('is-stats-pending');
            statsObserver = new IntersectionObserver((entries) => {
              if (!entries.some((en) => en.isIntersecting)) return;
              statsObserver?.disconnect();
              statsObserver = null;
              countUp();
            }, { threshold: 0.3 });
            statsObserver.observe(statList);
          }
        } else {
          countUp();
        }
      };

      const rect = root.getBoundingClientRect();
      const inView = rect.top < window.innerHeight * 0.92 && rect.bottom > 0;
      if (inView || typeof ScrollTrigger === 'undefined') {
        requestAnimationFrame(() => play());
      } else {
        root.classList.add('is-cells-pending');
        pendingTrigger = ScrollTrigger.create({
          trigger: root,
          start: 'top 90%',
          once: true,
          onEnter: () => {
            pendingTrigger = null;
            play();
          },
        });
      }
    };

    root.addEventListener('activity:ready', animateReady);
    root.addEventListener('activity:state', (e) => {
      if (e.detail?.state === 'error') hasAnimated = false;
      if (e.detail?.state !== 'ready') {
        cancelAnimations();
        finalTexts.clear();
        root.querySelectorAll('[data-act][data-tick][data-tick-from]').forEach((el) => {
          el.removeAttribute('data-tick-from');
        });
      }
    });
    onMotionPreferenceChange((isReduced) => {
      if (isReduced) cancelAnimations();
    });

    if (root.dataset.state === 'ready') animateReady();
  } catch {}
}
