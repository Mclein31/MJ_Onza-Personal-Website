# Redesign v7 "Sticker": build brief (2026-12-01)

Supersedes the cool-grey "Grain" look in BRIEF.md (its owner rules, devices and file etiquette still apply).
The owner picked the **sticker collage** hero (`prototypes/v6-hero/stickers/`) and wants that concept **throughout the page**, with
**more motion graphics in every section**. Content stays the same (every section, live data, contact form, galleries, video dialogs).

## 1. Owner rules for this direction (do not break)
- Name is ALL CAPITALS: **MCLEIN JEI ONZA** (never "McLein"). Orange `#FF4F00` only on the **dots of the name** (the period after ONZA and
  optional word separators) and, sparingly, tiny highlights. Main colour **cobalt `#2448D8`**.
- **No "live"/status dots anywhere** (no pulsing or static dot in front of "Open to data engineering internships", no "available" dots,
  no dot before the logo). The owner has asked for this many times: it looks AI-made.
- **No holographic / iridescent / glossy sheen** on stickers. Stickers are matte vinyl or paper: flat colour, a white die-cut border,
  a soft real shadow, maybe paper grain. No pointer-following shine.
- **No project stickers** outside the Work section, except **AdvanCare** in the hero (it won an award; label it like a prize sticker,
  e.g. a small "2nd place" or award ribbon sticker using the real award from the Recognition section). Do not sprinkle MedCore, SERVIO,
  MedRec or Mulat Media stickers around other sections.
