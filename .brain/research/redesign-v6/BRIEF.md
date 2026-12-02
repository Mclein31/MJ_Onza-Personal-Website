# Redesign v6 "Grain": build brief (2026-12-01)

The owner wants visitors to be amazed and to remember the site, with 3D effects, scroll animation, texture, one theme only,
and smooth on every device. Owner picks (2026-12-01): **cool grey, textured** theme; **curved 3D project ribbon** as the
signature (a vertical rolling card arc on phones); a **card-shuffle preloader**; **new look, same content** (every section
and all content stay; live data, contact form, galleries and video dialogs keep working).
Inspiration (do not copy any of it, especially not a Mac-desktop/OS look): Framer portfolio templates seen in a reel
(a curved, motion-blurred card ribbon; giant bold name type with an orange dot; tactile paper notebook warmth) and a phone clip
of tilted cards rolling on a vertical wheel in red/black/white.

## 1. One theme: cool grey, textured (no light/dark switching)
- Remove dark mode entirely: no toggle in header or menu, no `data-theme`, no `prefers-color-scheme: dark` styles,
  one `theme-color` meta `#E9EAEC`. `localStorage['portfolio-theme']` is ignored (and may be cleared).
- Tokens (`styles/tokens.css`; every section uses these names, nothing hard-coded):

| Token | Value | Use |
|---|---|---|
| `--bg` | `#E9EAEC` | page ground |
| `--bg-2` | `#F3F4F5` | raised surface (cards, sheets) |
| `--bg-3` | `#DEE0E3` | recessed wells, tracks |
| `--ink` | `#0F1012` | headings, body text |
| `--ink-2` | `#3A3D42` | secondary text |
| `--muted` | `#62666D` | labels, meta (AA on `--bg`) |
| `--rule` | `#C3C6CB` | hairlines |
| `--rule-2` | `#D5D7DB` | faint hairlines, grid |
| `--emboss-hi` | `rgba(255,255,255,.75)` | 1px highlight under a hairline (embossed look) |
| `--orange` | `#FF4F00` | markers, dots, scan bars, large type only (never body text) |
| `--cobalt` | `#2448D8` | focus ring, one rare probe accent |
| `--shadow-1` | `0 1px 0 var(--emboss-hi) inset, 0 1px 2px rgba(15,16,18,.06), 0 10px 28px -14px rgba(15,16,18,.22)` | resting card |
| `--shadow-2` | `0 1px 0 var(--emboss-hi) inset, 0 2px 6px rgba(15,16,18,.08), 0 28px 60px -24px rgba(15,16,18,.35)` | lifted / active card |
| `--radius` | `2px` controls, `--radius-card: 10px` cards, `--radius-lg: 18px` ribbon cards |
| `--ease-out` | `cubic-bezier(.16,1,.3,1)`; `--ease-in-out: cubic-bezier(.65,0,.35,1)`; `--ease-spring: cubic-bezier(.34,1.56,.64,1)` |
| `--dur-1/2/3` | `160ms / 420ms / 900ms` |

- **Texture (the theme is never flat):**
  1. Grain: one static noise tile (`assets/texture/grain.png`, about 256×256, under 30 KB, greyscale) laid over the whole
     page by a `body::after` fixed layer, `opacity: .07`, `mix-blend-mode: multiply`, `pointer-events: none`, below dialogs.
     No animated SVG filters (too costly). An optional 8 fps grain jitter is desktop-only and off under reduced motion.
  2. Paper: a very soft large-scale mottle (second tile or radial gradients) on `--bg`, barely visible.
  3. Embossed hairline grid: the 12-column (4 on `<=720px`) grid lines drawn as a 1px `--rule-2` line with a 1px
     `--emboss-hi` line beside it, so the page reads as a lightly pressed sheet.
  4. Cards (`--bg-2`) carry the same grain at a lower opacity and `--shadow-1`, so they read as physical cards with depth.
- Typography: Geist (self-hosted, **never below weight 400**), display 600–700 with tight tracking (`-0.035em`), Geist Mono
  for labels/dates/numbers. The name headline is huge (`clamp(3.5rem, 12.5vw, 13rem)`) and ends with an orange dot.

## 2. Motion and 3D rules
- GSAP 3.15 (`vendor/`, with ScrollTrigger, SplitText, Flip, CustomEase) is the motion engine. **Native scrolling**: no
  Lenis wheel smoothing on desktop/laptop (owner rule; it felt slow). Lenis may stay for touch only if it already does.
- Animate only `transform` and `opacity` (and `filter` only on a few elements, never full-screen). Target 60 fps on a
  mid phone. Use `will-change` only while animating. No layout reads inside scroll handlers.
- 3D: CSS 3D transforms with `perspective` on a parent; pointer tilt (max 6°) on fine pointers only; on touch use
  scroll/gyro-free motion (no device-orientation permission prompts).
- `prefers-reduced-motion: reduce`: no preloader animation (a quick fade), no ribbon spin (a plain horizontal list / static
  stack), no parallax, no tilt; all content visible and usable.
- Shared reveal vocabulary (owned by `scripts/design/reveal.js` + `scripts/core/motion.js`): `data-reveal="up|fade|clip|
  split-words|split-lines|scale"`, optional `data-reveal-delay`, `data-reveal-stagger`. Sections use these attributes for
  ordinary reveals and keep only section-specific motion in their own module.
