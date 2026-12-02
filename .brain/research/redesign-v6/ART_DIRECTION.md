# Redesign v6 "Grain": art direction (2026-12-01)

Goal: push the v6 build from "nice template" to "only this person's site" **without changing the owner's picks**
(cool-grey textured single theme, card-shuffle preloader, curved 3D project ribbon, rolling card wheel on phones;
BRIEF.md section 4 owner rules still hold: no games, not too much going on, Recognition/Training calm, native desktop scroll).
Research only; no site code was changed.

## 0. How this was researched (and what was not possible)

- Loaded the `design-taste-frontend` skill: used its tells registry (`references/tells.md`) and its gallery study of 247 sites
  (top-scored sites' "idea" lines) as the no-slop filter. Its house style is stricter than this owner's brief, see section 5.
- Browsed live with Playwright at 1440x900 (first screen + one scroll step each): **17 sites** from Awwwards Sites of the Day
  (13 pages opened on awwwards.com to get the real URLs and award label), the CSS Design Awards homepage (WOTD / nominee list, Nov 2026),
  plus Godly and The FWA front pages.
- **Pinterest needs a login** (searches for "portfolio website texture grey" etc. show only a sign-in wall), so it was skipped; Godly's
  list page only exposed X/Twitter links to authors (no site list to open), and The FWA moved to a new site in Nov 2026 (the
  `/awards/site-of-the-day` path is a 404). Awwwards + CSS Design Awards carried the research.
- Caveat: several sites hide behind long preloaders; where a screenshot caught only the loader that is said in the table. Tech notes
  are **detected from the page** (script names, `window` globals, canvas count, `transform-style: preserve-3d` count) or marked
  "inferred"; they are not source-code audits.
- Twelve small screenshots are in `refs/` (jpg, 1000 px wide, all under 150 KB). Names below match the file names.

## 1. Reference table

| # | Site (award) | URL | The one specific thing that makes it memorable | Technique (detected / inferred) | Screenshot |
|---|---|---|---|---|---|
| 1 | Carter Ogunsola (Awwwards SOTD) | https://carterogunsola.com/ | Projects are scraps of a print shop: tilted cards drift around one centred title ("N°01/17, Clay, W/CLAY 2026, View project") and a live telemetry strip (FPS, LCP, online count) sits above the nav. The nav says it is "built like a print shop: a two-wheel press for projects, a lanyard badge, a typed letter, a lab". | Astro + Lenis + a full-screen WebGL canvas for the tilted textured planes (detected: Lenis, canvas, Geist Variable). Grain over the dark ground. | `refs/carter-ogunsola-cards.jpg` |
| 2 | Studio Dialect (Awwwards SOTD, Feb 2026) | https://studiodialect.com/ | A **curved band of project images** (a cylinder cut in half) sits under a giant condensed headline that is itself cropped by the next section; a crosshair cursor prints live X/Y. It is the nearest thing to the owner's ribbon pick. | Detected 305 elements with `transform-style: preserve-3d` (DOM/CSS 3D tiles on a cylinder) plus 14 canvases for effects; Geist. This proves the ribbon is doable in CSS 3D without a WebGL scene. | `refs/studio-dialect-cylinder.jpg` |
| 3 | wild craft | https://craft.wild.as | **Everything decorative lives on one square-pixel grid:** the hero is a four-colour pixel heat-map (dark, blue, amber, lime/red), the icons, diagrams and lettering are the same squares, and a faint grid shows through the whole page. | Plain 2D `<canvas>` cell grids (no WebGL, no GSAP detected), footer script is a Tetris game (do not copy: owner bans games). | `refs/wild-pixel-heatmap.jpg`, `refs/wild-pixel-diagram.jpg` |
| 4 | Yassine Boulakhrif (CSS Design Awards nominee, 30 Nov 2026) | https://yassinecreative.dev/ | **Material, not decoration:** warm grey paper with visible film grain over everything, a flat taupe plate in the middle, and the heading type crossing the plate edge so the overlap shows the layers. Closest in mood to "cool grey textured". | Lenis + a canvas grain layer (detected); text placed on a 3-column edge grid, type 8vw; loader dissolves a big "io.2k" ghost wordmark in the grain. | `refs/yassine-grain-paper.jpg` |
| 5 | Quynh Cao "Folio" (listed on CSSDA home, Nov 2026) | https://quynh.moe/ | The site is **two physical sheets side by side:** the left page is a live radial clock drawn as 60 hairline threads (data as identity), the right page a vertical collage; the project title scrambles in glyph noise before resolving ("2KI OU$WKU%" to "Mobile Application"). | Lenis, 2 canvases (clock, collage), text-scramble resolve; the "noise to clean text" move is the one to borrow. | `refs/quynh-split-sheet.jpg` |
| 6 | Cathy Dolle (Awwwards Honorable Mention, Feb 2026) | https://www.cathydolle.com/ | The first screen is **almost empty**: a diagonal staircase of tiny thumbnails that, on scroll, unfolds into a LIST/SLIDER index where a centre column of images scrolls past two columns of names; hovering a name is the interface. | Next.js, one canvas, Neue Montreal; list rows 107 px apart with one active row at full ink and the rest muted. A lesson in restraint. | `refs/cathy-dolle-index.jpg` |
| 7 | Grids S03 by Obys (Awwwards SOTD) | https://grids03.obys.agency/ | The title is **pixel blocks cut in a black bar**, and the index of 17 lectures is a stepped (indented) table with timestamps: a table treated as the hero. | Lenis + one canvas for the pixel type; HTML table text at 12 px with generous leading. | `refs/obys-grids-pixel-type.jpg` |
| 8 | Shed (Awwwards SOTD, Mar 2026) | https://shed.design/ | A **mirrored photograph, one half graded red, the other green**, with a single full-width grotesk line "THIS IS SHED" across the seam and a scrolling ticker above it: one idea, huge. | No canvas (inferred: CSS clip + blend of two stacked images); Neue-style grotesk at ~11vw, tight tracking. | `refs/shed-split-type.jpg` |
| 9 | Prägen Hätlen (Awwwards SOTD) | https://www.pragenhatlen.com/ | The loader shows the watch as a **blueprint line drawing on a faint construction grid** before it becomes a render: the machine is drawn before it is made. | Lenis + 4 canvases; line-art SVG/PNG over a blue vertical gradient (gradient not recommended here). | `refs/pragen-hatlen-blueprint.jpg` |
| 10 | Artiom Yakushev (Awwwards SOTD, 27 Dec 2025) | https://www.art-yakushev.com/ | The initials "A" and "R" are **real matte 3D objects** behind a sans + italic serif name set across the whole width; the objects rotate with the pointer. | GSAP + ScrollTrigger + Lenis detected, no canvas (inferred: pre-rendered video/frames of the 3D letters scrubbed by the pointer). | `refs/yakushev-3d-letters.jpg` |
| 11 | Glenn Catteeuw (Awwwards SOTD, 1 Jan 2026) | https://glenncatteeuw.com/ | The **loader is the title sequence:** the name slides into place, "INTERACTIVE ART DIRECTOR" wipes in, and the two halves part to open a tall black plate in the middle ("49 /100 LOADING ASSETS"). | Astro + one canvas; condensed italic/roman pair at ~7vw; a counter that is part of the layout, not a spinner. | `refs/glenn-catteeuw-title.jpg` |
| 12 | Arc's Portfolio (Awwwards SOTD) | https://www.arcmarumo.com/ | The whole site is **a VHS tube TV**: curved screen edge, scanline texture, a running timecode 00:00:00 and a rainbow-stripe logo. Only the TV shell was seen in my capture (the content stayed behind its loader). | 2 canvases (CRT shader inferred). The lesson is *one material metaphor applied to the whole viewport*, not the VHS look. | (seen in capture, not saved) |
| 13 | Two26 Studio (Awwwards SOTD) | https://two26.studio/ | Flat blush ground, one orange, line-drawn characters carrying the studio name on signboards while giant letters rise behind them: **one illustration language, two colours**. | Webflow + GSAP + ScrollTrigger + Lenis (detected). | (seen, not saved) |
| 14 | Extrafazant (Awwwards SOTD) | https://www.extrafazant.nl/ | One headline mixes a **heavy condensed grotesk with a tall narrow serif** in the same line ("BRENGT JE MERK IN *BEWEGING*"), with a handwritten script logo. | Webflow + GSAP + Lenis. Type pairing is the whole trick. | (seen, not saved) |
| 15 | Sadok Cervantes (CSSDA WOTD, 27 Nov 2026) | https://sadok.mx/ | Entire portfolio is a Game Boy Color you power on, with a "you are player #69,766" visitor number. **Do not copy: it is a game / OS metaphor the owner has ruled out.** The one portable idea is the real visitor count as data (the site already has visits/likes). | One canvas (WebGL), pixel-dither rainbow ribbon. | (seen, not saved) |

Also opened but only the loader/intro was visible in my capture: Mr. Pandas Paper Portfolio (hand-drawn paper-craft, scroll/drag
navigation; loader said "scroll/drag up/down to navigate"), Orchestrated (immersive motion design, black loader with a counter and a
"click to enable sound" prompt). Awwwards study notes from the skill's
`library/sites.json` that informed the concept: Wild (one pixel grid for all decoration), The New Industrials (machine parts assemble
into the initials), Illoca (graph-paper drawing that the scroll pushes into), Mosby's Files (a physical stack of index-tab folders you
flip), Dragonfly Redux (every picture rendered in characters), PP Neue Montreal (a typeface sold through a vintage travel guide).

