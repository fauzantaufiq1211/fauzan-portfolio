# PRD.md: Fauzan Taufiq Portfolio (`fauzantaufiq.id`) - Revamp 2

* **Status:** Locked v2.0 (Decisions Q1-Q9 Resolved, Ready for Execution)
* **Owner:** Muhammad Fauzan Taufiq (`contact@fauzantaufiq.id`)
* **Target Workspace:** Antigravity in Visual Studio Code
* **Licensing:** Dual-Scope (`package.json`: `"private": true`, `"license": "SEE LICENSE IN LICENSE"`; source code under `AGPL-3.0-only` in `LICENSE-CODE`; personal content, branding, copy, and media `All Rights Reserved` in `LICENSE-CONTENT`)

## 1. Product Goal & Audience
`fauzantaufiq.id` is a personal portfolio and project showcase for Muhammad Fauzan Taufiq, a Digital Creative Specialist and Social Media Strategist. Revamp 2 sharpens visual storytelling, scroll ergonomics, and portfolio presentation without regressing the performance, low Supabase egress, or accessibility foundations built in Revamp 1.

Primary readers:
* Hiring managers evaluating creative execution and analytical rigor.
* Creative directors and brand managers reviewing multi-channel campaign systems.
* Prospective freelance clients verifying turnaround, scope, and contact options.

## 2. Current Technical Baseline (Revamp 1)
Preserve the existing modular architecture:
* **Frontend:** Static Vanilla HTML, CSS, and ES Modules built via `scripts/build.mjs` into `dist/`.
* **Typography:** `Archivo` (display) + OS-aware `-apple-system` / `SF Pro Text` / `Inter` (`Archivo:wght@600;700;800`, `Inter:wght@400;500;600`).
* **Hosting & Edge:** Vercel static deployment behind Cloudflare DNS with SSL Full (Strict) and CSP headers in `vercel.json` (`img-src` locked to `'self' data: blob: https://mrxttnlcpoixnvhngvtw.supabase.co`).
* **CMS & Auth:** Supabase database (`portfolio_sections` including `metrics jsonb`, `portfolio_items`, `experience`, `education`, `competencies`, **`public.messages`** via `DB_TABLES.MESSAGES`), Supabase Auth (Email + Password + mandatory TOTP 2FA at `aal2`, `sessionStorage` tab-scoped persistence with 1-hour idle timeout, single email allowlist `admin@fauzantaufiq.id`, Magic Link removed), and Storage bucket ID **`portfolio-images`** (referenced via `STORAGE_BUCKETS.PORTFOLIO_IMAGES`; `STORAGE_BUCKETS.STATIC` constant remains defined).
* **Admin Panel:** Retained at subpath `fauzantaufiq.id/admin` (`admin.html`). Do not migrate to `dashboard.fauzantaufiq.id`.
* **Static Assets:** Stored locally under `/images/` (`profile-fauzan-cutout.webp`, `879x825`, `44,302 bytes` / ~43.3 KB; `logo-original.svg`; `logo-white.svg`; `/images/icons/*`) and `/files/cv-fauzan-taufiq.pdf` to keep Supabase static egress at zero.
* **Admin Utilities:** Build-time sharded worldwide city index (`scripts/build-cities.mjs` -> 27 shards in `data/cities/` and `dist/data/cities/*.json`), lazy-loaded by `js/admin/city-picker.js` (with `AbortController` cleanup and `Escape` dismissal), worldwide dial-code index (`scripts/build-dial-codes.mjs` -> `data/dial-codes.json` and `dist/data/dial-codes.json`), plus zero-dependency sanitized rich editor (`js/admin/rich-editor.js`, with `selectionchange` sync and `Escape` link-bar dismissal).
* **Analytics:** Serverless `api/analytics.js` using RS256 Google OAuth without heavy SDKs (`VERCEL_API_TOKEN`, `VERCEL_PROJECT_ID`, optional `VERCEL_TEAM_ID`; documented without secrets in `.env.example` and `README.md`).

## 3. Revamp 2 Scope (Locked Decisions Q1-Q9)

