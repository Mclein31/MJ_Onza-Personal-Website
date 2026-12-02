---
type: todo-list
title: Personal Website Tasks & Backlog
project: Personal Website
tags:
  - todo
  - backlog
last_updated: 2026-12-01
---

# 📋 Personal Website — TODO & Task Tracker

## 🔴 Open
- [ ] Real-device iPhone Duo check for v7 "Sticker" across all three postures (folded `466×678`, unfolded portrait `626×890`, unfolded landscape `890×626`): verify sticker slap-in, drag/drop physics, Work ribbon/wheel, and layout.
- [ ] Update the Playwright tests (`tests/`) for v7 (single light theme with no dark-mode toggle, sticker hero replacing the WebGL ETL field, updated selectors and motion checks) and run the suite.
- [ ] Regenerate `assets/images/og-image.jpg` from the new v7 sticker hero and update `og:image:alt` and `twitter:image:alt` in `index.html`.
- [ ] Decide whether to delete the unused `scripts/core/gl.js` and `assets/images/hero-field-*.svg` files (and whether `prototypes/v6-hero/` stays in the repo or `.vercelignore`).
- [ ] Commit and deploy v7 "Sticker" to Vercel once tests, OG preview, and real-device checks pass.
- [ ] Confirm FormSubmit delivers to the new contact address `mcleinjeionza06@gmail.com` (changed 2026-11-14 in
  `d36e90f`; FormSubmit requires a one-time activation per address before AJAX submissions arrive).
- [ ] Confirm SERVIO and MedRecord (`MedRec`) project years with the owner (Work index and spec sheets currently show `2026` for all five projects based on the Journey; noted in `W2.md`).
- [ ] Real-device check on the owner's foldable iPhone Duo across all three postures (folded `466×678`, unfolded portrait `626×890`, unfolded landscape `890×626`), including real-GPU frame rate of the 1,400-point hero WebGL field (tested only in Playwright WebKit emulation so far).
- [ ] Replace or re-export `assets/images/journey-portrait.webp` and `assets/images/avatar.webp` on a neutral or darker background (or with transparency): their white backgrounds glare in dark mode (`QA-M.md`).
- [ ] Decide whether `prototypes/` (`direction-a`, `direction-b`, `direction-c`, `skeleton`) ships or is removed before deployment.
- [ ] Vercel domain settings: change the `onzamj.vercel.app` redirect from temporary 307 to permanent 308 (still 307
  on 2026-11-28, path preserved). Owner action in the Vercel dashboard: a `vercel.json` rule cannot override a domain-level redirect. See [SEO_SETUP.md](SEO_SETUP.md).
- [ ] Reinspect the homepage in Search Console for "URL is on Google"; monitor name-search queries.
- [ ] Set the canonical site URL on the owner's GitHub and LinkedIn profiles (SEO identity reinforcement).
- [ ] Keep featured project links and demo screenshots synchronized with recent code releases.
- [ ] Optional: real AdvanCare staff-console screenshot; recapture MedRec at native resolution like the other decks.

## 🟡 Medium Priority
- [ ] Add a blog / tech articles section linking to published pieces. Not built: no published articles exist in the repo to link to (audit 2026-11-28). Needs real article URLs from the owner.

## 💡 Future Ideas
- [ ] ~~Embed interactive mini-games~~ rejected by the owner 2026-11-24 (no interactive games). A non-interactive WebAssembly canvas demo is only worth doing if the owner asks.

## ✅ Done
- [x] **Audit of the 2026-11-24 Jarviee-labelled commits** (2026-11-28). All three changed only `.brain/AGENT_RUNS.md`. `68f3be1` (308 redirect): not done, `onzamj.vercel.app` still returns 307; it is a Vercel dashboard setting, so nothing was added to `vercel.json` (open item above). `196f677` (scroll animation polish): the work does exist, in the commit just before it, `89a9fac` (reveal stagger and touch trigger line in `reveal.js`, longer touch rise in `base.css`, active Journey step in `journey.css`). `8800baa` (blog section): not built, still open above.
- [x] Social preview check (2026-11-28): `og-image.jpg` was out of date (older, fainter dots; intro not right-aligned) and was regenerated with `QA-OG3/render-og.mjs`. `og:image:alt` and `twitter:image:alt` still describe it, unchanged. JSON-LD `dateModified` and sitemap `lastmod` set to 2026-11-28.
- [x] Optional cleanup: `js/cursor.js` still runs although `.cursor` is hidden, and `scroll.js`/`ui.js` keep hooks for
  removed manifesto, timeline, award-scaling, trait-deck and tilt markup (both old directories superseded/removed in v5).
- [x] Review v3, commit, merge and deploy (2026-10-25).
- [x] Confirm hackathon wording ("I built the software side…"): McLein built the software; the team coach delivered the pitch. Journey reworded to match.
- [x] Dates for Student Journalist / Student Leader awards: both given at graduation, June 2022 (same as With High Honors).
- [x] Optimize award certificate image file sizes (v3: ~46MB → ~9MB; WebP conversion 2026-11-02: 9.4 MB → 4.0 MB).
- [x] ~~Command palette (`Cmd+K` / `Ctrl+K`)~~ — built in v3, removed 2026-10-25 at the owner's request.
- [x] Domain moved to `mcleinjeionza.vercel.app`; canonical/OG metadata updated (2026-11-02, live).
- [x] Name-search SEO: JSON-LD, robots.txt, sitemap.xml, Search Console verification, sitemap submission and indexing request (2026-11-02 to 2026-11-03).
- [x] Gallery refresh at native resolution; Cipher Shift removed (2026-11-04).
- [x] First Journey slide replaced with "Started coding" (2026-11-14, live).
- [x] ~~Add sound effects toggle~~ — obsolete: interface sounds shipped 2026-11-01 and the owner removed the mute control on 2026-11-02.
- [x] ~~Hero floating icons reach the screen edge on phones (up to 412px on a 412px screen)~~ — obsolete: the floating icons became a full-width carousel inside `.hero__zone` (2026-11-01).

