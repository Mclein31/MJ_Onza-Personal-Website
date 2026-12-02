/*
 * plane.js: "Back to top" folds into a paper plane, flies the page home and lands on the hero's paper-plane sticker.
 *
 *   1. fold      (380 ms) the footer sticker [data-top-fly] creases into a dart: its clip-path folds the rectangle to
 *                a plane silhouette while it turns to the take-off heading.
 *   2. take-off  (760 ms) a paper plane (the same die-cut SVG as the hero sticker) takes over from the dart and climbs
 *                on a curve to the upper part of the screen; the page starts scrolling home under it.
 *   3. cruise    while the page scrolls it bobs in place (one small looping wobble).
 *   4. landing   (1050 ms) once the page is home it swoops down onto the hero sticker [data-hero-plane], wherever the
 *                visitor left it, turning and shrinking to its exact tilt and size; the sticker takes over with a
 *                small touch-down squash.
 *
 * One fixed flyer moved by transform + opacity only (compositor); the clip-path fold runs on one small button for
 * 380 ms. Never throws: any failure cleans up and simply shows everything again. Reduced motion never gets here
 * (footer.js lets the plain jump happen).
 */

const SRC = '/assets/stickers/deco/paper-plane.svg';
const NOSE = -42;               // the drawing's nose heading in degrees (0 = right, negative = up)
const FOLD_MS = 380;
const TAKEOFF_MS = 760;
const LAND_MS = 1050;

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const deg = (v) => {
  const m = /(-?[\d.]+)deg/.exec(String(v || ''));
  return m ? parseFloat(m[1]) : 0;
};
const angleOf = (dx, dy) => (Math.atan2(dy, dx) * 180) / Math.PI;
const lerpAngle = (a, b, t) => {
  let d = ((b - a + 540) % 360) - 180;
  return a + d * t;
};

/* cubic Bezier point and tangent */
function bez(p0, p1, p2, p3, t) {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
    dx: 3 * u * u * (p1.x - p0.x) + 6 * u * t * (p2.x - p1.x) + 3 * t * t * (p3.x - p2.x),
    dy: 3 * u * u * (p1.y - p0.y) + 6 * u * t * (p2.y - p1.y) + 3 * t * t * (p3.y - p2.y),
  };
}

/* keyframes along a curve: the plane faces where it is going; `settle` blends the last stretch into a final pose */
function pathFrames(pts, box, { s0, s1, endRot = null, settleFrom = 1, startRot = null, n = 18 }) {
  const frames = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = bez(...pts, t);
    let rot = angleOf(p.dx, p.dy) - NOSE;
    if (startRot !== null && t < 0.2) rot = lerpAngle(startRot, rot, t / 0.2);
    if (endRot !== null && t > settleFrom) rot = lerpAngle(rot, endRot, (t - settleFrom) / (1 - settleFrom));
    if (endRot !== null && i === n) rot = endRot;
    const s = s0 + (s1 - s0) * t;
    frames.push({ transform: `translate(${(p.x - box / 2).toFixed(1)}px, ${(p.y - box / 2).toFixed(1)}px) rotate(${rot.toFixed(2)}deg) scale(${s.toFixed(4)})` });
  }
  return frames;
}