### In-Scope Features
1. **Design System Reconciliation (Q6):** `rules/DESIGN.md` + `css/tokens.css` are the single source of truth; sync FigCraft MCP (`fauzan-portfolio-design-system`) to match them (remove em dashes, update `v2.0` / `ENERGY 2`, update employer name, add `#5e2611` / `#4d1f0e` / `#f29e7a` / `#3a3a3c` / `#858585`).
2. **Smooth Scroll Engine (Q2: Option B):** Install and locally vendor lightweight `lenis` (`js/vendor/lenis.js` via `scripts/vendor.mjs`, zero third-party CDN). Enabled on fine-pointer desktop across both `index.html` and `/admin` (`respectReducedMotion: false`, `syncTouch: false`); coarse/mobile pointers use a cancellable rAF anchor scroll helper (`html.has-custom-smooth-scroll { scroll-behavior: auto !important; }`). Add `data-lenis-prevent` on modals, `.city-listbox`, and `.rich-editor-surface`. Pair with `rAF`-throttled passive scroll listeners and navbar compositor optimization.
3. **Palette-Aware Custom Scrollbar & Progress Bar (Q3: Option B):** Theme scrollbars with `scrollbar-color` / `scrollbar-width` plus `::-webkit-scrollbar` fallback driven by `IntersectionObserver` updating `html[data-scroll-zone="hero" | "dark" | "light"]`, verified >= 3:1 non-text contrast on every surface, paired with a `3px` top reading progress bar (`transform: scaleX(...)`) for macOS/iOS overlay scrollbar parity.
4. **Hero & Marquee Elements (Q5, post-Revamp 2 polish):**
   * *(a) Removed post-Revamp 2:* Low-opacity hero display watermark (`VISUAL SYSTEMS`) removed for an uncluttered studio hero.
   * *(b) Removed post-Revamp 2:* Floating hero info card removed so the studio portrait and headline stay clear.
   * *(c) Active:* Crossed section-divider marquee between the Hero Studio Band and Featured Campaign Spotlight (text-free tilted `#b54f26` back ribbon behind straight `#000000` front bar), paused on hover/focus-within and slowed to a calm `48s` drift under `prefers-reduced-motion: reduce`.
   * *(d) Rejected:* 3-phase horizontal process timeline is excluded.
5. **Portfolio Presentation & Lightbox (Q8: No Added Columns):** Featured campaigns and client archive sections render exclusively from existing `portfolio_sections` (`title`, `tagline`, `description`, `badge`, `metrics`) and `portfolio_items` (`works`) columns, opening deliverables directly in `#lightbox-dialog` or `#document-dialog`.
6. **Employer Display Name (Q4):** Standardize public/admin display labels and FigCraft copy on **`Chemistry Indonesia`** (sourced via the `experience` table dropdown in `/admin`) while keeping existing Supabase slug primary keys (`brandoctors`, `brandoctors-2`, `brandoctors-3`) intact.
7. **Bundled `audit-003` Carry-Over Fixes (Q7: All Bundled):**
   * `rAF`-throttled scroll handler in `js/public/main.js` and reduced layout-property transitions / GPU layer hints on `.site-header` in `css/layout.css`.
   * Dark modal button border contrast fix (`.modal-dialog--dark .lightbox-control-btn` border upgraded from `#6e6e73` [`2.49:1` on `#333333`] to `--color-border-control-dark-elevated: #858585` [`3.42:1` on `#333333` / `4.56:1` on `#1d1d1f`]).
   * Safari PDF fallback markup in `#document-dialog` and `js/public/modal-lightbox.js` (visible action strip outside `<object>` so Safari/iOS always has an accessible "Open PDF in New Tab" control even if WebKit shows `"No preview available"`).
   * Tokenize remaining hardcoded CSS hexes (`#4d1f0e`, `#5e2611`, `#3a3a3c`, `#858585`) in `css/tokens.css` and remove minor inline `style="..."` attributes in `js/admin/crud-profile.js` and `js/admin/inbox.js`.
   * `de-ai-ify` copy cleanup pass across public UI strings (zero em dashes, zero buzzwords).
8. **CV PDF (Q9):** Leave `files/cv-fauzan-taufiq.pdf` untouched; only improve the `#document-dialog` Safari fallback UI.

### Already Resolved Prior to Revamp 2
* `vercel.json` `img-src` third-party domains removed (`wikimedia`, `uxwing`, `medium.com`).
* Touch targets >= `44px` on `.rich-toolbar-btn`, `.rich-link-input`, `.toast-dismiss`, `.period-ongoing-row`.
* Top-state `.nav-toggle` border contrast (`rgba(255,255,255,0.88)` = `4.33:1` on `#b54f26` / `5.88:1` on tinted fill) and `.rich-editor:focus-within`.
* `city-picker.js` `AbortController` cleanup, `Escape` popover dismissal, and `rich-editor.js` `selectionchange` sync.
* `profile-fauzan-cutout.webp` size (`44,302 bytes`, `879x825`) and `.hero-media` flex alignment.
* Single `"Last synced"` label (`#overview-infra-synced`) and clean `README.md` (zero mojibake, valid links).

### Out-of-Scope (Explicitly Rejected)
* Replacing the brand palette with Ref 01 (`#F63E04` / `#0A0A0A` / `Sora` / `Geist`) or Ref 02 (forest green / mustard yellow).
* Skill percentage meters (`Figma 98%`, `Sketch 92%`) without verifiable methodology.
* Stacked hero floating pills, rotating `HIRE ME` stamp, or repeated marquees across every section.
* 3-phase horizontal process timeline (Q5d declined).
* 3-column pricing table, blog archive, newsletter subscription footer, and generic FAQ templates.
* Light/dark theme switcher on the public site.
* Subdomain migration for `/admin`, framework migration (Next.js/Astro), or adding Supabase columns (Q8).