### What the table says about 2026

1. The sites that lasted in memory commit to **one material or one grid** (pixel squares, a print shop, a VHS tube, a blueprint, paper
   and grain), not a mood board of effects.
2. Most use the same engine as this project (Lenis or native scroll + GSAP/ScrollTrigger + one canvas); the difference is the idea, not the tech.
3. Type pairs are bold: a condensed grotesk at 7 to 12vw against a small body, or a grotesk/serif mix in one line.
4. A real **data thing as identity** (Quynh's 60-thread clock, wild's pixel heat-map, Carter's telemetry strip) makes a portfolio read as
   written by a builder, which is exactly this owner's lane.

## 2. Template clichés to avoid (what makes portfolios look generic in 2026)

Combined from the skill's tells registry, the Awwwards/CSSDA pages above and the reel inspiration in BRIEF.md.

**Layout and copy**
- "Hi, I'm [name], a creative developer based in [city]" over a centred headline with two buttons (every Framer/Webflow portfolio template).
- Agency micro-meta: local time, coordinates, weather, "Yerevan 09:00 PM", version stamps, "Available for work" pulsing dot, "(Scroll)" circle
  (owner has already ruled out location and clock).
- Rows of tech logos in a marquee; an icon grid of coloured skill badges; "My stack" as a bento grid of rounded tiles.
- Stock section order: hero, logos, three icon cards, testimonial carousel, "Let's work together" CTA.
- Fade-and-rise on every section; counters that count up for vanity stats; testimonial sliders with invented quotes.

**Visual language**
- Dark ground with one neon accent and a glow, gradient mesh blobs, violet/indigo gradients, glass cards with backdrop blur, floating pill nav.
- Yellow-cream paper with terracotta/clay, plus a high-contrast serif italic accent word (the 2025 "fix" that became the 2026 default).
- Crosshair, corner "+" marks, crop marks, dashed guides and rulers used as pure ornament (Dialect, Prägen Hätlen and Cathy Dolle all do it,
  which is why it now reads as costume); tiny uppercase tracked mono micro-labels scattered over the viewport; 01 / 02 / 03 index numbers on everything.
- A 3D chrome / liquid-metal blob floating behind the name; a mouse-following blob or ring cursor with "View" text; magnetic buttons everywhere.
- Mac-desktop / OS-window / Game Boy / terminal skins (the owner has said no OS look; Sadok's Game Boy and wild's footer Tetris are games).
- Code-as-copy gimmicks: a fake terminal typing `const dev = ...`, git-commit text as decoration (owner rule).

**Motion**
- Preloader that is a black screen with a percentage and a logo; a hero that waits for the loader and then repeats its words as a
  split-letters reveal; Lenis smooth-wheel (owner rule: native scroll); scroll-jacking where one wheel tick skips several sections.
- Everything parallaxing at once; a card carousel that is just a horizontal slider; hover underlines that all behave the same way.

**What would be generic in *this* project specifically**
- A grey cards-on-grey ribbon where cards are plain rounded rectangles with a screenshot; the cards need an object identity (section 3).
- The 24-tool row as a logo strip; the WebGL field as pretty dots with no meaning; grain as a flat noise overlay with no behaviour.

## 3. The signature concept: **"Punched Record"**

**Idea sentence (competitor test passed).** On this page, **a record being cleaned and filed** (noise in, structure out) becomes **the
site's one material grammar:** the grain is the raw noise, ruled rows and punched holes are the structured state, and each project is a
**punch card whose holes are his real tools.** Another student's portfolio cannot reuse it, because the holes are *his* 24-tool row and
*his* five projects, and the pipeline (Extract, Transform, Load) is what he is training to do.

**The world it comes from:** data pipelines (the hero's Extract, Transform, Load stages), records and schemas (the Stack tables), punched
cards and ledgers (the Journey log, the Activity calendar), signal vs noise (the grain itself), machined grey instruments (the embossed,
beveled, pressed-sheet theme the owner chose). Nothing here is "creative developer" decoration: each cue is a literal piece of his field.

**Three rules keep it calm and cheap:**
1. **Three big moments only:** the preloader, the hero, the ribbon. Everything else is a material cue (a stamp, a perforation, a grain level).
2. **Holes are data, never decoration.** Every punched hole, serial number or stamp is derived from real content (the stack chips, the
   year, the GitHub counts). No made-up codes, no hash strings, nothing that reads as code-as-copy.
3. **Noise level is a quiet global dial.** The page starts grainiest in the hero and is calmest in Recognition/Training (grain is the "noise",
   the proof photos are the "clean record"): this is also how those two sections stay calm without needing special rules.

### 3.1 Only-this-site moments (7)

Stack: static HTML, vanilla ES modules, GSAP 3.15 (ScrollTrigger / SplitText / Flip / CustomEase), raw WebGL (the existing `gl.js`) or OGL,
CSS 3D, no build step. Budgets assume a mid phone (4 GB RAM, 60 Hz).

#### M1. Preloader: "The sorter pass" (big moment 1, ~2 s, once per session)
- **What the visitor sees.** Five project cards (the real `intro-*.webp` thumbnails already in `assets/images/projects/`) fan from the centre of
  the grey screen, riffle twice, square up into a deck. Each card has a **column of punched holes down its left edge**; a thin orange scan
  bar then sweeps across the deck top to bottom reading them, the counter `000 -> 100` (Geist Mono, a real value) tracks the bar, and the deck
  breaks along the ribbon's arc as the hero name rises. It becomes a "sorter" machine reading cards, not a generic shuffle.
- **Build.** 5 `.intro__card` elements, each with its hole strip (24 `<i>` generated in JS or one element with a repeating `radial-gradient`
  and a per-card inline `mask-image` from the bitmask; see M3). One `gsap.timeline()`: fan (rotation spread -34..34, x spread), riffle (even
  cards `x:-60`, odd `x:+60`, then swap `zIndex` and bring both to `x:0`, repeated with `CustomEase`), square (offsets 2 px), scan (a 2 px
  orange `scaleX`/`yPercent` bar over the deck), then **fly** to the ribbon's slots using the same maths as the ribbon (`angle_i = (i-2) * step`,
  `rotateY(angle) translateZ(R)`), so the last frame equals the ribbon's first frame (no pop). Keep the existing contract: `v6-intro` session
  key, Skip button, Escape, 3 s CSS failsafe, reduced motion = 300 ms fade.
- **Performance.** 5 composited layers, transform/opacity only, `will-change` set at start and removed at the end; images preloaded and `decode()`d
  before the timeline starts (no pop). No filters.
- **Phone.** Same sequence in portrait with the deck smaller (60% width) and the ribbon landing slot being the vertical wheel (cards go to `rotateX`
  positions on the wheel). Fewer holes shown (16) to keep them visible at 360 px. Respect `prefers-reduced-motion`.

#### M2. Hero: "Noise resolves into the name" (big moment 2)
- **What the visitor sees.** The WebGL ETL field (owner rule: it stays the hero's subject) begins as pure noise, scattered grey and orange
  points (Extract). The points then **sort themselves into the giant name** (Transform), then settle into a grid of ruled rows under it
  (Load), and the orange dot of the name is the last point to land. The real `<h1>` takes over as the points release, so selection, SEO
  and no-JS are untouched. A **cobalt probe** (the one allowed cobalt accent) follows the pointer: points near it flicker back to noise.
- **Build.** In `gl.js`: three attribute buffers per point (noise position, glyph position, row position) and one uniform `uStage` (0..2) mixing
  them in the vertex shader; glyph positions come from drawing the name on an offscreen 2D canvas (`document.fonts.ready`, 512x128, `getImageData`,
  pick N lit pixels at random once, about 3 ms); `uPointer` displaces points within a radius. A single `gl.POINTS` draw (the field already has
  1,400 points; keep it). GSAP drives `uStage` (auto-play 0 to 1.5 s on load, then a `ScrollTrigger` scrub finishes to 2 over the first 100vh
  of scroll); CSS keeps `h1` visible if WebGL fails (`.has-gl h1 { opacity: 0 }` only set after the first frame renders).
- **Performance.** One canvas, one draw call, no post-processing, DPR capped at 1.5, 60 fps on a mid phone at 700 points. Pause the render
  loop when the hero is off screen (`IntersectionObserver`) and when the tab is hidden.
- **Phone.** No pointer: the probe is replaced by a slow auto-sweep (a faint orange horizontal "read line" through the field every 6 s), 700 points,
  scroll scrub is skipped (auto-play only). Reduced motion: final stage drawn once, static (the existing SVG fallback stays).

#### M3. Ribbon: "Punched records with a read head" (big moment 3, the signature)
- **What the visitor sees.** The curved 3D ribbon from the brief, but each project is a **record card with a punched strip**: 24 positions
  (his 24-tool row). A hole is **open (dark, showing the grey ground)** if that project uses that tool, closed otherwise. A fixed orange tick in
  the centre of the stage is the **read head**: each time the ribbon steps, the front card's holes light in a quick left-to-right sweep (an
  orange read), a tiny Geist Mono readout under it says `7 of 24 tools` (a real count), then the "View project" action fades in. Hovering a
  tool in the hero's 24-tool row or in the Stack section **lights those holes** on every card; the data connects three sections without any
  extra UI.
- **Build.** Card strip: 24 `<i>` per card (`data-tool="..."`), generated from the same chips the project's spec sheet already lists, with a
  name-to-slot map (ignore chips outside the 24). Ribbon as the brief: a `.stage { perspective: 1400px }` and a `.ring { transform-style:
  preserve-3d }` that rotates by one card per scroll step; each card `rotateY(i*step) translateZ(R)`. Read head: a 2px orange element, GSAP
  timeline per step stagger `0.012` on `.hole.is-on` colour via a class toggle (opacity/transform only, not box-shadow). Outer card softening:
  `filter: blur(var(--b))` on only the 2 outer cards, `--b` driven by ring angular velocity with `gsap.quickSetter`; everything else is
  transform/opacity. Pointer tilt max 6 degrees on fine pointers.
- **Performance.** 5 cards x 24 holes = 120 tiny nodes, all static (no layout work); ring is one layer; `backface-visibility: hidden`; keep `will-change`
  on the ring only while a step is animating; images are the existing webp sizes (use the 1600 px rendition on the ring, not 3200).
- **Phone.** Vertical wheel (cards around the X axis), holes along the *left* edge. Same read-head tick at the vertical centre; the 24-tool
  row hover link becomes a **tap** on a tool chip (no hover on touch). Swipe/scroll steps one card. Reduced motion: a plain list of cards with the hole strip visible
  and no spin.

#### M4. Material: "Machined light" (quiet cue, applied to every card)
- **What the visitor sees.** The cool-grey cards read as **pressed, beveled metal sheet:** a 1px top/left highlight and dark bottom/right edge,
  a faint brushed-direction grain that differs from the page grain, and a **specular sheen** that slides across a card when the pointer is
  over it (or as the card passes the read head). Each card has a debossed serial like `REC 0003 / 2026` (white 1px offset shadow, so it looks
  stamped in), driven by the project's real order and year; the rare cobalt shows only as a tiny focus-ring probe.
- **Build.** CSS only: one `::after` sheen layer (`transform: translateX(var(--sx))` from `--mx` set by a pointer handler on the hovered
  card; a `linear-gradient` for the sheen is allowed inside the card, it is a material highlight, not a page background), plus the
  inset-shadow bevel already in `--shadow-1`. Brushed grain: a second small greyscale tile (`assets/texture/brush.png`, under 15 KB) at 0.04 opacity.
- **Performance.** The sheen is a single transform per hovered card; no scroll handlers; no `backdrop-filter`.
- **Phone.** No pointer: the sheen sweeps once as each card reaches the wheel centre (a CSS animation on the active card, 700 ms), nothing continuous.

#### M5. Journey: "Stamped ledger entries" (quiet)
- **What the visitor sees.** The vertical-spine log keeps the brief's slight `rotateX` settle, but each entry lands with a **date stamp**
  that presses in (scale 1.12 to 1 and 0 to 1 opacity with a 1 to 2 px orange misregistration ghost, like a rubber stamp that slightly
  missed). Dates are the real dates already in the log; nothing invented.
- **Build.** `data-reveal="up"` for the card and a 450 ms `gsap.from('.entry__stamp', { scale: 1.12, opacity: 0, ease: CustomEase })` triggered once per entry by `ScrollTrigger.batch`. The ghost is one extra `::before` with a 2 px `translate`.
- **Performance.** Opacity and transform only; `ScrollTrigger.batch` so there is one observer, not one per card; trigger once.
- **Phone.** Stamp scale reduced (1.06) and no ghost layer; same once-only behaviour.

#### M6. Activity: "Perforated calendar" (quiet)
- **What the visitor sees.** The GitHub calendar is a **punched sheet:** each day is a hole; larger hole = more contributions (4 levels), a
  blank square for zero days. When the section enters, a thin orange punch bar sweeps once from left to right and the holes pop in as it
  passes (about 700 ms total). Afterwards it is static; hovering a day shows the real count as before.
- **Build.** The existing grid (about 365 cells) keeps its data; cells become `border-radius: 50%` with `transform: scale(var(--lvl))` (0.2 to 1)
  via the live data level; one `ScrollTrigger` (once) runs a CSS animation using `animation-delay: calc(var(--col) * 8ms)`, so no JS per cell.
- **Performance.** CSS animation on `transform`/`opacity` for about 365 elements, once; the grid is not repainted afterwards.
- **Phone.** The same, with the existing 16-week range shown and a 500 ms total sweep.

#### M7. Page-wide "noise dial" and the clean footer (quiet, global)
- **What the visitor sees.** The grain is **loudest in the hero and drops step by step toward Recognition/Training and the footer**, so the page
  feels like it is being cleaned as you go. It never reaches flat (floor 0.035). The big footer wordmark is the cleanest surface on the page:
  its letters are a flat `--bg-2` with an emboss, standing against grainy ground (the wordmark is "the loaded record").
- **Build.** One CSS custom property `--grain` read by the fixed grain layer (`opacity: var(--grain)`), set by `ScrollTrigger` at section
  boundaries with a 600 ms ease (`gsap.to(root, { '--grain': .035, ... })`); Recognition/Training do not animate, only the dial changes
  once on entry.
- **Important performance change vs. the brief:** the brief specifies a fixed full-screen layer with `mix-blend-mode: multiply`. On mid phones
  a fixed blended overlay forces the browser to re-composite the page behind it on every scroll frame. **Bake the grain as a greyscale PNG
  with alpha (dark specks on transparent, `normal` blend)** so no blend mode is needed; the look is nearly identical at `opacity .05 to .09`.
  If multiply is kept, restrict it to desktop (`@media (hover: hover) and (pointer: fine)`).
- **Phone.** Same dial; nothing extra to render. Keep the grain tile at 256x256 with `background-size: 128px` on 3x displays to avoid
  a large texture upload.

### 3.2 Order of build and cost
| Order | Moment | New JS (est., gz) | Needs from other workers |
|---|---|---|---|
| 1 | M7 noise dial + baked-alpha grain | ~0.4 KB | Foundation (`tokens.css`, `assets/texture/`) |
| 2 | M3 punched strip + read head + hero/Stack tool link | ~2 KB | Work ribbon owner; the 24-tool row's `data-tool` names |
| 3 | M1 sorter-pass preloader | ~2 KB | Preloader owner; ribbon geometry constants |
| 4 | M2 noise-to-name hero | ~2.5 KB (in `gl.js`) | Hero owner |
| 5 | M4 machined light | ~0.5 KB | Work and any card owner |
| 6 | M5 stamped ledger / M6 perforated calendar | ~0.8 KB combined | About/Journey and Activity owners |

If time is short, M7, M3 and M1 deliver the signature; M2 is the second priority because the hero field already exists.

## 4. Fit with the owner rules (BRIEF.md section 4)
- **No games:** every cue is passive or hover/scroll-triggered; none is a "play"; nothing keeps score.
- **Not too much going on:** three big moments, four material cues that do nothing until they enter view or are hovered; Recognition/Training
  only see the grain dial change (their own animation stays headings + rules).
- **Native desktop scroll:** no new wheel handling; the ribbon uses the existing scroll step; the noise dial is scroll-triggered, not scroll-driven smoothing.
- **No clock/location, one copy action, no code-as-copy:** none used; counters (`000 -> 100`, `7 of 24`) are real values, not code text.
- **iPhone Duo postures:** all moments are viewport-relative; the ribbon's phone wheel serves `466x678` and `626x890`; `890x626` uses the
  desktop ribbon with a shorter stage (reduce `translateZ` radius).
- **Accessibility:** holes are `aria-hidden`; the project's tool chips remain the accessible list; `h1` stays real text; reduced motion removes the sweeps
  and stamps and leaves static versions.

## 5. Judgment calls and conflicts for the lead to decide

- The design-taste skill's house style bans monospace labels, index numbering, thin rules, gradients, shadows on resting cards and tiny
  tracked caps. The owner brief keeps Geist Mono, embossed hairlines and card shadows as picks. My recommendation: **keep the brief's
  materials, but use Geist Mono only for real data values** (counters, serials, years, `7 of 24`), not as decorative micro-labels, and
  **drop decorative crosshairs/corner "+" marks and index numbers that carry no data**. The skill's own evidence: those decorative devices
  are the first things a generator copies from the gallery.
- `REC 0003 / 2026` style serials sit on the line of "index numbering". They are justified only if they carry the real order and year of
  the project; if the owner dislikes them, drop to the project name only and keep the holes.
- The sheen on cards uses a `linear-gradient` highlight. If the lead wants the skill's strict no-gradient rule, replace it with a moving
  white `opacity` band (a flat `rgba` rectangle with a skew).
- The punched-hole data needs the exact mapping between project chips and the 24 tools; if a project uses a tool outside the 24, it is simply
  not shown (log it in `.brain/NOTES.md` so the strip is never wrong).

## 6. One-paragraph pitch for the owner
"Your site is a **record being cleaned**: the grain is noise, the hero sorts it into your name and the ETL rows, each of your five projects is a
punched card whose holes are the tools you actually used, a read head scans them as the ribbon turns, and the page gets quieter, calmer and
cleaner the further you scroll, ending in the Recognition and Training sections as the cleanest records of all."