### Design Audit Backlog (2026-10-25 — Impeccable · Emil Kowalski · Taste skills + Playwright)
All items fixed 2026-10-25; suite was green (54 pass) at the time. 🧪 = check in `npm test`.
- [x] 🧪 Muted text `--ink-3` contrast → dark `#878a83`, light `#62655f` (≥4.5:1 on every surface). Project index badge background 0.55 → 0.7. (Values from the v3 palette; tokens have since changed.)
- [x] 🧪 Stats pill covered buttons on phones → sits in the footer's last row ≤860px (still floats/drags on desktop).
- [x] 🧪 First visit name readable at ~3.3s → ~2.1s (clock-timed 750ms preloader, hero rises under the wipe, 700ms rise / 30ms stagger).
- [x] 🧪 `og:image` → absolute `assets/images/og-image.jpg` (1200×630 current hero, CTA row hidden); added canonical, og:image size/alt, `twitter:card`.
- [x] 🧪 Gallery dots → 24×24 buttons with the 6px dot drawn by `::before`.
- [x] 🧪 Gallery/film tracks focusable with ←/→ (`arrowKeys()` in `util.js`); calendar scroller focusable only while it overflows; trait deck back cards `inert`; like button name now includes its visible count.
- [x] 🧪 "Hover" copy → "Tap" on touch screens (`.on-hover` / `.on-touch`); schema rows join on tap.
- [x] Reduced motion now limits `transition-property` to opacity/colour (was 0.01ms on everything, which also collapsed the footer wordmark to ~1px on phones).
- [x] Fonts self-hosted (`css/fonts.css`, `assets/fonts/*-v*.woff2`, latin/latin-ext + Geist Mono symbols2); no Google requests, DOMContentLoaded ~250ms → ~100ms.
- [x] Photo strip kept as a marquee (owner didn't pick; default) but pauses off screen, on hover and on keyboard focus. Make it static if preferred.
- [x] Motion polish: all 35 `:hover` rules gated by `(hover: hover)`; nav dot starts at scale 0.5 + fade; calendar cells at 0.9; UI transitions (hover, nav, menu, theme icon, toast, deck, dialogs) → 240ms. Entrances (preloader, hero, reveals, calendar fill, theme crossfade) unchanged.
- [x] Nav bar now hides only on visitor-driven scrolls (wheel/touch/scroll keys); anchor jumps, ⌘K and layout shifts never hide it.
- [x] Work section track aligned to the content column (first card under the heading, last card on the right edge); "scroll →" kept clear of the stats pill.

## Suggested improvements (research 2026-11-28)
Found in the 2026-11-28 pass and not done.

**Needs an owner decision**
- [ ] The GitHub repository is public, so `.brain/` and `PersonalPortfolio/` (agent prompts, notes) are readable there even after `.vercelignore` takes them off the website. Make the repo private, or move those folders out of it.
- [ ] After the next deploy, confirm `/.brain/TODO.md`, `/PersonalPortfolio/...` and `/tests/serve.mjs` return 404 (all returned 200 on 2026-11-28).
- [ ] `prototypes/` is publicly served too (`/prototypes/direction-a/` returns 200). If it should stay in the repo but not ship, add `/prototypes` to `.vercelignore`.
- [ ] About 13 MB of files in `assets/` are referenced by no page but are still served: original portraits (`assets/Logo/mclein-*.png`, `profile*.{png,jpeg}`), removed award and training photos, the old Hedvig font. Move originals out of the site and delete the rest.
- [x] Journey (`89a9fac`): inactive entries sit at `opacity: 0.62`, which drops text contrast to about 2.5:1 (place labels) and 3.0:1 (body) in light mode with motion on (axe serious). Dim less, or dim only the marker. Changes the look. (2026-11-28: replaced `opacity: 0.62` with `--ink-3`/`--ink-2` color dimming in `styles/journey.css`, ≥5.0:1 contrast).

**Small technical follow-ups**
- [x] Gallery tracks are `<ul role="none" tabindex="0">` with `role="group"` slides (axe minor: `presentation-role-conflict`, `aria-allowed-role`). Switching to `div`s would fix it; touches markup for all five galleries. (2026-11-28: switched all 5 galleries in `index.html` to `div`).
- [x] Add a square, opaque `apple-touch-icon` (the 192px favicon is circular with transparent corners, so it is not a good home-screen icon as is). (2026-11-28: added 180×180 opaque `assets/Logo/apple-touch-icon.png` and linked in `index.html` and `404.html`).
- [x] `assets/images/projects/medrec-*.webp` have no `srcset`; `trainings/dti-yep-certificates.webp` (256 KB) is the heaviest image loaded and could be re-encoded. (2026-11-28: added `800w`/`1600w` variants + `srcset` for `medrec-{1,2,3}` and `800w`/`1200w` variants + re-encoded `dti-yep-certificates.webp`).