- **Tool logos are the stickers** (owner, 2026-12-01): the logos of the tools in his stack/24-tool row (Python, PostgreSQL, React,
  JavaScript, Git, GitHub, Supabase, Vercel, Cloudflare, Figma and the rest actually listed in the site) become die-cut logo
  stickers, like stickers on a developer's laptop. Use them in the Stack section (a full sticker sheet) and as the decorative
  stickers elsewhere (a few around the hero name, the odd one in other sections) instead of project stickers. Source official SVG
  marks (Simple Icons, CC0, or the vendor's press kit), self-host them in `assets/stickers/tools/` (never hot-link), keep their real
  brand colours on a white die-cut border (that is what real laptop stickers look like), and only use tools the site already lists.
- Header logo: **MCLEIN** (not MJO) as a small sticker wordmark, more unique than the hero letters (e.g. each letter a different
  die-cut shape, slightly overlapping, one letter peeling), still crisp and readable at 20-28 px tall.
- Drag physics: a **gentle release drops the sticker exactly where the pointer let go** (no drift, no slide, no settle offset). Only a
  real flick (release speed above a threshold, measured over the last ~60 ms of movement) throws it with momentum and friction.
  The landing never moves it sideways; a tiny press-down scale (1.03 to 1) is fine.
- Still in force from before: no thin fonts (min 400), no games, not "too much going on" (motion comes in moments, not everywhere at
  once), no code-as-copy, no location or clock, one copy action, never "With High Honors", native scrolling on desktop, iPhone Duo
  postures, Recognition/Training stay calm (their stickers may slap in once, nothing continuous).

## 2. Look
- Ground: light paper (`--paper: #EEF0F4`, `--paper-2: #F7F8FA`) with fine paper grain (the existing grain tile at low opacity).
- Inks: `--cobalt: #2448D8`, `--navy: #0E1A4F` (text, dark stickers), `--sky: #DDE5FF` (pale cobalt tint), `--ink: #0F1012` only for
  long body text if navy reads worse, `--orange: #FF4F00` (dots only).
- Type: the hero/sticker display face the prototype uses for letters (heavy, condensed) + Geist for text + Geist Mono for real data
  values only.
- Sticker anatomy (shared): flat fill, 6-10 px white die-cut border that follows the shape (use an SVG/outline or layered `drop-shadow`
  filters on a static element, not per-frame), one soft shadow (`0 6px 14px -6px rgba(14,26,79,.35)`), a slight random tilt
  (`--r` from -6deg to 6deg), optional peeled corner (a folded triangle), optional paper grain. Washi tape: translucent pale strips
  with ragged ends. Torn paper scraps: irregular edge via `clip-path` / mask.

## 3. Shared sticker system (contract every section uses)
- `styles/stickers.css`: `.stk` base; variants `.stk--cobalt`, `.stk--navy`, `.stk--paper`, `.stk--sky`, `.stk--outline`,
  `.stk--orange` (dots only); shapes `.stk--round`, `.stk--pill`, `.stk--burst` (award/starburst), `.stk--label` (rectangular label
  with die-cut border); `.stk--peel` (folded corner); `.tape` (+ `.tape--tl`, `.tape--tr`, `.tape--top`), `.scrap` (torn paper card);
  tilt via inline `style="--r:-3deg"`.
- `scripts/design/stickers.js` (ES module): `slapIn(elements, {stagger})` (scale 1.25 to 1 with a small squash, shadow grows in,
  used on scroll entry once), `peelOut(el)` and `peelIn(el)`, `makeTossable(el, {bounds, onDrop})` (the drop rule in section 1),
  `tidy(elements)` (animate back to the authored spots), plus auto-binding: `[data-stk-slap]` slaps in once on scroll entry,
  `[data-stk-toss]` becomes tossable on fine pointers and touch. Reduced motion: stickers appear in place, tossing still works but
  without throw animation.

## 4. Motion graphics per section (one strong moment each, then calm)
- **Preloader:** stickers slap onto the paper one by one spelling MCLEIN, the orange dot lands last, then the sheet slides up to the hero.
- **Hero:** improved sticker name; AdvanCare award sticker only; label and buttons as stickers/labels; no live dot.
- **Work:** keep the 3D ribbon (the signature), restyled into the sticker world: each project card is a large label/print with tape at
  the corners and the punched tool strip as a row of tiny round stickers; the read head becomes an orange sticker tab.
- **About:** text on taped paper scraps; the "What I do" items are pill stickers that slap in; one hand-placed arrow sticker.
- **Journey:** each entry is a taped note/polaroid on a cork-free paper wall, tape pieces snap on as they enter; dates are sticker labels.
- **Activity:** the calendar on a taped graph-paper scrap; stat cards as label stickers; numbers count once.
- **Stack:** tool names as a sticker sheet (die-cut sticker sheet with backing paper), the join highlight lifts stickers slightly.
- **Recognition / Training:** proof photos as taped prints with a burst sticker for each award; slap in once only.
- **Contact / Footer:** channel cards as label stickers; a huge MCLEIN sticker wordmark in the footer that you can peel (drag) a corner of.

## 5. File ownership for the v7 team
| Area | Owns |
|---|---|
| Sticker system + theme + header | `styles/stickers.css` (new), `scripts/design/stickers.js` (new), `styles/tokens.css`, `styles/base.css`, `styles/nav.css`, `scripts/core/nav.js`, `<head>` and `<header>` markup, one import line in `scripts/main.js` |
| Hero | `styles/hero.css`, `scripts/design/hero.js`, `scripts/core/gl.js`, hero markup, `prototypes/v6-hero/stickers/` |
| Preloader | `styles/loader.css`, `scripts/core/intro.js`, intro markup |
| Work | `styles/work.css`, `scripts/design/work.js`, Work markup |
| About & Journey | `styles/about.css`, `styles/journey.css`, `scripts/design/about.js`, `scripts/design/journey.js`, their markup |
| Activity & Stack | `styles/activity.css`, `styles/stack.css`, `scripts/design/activity.js`, `scripts/design/stack.js`, their markup |
| Proof, Contact, Footer | `styles/recognition.css`, `styles/training.css`, `styles/contact.css`, `styles/footer.css`, `styles/dialogs.css`, `scripts/design/contact.js`, `scripts/design/footer.js`, their markup |

`index.html` is shared: edit only your section's markup with small targeted edits, re-read before each edit. Preview server:
`node tests/serve.mjs <port>` (the owner's live preview is http://localhost:3333/). Do not commit; the lead commits.

## 6. Owner feedback, round 2 (2026-12-01, midday)
- "Add more animation or motion graphics" across the page and "add more creativeness": every section needs a memorable motion
  moment in the sticker language (slap, peel, tape tearing on, stickers tumbling into place, a sticker sheet being peeled), still
  smooth and never noisy; respect reduced motion.
- Hero: the "hi, I'm" note was hidden behind the "Open to data engineering internships" label: nothing may overlap the note or the
  name; polish the hero layout (balance, spacing, the label, buttons) at every size.
- Stack: the boxed, dashed-outline groups look like a dashboard; make it far more creative.
- Activity: "the contribution calendar is kinda shit looking": redesign it completely.
- Contact and footer: improve them, more creative.
- Journey "Now." entry: show a collage of the four projects it names (AdvanCare, MedCore, SERVIO, MedRec) as tilted, taped prints
  (the owner asked for this explicitly; it is the one allowed exception to "no project stickers outside Work").
- Header: the I in the MCLEIN sticker wordmark read as an O inside an oval; it is now a straight ticket (lead fixed). Keep letters
  readable: no letter may sit in a shape that turns it into another letter.

## 7. Owner feedback, round 3 (2026-12-01, evening)
Screenshots: `.brain/research/redesign-v6/refs/round3/` (`hero-annotated.png`, `stack-heading-current.png`,
`contact-lanyard-reference.png`, `contact-idcard-current.png`).
- **Preloader:** the centre MCLEIN must look exactly like the header MCLEIN wordmark (same letter shapes, colours, texture,
  die-cut outline). Remove the "MCLEIN JEI ONZA" text at the top of the preloader; keep only MCLEIN in the middle.
- **Header / footer / preloader:** one shared die-cut outline: the header wordmark's outline cut is the reference, and the
  footer wordmark and preloader use the same cut. Header nav tabs are centred in the bar.
- **Hero (see hero-annotated.png):** move the "Open to data engineering internships" label to the top right (where
  "BSCS · Data engineering" was); remove the "BSCS · Data engineering" label; spread the composition out and use the empty
  space on the left and right; the 24-tool Toolchain row gets a custom hover cursor showing the tool's name, like the
  rotating "View" cursor on the Work section (`view-cursor` in `scripts/design/work.js`).
- **About:** improve the visual design; be more creative.
- **Activity:** remove the calendar's own scrolling (it scrolls inside its box); it must fit with no inner scroll.
- **Stack:** scale it down to about one screen (100vh). Put the heading inside the board itself in the hero's sticker-letter
  style, with a shorter phrase than "Five tables, one schema." The current board is "shit and redundant": languages and
  tools become logos only (no text labels on them), skills become multicolour post-it notes, and the pins get more depth
  and variety.
- **Contact:** the visual design and layout are still lacking and boring. Replace the taped name scrap
  (contact-idcard-current.png) with a floating ID card on a lanyard (contact-lanyard-reference.png) carrying the owner's
  photo, and give the website stats (visits/likes) a better visual.
- **General:** remove the floating tool-logo stickers dropped in random places (hero corners, Work, About, Journey, Contact,
  footer) and replace them with more visually appealing decorative stickers (the Stack board and the hero Toolchain row keep
  their logos). Give the display/sticker text texture variety: fading, scratches, missing pieces, peeling, worn print.

## 8. Owner feedback, round 4 (2026-12-01, night)
- **Collage headings everywhere:** the owner loves the About heading ("STUDENT first, BUILDER always, now learning HOW DATA
  FLOWS."): a few key words as die-cut Anton sticker labels (navy filled, cobalt outline-on-white, cobalt filled with a
  peeled corner), with worn speckle/scratch texture, mixed with plain Geist words. Apply the same treatment to the other
  section headings (Work, Journey, Activity, Recognition, Training, Contact).
- **Contact, round 2:** still "looks shit": improve layout and visuals; the whole section fits 100vh (150vh at most) on
  desktop. The tear-off email ticket is not what he had in mind and the different-colour (cobalt) stub looks bad: one
  material, one colour family, a real perforated paper ticket. The four channel cards (GitHub, LinkedIn, WhatsApp, Gmail)
  use the owner's four social logos as their postage stamps.
- **Name letter textures:** "different textures on the letters of my name" means real physical sticker materials per letter,
  like a sticker-effects preset sheet: standard matte paper sticker, lightly damaged, torn up (white paper showing through
  tears), scuffed-up old sticker, folded/peeled corner showing the white back, grungy weathered hand-painted street-sign
  stickers (speckle, dirt, chipped white border, scribbles), and embroidered patches (thread texture, stitched border).
  Each letter of MCLEIN JEI ONZA (hero) and of the MCLEIN wordmark (header/preloader/footer) gets its own material while
  staying cobalt/navy/white and readable. Textures may be generated with Gemini image generation; every image shipped must
  be WebP, sized for the web.
