/*
 * stack.js: design-layer motion & interaction for the Stack cork board (Sticker redesign v7, round 3).
 * Called once from scripts/design/index.js. Must never throw; no-op if hooks are absent.
 *
 *   Entry      one motion moment when the board enters view: the MY STACK. sticker letters slap on,
 *              then the tool logo stickers and multicolour skill post-its get pinned on one after
 *              another (each fastener presses in right after its item lands). Compositor-only
 *              (transform + opacity only; no box-shadow/filter animation). Completely calm afterward.
 *   Tooltip    logo-only tool stickers show a crisp matte navy sticker tooltip with the tool name on
 *              hover, keyboard focus, or tap (positioned once per interaction, auto-clamped inside cork).
 *   Links      hovering / focusing / tapping any tool or skill highlights related items sharing data-join
 *              tags, strings cobalt yarn between their fasteners, and updates the compact status slip.
 *              Click / Enter / Space locks the selection; Escape or clicking outside clears it.
 *   Drag       fine pointers: any logo sticker or post-it can be moved around the cork (makeTossable,
 *              exact drop-where-released, bounded by the cork); "Tidy" puts moved items back in place.
 *   Keyboard   roving tabindex per zone (Tools / Skills); Arrow keys, Home and End move inside each zone.
 *
 * Reduced motion (../core/motion.js): everything appears in place immediately; states & tooltips still work.
 */
import { reducedMotion, calmMotion, onMotionPreferenceChange } from '../core/motion.js';
import { makeTossable, tidy } from './stickers.js';

const SVGNS = 'http://www.w3.org/2000/svg';
const YARN_MAX = 6;

const LETTER_FRAMES = [
  { offset: 0, opacity: 0, transform: 'translate3d(0, -12px, 0) scale(1.22)', easing: 'cubic-bezier(.55, 0, .85, .45)' },
  { offset: 0.56, opacity: 1, transform: 'scale(1.04, 0.96)', easing: 'cubic-bezier(.22, 1, .36, 1)' },
  { offset: 1, opacity: 1, transform: 'none' },
];

const ITEM_FRAMES = [
  { offset: 0, opacity: 0, transform: 'translate3d(0, -14px, 0) scale(1.08)', easing: 'cubic-bezier(.22, 1, .36, 1)' },
  { offset: 0.45, opacity: 1 },
  { offset: 1, opacity: 1, transform: 'none' },
];

const PIN_PRESS_FRAMES = [
  { offset: 0, opacity: 0, transform: 'translate3d(-5px, -11px, 0) scale(1.3)', easing: 'cubic-bezier(.5, 0, .85, .45)' },
  { offset: 0.4, opacity: 1 },
  { offset: 0.72, opacity: 1, transform: 'translate3d(0, 1px, 0) scale(0.92)', easing: 'cubic-bezier(.2, .8, .4, 1)' },
  { offset: 1, opacity: 1, transform: 'none' },
];

const REPIN_FRAMES = [
  { offset: 0, transform: 'translate3d(-3px, -8px, 0) scale(1.22)', easing: 'cubic-bezier(.45, 0, .8, .45)' },
  { offset: 0.62, transform: 'translate3d(0, 1px, 0) scale(0.92)', easing: 'cubic-bezier(.2, .8, .4, 1)' },
  { offset: 1, transform: 'none' },
];