## 4. Resolved Decisions Log (2026-12-22)
* **Q1 (`antislop` Mode):** Mode 1 (During planning and execution).
* **Q2 (Smooth Scroll Engine):** Option B (Desktop-only vendored Lenis + `rAF`/`passive` perf fixes + `data-lenis-prevent`) *(superseded by post-Revamp 2 polish: Lenis runs on fine-pointer desktop for both public and `/admin` with `respectReducedMotion: false` and `syncTouch: false`, paired with cancellable rAF anchor scroll on mobile)*.
* **Q3 (Scrollbar Behavior):** Option B (`IntersectionObserver` `data-scroll-zone` switching between `hero`, `dark`, `light` + top reading progress bar).
* **Q4 (Employer Legal Name):** `Chemistry Indonesia (PT Kemala Indonesia Tridaya)` *(superseded by post-Revamp 2 polish: standardized on `Chemistry Indonesia`, sourced via `/admin` `experience` dropdown)*.
* **Q5 (Conditional Ref Elements):** `a` (hero watermark), `b` (1 compact floating info card), `c` (1 marquee strip). `d` excluded *(superseded by post-Revamp 2 polish: watermark `a` and floating info card `b` removed; crossed section-divider marquee `c` retained)*.
* **Q6 (FigCraft MCP Sync):** `rules/DESIGN.md` + `css/tokens.css` as single source of truth; sync FigCraft MCP to match.
* **Q7 (`audit-003` Carry-Over):** All open items bundled.
* **Q8 (Portfolio Data Source):** No added columns; render from existing `portfolio_sections` / `portfolio_items` fields.
* **Q9 (CV PDF):** Leave `files/cv-fauzan-taufiq.pdf` untouched while fixing Safari fallback.

## 5. Content & Data Integrity Rules
* Zero fabricated metrics, dates, client quotes, or award lists. Verified metrics remain tied to Supabase `portfolio_sections.metrics`:
  * Wellfest 2025 (`brandoctors-2`): `261,000+` Festival Visitors Reached, `20+` Digital & Environmental Assets.
  * BPOM RI (`brandoctors`): dynamic `section.works.length` Multi-Format Campaign Visuals, `3 Channels` (Feed, Story, Web Banner).
  * HAI FEST 2025 (`brandoctors-3`): `National` CKG & SATUSEHAT Scope, `4 Systems` (Stage, Wayfinding, Credential Collateral).
* **Education Scope:** Retain Supabase-driven `Education` records (CV lists `BINUS University`, `GPA: 3.67`, and `Brawijaya University`; `PRD` respects whatever live Supabase rows contain, with optional `score_value`).
* **Copywriting Standard:** Pass `de-ai-ify` rules (target score >= `8/10`). Zero em dashes, zero `Lorem ipsum`, and zero AI buzzwords (`Seamless`, `Cutting Edge`, `Powerful`, `Ultimate`, `Revolutionary`, `Elevate`, `Unlock`).
* **Reference Contamination Block:** Do not copy any text, brand names (`Paywell`, `CRAINS DENTAL`, `WARK MOSAIC`, `Olivia Smith`), duplicated persona bullets, or erroneous hex codes (`Black Defoliate #F63E04`) from reference PDFs.

## 6. Non-Functional Requirements & Acceptance Criteria
* **Performance:** Self-hosted bundles via `scripts/build.mjs` + `scripts/vendor.mjs`; hero cutout uses `fetchpriority="high"` without `loading="lazy"`; below-the-fold media uses `loading="lazy"` and `decoding="async"`.
* **Scroll Smoothness:** Scroll listeners use `{ passive: true }` and `requestAnimationFrame`. Lenis disabled on touch and `prefers-reduced-motion: reduce`; modal `<dialog>` scrolling and `Ctrl+F` continue working.
* **Accessibility (WCAG 2.x AA):** Normal text >= `4.5:1`, large text (`18px+`) >= `3.0:1`, non-text UI components (scrollbar thumb, button borders, focus rings) >= `3.0:1`. All controls >= `44px x 44px` tap target, keyboard operable (`Tab`, `Shift+Tab`, `Enter`, `Space`, `Escape`), visible `:focus-visible` ring.
* **Responsive Matrix:** Zero horizontal overflow across `375px`, `768px`, `820px`, and `1440px`.
* **Security & CSP:** Zero inline event handlers, zero unescaped `innerHTML`, strict `DOMParser` sanitization on SVG uploads, `sanitizeRichText` / `sanitizeUrl` on rich text and links, zero credentials in committed files.
* **Browser Verification:** Chromium (build + headless/live checks), plus manual verification checklist for Firefox and Safari (macOS/iOS `#document-dialog` PDF preview and overlay scrollbar parity).
