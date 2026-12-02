/*
 * journey.js: lightweight design-layer motion for the journey section (Redesign v7 "Sticker").
 * - One block reveal per entry card via a single IntersectionObserver + compositor-only WAAPI
 *   (<=14px rise, <=360ms, transform + opacity only; unobserves once played and never animates off screen).
 * - Active spine marker + dotted cobalt spine segments driven by one IntersectionObserver
 *   (no ScrollTrigger instances, no per-frame clip-path scrubbing, no permanent JS will-change).
 * - Respects prefers-reduced-motion and live preference changes.
 */
import { reducedMotion, onMotionPreferenceChange } from '../core/motion.js';

const EASE_OUT = 'cubic-bezier(0.16, 1, 0.3, 1)';
const REVEAL_MS = 360;
const REVEAL_Y = 14;

function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

export function init() {
  try {
    const section = document.getElementById('journey');
    if (!section) return;

    const log = section.querySelector('[data-journey-log]');
    const entries = [...section.querySelectorAll('[data-journey-entry]')];
    const marker = section.querySelector('[data-journey-marker]');
    if (!log || !entries.length || !marker) return;

    const nodes = entries.map((entry) => entry.querySelector('[data-journey-node]'));
    const segs = entries.map((entry) => entry.querySelector('[data-journey-seg]'));
    const cards = entries.map((entry) => entry.querySelector('[data-journey-card]'));
    const entryIndex = new Map(entries.map((entry, i) => [entry, i]));

    let anchors = new Array(entries.length).fill(0);
    let activeIndex = 0;
    let lastMarkerY = NaN;
    let lastLogW = 0;
    let lastLogH = 0;
    let revealIO = null;
    let activeIO = null;
    let rafMeasure = 0;
    const settled = new Array(entries.length).fill(false);
    const activeAnims = new Map();

    function applyMarker(idx) {
      const y = Math.round(anchors[idx] ?? 0);
      if (y === lastMarkerY) return;
      lastMarkerY = y;
      marker.style.transform = `translate3d(0, ${y}px, 0)`;
    }

    function applySegments(next, reduced) {
      for (let i = 0; i < segs.length; i++) {
        const seg = segs[i];
        if (!seg) continue;
        // Override CSS default clip-path: inset(0 0 100% 0) with compositor-only opacity
        seg.style.clipPath = 'none';
        seg.style.transition = reduced ? 'none' : 'opacity 260ms ease-out';
        seg.style.opacity = reduced || i < next ? '1' : '0';
      }
    }

    function setActive(idx) {
      const next = clamp(idx, 0, entries.length - 1);
      if (next === activeIndex && entries[next]?.classList.contains('is-active')) {
        applyMarker(next);
        return;
      }
      activeIndex = next;
      const isReduced = reducedMotion();
      for (let i = 0; i < entries.length; i++) {
        entries[i].classList.toggle('is-active', i === next);
        entries[i].classList.toggle('is-passed', i < next);
      }
      applySegments(next, isReduced);
      applyMarker(next);
    }

    function measure(force = false) {
      const w = log.offsetWidth;
      const h = log.offsetHeight;
      if (!force && w === lastLogW && h === lastLogH) return;
      lastLogW = w;
      lastLogH = h;
      const logRect = log.getBoundingClientRect();
      const markerHalf = (marker.offsetHeight || 18) / 2;
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        const node = nodes[i];
        if (!node) {
          anchors[i] = 0;
          continue;
        }
        if (entry.offsetParent === log && node.offsetParent === entry) {
          anchors[i] = entry.offsetTop + node.offsetTop + node.offsetHeight / 2 - markerHalf;
        } else {
          const nr = node.getBoundingClientRect();
          anchors[i] = nr.top - logRect.top + nr.height / 2 - markerHalf;
        }
      }
      lastMarkerY = NaN;
      applyMarker(activeIndex);
    }

    function syncActiveFromViewport() {
      const targetY = (window.innerHeight || 800) * 0.62;
      let picked = 0;
      for (let i = 0; i < entries.length; i++) {
        if (entries[i].getBoundingClientRect().top <= targetY) picked = i;
      }
      setActive(picked);
    }

    function clearCard(i) {
      const anim = activeAnims.get(i);
      if (anim) {
        try { anim.cancel(); } catch {}
        activeAnims.delete(i);
      }
      const card = cards[i];
      if (!card) return;
      card.style.opacity = '';
      card.style.transform = '';
      card.style.willChange = '';
    }

    function showCardInstant(i) {
      settled[i] = true;
      if (revealIO) {
        try { revealIO.unobserve(entries[i]); } catch {}
      }
      clearCard(i);
    }

    function revealCard(i, delayMs = 0) {
      if (settled[i]) return;
      settled[i] = true;
      if (revealIO) {
        try { revealIO.unobserve(entries[i]); } catch {}
      }
      const card = cards[i];
      if (!card || reducedMotion() || document.hidden || typeof card.animate !== 'function') {
        clearCard(i);
        return;
      }
      clearCard(i);
      try {
        const anim = card.animate(
          [
            { opacity: 0, transform: `translate3d(0, ${REVEAL_Y}px, 0)` },
            { opacity: 1, transform: 'none' },
          ],
          { duration: REVEAL_MS, delay: delayMs, easing: EASE_OUT, fill: 'backwards' },
        );
        activeAnims.set(i, anim);
        anim.finished.catch(() => {}).finally(() => {
          if (activeAnims.get(i) === anim) activeAnims.delete(i);
        });
      } catch {
        clearCard(i);
      }
    }

    function teardownObservers() {
      if (revealIO) {
        try { revealIO.disconnect(); } catch {}
        revealIO = null;
      }
      if (activeIO) {
        try { activeIO.disconnect(); } catch {}
        activeIO = null;
      }
      for (const anim of activeAnims.values()) {
        try { anim.cancel(); } catch {}
      }
      activeAnims.clear();
    }

    function setup() {
      teardownObservers();
      measure(true);

      const isReduced = reducedMotion();

      if (isReduced) {
        for (let i = 0; i < entries.length; i++) showCardInstant(i);
        syncActiveFromViewport();
        return;
      }

      // Single batched read pass for initial card reveal state
      const vh = window.innerHeight || 800;
      const rects = entries.map((entry) => entry.getBoundingClientRect());
      let remaining = 0;
      const toObserve = [];

      for (let i = 0; i < entries.length; i++) {
        if (settled[i]) continue;
        const r = rects[i];
        if (r.bottom <= 0) {
          showCardInstant(i);
        } else if (r.top < vh * 0.92 && r.bottom > 0) {
          revealCard(i, 0);
        } else {
          const card = cards[i];
          if (card) {
            card.style.opacity = '0';
            card.style.transform = `translate3d(0, ${REVEAL_Y}px, 0)`;
          }
          toObserve.push(entries[i]);
          remaining += 1;
        }
      }

      if (remaining > 0 && typeof IntersectionObserver === 'function') {
        revealIO = new IntersectionObserver(
          (obsEntries) => {
            let batchIdx = 0;
            for (let k = 0; k < obsEntries.length; k++) {
              const e = obsEntries[k];
              const idx = entryIndex.get(e.target);
              if (idx === undefined || settled[idx]) {
                try { revealIO?.unobserve(e.target); } catch {}
                continue;
              }
              if (e.isIntersecting) {
                revealCard(idx, Math.min(batchIdx * 50, 100));
                batchIdx += 1;
                remaining -= 1;
              } else if (e.boundingClientRect.bottom <= 0) {
                showCardInstant(idx);
                remaining -= 1;
              }
            }
            if (remaining <= 0 && revealIO) {
              try { revealIO.disconnect(); } catch {}
              revealIO = null;
            }
          },
          { rootMargin: '0px 0px -8% 0px', threshold: 0.01 },
        );
        for (const el of toObserve) revealIO.observe(el);
      } else {
        for (const el of toObserve) {
          const idx = entryIndex.get(el);
          if (idx !== undefined) showCardInstant(idx);
        }
      }

      // Active spine tracking via one IntersectionObserver
      if (typeof IntersectionObserver === 'function') {
        const visibleSet = new Set();
        activeIO = new IntersectionObserver(
          (obsEntries) => {
            for (let k = 0; k < obsEntries.length; k++) {
              const e = obsEntries[k];
              const idx = entryIndex.get(e.target);
              if (idx === undefined) continue;
              if (e.isIntersecting) visibleSet.add(idx);
              else visibleSet.delete(idx);
            }
            if (visibleSet.size > 0) {
              let best = -1;
              for (const idx of visibleSet) if (idx > best) best = idx;
              if (best >= 0) setActive(best);
            }
          },
          { rootMargin: '-38% 0px -38% 0px', threshold: 0 },
        );
        for (const entry of entries) activeIO.observe(entry);
      }

      // Initial active index from our batched rects
      const targetY = vh * 0.62;
      let picked = 0;
      for (let i = 0; i < rects.length; i++) {
        if (rects[i].top <= targetY) picked = i;
      }
      setActive(picked);
    }

    setup();

    if (typeof ResizeObserver === 'function') {
      const ro = new ResizeObserver(() => {
        if (rafMeasure) cancelAnimationFrame(rafMeasure);
        rafMeasure = requestAnimationFrame(() => {
          rafMeasure = 0;
          measure(false);
        });
      });
      ro.observe(log);
    }

    document.addEventListener('motion:refresh', () => measure(false));
    onMotionPreferenceChange(() => setup());
  } catch {
    // Graceful no-op; CSS default keeps all content visible.
  }
}