export function init() {
  try {
    const schema = document.querySelector('[data-schema]');
    if (!schema) return;

    document.documentElement.classList.add('stack-live');

    const section = schema.closest('section') || document;
    const board = section.querySelector('[data-stack-board]');
    const cork = section.querySelector('[data-stack-cork]');
    const yarn = section.querySelector('[data-stack-yarn]');
    const tip = section.querySelector('[data-stack-tip]');
    const statusEl = section.querySelector('[data-schema-status]');
    const tidyBtn = section.querySelector('[data-stack-tidy]');

    const items = [...schema.querySelectorAll('[data-stack-item]')];
    if (!items.length) return;

    const groups = [...schema.querySelectorAll('[data-stack-group]')];
    const groupMap = new Map();
    const meta = new Map();

    const setActiveInGroup = (target) => {
      const info = meta.get(target);
      if (!info) return;
      const list = groupMap.get(info.group);
      if (!list) return;
      for (const el of list) el.setAttribute('tabindex', el === target ? '0' : '-1');
    };

    for (const group of groups) {
      const list = [...group.querySelectorAll('[data-stack-item]')];
      if (!list.length) continue;
      groupMap.set(group, list);
      list.forEach((el) => {
        const tags = (el.dataset.join || '').trim().split(/\s+/).filter(Boolean);
        const name = (el.dataset.name || el.getAttribute('aria-label') || el.textContent || '').trim();
        const isTool = el.classList.contains('stack__tool');
        meta.set(el, { tags, name, isTool, group });
      });
      const initial = list.find((el) => el === document.activeElement) || list[0];
      setActiveInGroup(initial);
    }

    /* ---- Entry: one motion moment when board enters view, then calm ---- */
    let pinned = false;
    let entryIO = null;

    const finishInstant = () => {
      if (pinned) return;
      pinned = true;
      board?.classList.add('is-pinned');
      if (entryIO) {
        entryIO.disconnect();
        entryIO = null;
      }
    };

    const playEntry = () => {
      if (pinned) return;
      pinned = true;
      board?.classList.add('is-pinned');
      if (entryIO) {
        entryIO.disconnect();
        entryIO = null;
      }
      if (calmMotion()) return;

      const letters = [...section.querySelectorAll('.stack__letter')];
      letters.forEach((el, i) => {
        try {
          el.animate(LETTER_FRAMES, { duration: 360, delay: i * 36, fill: 'backwards' });
        } catch {}
      });

      const chrome = [...section.querySelectorAll('.stack__meta, .stack__tag')];
      chrome.forEach((el, i) => {
        try {
          el.animate(ITEM_FRAMES, { duration: 300, delay: 160 + i * 55, fill: 'backwards' });
        } catch {}
      });

      // Stagger items briskly so the whole board pins in within ~1.1s
      const step = Math.min(24, Math.max(14, Math.round(740 / Math.max(1, items.length))));
      items.forEach((el, i) => {
        const d = 210 + i * step;
        try {
          el.animate(ITEM_FRAMES, { duration: 320, delay: d, fill: 'backwards' });
        } catch {}
        const pin = el.querySelector(':scope > .stack__pin');
        if (pin) {
          try {
            pin.animate(PIN_PRESS_FRAMES, { duration: 280, delay: d + 85, fill: 'backwards' });
          } catch {}
        }
      });
    };

    if (calmMotion() || !('IntersectionObserver' in window) || !board) {
      finishInstant();
    } else if (board.getBoundingClientRect().bottom <= 0) {
      finishInstant();
    } else {
      entryIO = new IntersectionObserver(
        (entries) => {
          for (const en of entries) {
            if (en.isIntersecting) {
              playEntry();
              break;
            }
            if (en.boundingClientRect.bottom <= 0) {
              finishInstant();
              break;
            }
          }
        },
        { rootMargin: '0px 0px -6% 0px', threshold: 0.08 },
      );
      entryIO.observe(board);

      section.addEventListener('focusin', () => finishInstant(), { once: true });
    }

    /* ---- Dragging (fine pointers): exact drop-where-released, bounded by the cork ---- */
    const tossers = new Map();
    const fine = (() => {
      try {
        return matchMedia('(hover: hover) and (pointer: fine)');
      } catch {
        return null;
      }
    })();

    const repin = (el, delay = 0) => {
      if (reducedMotion()) return;
      const pin = el.querySelector(':scope > .stack__pin');
      if (!pin) return;
      try {
        pin.animate(REPIN_FRAMES, { duration: 300, delay, fill: 'backwards' });
      } catch {}
    };

    const movedItems = () => items.filter((el) => el.classList.contains('is-moved'));
    const syncTidy = () => {
      if (!tidyBtn) return;
      tidyBtn.setAttribute('aria-disabled', movedItems().length ? 'false' : 'true');
    };

    const bindDrag = () => {
      if (!cork || !fine?.matches) return;
      for (const el of items) {
        if (tossers.has(el)) continue;
        const c = makeTossable(el, { bounds: cork, flick: Infinity });
        if (c) tossers.set(el, c);
      }
    };
    bindDrag();
    try {
      fine?.addEventListener('change', bindDrag);
    } catch {}

    /* ---- Coordinates inside cork (measured once on interaction, never per-frame) ---- */
    const boxInCork = (el) => {
      if (!cork) return null;
      let x = 0;
      let y = 0;
      let n = el;
      while (n && n !== cork) {
        x += n.offsetLeft;
        y += n.offsetTop;
        n = n.offsetParent;
      }
      if (n !== cork) return null;
      const off = tossers.get(el)?.offset() || { x: 0, y: 0 };
      return {
        x: x + off.x,
        y: y + off.y,
        w: el.offsetWidth,
        h: el.offsetHeight,
      };
    };

    const pinPoint = (el) => {
      const b = boxInCork(el);
      if (!b) return null;
      return { x: b.x + b.w / 2, y: b.y + (el.classList.contains('stack__tool') ? 2 : 6) };
    };

    /* ---- Floating hover/focus/tap tooltip for logo-only tool stickers ---- */
    const hideTip = () => {
      if (!tip) return;
      tip.classList.remove('is-show');
    };

    const showTipFor = (el) => {
      if (!tip || !cork) return;
      const info = meta.get(el);
      if (!info || !info.isTool || !info.name || cork.classList.contains('is-dragging')) {
        hideTip();
        return;
      }
      const b = boxInCork(el);
      if (!b) {
        hideTip();
        return;
      }
      if (tip.textContent !== info.name) tip.textContent = info.name;
      const tw = tip.offsetWidth || 84;
      const th = tip.offsetHeight || 28;
      const cw = cork.clientWidth;

      let tx = b.x + b.w / 2 - tw / 2;
      tx = Math.max(10, Math.min(cw - tw - 10, tx));
      // Place above the sticker unless it would overlap the top zone label or cork top edge
      const toolsTag = section.querySelector('.stack__tag--tools');
      const tagBox = toolsTag ? boxInCork(toolsTag) : null;
      const minTop = tagBox ? tagBox.y + tagBox.h + 4 : 8;
      let ty = b.y - th - 10;
      if (ty < minTop) ty = b.y + b.h + 8;

      tip.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
      tip.classList.add('is-show');
    };

    /* ---- Cobalt yarn strings between related fasteners ---- */
    const drawYarn = (source, joined) => {
      if (!yarn) return;
      yarn.replaceChildren();
      if (!source || !joined.length || !cork || cork.classList.contains('is-dragging')) return;
      const a = pinPoint(source);
      if (!a) return;
      const animate = !reducedMotion();

      joined
        .map((el) => ({ el, p: pinPoint(el) }))
        .filter((j) => j.p)
        .sort((m, n) => Math.hypot(m.p.x - a.x, m.p.y - a.y) - Math.hypot(n.p.x - a.x, n.p.y - a.y))
        .slice(0, YARN_MAX)
        .forEach(({ p: b }, i) => {
          const d = Math.hypot(b.x - a.x, b.y - a.y);
          if (d < 6) return;
          const sag = Math.min(40, d * 0.12);
          const path = document.createElementNS(SVGNS, 'path');
          path.setAttribute(
            'd',
            `M${a.x.toFixed(1)} ${a.y.toFixed(1)} Q${((a.x + b.x) / 2).toFixed(1)} ${((a.y + b.y) / 2 + sag).toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`,
          );
          path.setAttribute('pathLength', '1');
          path.setAttribute('stroke-dasharray', '1');
          yarn.appendChild(path);
          if (animate) {
            try {
              path.animate(
                [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }],
                { duration: 340, delay: 40 + i * 35, easing: 'cubic-bezier(.3, .7, .3, 1)', fill: 'backwards' },
              );
            } catch {}
          }
        });
    };

    /* ---- Selection & hover state ---- */
    const state = { locked: null, hover: null };

    const setStatus = (text) => {
      if (!statusEl) return;
      if (statusEl.textContent !== text) statusEl.textContent = text;
    };

    const render = () => {
      const source = state.locked || state.hover;
      if (source) finishInstant();

      schema.classList.toggle('is-joining', !!source);
      const sourceTags = source ? meta.get(source).tags : [];
      const joined = [];

      for (const el of items) {
        const isSource = el === source;
        const info = meta.get(el);
        const isJoined = !!source && !isSource && info.tags.some((t) => sourceTags.includes(t));
        el.classList.toggle('is-source', isSource);
        el.classList.toggle('is-joined', isJoined);
        if (isJoined) joined.push(el);
      }

      drawYarn(source, joined);

      if (!source) {
        hideTip();
        setStatus('');
        return;
      }

      const info = meta.get(source);
      showTipFor(source);
      const count = joined.length;
      const suffix = count === 1 ? '1 related item' : `${count} related items`;
      setStatus(`${info.name} · ${suffix}`);
    };

    const clear = () => {
      state.locked = null;
      state.hover = null;
      render();
    };

    /* ---- Item events ---- */
    for (const el of items) {
      el.addEventListener('pointerenter', (e) => {
        if (e.pointerType !== 'mouse' || cork?.classList.contains('is-dragging')) return;
        if (state.locked) {
          // Still show tooltip for hovered logo sticker even when another item is locked
          showTipFor(el);
          return;
        }
        state.hover = el;
        render();
      });

      el.addEventListener('pointerleave', (e) => {
        if (e.pointerType !== 'mouse') return;
        if (state.locked) {
          showTipFor(state.locked);
          return;
        }
        if (state.hover !== el) return;
        if (el === document.activeElement && el.matches(':focus-visible')) return;
        state.hover = null;
        render();
      });

      el.addEventListener('focus', () => {
        setActiveInGroup(el);
        if (!state.locked) {
          state.hover = el;
          render();
        } else {
          showTipFor(el);
        }
      });

      el.addEventListener('blur', (e) => {
        const next = e.relatedTarget;
        if (next && schema.contains(next)) return;
        requestAnimationFrame(() => {
          if (schema.contains(document.activeElement)) return;
          if (state.hover === el) state.hover = null;
          render();
        });
      });

      el.addEventListener('click', () => {
        setActiveInGroup(el);
        if (state.locked === el) {
          state.locked = null;
          state.hover = null;
        } else {
          state.locked = el;
        }
        render();
      });

      el.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          if (state.locked || state.hover) {
            e.preventDefault();
            clear();
          }
          return;
        }
        if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;

        const info = meta.get(el);
        const list = info ? groupMap.get(info.group) : null;
        if (!list || !list.length) return;
        const idx = list.indexOf(el);
        if (idx === -1) return;

        let target = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') target = list[(idx + 1) % list.length];
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') target = list[(idx - 1 + list.length) % list.length];
        else if (e.key === 'Home') target = list[0];
        else if (e.key === 'End') target = list[list.length - 1];

        if (target) {
          e.preventDefault();
          setActiveInGroup(target);
          target.focus();
        }
      });

      el.addEventListener('stk:grab', () => {
        cork?.classList.add('is-dragging');
        state.locked = null;
        state.hover = null;
        render();
      });

      el.addEventListener('stk:drop', () => {
        cork?.classList.remove('is-dragging');
        repin(el);
        syncTidy();
      });
    }

    /* ---- Tidy button ---- */
    if (tidyBtn) {
      tidyBtn.addEventListener('click', () => {
        const moved = movedItems();
        if (!moved.length) return;
        clear();
        syncTidy();
        tidy(moved, { stagger: 30, duration: 480 })
          .then(() => {
            moved.forEach((el, i) => repin(el, i * 24));
            syncTidy();
          })
          .catch(() => {});
        requestAnimationFrame(syncTidy);
      });
    }
    syncTidy();

    document.addEventListener('click', (e) => {
      const t = e.target;
      if (!(t instanceof Node)) return;
      if (schema.contains(t)) return;
      if (!state.locked) return;
      state.locked = null;
      render();
    });

    /* ---- Reset dragged offsets if responsive column count changes ---- */
    const toolsGrid = schema.querySelector('.stack__tools');
    if (cork && toolsGrid && 'ResizeObserver' in window) {
      let cols = '';
      new ResizeObserver(() => {
        const now = getComputedStyle(toolsGrid).gridTemplateColumns.split(' ').length;
        const key = String(now);
        if (cols && key !== cols) {
          tossers.forEach((c) => {
            try {
              c.reset({ animate: false });
            } catch {}
          });
          syncTidy();
        }
        cols = key;
        if (state.locked || state.hover) render();
      }).observe(cork);
    }

    onMotionPreferenceChange((isReduced) => {
      if (isReduced) finishInstant();
    });
  } catch {}
}
