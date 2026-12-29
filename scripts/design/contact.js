/*
 * contact.js: design-layer motion for Proof (Recognition / Training), Contact (the lanyard desk, owner round 3)
 * and Dialogs (Sticker redesign v7).
 * - Trigger-origin WAAPI dialog transitions (viewer, video, message)
 * - Lightbox slide directional nudge
 * - Message form inline validation & submit button text
 * - Magnetic hover on [data-magnetic] controls (fine pointers only, non-reduced motion)
 * - Contact desk motion moments (all respect prefers-reduced-motion):
 *     1. Floating ID card on a lanyard: damped spring on transform only, draggable/swingable, one swing on entry
 *     2. Visits / likes label-tape numbers count up once on entry
 *     3. Paper admission ticket: the stub tears along its perforation on copy and comes back
 *     4. Kraft envelope flap open & letter slide up (hover/focus + brief arrival peek)
 *     5. Channel postcards (real logos as postage stamps) slap in + cancellation marks thump down
 *     (1, 4 and 5 play together as one arrival moment)
 * - One-shot sticker slap-in fallback for [data-stk-slap] when stickers.js is absent
 * Called once from scripts/design/index.js after core modules are up. Must never throw.
 */
import { gsap, ScrollTrigger, reducedMotion, calmMotion, onMotionPreferenceChange } from '../core/motion.js';
import { whenIntroDone } from '../core/intro.js';
import { setViewerTransition } from '../core/viewer.js';
import { setVideoTransition } from '../core/video.js';

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
const activeDialogAnims = new WeakMap();
let activeImageAnim = null;
let wired = false;

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const fineHover = () => {
  try { return matchMedia('(hover: hover) and (pointer: fine)').matches; } catch { return false; }
};

function cancelAnim(el) {
  const prev = activeDialogAnims.get(el);
  if (prev) {
    try { prev.cancel(); } catch {}
    activeDialogAnims.delete(el);
  }
}

function originFromTrigger(dialog, fromEl) {
  if (!fromEl || typeof fromEl.getBoundingClientRect !== 'function') {
    return { origin: '50% 50%', dx: 0, dy: 8 };
  }
  const dr = dialog.getBoundingClientRect();
  const fr = fromEl.getBoundingClientRect();
  if (!dr.width || !dr.height || (!fr.width && !fr.height)) {
    return { origin: '50% 50%', dx: 0, dy: 8 };
  }
  const fx = fr.left + fr.width / 2;
  const fy = fr.top + fr.height / 2;
  const dcx = dr.left + dr.width / 2;
  const dcy = dr.top + dr.height / 2;
  const ox = clamp(((fx - dr.left) / dr.width) * 100, 15, 85);
  const oy = clamp(((fy - dr.top) / dr.height) * 100, 15, 85);
  return {
    origin: `${ox.toFixed(1)}% ${oy.toFixed(1)}%`,
    dx: Math.round(clamp((fx - dcx) * 0.08, -28, 28)),
    dy: Math.round(clamp((fy - dcy) * 0.08, -28, 28)),
  };
}

/**
 * Fast (<250ms) scale+fade dialog transition anchored toward the triggering control.
 * Awaited on close by viewer.js and video.js via closeWithHook().
 */
