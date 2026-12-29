/*
 * material.js (redesign v7): the noise dial. One quiet global cue, nothing continuous.
 *
 *   noise dial   one custom property, --grain-level (read by body::after as its opacity), stepped per section:
 *                loudest in the hero (.09), a little calmer in each section, calmest (.035, the floor) from
 *                Recognition on and in the footer. Each change is ONE style write; the 600 ms ease is a CSS opacity
 *                transition on the fixed grain layer, so no script runs while it eases. (The name --grain stays the
 *                grain image token the section stylesheets already use.)
 *
 * Matte paper and vinyl only: there is no sheen, shine or pointer-following highlight (owner rule).
 * Reduced motion: the grain keeps a static level per section (the CSS transition is off).
 * No scroll handlers beyond the ScrollTrigger section toggles, no backdrop-filter, no blend modes.
 */

import { ScrollTrigger } from '../core/motion.js';

/** [selector, grain level]. Strictly stepping down; the floor is .035 (never flat). */
const DIAL = [
  ['#top', 0.09],
  ['#work', 0.08],
  ['#about', 0.07],
  ['#journey', 0.06],
  ['#activity', 0.052],
  ['#stack', 0.043],
  ['#recognition', 0.035],
  ['#training', 0.035],
  ['#contact', 0.035],
  ['.site-footer', 0.035],
];

let started = false;

function initDial() {
  let current = null;
  const set = (level) => {
    if (level === current) return;
    current = level;
    document.body.style.setProperty('--grain-level', String(level));   // <body>, not :root: see tokens.css @property
  };
  DIAL.forEach(([selector, level], i) => {
    const el = document.querySelector(selector);
    if (!el) return;
    const last = i === DIAL.length - 1;
    ScrollTrigger.create({
      trigger: el,
      start: last ? 'top 88%' : 'top 55%',
      end: last ? 'max' : 'bottom 55%',
      // positions are measured after every pin spacer (lowest priority = last), so a pinned Work does not shift them
      refreshPriority: -100,
      onToggle: (self) => { if (self.isActive) set(level); },
    });
  });
}

export function init() {
  if (started) return;
  try {
    if (matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches) {
      const fineMQ = matchMedia('(pointer: fine)');
      const onFine = (e) => {
        if (!e.matches || started) return;
        fineMQ.removeEventListener('change', onFine);
        started = true;
        try { initDial(); } catch {}
      };
      fineMQ.addEventListener('change', onFine);
      return;
    }
  } catch {}
  started = true;
  try { initDial(); } catch (err) { console.warn('[material] dial failed:', err); }
}