- Every section keeps working without JS (content visible), and keyboard and screen-reader access stays intact (cobalt
  2px focus ring, `aria-*` kept, dialogs keep focus traps).

## 3. Section treatments
- **Preloader (card shuffle, about 2 s, once per session, key `v6-intro`)**: five project cards (real project thumbnails
  from `assets/images/projects/`) fan out from the centre of the textured grey screen, shuffle like a deck (two riffles),
  square up into a stack, then fly apart along the ribbon's curve as the hero name rises in. A tiny Geist Mono counter
  `000 → 100` in a corner, a Skip button, Escape skips, CSS failsafe reveal at 3 s, reduced motion = 300 ms fade.
- **Hero**: giant name with orange dot, one-line intro, label "Open to data engineering internships", the two buttons and
  the 24-tool row. The Extract → Transform → Load WebGL field stays the hero's subject (owner rule) but restyled to the
  grey/orange palette with depth (parallax layers, pointer tilt on desktop) and grain. The hero hands off into the ribbon.
- **Work (signature)**: desktop/tablet: a curved 3D ribbon of the five project cards on an arc (cards wrap a cylinder,
  outer cards bend away and soften), pinned while you scroll **one project per scroll step** (owner rule: one scroll per
  project), plus drag, arrow keys and prev/next buttons. The front card shows title, role, stack chips and a "View
  project" action that opens that project's existing spec sheet (screenshots gallery with prev/next, promo video dialog)
  in a full-screen sheet. Phones (`<=720px` or short portrait): the vertical rolling card arc from the owner's clip:
  cards on a wheel around the X axis, the middle card faces the viewer, cards above and below tilt away; swipe/scroll
  steps one card. No multi-screen pinned sequences per project.
- **About**: unified ground (never a dark band), textured cards, the "What I do" accordion, split-line text reveals.
- **Journey**: the vertical spine log becomes cards that settle onto the spine in 3D (slight rotateX settle) as they enter.
- **Activity (GitHub calendar)** and **Stack**: embossed wells; cells/rows animate in once; stack tables keep their
  interactivity.
- **Recognition** and **Training**: two proof photos each with the lightbox; **no scroll animation except their headings
  and rules** (owner rule).
- **Contact and footer**: looking-for list, one copy action, stats, channel cards, message dialog; a large footer wordmark
  with the grain; magnetic hover on the main buttons (fine pointers only).

## 4. Owner rules that stay (from `.brain/DECISIONS.md`)
No thin fonts (min weight 400). No games or mini-games. No code-as-copy gimmicks. Recognition/Training: proof photos only,
no scroll animation beyond headings. Work: one scroll per project, prev/next for slides. No page-spanning scroll line. No
location or clock. One copy action. Never "With High Honors". Highlight boxes never cover neighbouring text. iPhone Duo
postures must work: folded `466×678`, unfolded portrait `626×890`, unfolded landscape `890×626`. "Too much going on" is a
real complaint: wow comes from a few strong moments (preloader, hero, ribbon), not from animating everything.

## 5. Devices to check
`360×740`, `390×844`, `430×932`, `466×678`, `626×890`, `890×626`, `768×1024`, `1024×768`, `1280×800`, `1440×900`,
`1920×1080`, `2560×1440`; touch and fine pointer; reduced motion; no horizontal page scroll anywhere.

## 6. File ownership (parallel team; touch only your files)
| Area | Owns |
|---|---|
| Foundation & theme | `styles/tokens.css`, `styles/base.css`, `styles/nav.css`, `styles/scrollbar.css`, `scripts/core/theme.js`, `scripts/core/nav.js`, `scripts/design/scrollbar.js`, `assets/texture/`, `404.html`, `<head>` and `<header>` markup in `index.html` |
| Motion system | `scripts/design/reveal.js`, `scripts/core/motion.js`, `scripts/main.js`, `scripts/design/index.js` |
| Preloader | `styles/loader.css`, `scripts/core/intro.js`, the intro markup and inline intro script in `index.html` |
| Hero | `styles/hero.css`, `scripts/design/hero.js`, `scripts/core/gl.js`, hero markup in `index.html` |
| Work ribbon | `styles/work.css`, `scripts/design/work.js`, `scripts/core/gallery.js`, `scripts/core/viewer.js`, `scripts/core/video.js`, Work markup in `index.html` |
| About & Journey | `styles/about.css`, `styles/journey.css`, `scripts/design/about.js`, `scripts/design/journey.js`, their markup |
| Activity & Stack | `styles/activity.css`, `styles/stack.css`, `scripts/design/activity.js`, `scripts/design/stack.js`, `scripts/core/activity.js`, their markup |
| Proof, Contact, Footer | `styles/recognition.css`, `styles/training.css`, `styles/contact.css`, `styles/footer.css`, `styles/dialogs.css`, `scripts/design/contact.js`, `scripts/design/footer.js`, `scripts/core/contact.js`, `scripts/core/modal.js`, their markup |

`index.html` is shared: edit **only inside your own section's markup**, with small targeted edits (never rewrite or
reformat the file), and re-read the lines right before each edit because others are editing other parts at the same time.
Serve with `python3 -m http.server <port>` from the project root (pick a free port 3100–3199). Do not commit; the lead commits.