async function animateDialog(dialog, fromEl, phase) {
  if (!dialog) return;
  cancelAnim(dialog);
  if (reducedMotion() || typeof dialog.animate !== 'function') {
    dialog.style.transformOrigin = '';
    return;
  }

  const { origin, dx, dy } = originFromTrigger(dialog, fromEl);
  dialog.style.transformOrigin = origin;

  if (phase === 'open') {
    const anim = dialog.animate(
      [
        { opacity: 0, transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.95)` },
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
      ],
      { duration: 210, easing: EASE_OUT },
    );
    activeDialogAnims.set(dialog, anim);
    anim.finished.catch(() => {}).finally(() => {
      if (activeDialogAnims.get(dialog) === anim) activeDialogAnims.delete(dialog);
    });
    return;
  }

  if (phase === 'close') {
    const anim = dialog.animate(
      [
        { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
        { opacity: 0, transform: `translate3d(${Math.round(dx * 0.6)}px, ${Math.round(dy * 0.6)}px, 0) scale(0.96)` },
      ],
      { duration: 150, easing: EASE_OUT, fill: 'forwards' },
    );
    activeDialogAnims.set(dialog, anim);
    dialog.addEventListener('close', () => {
      try { anim.cancel(); } catch {}
      if (activeDialogAnims.get(dialog) === anim) activeDialogAnims.delete(dialog);
    }, { once: true });
    try { await anim.finished; } catch {}
  }
}

function inlineErrorMessage(field) {
  const v = field.validity;
  if (!v) return field.validationMessage || '';
  if (field.name === 'name' && v.valueMissing) return 'Please enter your name.';
  if (field.name === 'email') {
    if (v.valueMissing) return 'Please enter your email address.';
    if (v.typeMismatch) return 'Enter a valid email address.';
  }
  if (field.name === 'message' && v.valueMissing) return 'Please write a short message.';
  return field.validationMessage || 'Please check this field.';
}

/** Magnetic pointer pull on [data-magnetic] buttons (fine pointers, non-reduced motion only). */
function initMagnetic() {
  const seen = new Set();
  const targets = [...document.querySelectorAll('[data-magnetic]')].filter((el) => {
    if (seen.has(el)) return false;
    seen.add(el);
    return true;
  });
  if (!targets.length) return;

  const states = targets.map((el) => ({ el, x: 0, y: 0 }));

  const resetAll = () => {
    states.forEach((st) => {
      gsap.killTweensOf(st);
      st.x = 0;
      st.y = 0;
      st.el.style.removeProperty('--mag-x');
      st.el.style.removeProperty('--mag-y');
      st.el.style.willChange = 'auto';
    });
  };

  states.forEach((st) => {
    const { el } = st;
    const apply = () => {
      el.style.setProperty('--mag-x', `${st.x.toFixed(2)}px`);
      el.style.setProperty('--mag-y', `${st.y.toFixed(2)}px`);
    };

    const reset = () => {
      gsap.killTweensOf(st);
      if (reducedMotion()) {
        st.x = 0;
        st.y = 0;
        el.style.removeProperty('--mag-x');
        el.style.removeProperty('--mag-y');
        el.style.willChange = 'auto';
        return;
      }
      gsap.to(st, {
        x: 0,
        y: 0,
        duration: 0.45,
        ease: 'elastic.out(1, 0.5)',
        overwrite: 'auto',
        onUpdate: apply,
        onComplete: () => {
          el.style.removeProperty('--mag-x');
          el.style.removeProperty('--mag-y');
          el.style.willChange = 'auto';
        },
      });
    };

    el.addEventListener('pointermove', (e) => {
      if (calmMotion() || !fineHover()) return;   // no magnetic pull (owner round 5)
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((e.clientX - (rect.left + rect.width / 2)) / (rect.width / 2));
      const ny = ((e.clientY - (rect.top + rect.height / 2)) / (rect.height / 2));
      const tx = clamp(nx * 7, -7, 7);
      const ty = clamp(ny * 5, -5, 5);
      el.style.willChange = 'translate';
      gsap.to(st, {
        x: tx,
        y: ty,
        duration: 0.28,
        ease: 'power3.out',
        overwrite: 'auto',
        onUpdate: apply,
      });
    }, { passive: true });

    el.addEventListener('pointerleave', reset, { passive: true });
    el.addEventListener('pointercancel', reset, { passive: true });
    el.addEventListener('blur', reset, { passive: true });
  });

  onMotionPreferenceChange((reduced) => {
    if (reduced) resetAll();
  });
}

/**
 * Contact cutting-mat desk (owner rounds 3 and 4):
 * - The floating ID card on its lanyard: a damped spring on transform only. The strap swings about the nail, the card
 *   wobbles a little about its slot (driven by the strap's angular acceleration). Pointer drag swings it (mouse and pen
 *   in every direction; touch only sideways, so a vertical swipe still scrolls the page). The loop runs only while
 *   something moves and stops once it settles; the CSS idle sway runs only while the section is on screen.
 *   One swing on entry. Reduced motion: static, no drag.
 * - Stats count up once on entry (only when a number is there to count to).
 * - Tear-off email ticket: the stub tears off along its perforation, then comes back.
 * - One arrival moment for the whole mat: the card swings, the logo-stamp postcards slap in with cancellation-mark
 *   thumps, the kraft envelope flap peeks open once (on phones the postcards land when they reach the screen).
 */
function initContactDesk() {
  const section = document.querySelector('#contact');
  if (!section) return;

  const board = section.querySelector('[data-contact-desk]') || section;
  const envelope = section.querySelector('[data-envelope]');
  const stampSheet = section.querySelector('[data-stamp-sheet]');
  const stamps = stampSheet ? [...stampSheet.querySelectorAll('[data-stamp]')] : [];
  const cancels = stampSheet ? [...stampSheet.querySelectorAll('[data-stamp-cancel]')] : [];

  let stampsTimeline = null;
  let shakeTimeline = null;
  let peekTimer = 0;
  let deskTrigger = null;
  let stampTrigger = null;
  let deskPlayed = false;
  let stampsPlayed = false;
  let introReady = !document.documentElement.classList.contains('is-intro');
  let queuedDesk = false;
  let queuedStamps = false;

  const lanyard = initLanyard(section);
  const counters = initStatCounters(section);
  initTearTicket(section);

  /** Crisp rubber-stamp thump micro-shake on the stamp sheet only. */
  const deskShake = (intensity = 1) => {
    if (reducedMotion() || !stampSheet) return;
    if (shakeTimeline) { try { shakeTimeline.kill(); } catch {} }
    const dx = 3 * intensity;
    const dy = 2.6 * intensity;
    shakeTimeline = gsap.timeline({
      onComplete: () => {
        gsap.set(stampSheet, { clearProps: 'x,y,transform' });
        shakeTimeline = null;
      },
    });
    shakeTimeline
      .to(stampSheet, { x: -dx, y: dy, duration: 0.032, ease: 'power2.out' }, 0)
      .to(stampSheet, { x: dx * 0.78, y: -dy * 0.65, duration: 0.038, ease: 'sine.inOut' })
      .to(stampSheet, { x: -dx * 0.36, y: dy * 0.35, duration: 0.036, ease: 'sine.inOut' })
      .to(stampSheet, { x: 0, y: 0, duration: 0.04, ease: 'power2.out' });
  };

  const resetStamps = () => {
    if (stampsTimeline) { try { stampsTimeline.kill(); } catch {} stampsTimeline = null; }
    if (shakeTimeline) { try { shakeTimeline.kill(); } catch {} shakeTimeline = null; }
    if (stampSheet) gsap.set(stampSheet, { clearProps: 'x,y,transform' });
    [...stamps, ...cancels].forEach((el) => {
      gsap.killTweensOf(el);
      gsap.set(el, { clearProps: 'transform,opacity,scale,y,willChange' });
    });
  };

  // The whole desk now fits one screen, so its arrival is one moment: the card swings on its lanyard, the postcards
  // slap down with their cancellation marks thumping on, and the envelope flap peeks open once. Then calm.
  const playDeskMoment = () => {
    if (deskPlayed || reducedMotion()) return;
    if (!introReady) { queuedDesk = true; return; }
    deskPlayed = true;
    queuedDesk = false;

    // The card arrives with a swing on its lanyard
    lanyard?.kick(-50);

    // The postcards and their postmarks, when they are on screen too (on phones they land later, on their own)
    if (stampSheet && stampSheet.getBoundingClientRect().top < window.innerHeight * 0.92) playStampsMoment();

    // Brief envelope peek after the stamps land so visitors notice the flap and the rising letter
    if (envelope) {
      clearTimeout(peekTimer);
      peekTimer = setTimeout(() => {
        if (reducedMotion() || !envelope) return;
        envelope.classList.add('is-open');
        peekTimer = setTimeout(() => {
          if (!envelope.matches(':hover') && document.activeElement !== envelope) {
            envelope.classList.remove('is-open');
          }
        }, 620);
      }, 900);
    }
  };

  function playStampsMoment() {
    if (stampsPlayed || reducedMotion() || !stamps.length) return;
    if (!introReady) { queuedStamps = true; return; }
    stampsPlayed = true;
    queuedStamps = false;

    stampsTimeline = gsap.timeline({
      onComplete: () => {
        [...stamps, ...cancels].forEach((el) => gsap.set(el, { clearProps: 'transform,scale,y,opacity,willChange' }));
        stampsTimeline = null;
      },
    });
    // 1. The postcards slap onto the mat (a beat after the card starts to swing)
    stampsTimeline.fromTo(
      stamps,
      { opacity: 0, scale: 1.14, y: -10 },
      { opacity: 1, scale: 1, y: 0, duration: 0.42, stagger: 0.08, ease: 'back.out(1.55)' },
      0.12,
    );
    // 2. Cancellation marks thump down onto the stamps one by one with a tiny sheet shake
    cancels.forEach((cancelEl, idx) => {
      const startAt = 0.46 + idx * 0.12;
      stampsTimeline.fromTo(
        cancelEl,
        { opacity: 0, scale: 2.2, y: -6 },
        { opacity: 1, scale: 0.94, y: 0, duration: 0.15, ease: 'power4.in', onComplete: () => deskShake(idx === 0 ? 1 : 0.72) },
        startAt,
      );
      stampsTimeline.to(cancelEl, { scale: 1, duration: 0.12, ease: 'back.out(2.2)' }, startAt + 0.15);
    });
  }

  const armTriggers = () => {
    try { deskTrigger?.kill(); } catch {}
    try { stampTrigger?.kill(); } catch {}
    deskTrigger = null;
    stampTrigger = null;

    if (calmMotion()) {                 // owner round 5: no arrival moment, everything is simply there
      clearTimeout(peekTimer);
      envelope?.classList.remove('is-open');
      resetStamps();
      return;
    }
    if (stampSheet && !stampsPlayed) {
      gsap.set(stamps, { opacity: 0, scale: 1.14, y: -10 });
      gsap.set(cancels, { opacity: 0, scale: 2.2, y: -6 });
    }
    if (!deskPlayed) {
      deskTrigger = ScrollTrigger.create({
        trigger: board,
        start: 'top 75%',
        once: true,
        onEnter: playDeskMoment,
        onEnterBack: playDeskMoment,
      });
    }
    // On phones the postcards sit well below the card: let them land when they themselves come into view
    if (stampSheet && !stampsPlayed) {
      stampTrigger = ScrollTrigger.create({
        trigger: stampSheet,
        start: 'top 70%',
        once: true,
        onEnter: playStampsMoment,
        onEnterBack: playStampsMoment,
      });
    }
  };

  const releaseIntro = () => {
    if (introReady) return;
    introReady = true;
    counters?.release();
    if (queuedDesk) playDeskMoment();
    if (queuedStamps) playStampsMoment();
  };

  if (!introReady) {
    try { whenIntroDone().then(releaseIntro); } catch {}
    document.addEventListener('intro:done', releaseIntro, { once: true });
    setTimeout(releaseIntro, 3600);
  } else {
    counters?.release();
  }

  armTriggers();

  onMotionPreferenceChange((reduced) => {
    if (reduced) {
      clearTimeout(peekTimer);
      envelope?.classList.remove('is-open');
      try { deskTrigger?.kill(); } catch {}
      try { stampTrigger?.kill(); } catch {}
      resetStamps();
    } else {
      armTriggers();
    }
  });
}

/**
 * Lanyard spring. State in degrees: theta (strap about the nail; positive = clockwise, the card swings left) and
 * psi (card about its slot, relative to the strap). Semi-implicit Euler with a clamped step. Writes two transforms
 * per frame and nothing else; the only layout read is the nail position at pointerdown.
 */
function initLanyard(section) {
  const root = section.querySelector('[data-lanyard]');
  const swing = root?.querySelector('[data-lanyard-swing]');
  const card = root?.querySelector('[data-lanyard-card]');
  const nail = root?.querySelector('[data-lanyard-pivot], .lanyard__nail');
  if (!root || !swing || !card) return null;

  // Dynamic cloth paths inside the single unbroken SVG strap so flexing never splits or lifts the top arch off the mat
  const frontClipPath = root.querySelector('[data-lace-front]');
  const underClipPath = root.querySelector('[data-lace-under]');
  const textGuidePath = root.querySelector('[data-lace-text]');
  const sheenPath = root.querySelector('[data-lace-sheen]');
  const rivetOuter = root.querySelector('[data-lace-rivet-shadow]');
  const rivetBody = root.querySelector('[data-lace-rivet]');
  const rivetSpec = root.querySelector('[data-lace-rivet-spec]');

  const K = 30;          // strap stiffness (1/s^2): about a 1.15 s swing
  const C = 3.4;         // strap damping (1/s): settles in under two seconds
  const K2 = 150;        // card wobble stiffness
  const C2 = 10;         // card wobble damping
  const COUPLE = 0.28;   // how much the strap's angular acceleration kicks the card
  const MAX = 26;        // largest swing, deg
  const VMAX = 380;      // fastest release, deg/s

  let theta = 0;
  let omega = 0;
  let psi = 0;
  let psiV = 0;
  let raf = 0;
  let last = 0;
  let drag = null;       // { id, px, py, start, theta0, samples: [{t, a}] }
  let inView = false;
  let lastNudge = 0;
  let lastClothDeg = 0;

  const RAD = 180 / Math.PI;
  const DEG = Math.PI / 180;

  const updateCloth = (deg) => {
    if (!frontClipPath) return;
    const qDeg = Math.abs(deg) < 0.05 ? 0 : Math.round(deg * 6) / 6;
    if (qDeg === lastClothDeg) return;
    lastClothDeg = qDeg;
    const r = qDeg * DEG;
    const c = Math.cos(r);
    const s = Math.sin(r);
    // Pivot on the mat's top edge is (104, 46); rest D-ring centre is (120, 198) -> offset (16, 152)
    const bx = 104 + 16 * c - 152 * s;
    const by = 46 + 16 * s + 152 * c;
    const hw = 22;
    const lx = (bx - hw * c).toFixed(2);
    const ly = (by - hw * s).toFixed(2);
    const rx = (bx + hw * c).toFixed(2);
    const ry = (by + hw * s).toFixed(2);
    // Mid-control shift (halfway flex so top arch stays planted over y=46 while lower cloth curves naturally)
    const mx = (-58 * s).toFixed(2);
    const my = (58 * (c - 1)).toFixed(2);
    const rcx = (138 + Number(mx) * 0.72).toFixed(2);
    const rcy = (132 + Number(my) * 0.72).toFixed(2);
    const lcx = (96 + Number(mx) * 0.72).toFixed(2);
    const lcy = (134 + Number(my) * 0.72).toFixed(2);

    frontClipPath.setAttribute(
      'd',
      `M66 11 C88 6, 108 18, 118 40 C128 64, ${rcx} ${rcy}, ${rx} ${ry} L${lx} ${ly} C${lcx} ${lcy}, 91 74, 88 46 C86 27, 78 14, 66 11 Z`,
    );
    if (underClipPath) {
      const ulx = (bx - 18 * c).toFixed(2);
      const uly = (by - 18 * s - 8).toFixed(2);
      const urx = (bx + 14 * c).toFixed(2);
      const ury = (by + 14 * s - 8).toFixed(2);
      const ucx = (78 + Number(mx) * 0.65).toFixed(2);
      underClipPath.setAttribute(
        'd',
        `M73 34 C68 58, ${ucx} 122, ${ulx} ${uly} L${urx} ${ury} C${rcx} 120, 102 58, 90 26 Z`,
      );
    }
    if (textGuidePath) {
      const tx = (104 + 16 * c - 124 * s).toFixed(2);
      const ty = (46 + 16 * s + 124 * c).toFixed(2);
      const tcx = (118 + Number(mx) * 0.52).toFixed(2);
      textGuidePath.setAttribute('d', `M98 25 C113 62, ${tcx} 112, ${tx} ${ty}`);
    }
    if (sheenPath) {
      const sx = (104 + 16 * c - 148 * s).toFixed(2);
      const sy = (46 + 16 * s + 148 * c).toFixed(2);
      const scx = (118 + Number(mx) * 0.68).toFixed(2);
      sheenPath.setAttribute('d', `M94 20 C112 54, ${scx} 118, ${sx} ${sy}`);
    }
    // Rivet sits at rest (120, 178) -> offset (16, 132) from (104, 46)
    const rvx = (104 + 16 * c - 132 * s).toFixed(2);
    const rvy = (46 + 16 * s + 132 * c).toFixed(2);
    if (rivetOuter) { rivetOuter.setAttribute('cx', rvx); rivetOuter.setAttribute('cy', (Number(rvy) + 0.6).toFixed(2)); }
    if (rivetBody) { rivetBody.setAttribute('cx', rvx); rivetBody.setAttribute('cy', rvy); }
    if (rivetSpec) { rivetSpec.setAttribute('cx', (Number(rvx) - 1.3).toFixed(2)); rivetSpec.setAttribute('cy', (Number(rvy) - 1.3).toFixed(2)); }
  };

  const apply = () => {
    const moving = Boolean(theta || omega);
    swing.style.transform = moving ? `rotate(${theta.toFixed(3)}deg)` : '';
    card.style.transform = psi || psiV ? `rotate(${psi.toFixed(3)}deg)` : '';
    updateCloth(moving ? theta : 0);
  };

  const stop = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };

  const rest = () => {
    stop();
    theta = 0; omega = 0; psi = 0; psiV = 0;
    apply();
  };

  const frame = (now) => {
    raf = 0;
    const dt = Math.min(0.034, Math.max(0.001, (now - last) / 1000 || 0.016));
    last = now;
    let alpha;
    if (drag) {
      // the pointer owns theta; estimate its angular velocity from the last ~60 ms of samples
      const s = drag.samples;
      const a = s[s.length - 1];
      const b = s.find((p) => a.t - p.t <= 60) || s[0];
      const target = clamp(drag.theta0 + (a.a - drag.start), -MAX, MAX);
      const stale = performance.now() - a.t > 80;
      const wNew = !stale && a.t > b.t ? clamp(((a.a - b.a) / (a.t - b.t)) * 1000, -VMAX, VMAX) : 0;
      alpha = clamp((wNew - omega) / dt, -6000, 6000);
      omega = wNew;
      theta += (target - theta) * Math.min(1, dt * 28);
    } else {
      alpha = -K * theta - C * omega;
      omega += alpha * dt;
      theta += omega * dt;
      if (Math.abs(theta) > MAX) { theta = Math.sign(theta) * MAX; omega *= -0.3; }
    }
    const beta = -K2 * psi - C2 * psiV - COUPLE * alpha;
    psiV += beta * dt;
    psi = clamp(psi + psiV * dt, -14, 14);
    apply();

    const settled = !drag
      && Math.abs(theta) < 0.04 && Math.abs(omega) < 0.08
      && Math.abs(psi) < 0.04 && Math.abs(psiV) < 0.08;
    if (settled) { rest(); return; }
    raf = requestAnimationFrame(frame);
  };

  const run = () => {
    if (raf || reducedMotion()) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };

  /** Push the strap: angular velocity in deg/s (negative swings the card to the right). */
  const kick = (w = -50) => {
    if (reducedMotion()) return;
    omega = clamp(omega + w, -VMAX, VMAX);
    run();
  };

  // ---- pointer drag ----
  const angleAt = (x, y) => -Math.atan2(x - drag.px, y - drag.py) * RAD;

  const onDown = (e) => {
    if (reducedMotion() || drag) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const r = (nail || root).getBoundingClientRect();
    const px = r.left + r.width / 2;
    const py = nail ? r.top + r.height / 2 : r.top;
    drag = { id: e.pointerId, px, py, start: 0, theta0: theta, samples: [] };
    drag.start = angleAt(e.clientX, e.clientY);
    drag.samples.push({ t: performance.now(), a: drag.start });
    try { card.setPointerCapture(e.pointerId); } catch {}
    root.classList.add('is-held');
    if (e.pointerType !== 'touch') {
      document.documentElement.classList.add('is-lanyard-dragging');
      e.preventDefault();
    }
    run();
  };

  const onMove = (e) => {
    if (!drag || e.pointerId !== drag.id) {
      // fine pointers brushing past the card nudge it a little
      if (!drag && e.pointerType === 'mouse' && fineHover() && !reducedMotion()) {
        const now = performance.now();
        if (now - lastNudge > 90 && Math.abs(omega) < 24) {
          lastNudge = now;
          kick(clamp(-(e.movementX || 0) * 1.8, -16, 16));
        }
      }
      return;
    }
    drag.samples.push({ t: performance.now(), a: angleAt(e.clientX, e.clientY) });
    if (drag.samples.length > 12) drag.samples.splice(0, drag.samples.length - 12);
    run();
  };

  const onUp = (e) => {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    try { card.releasePointerCapture(drag.id); } catch {}
    // released after holding still: no throw
    const s = drag.samples;
    if (!s.length || performance.now() - s[s.length - 1].t > 80) omega = 0;
    drag = null;
    root.classList.remove('is-held');
    document.documentElement.classList.remove('is-lanyard-dragging');
    run();
  };

  card.addEventListener('pointerdown', onDown);
  card.addEventListener('pointermove', onMove, { passive: true });
  card.addEventListener('pointerup', onUp);
  card.addEventListener('pointercancel', onUp);
  card.addEventListener('lostpointercapture', onUp);
  card.addEventListener('dragstart', (e) => e.preventDefault());

  // the idle sway only runs while the lanyard is on screen
  if (typeof IntersectionObserver === 'function') {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        inView = entry.isIntersecting;
        root.classList.toggle('is-inview', inView);
        if (!inView && !drag) rest();
      });
    }, { rootMargin: '40px 0px' });
    io.observe(root);
  }

  onMotionPreferenceChange((reduced) => {
    if (reduced) {
      onUp();
      rest();
    }
  });

  return { kick, rest };
}

/**
 * Count the visit and like totals up once when the stats strip scrolls in. The numbers come from stats.js
 * ([data-stats-*] text and data-count); if they have not arrived yet, the count starts with the first value.
 * If stats.js writes a new value mid-count, its value wins.
 */
function initStatCounters(section) {
  const group = section.querySelector('.contact__stats');
  const nums = group ? [...group.querySelectorAll('[data-stats-visits], [data-stats-likes]')] : [];
  if (!group || !nums.length || typeof IntersectionObserver !== 'function') return null;

  const fmt = (n) => new Intl.NumberFormat('en-US').format(Math.max(0, n || 0));
  const done = new WeakSet();
  let seen = false;
  let released = false;

  const count = (el) => {
    if (done.has(el) || calmMotion()) return;   // no count-up (owner round 5)
    const target = parseInt(el.getAttribute('data-count') || '', 10);
    if (!Number.isFinite(target) || target <= 0) return;
    done.add(el);
    // hold the final width while the digits run, so nothing beside the number shifts
    el.textContent = fmt(target);
    el.style.minWidth = `${el.offsetWidth}px`;
    const dur = Math.min(1300, 650 + Math.log10(target + 1) * 160);
    const t0 = performance.now();
    let shown = fmt(0);
    el.textContent = shown;
    const step = (now) => {
      if (!el.isConnected) return;
      if (el.textContent !== shown || reducedMotion()) {
        // stats.js wrote a fresher value (or motion got switched off): leave the real number
        if (el.textContent === shown) el.textContent = fmt(parseInt(el.getAttribute('data-count') || '0', 10));
        el.style.minWidth = '';
        return;
      }
      const p = Math.min(1, (now - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      const goal = parseInt(el.getAttribute('data-count') || '0', 10) || target;
      shown = p >= 1 ? fmt(goal) : fmt(Math.round(goal * eased));
      el.textContent = shown;
      if (p < 1) requestAnimationFrame(step);
      else el.style.minWidth = '';
    };
    requestAnimationFrame(step);
  };

  const tryAll = () => {
    if (!seen || !released) return;
    nums.forEach(count);
  };

  const io = new IntersectionObserver((entries) => {
    if (!entries.some((en) => en.isIntersecting)) return;
    seen = true;
    io.disconnect();
    tryAll();
  }, { threshold: 0.6 });
  io.observe(group);

  // a value that arrives after the strip came into view still gets its count
  document.addEventListener('stats:update', (e) => {
    const src = e.detail?.source;
    if (src === 'optimistic' || src === 'rollback') {
      // a like: never count that number from zero, just keep the real value
      nums.forEach((el) => { if (el.hasAttribute(`data-stats-${e.detail?.metric}`)) done.add(el); });
      return;
    }
    if (seen && released) requestAnimationFrame(tryAll);
  });

  return { release: () => { released = true; tryAll(); } };
}

/**
 * Admission ticket: the stub (transform-origin at the foot of the perforation, set in CSS) rips from the top of the
 * perforation, then drops away (transform/opacity WAAPI); a "Copied" ink stamp shows where it was, then the stub
 * slaps back on. The copy itself stays with page.js ([data-copy] + toast).
 * Reduced motion: no tear; the stub text reads "Copied" for a moment.
 */
function initTearTicket(section) {
  const ticket = section.querySelector('[data-tear-ticket]');
  const stub = ticket?.querySelector('[data-tear-stub]');
  const main = ticket?.querySelector('.ticket__main');
  const label = ticket?.querySelector('[data-copy-text]');
  if (!ticket || !stub) return;

  const idle = label ? label.textContent : '';
  let tearAnim = null;
  let backTimer = 0;
  let labelTimer = 0;

  const putBack = (animate = true) => {
    clearTimeout(backTimer);
    if (tearAnim) { try { tearAnim.cancel(); } catch {} tearAnim = null; }
    ticket.classList.remove('is-torn');
    stub.style.willChange = '';
    if (animate && !reducedMotion() && typeof stub.animate === 'function') {
      stub.animate(
        [
          { transform: 'translate(0, -10px) scale(1.06)', opacity: 0 },
          { transform: 'translate(0, 0) scale(1)', opacity: 1 },
        ],
        { duration: 320, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' },
      );
    }
  };

  const tear = () => {
    if (reducedMotion() || typeof stub.animate !== 'function') {
      if (label) {
        label.textContent = 'Copied';
        clearTimeout(labelTimer);
        labelTimer = setTimeout(() => { label.textContent = idle; }, 1600);
      }
      return;
    }
    clearTimeout(backTimer);
    if (!ticket.classList.contains('is-torn')) {
      if (tearAnim) { try { tearAnim.cancel(); } catch {} }
      stub.style.willChange = 'transform, opacity';
      ticket.classList.add('is-torn');
      tearAnim = stub.animate(
        [
          { transform: 'translate(0, 0) rotate(0deg)', opacity: 1, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
          { transform: 'translate(1px, 0) rotate(11deg)', opacity: 1, offset: 0.24, easing: 'cubic-bezier(0.5, 0, 0.9, 0.55)' },
          { transform: 'translate(28px, 128px) rotate(34deg)', opacity: 0 },
        ],
        { duration: 720, fill: 'forwards' },
      );
      if (main && typeof main.animate === 'function') {
        main.animate(
          [{ transform: 'translateX(0)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(0)' }],
          { duration: 260, easing: 'cubic-bezier(0.23, 1, 0.32, 1)' },
        );
      }
    }
    backTimer = setTimeout(() => putBack(true), 1700);
  };

  ticket.addEventListener('click', tear);
  document.addEventListener('copy:done', (e) => {
    if (e.detail?.ok === false) putBack(false);
  });
  onMotionPreferenceChange((reduced) => { if (reduced) putBack(false); });
}

/**
 * Calm, one-shot slap-in entrance fallback for proof & contact stickers when stickers.js is absent.
 * Yields to shared stickers.js whenever it is active on the page.
 */
function initStickerSlaps() {
  if (
    reducedMotion() ||
    typeof IntersectionObserver !== 'function' ||
    document.documentElement.classList.contains('stk-live') ||
    document.querySelector('link[href*="stickers.css"]')
  ) {
    return;
  }
  const targets = [...document.querySelectorAll(
    '#recognition [data-stk-slap], #training [data-stk-slap], #contact [data-stk-slap]',
  )];
  if (!targets.length) return;

  const slap = (el, delay = 0) => {
    if (el.__stkSlap || el.classList.contains('is-slapped') || el.dataset.stkSlapped || reducedMotion()) return;
    el.dataset.stkSlapped = '1';
    el.classList.add('is-slapped');
    gsap.fromTo(
      el,
      { scale: 1.18, opacity: 0 },
      {
        scale: 1,
        opacity: 1,
        duration: 0.42,
        delay,
        ease: 'back.out(1.6)',
        clearProps: 'transform,opacity',
      },
    );
  };

  const io = new IntersectionObserver(
    (entries) => {
      let step = 0;
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        io.unobserve(el);
        slap(el, step * 0.055);
        step++;
      });
    },
    { threshold: 0.12, rootMargin: '0px 0px -32px 0px' },
  );

  targets.forEach((el) => {
    if (!el.dataset.stkSlapped) io.observe(el);
  });

  onMotionPreferenceChange((reduced) => {
    if (!reduced) return;
    io.disconnect();
    targets.forEach((el) => {
      gsap.killTweensOf(el);
      gsap.set(el, { clearProps: 'transform,opacity' });
    });
  });
}

export function init() {
  try {
    if (wired) return;
    wired = true;

    // Dialog open/close origin transitions (viewer, video, message)
    setViewerTransition((ctx) => animateDialog(ctx.dialog, ctx.from, ctx.phase));
    setVideoTransition((ctx) => animateDialog(ctx.dialog, ctx.from, ctx.phase));

    let lastMessageTrigger = null;
    document.addEventListener('click', (e) => {
      const trigger = e.target instanceof Element ? e.target.closest('[data-message-open]') : null;
      if (trigger) lastMessageTrigger = trigger;
    }, true);

    document.addEventListener('message:open', (e) => {
      const dlg = e.detail?.dialog;
      if (dlg) animateDialog(dlg, lastMessageTrigger, 'open');
    });

    // Subtle directional nudge on lightbox slide step
    document.addEventListener('viewer:change', (e) => {
      if (reducedMotion()) return;
      const dir = e.detail?.direction;
      if (dir !== 'next' && dir !== 'prev') return;
      const img = document.querySelector('[data-lightbox-image]');
      if (!img || typeof img.animate !== 'function') return;
      if (activeImageAnim) { try { activeImageAnim.cancel(); } catch {} }
      const shift = dir === 'next' ? 12 : -12;
      activeImageAnim = img.animate(
        [
          { opacity: 0.78, transform: `translate3d(${shift}px, 0, 0)` },
          { opacity: 1, transform: 'translate3d(0, 0, 0)' },
        ],
        { duration: 150, easing: EASE_OUT },
      );
      activeImageAnim.finished.catch(() => {}).finally(() => { activeImageAnim = null; });
    });

    // The copy action's own feedback (tear-off ticket, "Copied" label) lives in initTearTicket()

    // Message form inline validation & submit button text
    const form = document.querySelector('[data-message-form]');
    const submitLabel = document.querySelector('[data-submit-label]');
    const clearErrors = () => {
      if (!form) return;
      form.querySelectorAll('[data-field-error]').forEach((el) => { el.textContent = ''; });
    };
    const resetSubmitLabel = () => {
      if (submitLabel) submitLabel.textContent = 'Send';
    };

    if (form) {
      form.addEventListener('invalid', (e) => {
        const field = e.target;
        if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
        const errEl = form.querySelector(`[data-field-error="${field.name}"]`);
        if (errEl) errEl.textContent = inlineErrorMessage(field);
      }, true);

      form.addEventListener('input', (e) => {
        const field = e.target;
        if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement)) return;
        const errEl = form.querySelector(`[data-field-error="${field.name}"]`);
        if (errEl) errEl.textContent = '';
      });

      form.addEventListener('reset', clearErrors);
    }

    document.addEventListener('message:open', () => { clearErrors(); resetSubmitLabel(); });
    document.addEventListener('message:sending', () => { if (submitLabel) submitLabel.textContent = 'Sending…'; });
    document.addEventListener('message:sent', () => { clearErrors(); resetSubmitLabel(); });
    document.addEventListener('message:error', resetSubmitLabel);

    const envelope = document.querySelector('#contact [data-envelope]');
    if (envelope) {
      document.addEventListener('message:open', () => envelope.classList.add('is-open'));
      document.addEventListener('message:close', () => envelope.classList.remove('is-open'));
    }

    let deskStarted = false;
    const startDesk = () => {
      if (deskStarted) return;
      deskStarted = true;
      initMagnetic();
      initContactDesk();
      initStickerSlaps();
    };

    const contactSection = document.querySelector('#contact');
    if (!contactSection || typeof IntersectionObserver !== 'function' || location.hash === '#contact') {
      startDesk();
    } else {
      const io = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return;
          io.disconnect();
          startDesk();
        },
        { rootMargin: '420px 0px', threshold: 0 },
      );
      io.observe(contactSection);
      document.addEventListener('nav:change', (e) => {
        if (e.detail?.id === 'contact') { io.disconnect(); startDesk(); }
      });
      document.addEventListener('click', (e) => {
        const a = e.target instanceof Element ? e.target.closest('a[href*="#contact"]') : null;
        if (a) { io.disconnect(); startDesk(); }
      }, true);
    }
  } catch {}
}
