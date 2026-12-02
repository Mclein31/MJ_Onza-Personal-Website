/**
 * peel.js: the shared "peel the N" interaction, identical on the preloader, the hero and the footer (owner round 5:
 * "keep it consistent"). Dependency-free on purpose: intro.js must stay standalone (no GSAP).
 *
 * The letter carries .tx-peel (styles/distress.css): its top-right corner is folded back by --tx-peel (unitless, em of
 * the letter; .2 at rest). makeLetterPeel() lets a mouse or pen grab the letter and pull the fold open along the
 * corner's inward diagonal (the flap's tip stays under the pointer); on release it springs back with one small wobble.
 * Hovering lifts the corner a little (the same spring), as the hint. Touch is left alone (scroll / toss / page peel).
 *
 *   makeLetterPeel(peelEl, {
 *     handle = peelEl,   the element that receives the pointer (the hero's tossable sticker wrapping the letter)
 *     cornerOnly = false true: only a press near the fold's corner (~.62em along the diagonal) peels; the event is
 *                        then stopped, so the sticker's own toss does not start. Elsewhere the handle behaves as before.
 *   }) -> { destroy() }
 *
 * The corner is found with a zero-size probe placed exactly where .tx-peel::before hangs (--tx-peel-ox / -oy), so it
 * follows the letter's tilt and any toss. State classes: .is-peeling on peelEl while dragged; .is-peel-corner on the
 * handle while the pointer is over the grabbable corner (cornerOnly). Reduced motion: no hint, no drag.
 */

const REST = 0.2;
const HINT = 0.27;
const MAX = 0.62;
const ZONE = 0.62;

const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function makeLetterPeel(peelEl, { handle = peelEl, cornerOnly = false } = {}) {
  if (!peelEl || !handle) return { destroy() {} };

  const probe = document.createElement('span');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:absolute;top:var(--tx-peel-oy,0);right:var(--tx-peel-ox,0);width:0;height:0;pointer-events:none;';
  peelEl.appendChild(probe);

  let drag = null, raf = 0, hover = false;
  let peel = REST, vel = 0, last = 0, target = REST;

  const em = () => parseFloat(getComputedStyle(peelEl).fontSize) || 100;
  const write = () => {
    if (Math.abs(peel - REST) < 0.0005 && !drag) {
      peelEl.style.removeProperty('--tx-peel');
      peelEl.style.removeProperty('--peel-lift');
      return;
    }
    peelEl.style.setProperty('--tx-peel', peel.toFixed(4));
    peelEl.style.setProperty('--peel-lift', (1 + clamp((peel - REST) / (MAX - REST), 0, 1) * 0.028).toFixed(4));
  };
  // underdamped spring toward `target` (one small wobble, ~0.6 s)
  const step = (now) => {
    const dt = Math.min(0.032, last ? (now - last) / 1000 : 0.016);
    last = now;
    const w = 17, z = 0.36;
    vel += (-w * w * (peel - target) - 2 * z * w * vel) * dt;
    peel += vel * dt;
    if (Math.abs(peel - target) < 0.0015 && Math.abs(vel) < 0.02) {
      peel = target; vel = 0; raf = 0; write();
      return;
    }
    write();
    raf = requestAnimationFrame(step);
  };
  const springTo = (t) => {
    target = t;
    if (reduced()) { cancelAnimationFrame(raf); raf = 0; peel = REST; vel = 0; write(); return; }
    if (!raf) { last = 0; raf = requestAnimationFrame(step); }
  };

  const inCorner = (e) => {
    if (!cornerOnly) return true;
    const c = probe.getBoundingClientRect();
    const k = em();
    const dx = c.left - e.clientX, dy = e.clientY - c.top;        // into the letter from the corner
    return dx > -0.14 * k && dy > -0.14 * k && dx + dy < ZONE * k;
  };
  const fine = (e) => e.pointerType === 'mouse' || e.pointerType === 'pen';
  const setHover = (on) => {
    if (on === hover) return;
    hover = on;
    if (cornerOnly) handle.classList.toggle('is-peel-corner', on);
    springTo(on ? HINT : REST);
  };

  const onMove = (e) => {
    if (drag) {
      if (e.pointerId !== drag.id) return;
      const pull = ((drag.x - e.clientX) + (e.clientY - drag.y)) * 0.70711;
      peel = clamp(drag.start + (pull * 0.70711) / drag.em, REST * 0.8, MAX);
      write();
      e.stopImmediatePropagation();
      return;
    }
    if (!fine(e) || reduced() || e.buttons) return;
    setHover(inCorner(e));
  };
  const onLeave = () => { if (!drag) setHover(false); };
  const onDown = (e) => {
    if (!fine(e) || e.button !== 0 || reduced() || !inCorner(e)) return;
    e.stopImmediatePropagation();                // the corner is the peel's: no toss, no text selection
    e.preventDefault();
    cancelAnimationFrame(raf); raf = 0; vel = 0;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, start: peel, em: em() };
    peelEl.classList.add('is-peeling');
    handle.classList.add('is-peeling');
    try { handle.setPointerCapture(e.pointerId); } catch {}
    write();
  };
  const onUp = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    e.stopImmediatePropagation();
    try { handle.releasePointerCapture(e.pointerId); } catch {}
    drag = null;
    peelEl.classList.remove('is-peeling');
    handle.classList.remove('is-peeling');
    hover = e.type === 'pointerup' && inCorner(e);
    springTo(hover ? HINT : REST);
  };

  const cap = { capture: true };                   // before the handle's own (toss) listeners
  handle.addEventListener('pointerdown', onDown, cap);
  handle.addEventListener('pointermove', onMove, cap);
  handle.addEventListener('pointerup', onUp, cap);
  handle.addEventListener('pointercancel', onUp, cap);
  handle.addEventListener('pointerleave', onLeave);
  handle.classList.add(cornerOnly ? 'is-peel-host' : 'is-peel-handle');

  return {
    destroy() {
      handle.removeEventListener('pointerdown', onDown, cap);
      handle.removeEventListener('pointermove', onMove, cap);
      handle.removeEventListener('pointerup', onUp, cap);
      handle.removeEventListener('pointercancel', onUp, cap);
      handle.removeEventListener('pointerleave', onLeave);
      cancelAnimationFrame(raf);
      probe.remove();
      peelEl.style.removeProperty('--tx-peel');
      peelEl.style.removeProperty('--peel-lift');
    },
  };
}