function waitForHome(maxMs = 3200) {
  return new Promise((resolve) => {
    const t0 = performance.now();
    let lastY = scrollY, still = 0, lastT = t0;
    const step = (now) => {
      const y = scrollY;
      if (y === lastY) still += now - lastT; else still = 0;
      lastY = y; lastT = now;
      if (y <= 1 || still > 220 || now - t0 > maxMs) return resolve();
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

/**
 * Fold `btn` into a plane, call `scrollHome()` once it has taken off, land on [data-hero-plane].
 * Resolves when the plane has landed (or after a failure has been cleaned up).
 */
export async function foldAndFly(btn, { scrollHome } = {}) {
  const home = document.querySelector('[data-hero-plane]');
  const homeIn = home?.querySelector('.hs__in') || null;
  const homeImg = home?.querySelector('img') || null;
  let flyer = null;
  let fold = null;
  let scrolled = false;
  const goHome = () => { if (!scrolled) { scrolled = true; try { scrollHome?.(); } catch {} } };
  const cleanup = () => {
    try { flyer?.remove(); } catch {}
    home?.classList.remove('is-away');
    try { fold?.cancel(); } catch {}
    btn.style.removeProperty('visibility');
  };

  try {
    const vw = innerWidth, vh = innerHeight;
    const r = btn.getBoundingClientRect();
    const c0 = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    const size = homeImg?.offsetWidth || 72;          // the sticker's layout size (no transforms)
    const box = Math.max(size, 76);                     // the flyer is drawn at least this big, then scaled down: crisp
    const cruise = clamp(Math.min(vw, vh) * 0.17, 64, 112) / box;

    // 1. the fold: rectangle -> dart (7 points each, so the shape interpolates), turning toward the take-off heading
    fold = btn.animate([
      { clipPath: 'polygon(0% 0%, 50% 0%, 100% 0%, 100% 100%, 50% 100%, 0% 100%, 0% 50%)', transform: 'none' },
      { offset: 0.45, clipPath: 'polygon(0% 0%, 52% 12%, 100% 32%, 100% 68%, 52% 88%, 0% 100%, 16% 50%)', transform: 'scale(.94, .96) rotate(-8deg)' },
      { clipPath: 'polygon(0% 8%, 56% 31%, 100% 50%, 100% 50%, 56% 69%, 0% 92%, 26% 50%)', transform: 'scale(.7, .86) rotate(-22deg)' },
    ], { duration: FOLD_MS, easing: 'cubic-bezier(.5, 0, .3, 1)', fill: 'forwards' });

    flyer = document.createElement('div');
    flyer.className = 'plane-flyer';
    flyer.setAttribute('aria-hidden', 'true');
    flyer.style.width = flyer.style.height = `${box}px`;
    const img = new Image(box, box);
    img.src = SRC;
    img.alt = '';
    img.decoding = 'async';
    flyer.append(img);
    const k0 = clamp((r.width * 0.7) / (box * 0.8), 0.45, 1.6);
    const rot0 = -22 - NOSE;
    flyer.style.transform = `translate(${c0.x - box / 2}px, ${c0.y - box / 2}px) rotate(${rot0}deg) scale(${k0})`;
    flyer.style.opacity = '0';
    document.body.append(flyer);
    home?.classList.add('is-away');                      // the hero sticker is the plane now: hidden until it lands
    try { await img.decode(); } catch {}
    await fold.finished.catch(() => {});

    // hand-off: the dart becomes the plane
    flyer.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110, fill: 'forwards' });
    btn.style.visibility = 'hidden';

    // 2. take-off: climb on a curve to the cruise spot (upper part of the screen)
    const cruiseAt = { x: vw * 0.58, y: Math.max(vh * 0.3, 110) };
    // control points stay on screen (the button can sit at either edge), so the climb never leaves the viewport
    const inX = (x) => clamp(x, box * 0.7, vw - box * 0.7);
    const inY = (y) => clamp(y, box * 0.7, vh - box * 0.7);
    const climb = [
      c0,
      { x: inX(c0.x + vw * 0.22), y: inY(c0.y - vh * 0.04) },
      { x: inX(cruiseAt.x + vw * 0.2), y: inY(cruiseAt.y + vh * 0.2) },
      cruiseAt,
    ];
    const takeoff = flyer.animate(pathFrames(climb, box, { s0: k0, s1: cruise, startRot: rot0 }), { duration: TAKEOFF_MS, easing: 'cubic-bezier(.4, 0, .3, 1)', fill: 'forwards' });
    setTimeout(goHome, 220);

    // 3. cruise: a small looping wobble on the plane itself while the page travels home
    const bob = img.animate([
      { translate: '0 0', rotate: '0deg' },
      { translate: '0 -7px', rotate: '-5deg' },
    ], { duration: 560, direction: 'alternate', iterations: Infinity, easing: 'ease-in-out' });

    await takeoff.finished.catch(() => {});
    goHome();
    await waitForHome();
    await new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));   // let the hero settle

    // 4. landing on the hero sticker (wherever it is now); no sticker on screen -> fly off the top
    const now = getComputedStyle(img);
    const from = { translate: now.translate, rotate: now.rotate };
    bob.cancel();
    img.animate([from, { translate: '0 0', rotate: '0deg' }], { duration: 420, easing: 'ease-out', fill: 'forwards' });

    const hr = homeImg?.getBoundingClientRect();
    const onScreen = hr && hr.width > 0 && hr.bottom > 0 && hr.top < vh;
    const top = bez(...climb, 1);
    const fromRot = angleOf(top.dx, top.dy) - NOSE;     // how it faces at the end of the climb
    let land;
    if (onScreen) {
      const t = { x: hr.left + hr.width / 2, y: hr.top + hr.height / 2 };
      const endRot = deg(getComputedStyle(home).rotate) + deg(getComputedStyle(homeIn).rotate);
      // swoop: out wide past the target, then glide back in to it from the side it faces away from
      land = flyer.animate(pathFrames([
        cruiseAt,
        { x: cruiseAt.x - vw * 0.34, y: cruiseAt.y + vh * 0.06 },
        { x: t.x - Math.max(140, vw * 0.22), y: t.y + vh * 0.1 },
        t,
      ], box, { s0: cruise, s1: size / box, endRot, settleFrom: 0.72, startRot: fromRot, n: 24 }), { duration: LAND_MS, easing: 'cubic-bezier(.35, 0, .2, 1)', fill: 'forwards' });
    } else {
      land = flyer.animate(pathFrames([
        cruiseAt, { x: cruiseAt.x + 60, y: cruiseAt.y - 80 }, { x: cruiseAt.x + 140, y: -120 }, { x: cruiseAt.x + 200, y: -220 },
      ], box, { s0: cruise, s1: cruise * 0.8, startRot: fromRot }), { duration: 700, easing: 'ease-in', fill: 'forwards' });
    }
    try { takeoff.cancel(); } catch {}
    await land.finished.catch(() => {});

    // touch-down: the sticker takes over with a small squash
    home?.classList.remove('is-away');
    if (onScreen && homeIn) {
      try {
        homeIn.animate([
          { scale: '1.12 .86' },
          { scale: '.96 1.04', offset: 0.55 },
          { scale: '1' },
        ], { duration: 380, easing: 'cubic-bezier(.3, .7, .3, 1)' });
      } catch {}
    }
    flyer.remove();
    flyer = null;
    fold.cancel();
    btn.style.removeProperty('visibility');
  } catch {
    goHome();
    cleanup();
  }
}
