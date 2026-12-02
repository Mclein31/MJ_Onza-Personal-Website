/*
 * about.js: design-layer motion graphics for the about area (Redesign v7 "Sticker", Round 2 Creative Upgrade).
 * - Collage headline: plain text rises in while the 3 cut-out sticker words slap down sequentially (~580ms).
 * - Layered desk choreography: blueprint mat + notebook scrap + facts card + tapes + arrow (~620ms total).
 * - "What I do" signature scroll moment: rubber stamp stamps down, sticky note slaps in, and the three
 *   physical index cards slap down one after another with corner washi tapes snapping across (~600ms total),
 *   transform + opacity only, then completely calm.
 * - Native <details name="does"> accordion: subtle tactile settle + staggered handwritten checklist reveal,
 *   ScrollTrigger refresh sync, and GSAP height fallback when CSS interpolate-size is not supported.
 *   Must never throw; respects prefers-reduced-motion.
 */
import { gsap, ScrollTrigger, reducedMotion, calmMotion, onMotionPreferenceChange, refresh } from '../core/motion.js';
import { whenIntroDone } from '../core/intro.js';

let initialized = false;

function parseTiltDeg(el) {
  try {
    if (getComputedStyle(el).rotate !== 'none') return 0;
    const raw = (el.style.getPropertyValue('--r') || getComputedStyle(el).getPropertyValue('--r') || '').trim();
    const num = parseFloat(raw);
    return Number.isFinite(num) ? num : 0;
  } catch {
    return 0;
  }
}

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
    const section = document.querySelector('#about[data-about], #about');
    if (!section) return;
    initialized = true;
    document.documentElement.classList.add('about-live');

    const titleEl = section.querySelector('[data-about-title], #about-title');
    const cuts = [...section.querySelectorAll('[data-about-cut]')];
    const desk = section.querySelector('.about__desk, .about__overview');
    const matEl = section.querySelector('[data-about-mat]');
    const matTape = matEl?.querySelector('.about__tape') || null;
    const bioWrap = section.querySelector('.about__scrap-wrap--bio');
    const factsWrap = section.querySelector('.about__scrap-wrap--facts');
    const bioScrap = section.querySelector('[data-about-scrap="bio"], .about__notebook, .about__body');
    const factsScrap = section.querySelector('[data-about-scrap="facts"], .about__facts');
    const bioTapes = [...section.querySelectorAll('.about__scrap-wrap--bio .about__tape')];
    const factsTapes = [...section.querySelectorAll('.about__scrap-wrap--facts .about__tape')];
    const factRows = [...section.querySelectorAll('[data-about-fact]')];
    const arrow = section.querySelector('[data-about-arrow]');

    const doesSection = section.querySelector('.about__does');
    const stampEl = section.querySelector('[data-about-stamp]');
    const stickyEl = section.querySelector('[data-about-sticky]');
    const cards = [...section.querySelectorAll('[data-about-card]')];
    const cardTapes = [...section.querySelectorAll('[data-about-card] .about__card-tape')];
    const accordions = [...section.querySelectorAll('details[name="does"]')];

    let triggers = [];
    let timelines = [];
    let introArmed = false;

    const markTitleVisible = () => {
      titleEl?.classList.add('is-about-in');
      cuts.forEach((el) => el.classList.add('is-about-in'));
    };

    const markDeskVisible = () => {
      [matEl, bioWrap, factsWrap, bioScrap, factsScrap, arrow, ...factRows].forEach((el) => {
        el?.classList.add('is-about-in');
      });
    };

    const markDoesVisible = () => {
      [stampEl, stickyEl, ...cards].forEach((el) => {
        el?.classList.add('is-about-in');
      });
    };

    const clearTargets = (targets) => {
      targets.filter(Boolean).forEach((el) => {
        try { gsap.killTweensOf(el); } catch {}
        try { gsap.set(el, { clearProps: 'transform,opacity,willChange,transformOrigin' }); } catch {}
      });
    };

    const clearAllProps = () => {
      markTitleVisible();
      markDeskVisible();
      markDoesVisible();
      clearTargets([
        titleEl,
        ...cuts,
        matEl,
        matTape,
        bioScrap,
        factsScrap,
        ...bioTapes,
        ...factsTapes,
        ...factRows,
        arrow,
        stampEl,
        stickyEl,
        ...cards,
        ...cardTapes,
      ]);
    };

    const killMotion = () => {
      triggers.forEach((t) => { try { t.kill(); } catch {} });
      triggers = [];
      timelines.forEach((tl) => { try { tl.kill(); } catch {} });
      timelines = [];
    };

    const setupMotion = () => {
      killMotion();

      if (calmMotion()) {
        clearAllProps();
        return;
      }

      const vh = window.innerHeight || 800;

      // 1. Collage headline + cut-out sticker words (~580ms)
      if (titleEl) {
        const titleRect = titleEl.getBoundingClientRect();
        if (titleRect.bottom <= 0) {
          markTitleVisible();
          clearTargets([titleEl, ...cuts]);
        } else {
          gsap.set(titleEl, { opacity: 0, y: 18 });
          cuts.forEach((cut, idx) => {
            const isHero = cut.dataset.aboutCut === 'hero';
            gsap.set(cut, {
              opacity: 0,
              scale: isHero ? 1.24 : 1.18,
              y: -10,
              rotation: idx % 2 === 0 ? -4 : 4,
              transformOrigin: '50% 50%',
            });
          });

          let playedTitle = false;
          const playTitle = () => {
            if (playedTitle) return;
            playedTitle = true;
            markTitleVisible();
            titleEl.style.willChange = 'transform, opacity';

            const tl = gsap.timeline({
              onComplete: () => clearTargets([titleEl, ...cuts]),
            });

            tl.to(titleEl, {
              opacity: 1,
              y: 0,
              duration: 0.34,
              ease: 'power3.out',
            }, 0);

            cuts.forEach((cut, idx) => {
              const t = 0.08 + idx * 0.1;
              cut.style.willChange = 'transform, opacity';
              tl.to(cut, {
                opacity: 1,
                scale: 0.96,
                y: 1,
                rotation: 0,
                duration: 0.16,
                ease: 'power3.in',
              }, t)
                .to(cut, {
                  scale: 1,
                  y: 0,
                  duration: 0.14,
                  ease: 'back.out(2)',
                }, t + 0.16);
            });

            timelines.push(tl);
          };

          if (titleRect.top < vh * 0.92 && titleRect.bottom > 0) {
            playTitle();
          } else if (typeof ScrollTrigger?.create === 'function') {
            triggers.push(
              ScrollTrigger.create({
                trigger: titleEl,
                start: 'top 88%',
                once: true,
                onEnter: playTitle,
                onEnterBack: () => {
                  playedTitle = true;
                  markTitleVisible();
                  clearTargets([titleEl, ...cuts]);
                },
              })
            );
          } else {
            playTitle();
          }
        }
      }

      // 2. Layered collage desk: scraps taped down (~620ms)
      if (desk) {
        const deskRect = desk.getBoundingClientRect();
        const deskTargets = [matEl, matTape, bioScrap, factsScrap, ...bioTapes, ...factsTapes, ...factRows, arrow];
        if (deskRect.bottom <= 0) {
          markDeskVisible();
          clearTargets(deskTargets);
        } else {
          if (matEl) {
            gsap.set(matEl, { opacity: 0, y: 14, scale: 0.985, rotation: -2, transformOrigin: '50% 50%' });
          }
          if (matTape) {
            gsap.set(matTape, { opacity: 0, scaleX: 0.08, scaleY: 1.15, y: -4, transformOrigin: '0% 50%' });
          }
          if (bioScrap) {
            gsap.set(bioScrap, { opacity: 0, y: -18, scale: 1.04, rotation: -3.2, transformOrigin: '50% 42%' });
          }
          bioTapes.forEach((tape) => {
            const origin = tape.classList.contains('tape--tr') ? '100% 50%' : '0% 50%';
            gsap.set(tape, { opacity: 0, scaleX: 0.08, scaleY: 1.16, y: -4, transformOrigin: origin });
          });
          if (factsScrap) {
            gsap.set(factsScrap, { opacity: 0, y: -20, scale: 1.04, rotation: 3.2, transformOrigin: '50% 42%' });
          }
          factsTapes.forEach((tape) => {
            const origin = tape.classList.contains('tape--br') ? '100% 50%' : '0% 50%';
            gsap.set(tape, { opacity: 0, scaleX: 0.08, scaleY: 1.16, y: -4, transformOrigin: origin });
          });
          factRows.forEach((row, idx) => {
            gsap.set(row, { opacity: 0, scale: 1.08, y: -6, rotation: idx % 2 === 0 ? -2 : 2, transformOrigin: '50% 50%' });
          });
          if (arrow) {
            const arrowRot = parseTiltDeg(arrow);
            gsap.set(arrow, { opacity: 0, scale: 1.2, rotation: arrowRot + 6, transformOrigin: '50% 50%' });
          }

          let playedDesk = false;
          const playDesk = () => {
            if (playedDesk) return;
            playedDesk = true;
            markDeskVisible();

            const tl = gsap.timeline({
              onComplete: () => clearTargets(deskTargets),
            });

            if (matEl) {
              matEl.style.willChange = 'transform, opacity';
              tl.to(matEl, { opacity: 1, y: 0, scale: 1, rotation: 0, duration: 0.28, ease: 'power3.out' }, 0);
            }
            if (matTape) {
              matTape.style.willChange = 'transform, opacity';
              tl.to(matTape, { opacity: 1, scaleX: 1, scaleY: 1, y: 0, duration: 0.18, ease: 'power3.out' }, 0.1);
            }
            if (bioScrap) {
              bioScrap.style.willChange = 'transform, opacity';
              tl.to(bioScrap, { opacity: 1, y: 0, scale: 1, rotation: 0, duration: 0.28, ease: 'power3.out' }, 0.08);
            }
            bioTapes.forEach((tape, idx) => {
              tape.style.willChange = 'transform, opacity';
              tl.to(tape, { opacity: 1, scaleX: 1, scaleY: 1, y: 0, duration: 0.18, ease: 'power3.out' }, 0.22 + idx * 0.06);
            });
            if (factsScrap) {
              factsScrap.style.willChange = 'transform, opacity';
              tl.to(factsScrap, { opacity: 1, y: 0, scale: 1, rotation: 0, duration: 0.28, ease: 'power3.out' }, 0.18);
            }
            factsTapes.forEach((tape, idx) => {
              tape.style.willChange = 'transform, opacity';
              tl.to(tape, { opacity: 1, scaleX: 1, scaleY: 1, y: 0, duration: 0.18, ease: 'power3.out' }, 0.32 + idx * 0.06);
            });
            factRows.forEach((row, idx) => {
              const t = 0.34 + idx * 0.06;
              row.style.willChange = 'transform, opacity';
              tl.to(row, { opacity: 1, scale: 1, y: 0, rotation: 0, duration: 0.18, ease: 'back.out(1.6)' }, t);
            });
            if (arrow) {
              const arrowRot = parseTiltDeg(arrow);
              arrow.style.willChange = 'transform, opacity';
              tl.to(arrow, { opacity: 1, scale: 1, rotation: arrowRot, duration: 0.2, ease: 'back.out(1.8)' }, 0.42);
            }

            timelines.push(tl);
          };

          if (deskRect.top < vh * 0.90 && deskRect.bottom > 0) {
            playDesk();
          } else if (typeof ScrollTrigger?.create === 'function') {
            triggers.push(
              ScrollTrigger.create({
                trigger: desk,
                start: 'top 86%',
                once: true,
                onEnter: playDesk,
                onEnterBack: () => {
                  playedDesk = true;
                  markDeskVisible();
                  clearTargets(deskTargets);
                },
              })
            );
          } else {
            playDesk();
          }
        }
      }

      // 3. "What I do" physical index cards: slapped & taped down one after another (~600ms total)
      if (doesSection && (cards.length || stampEl || stickyEl)) {
        const doesRect = doesSection.getBoundingClientRect();
        const doesTargets = [stampEl, stickyEl, ...cards, ...cardTapes];

        if (doesRect.bottom <= 0) {
          markDoesVisible();
          clearTargets(doesTargets);
        } else {
          if (stampEl) {
            gsap.set(stampEl, { opacity: 0, scale: 1.32, rotation: -6, transformOrigin: '50% 50%' });
          }
          if (stickyEl) {
            gsap.set(stickyEl, { opacity: 0, scale: 1.12, y: -12, rotation: 4, transformOrigin: '50% 20%' });
          }
          cards.forEach((card, idx) => {
            gsap.set(card, {
              opacity: 0,
              scale: 1.12,
              y: -16,
              rotation: idx % 2 === 0 ? -2.2 : 2.2,
              transformOrigin: '50% 45%',
            });
          });
          cardTapes.forEach((tape, idx) => {
            const origin = idx === 1 ? '0% 50%' : '100% 50%';
            gsap.set(tape, { opacity: 0, scaleX: 0.1, scaleY: 1.15, y: -4, transformOrigin: origin });
          });

          let playedDoes = false;
          const playDoes = () => {
            if (playedDoes) return;
            playedDoes = true;
            markDoesVisible();

            const tl = gsap.timeline({
              onComplete: () => clearTargets(doesTargets),
            });

            if (stampEl) {
              stampEl.style.willChange = 'transform, opacity';
              tl.to(stampEl, {
                opacity: 1,
                scale: 0.96,
                rotation: 0,
                duration: 0.15,
                ease: 'power3.in',
              }, 0.02)
                .to(stampEl, {
                  scale: 1,
                  duration: 0.12,
                  ease: 'back.out(2)',
                }, 0.17);
            }

            if (stickyEl) {
              stickyEl.style.willChange = 'transform, opacity';
              tl.to(stickyEl, {
                opacity: 1,
                scale: 0.985,
                y: 0,
                rotation: 0,
                duration: 0.18,
                ease: 'power3.out',
              }, 0.12)
                .to(stickyEl, {
                  scale: 1,
                  duration: 0.12,
                  ease: 'power2.out',
                }, 0.30);
            }

            cards.forEach((card, idx) => {
              const t = 0.04 + idx * 0.12;
              const tape = card.querySelector('.about__card-tape');
              card.style.willChange = 'transform, opacity';

              tl.to(card, {
                opacity: 1,
                scale: 0.985,
                y: 1,
                rotation: 0,
                duration: 0.17,
                ease: 'power3.in',
              }, t)
                .to(card, {
                  scale: 1,
                  y: 0,
                  duration: 0.14,
                  ease: 'back.out(1.8)',
                }, t + 0.17);

              if (tape) {
                tape.style.willChange = 'transform, opacity';
                tl.to(tape, {
                  opacity: 1,
                  scaleX: 1.03,
                  scaleY: 0.96,
                  y: 0,
                  duration: 0.14,
                  ease: 'power3.out',
                }, t + 0.15)
                  .to(tape, {
                    scaleX: 1,
                    scaleY: 1,
                    duration: 0.08,
                    ease: 'power2.out',
                  }, t + 0.29);
              }
            });

            timelines.push(tl);
          };

          if (doesRect.top < vh * 0.90 && doesRect.bottom > 0) {
            playDoes();
          } else if (typeof ScrollTrigger?.create === 'function') {
            triggers.push(
              ScrollTrigger.create({
                trigger: doesSection,
                start: 'top 86%',
                once: true,
                onEnter: playDoes,
                onEnterBack: () => {
                  playedDoes = true;
                  markDoesVisible();
                  clearTargets(doesTargets);
                },
              })
            );
          } else {
            playDoes();
          }
        }
      }
    };

    if (calmMotion()) {
      clearAllProps();
    } else {
      afterIntro(() => {
        introArmed = true;
        setupMotion();
      });
    }

    onMotionPreferenceChange((isReduced) => {
      if (isReduced) {
        killMotion();
        clearAllProps();
      } else if (introArmed || !document.documentElement.classList.contains('is-intro')) {
        setupMotion();
      }
    });

    if (!accordions.length) return;

    let refreshTimer = 0;
    const syncTriggers = () => {
      try { refresh(); } catch {}
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        try { refresh(); } catch {}
      }, 450);
    };

    // Subtle tactile settle + checklist reveal when a card opens
    const wasOpen = new WeakMap();
    accordions.forEach((details) => {
      wasOpen.set(details, details.open);
      details.addEventListener('toggle', () => {
        syncTriggers();
        const prev = Boolean(wasOpen.get(details));
        wasOpen.set(details, details.open);
        if (!details.open || prev || reducedMotion()) return;

        try {
          gsap.killTweensOf(details);
          details.style.willChange = 'transform';
          const tl = gsap.timeline({
            onComplete: () => {
              try { gsap.set(details, { clearProps: 'transform,willChange,transformOrigin' }); } catch {}
            },
          });
          tl.set(details, { transformOrigin: '50% 50%' })
            .to(details, { rotation: -1.1, scaleX: 1.008, scaleY: 0.992, duration: 0.08, ease: 'power2.out' })
            .to(details, { rotation: 0.8, scaleX: 0.995, scaleY: 1.005, duration: 0.09, ease: 'power2.inOut' })
            .to(details, { rotation: 0, scaleX: 1, scaleY: 1, duration: 0.09, ease: 'power2.out' });

          const points = details.querySelectorAll('.about__card-checklist li');
          if (points.length) {
            gsap.fromTo(
              points,
              { opacity: 0, x: -6 },
              { opacity: 1, x: 0, stagger: 0.03, duration: 0.2, delay: 0.04, ease: 'power2.out', clearProps: 'transform,opacity' }
            );
          }
        } catch {}
      });
    });

    const supportsInterpolate =
      typeof CSS !== 'undefined' &&
      typeof CSS.supports === 'function' &&
      CSS.supports('interpolate-size', 'allow-keywords');

    if (supportsInterpolate) return;

    const closeItem = (details) => {
      const panel = details.querySelector('.about__card-panel');
      if (!details.open) return;
      if (!panel || reducedMotion()) {
        details.open = false;
        return;
      }
      gsap.killTweensOf(panel);
      details.classList.add('is-animating');
      const h = panel.offsetHeight;
      gsap.fromTo(
        panel,
        { height: h, opacity: 1 },
        {
          height: 0,
          opacity: 0,
          paddingTop: 0,
          paddingBottom: 0,
          duration: 0.32,
          ease: 'power3.out',
          onComplete: () => {
            details.open = false;
            details.classList.remove('is-animating');
            gsap.set(panel, { clearProps: 'height,opacity,paddingTop,paddingBottom' });
            syncTriggers();
          },
        }
      );
    };

    const openItem = (details) => {
      const panel = details.querySelector('.about__card-panel');
      accordions.forEach((other) => {
        if (other !== details && other.open) closeItem(other);
      });
      if (!panel || reducedMotion()) {
        details.open = true;
        return;
      }
      gsap.killTweensOf(panel);
      details.open = true;
      details.classList.add('is-animating');
      const targetHeight = panel.offsetHeight;
      gsap.fromTo(
        panel,
        { height: 0, opacity: 0, paddingTop: 0, paddingBottom: 0 },
        {
          height: targetHeight,
          opacity: 1,
          clearProps: 'paddingTop,paddingBottom',
          duration: 0.36,
          ease: 'power3.out',
          onComplete: () => {
            details.classList.remove('is-animating');
            gsap.set(panel, { clearProps: 'height,opacity,paddingTop,paddingBottom' });
            syncTriggers();
          },
        }
      );
    };

    accordions.forEach((details) => {
      const summary = details.querySelector('summary');
      if (!summary) return;
      summary.addEventListener('click', (event) => {
        if (reducedMotion()) return;
        event.preventDefault();
        if (details.open) closeItem(details);
        else openItem(details);
      });
    });
  } catch {
    // Graceful no-op; native <details> keeps working without JS.
  }
}
