/*
 * footer.js: Sticker redesign v7 (round 3) footer wall.
 * - One-by-one slap-in entrance of the huge MCLEIN. wordmark (the header's .brandmark letters at poster size; the
 *   orange dot lands last). Transform and opacity only; will-change is held just for the entrance.
 * - Interactive corner peel on the final letter [data-wordmark-peel] on fine pointers: the visitor drags the N's
 *   top-right corner to fold it back and it springs back on release (scripts/core/peel.js, shared with the
 *   preloader N and the hero Ns)
 * - Back-to-top sticker [data-top-fly] peels off its backing (revealing a dashed adhesive ghost), folds into a
 *   paper plane and flies the page home, landing on the hero's paper-plane sticker (scripts/design/plane.js)
 * Honors prefers-reduced-motion live via reducedMotion() and onMotionPreferenceChange().
 * Must never throw.
 */
import { makeLetterPeel } from '../core/peel.js';
import { foldAndFly } from './plane.js';
import { gsap, ScrollTrigger, scrollTo, reducedMotion, calmMotion, onMotionPreferenceChange } from '../core/motion.js';

let wired = false;

export function init() {
  try {
    if (wired) return;
    wired = true;

    const footer = document.querySelector('footer.site-footer');
    const track = document.querySelector('[data-wordmark-track]');
    if (!footer || !track) return;

    const letters = [...track.querySelectorAll('.wordmark__letter')];
    const period = track.querySelector('.wordmark__period');
    const peelTarget = track.querySelector('[data-wordmark-peel]');
    const topBtn = footer.querySelector('[data-top-fly]');
    const topSlot = topBtn?.closest('.site-footer__top-slot') || null;

    let entranceTl = null;
    let entranceTrigger = null;
    let entered = false;

    const clearEntranceProps = () => {
      [...letters, ...(period ? [period] : [])].forEach((el) => {
        gsap.killTweensOf(el);
        gsap.set(el, { clearProps: 'transform,opacity,scale,x,y,rotation,willChange' });
      });
    };

    const killEntrance = () => {
      if (entranceTrigger) {
        try { entranceTrigger.kill(); } catch {}
        entranceTrigger = null;
      }
      if (entranceTl) {
        try { entranceTl.kill(); } catch {}
        entranceTl = null;
      }
      clearEntranceProps();
    };

    const playEntrance = () => {
      if (entered || calmMotion() || !letters.length) return;
      entered = true;

      entranceTl = gsap.timeline({
        onComplete: () => {
          clearEntranceProps();
          entranceTl = null;
        },
      });

      // 1. MCLEIN letter stickers slap on one by one with a crisp twist & settle
      letters.forEach((letter, idx) => {
        const twist = (idx % 2 === 0 ? -1 : 1) * 7;
        entranceTl.fromTo(
          letter,
          { scale: 1.32, y: -22, rotation: twist, opacity: 0 },
          {
            scale: 1,
            y: 0,
            rotation: 0,
            opacity: 1,
            duration: 0.44,
            ease: 'back.out(1.75)',
          },
          idx * 0.08,
        );
      });

      // 2. Orange period lands last with a crisp pop
      if (period) {
        const periodAt = letters.length * 0.08 + 0.08;
        entranceTl.fromTo(
          period,
          { scale: 1.55, y: -20, opacity: 0 },
          {
            scale: 1,
            y: 0,
            opacity: 1,
            duration: 0.4,
            ease: 'back.out(2.2)',
          },
          periodAt,
        );
      }

    };

    const mountEntrance = () => {
      killEntrance();
      if (calmMotion() || entered || !letters.length) return;   // owner round 5: the wordmark is simply there

      // Pre-hide only while GSAP is actively managing the entrance. The letters' die-cut edge is a heavy (static) paint,
      // so each gets its own layer for the slap and gives it back when the entrance ends (clearEntranceProps).
      gsap.set(letters, { opacity: 0, scale: 1.32, y: -22, willChange: 'transform, opacity' });
      if (period) gsap.set(period, { opacity: 0, scale: 1.55, y: -20 });

      const wall = footer.querySelector('[data-wordmark]') || footer;
      const rect = wall.getBoundingClientRect();
      // If footer.js lazy-loaded after the visitor already scrolled directly to the footer, play immediately
      if (rect.top < window.innerHeight * 0.96) {
        playEntrance();
        return;
      }

      entranceTrigger = ScrollTrigger.create({
        trigger: wall,
        start: 'top 92%',
        once: true,
        onEnter: playEntrance,
        onEnterBack: playEntrance,
      });
    };

    // ---- Interactive corner peel: the shared N peel (scripts/core/peel.js), same as the preloader and hero ----
    if (peelTarget) makeLetterPeel(peelTarget);

    // ---- Back-to-top sticker: peels off, folds into a paper plane and flies home (plane.js) ----------
    let flyResetTimer = 0;
    let isLaunching = false;

    const resetTopSticker = () => {
      clearTimeout(flyResetTimer);
      flyResetTimer = 0;
      isLaunching = false;
      topSlot?.classList.remove('is-launching');
      if (topBtn) {
        gsap.killTweensOf(topBtn);
        topBtn.style.removeProperty('--peel');
        topBtn.style.removeProperty('--stk-lift');
        gsap.set(topBtn, { clearProps: 'transform,opacity,x,y,scale,rotation,rotationX,rotationY,transformPerspective,transformOrigin,willChange' });
      }
    };

    if (topBtn) {
      // Capture phase so the peel-off is clearly visible before smooth-scrolling up
      topBtn.addEventListener('click', (e) => {
        if (reducedMotion()) return; // let nav.js perform instant native jump
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (isLaunching) return;

        isLaunching = true;
        topSlot?.classList.add('is-launching');
        topBtn.style.setProperty('--peel', '24px');
        topBtn.style.setProperty('--stk-lift', '1');

        const launchScroll = () => {
          // While the plane is in the air the page jumps to just under the hero and glides the last stretch home:
          // a 15,000px smooth scroll ran through every section (heavy on phones) and the pinned Work ribbon's snap
          // could catch it halfway.
          const hero = document.getElementById('top');
          const near = hero ? Math.round(hero.offsetHeight * 0.9) : 0;
          if (window.scrollY > near) scrollTo(near, { immediate: true });
          scrollTo(0);
          const topEl = document.getElementById('top');
          try {
            if (location.hash !== '#top') history.pushState(null, '', '#top');
          } catch {}
          if (topEl) {
            try {
              if (topEl.tabIndex < 0 && !topEl.hasAttribute('tabindex')) topEl.setAttribute('tabindex', '-1');
              topEl.focus({ preventScroll: true });
            } catch {}
          }
        };

        // fold into a paper plane, fly home, land on the hero's plane sticker (plane.js); the page scrolls on take-off
        foldAndFly(topBtn, { scrollHome: launchScroll }).finally(() => {
          flyResetTimer = setTimeout(resetTopSticker, 200);
        });
      }, true);
    }

    mountEntrance();
    onMotionPreferenceChange((reduced) => {
      if (reduced) {
        killEntrance();
        resetTopSticker();
      } else {
        mountEntrance();
      }
    });
  } catch {}
}
