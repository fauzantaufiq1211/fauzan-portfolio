# DESIGN.md: Fauzan Taufiq Portfolio (`fauzantaufiq.id`) - v2.0

## 1. Identity, Design Read & Dials
* **Design Read:** Reading this as: editorial personal portfolio and project showcase for hiring managers, creative directors, brand managers, and freelance clients, in a high-contrast monochrome editorial language anchored by a single terracotta studio accent, dial `ENERGY 2 / RHYTHM 3 / MOTION 2`.
* **Theme Lock:** Light primary canvas (`#f5f5f7` / `#ffffff`) punctuated by deliberate dark sections (`#1d1d1f` / `#000000`) and a dominant terracotta studio hero (`#b54f26` radiating through `#963f1c` and `#5e2611` to `#1d1d1f`). No public light/dark theme toggle.
* **Dials:**
  * **ENERGY 2 (Balanced):** Distinct terracotta presence, crossed section-divider marquee transition (text-free tilted `#b54f26` back ribbon behind straight `#000000` front bar), smooth fixed-to-floating header morph with single gliding desktop pill indicator, and bold display typography without neon glows, rainbow gradients, or pill clutter.
  * **RHYTHM 3 (Asymmetric & Varied):** Alternate grid ratios, content density, and surface polarity (`Terracotta Studio` -> `Crossed Marquee` -> `Wide Dark #1d1d1f` -> `White #ffffff` -> `Light #f5f5f7` -> `Onyx #000000`). Never stack identical centered card grids consecutively.
  * **MOTION 2 (Purposeful):** Directional OS-motion-bypass scroll-reveal (`44px` vertical `660/760ms` on desktop, alternating `+/-38px` horizontal `620/700ms` on mobile `<= 859px`), cross-OS Lenis on fine-pointer desktop (`index.html` and `/admin`) plus cancellable rAF scroll on mobile, rAF-gliding `.admin-tab-indicator` (`280ms`) & `.admin-view` (`220ms`), top reading progress bar (`scaleX`, desktop `>= 860px`), fixed-to-floating `.site-header-bar` morph with logo crossfade and cursor-following desktop `.nav-indicator`, marquee slowed to `48s` calm drift under `prefers-reduced-motion: reduce` (not disabled) and paused on hover/focus, and hero CTA hover lifts under `prefers-reduced-motion: no-preference`.
* **Identity Motif (`R-31`):** Rounded `FT` monogram geometry echoed by capsule action buttons (`980px`) and crisp `1px` architectural hairline rules across flat surfaces.
* **Major Design Rationales (`R-31`):**
  * **Color (`#b54f26` + monochrome):** Single warm brand accent differentiates a creative portfolio from cold SaaS templates while preserving neutral gallery framing for colorful client work.
  * **Typography (`Archivo` + OS-aware `-apple-system` / `Inter`, `R-06`):** `Archivo` anchors editorial display headings with clean grotesque authority, while prioritizing `-apple-system` and `SF Pro Text` delivers native Apple typography with zero font-download delay and `Inter` maintains cross-OS metric parity on Windows, Android, and Linux.
  * **Flat Hierarchy:** Elevation uses surface polarity shifts (`#f5f5f7`, `#ffffff`, `#1d1d1f`, `#000000`) and `1px` borders instead of floating drop shadows so portfolio imagery stays the focal point.
  * **Uncluttered Studio Cutout Hero & Single-Line Mobile CTAs:** Frameless portrait rests flush behind the section-divider marquee on both desktop and mobile (`<= 768px` order: Heading -> Body -> 2-col CTAs -> Portrait -> Marquee). Shortening the primary CTA to `View Projects` keeps both `View Projects` and `Start a Project` on one clean line at `375px` and `390px`.
  * **Section-Divider Marquee (Desktop & Mobile Motion Parity):** A straight `#000000` front marquee bar (`#f5f5f7` text + geometric 8-point radial `#b54f26` `*` icons, 4 repeated pairs per `.marquee-group`) sits inside `.marquee-stage` over a text-free tilted `#b54f26` back ribbon (`-2.4deg` desktop / `-3.6deg` tablet / `-5.5deg` mobile). The marquee scrolls continuously across desktop and mobile (`34s` normal, slowed to a calm `48s` drift under `prefers-reduced-motion: reduce` while exempting `.marquee-viewport` from the global reset), and pauses immediately on `:hover` or `:focus-within`.
  * **Single 16-Word Contact Statement, Worldwide Dial-Code Picker & Single-Rule Profile Links (`R-08`, `R-27`, `R-32`):** Merging `.contact-lead` into a single 16-word `#contact-heading` removes redundant intro prose beside the unboxed `#161618` form; `#contact-phone` pairs a build-time `/data/dial-codes.json` picker (~250 countries from `@countrystatecity/countries` using crisp ISO-2 text labels instead of broken Windows flag emojis, smart international paste detection, and ITU-T E.164 7-to-15-digit validation). Mobile (`<= 768px`) centers contact metadata and puts `LinkedIn`, `Behance`, and `Instagram` on one horizontal row (`>= 44px` tap targets), with zero text underlines and a `2px solid #ffffff` `:focus-visible` ring.
  * **Desktop-Only Reading Progress Bar (`R-03`):** Hiding `.reading-progress` and skipping `--scroll-progress` writes at `<= 859px` removes top-edge visual noise and unnecessary scroll style mutations on mobile viewports while preserving desktop (`>= 860px`) scroll position tracking.
  * **Cross-OS Smooth Scroll Override & Hardened Headers (`R-19`, `R-31`):** Fine-pointer desktops run Lenis (`smoothWheel: true`, `syncTouch: false`) and coarse-pointer/mobile anchor jumps run a cancellable cubic ease-out `requestAnimationFrame` helper (`html.has-custom-smooth-scroll { scroll-behavior: auto !important; }`) so OS animation flags never snap anchor scrolling, while `vercel.json` enforces COOP (`same-origin-allow-popups` public / `same-origin` admin), CORP (`same-origin`), expanded `Permissions-Policy`, `object-src 'none'`, and `upgrade-insecure-requests`.
  * **Admin Topbar Clarity (`R-29`, `R-31`):** Rendering `#admin-user-email` as boxless, borderless `#a1a1a6` text on `#1d1d1f` (`6.54:1` WCAG AA) confirms the signed-in session without pill clutter, while styling `Sign Out` with the existing semantic error fill (`#b3261e`, `#ffffff` text `6.54:1`, `#e06c65` border) separates session termination from `View Public Site`.
  * **Admin Smooth Scroll (`R-31`):** Reusing fine-pointer vendored `Lenis` (`respectReducedMotion: false`), a cancellable rAF scroll helper for mobile/coarse pointers, and `ResizeObserver` height syncing keeps `/admin` tables and expanding accordions smooth across OS motion flags while preventing scroll hijacking inside modals, city listboxes, and rich-text editors.
  * **Directional Scroll-Reveal Motion (`R-31`):** Bottom-to-top desktop reveals (`44px`, `760ms`, `-14%` bottom inset) and alternating left/right mobile reveals (`+/-38px`, `700ms`, `-10%` bottom inset inside `.section { overflow-x: clip }`, triggered via `threshold: 0.01` and one-rAF `.is-visible` buffering) are progressively armed behind `html.reveal-ready` so static sections remain visible if JS fails, without stalling tall blocks or delaying Hero LCP.
  * **Single-Instance PDF Download Fallback (`R-31`, `R-38`):** Hiding `#document-download-link` in `.modal-header` whenever `#document-fallback-card` renders removes duplicate download actions on Safari/mobile while matching labels (`Download PDF Resume` vs. `Download PDF`) to the active file.
  * **Zero-Specificity Reset Link Underlines (`R-31`, `R-32`):** Wrapping global `css/reset.css` link hover/focus underline rules in `:where()` and excluding contact links keeps `.contact-email-link` on one static `2px` underline (`6px` offset) that shifts only color to `#b54f26` (`4.11:1` on `#000000`) on hover without thickness or offset jumps.
  * **rAF-Gliding Admin Sidebar Indicator (`R-31`):** Interpolating `.admin-tab-indicator` (`280ms` cubic ease-out) and view entrances (`220ms`) via `requestAnimationFrame` keeps tab feedback smooth even when OS reduced-motion settings compress CSS transitions, with `#ffffff` active text over `#b54f26` (`5.11:1` WCAG AA).
  * **Desktop Gliding Header, Static Mobile Header & Draggable OS 27 Liquid Glass Bottom Nav (`R-10`, `R-31`):** Desktop (`>= 860px`) keeps the fixed-to-floating `.site-header-bar` morph and single gliding `.nav-indicator`. On mobile (`<= 859px`), `.site-header` stays statically positioned at the hero top (`position: absolute`, never morphs on scroll), cutting mobile `backdrop-filter` count to 1 element: the draggable Liquid Glass `.mobile-bottom-nav` (`rgba(245, 245, 247, 0.72)`, `blur(20px) saturate(190%)`, sliding white glass `.mobile-bottom-nav-lens` with `#963f1c` active/scrubbed label `>= 6.37:1` over dark glass and `6.88:1` over light glass) docked inside an `18px` Safari-safe bottom offset.
  * **Proportional Mobile Nav Flex Sizing & Morphing Lens (`R-03`, `R-31`):** Using content-proportional flex tabs (`flex: 1 1 auto`), hidden `data-label` semibold width reservation, and piecewise linear width interpolation on `.mobile-bottom-nav-lens` gives longer labels like `Experience` balanced horizontal breathing room inside the `980px` capsule without neighbor jitter or edge clipping on drag.
  * **Wide Spotlight (12-Column Editorial Bento Grid, `R-05`, `R-31`) & Anti-Orphan Experimental Archive:** Expanding `#work` and `Experimental & Identity Archive` (`#archive-experimental-container`) to `.container--wide` (`min(94vw, 1520px)`) aligns visual showcase widths across sections; pairing mixed portrait and landscape campaign deliverables on asymmetric 12-column editorial tracks (`4+8` / `8+4`, `6+6`, `4+4+4`) supports `RHYTHM 3` with zero empty gaps and no 100%-wide consecutive landscapes, while `Experimental & Identity Archive` packs cards into centered anti-orphan flex rows (`5-up` at `>= 1360px`, `3-up` at `1024px-1359px`, `2-up` centered at `640px-1023px`, `1-up` mobile) so future CMS additions never leave single trailing orphans or enlarged partial-row cards.
  * **Floating Carousel Arrows & Edge Fade Shadows (`R-12`):** Hiding native horizontal scrollbars on `.showcase-track` keeps media-only `4:5` slides clean while floating elevated white circular `<` / `>` controls (`44px x 44px`, subtle `0 4px 14px` shadow marking interactive elevation over photography) and directional white/inset edge fades dynamically signal scrollable overflow on each side.
  * **Agency vs. Independent Section Hierarchy (`R-31`):** Pairing `Full-Time Work` / `Campaign Highlights` with `Independent Engagements` / `Freelance & Volunteer Projects` separates agency-led public programs from self-directed client and volunteer work at a glance.
  * **Personal Playground Conditional Admin Fields & Table Columns (`R-31`):** Personal Playground (`grid`) omits `Deliverable Format` (`type`) in admin CRUD modals, admin table columns, and public normalization (rendering `Title` and `Category` without synthetic `"Visual Artifact"` or `"Campaign Visual"` fallbacks), while non-grid sections omit Playground-only metadata (`title`, `description`, `category`) so Supabase rows stay clean and inactive controls leave keyboard `Tab` order.
  * **Drag-Safe Modal Backdrop (`R-31`):** Closing native `<dialog>` overlays only when both `pointerdown` and `click` land outside the dialog bounds with an empty text selection prevents accidental dismissal while highlighting copy inside forms.
  * **Auth Re-Emit Deduplication & Scroll Restoration (`R-31`):** Ignoring duplicate Supabase `SIGNED_IN` / `TOKEN_REFRESHED` events for the active admin email and restoring `window.scrollY` after CRUD reloads prevents unexpected jumps to top on tab refocus or record saves.
  * **Session-Scoped Admin Auth, 1-Hour Idle Guard & Mandatory TOTP 2FA (`R-27`, `R-31`):** Admin sign-in removes Magic Link in favor of Email + Password paired with strict AAL2 TOTP verification (mandatory first-run QR setup with CSP-safe `DOMParser`-sanitized inline `<svg>` + copyable manual secret, plus post-login `2FA Security` device management modal supporting backup authenticators while locking removal of the last verified device). Auth tokens persist in `window.sessionStorage` (purging legacy `sb-*-auth-token` entries from `localStorage`), enforce a 1-hour inactivity timeout across boot, 30s intervals, `visibilitychange`, and `window.focus`, and require `payload.aal === "aal2"` on `/api/analytics`.

## 2. Color Tokens & Verified Contrast Matrix

### Master Tokens (`css/tokens.css`)
| Token | Hex | Strict Usage |
| :--- | :--- | :--- |
| `--color-accent-primary` | `#b54f26` | Terracotta Primary: hero core glow, filled buttons on light surfaces (`#ffffff` text), active filter pill, scrollbar thumb, progress bar on light/dark, focus ring on light surfaces. |
| `--color-accent-hover` | `#963f1c` | Terracotta Deep: hover/press for buttons and scrollbar thumb **on light surfaces only**; hero mid-stop; admin auth highlight. |
| `--color-accent-hero-edge` | `#5e2611` | Deep Terracotta Falloff: outer transition ring (`72%`) on the hero radial studio backdrop and hero scrollbar track. |
| `--color-accent-auth-edge` | `#4d1f0e` | Deep Auth Falloff: mid-dark stop (`45%`) on admin sign-in radial backdrop. |
| `--color-accent-warm-ui` | `#f29e7a` | Warm Terracotta Light: hover state for scrollbar thumb **on dark surfaces only** (never text on `#b54f26`). |
| `--color-canvas-light` | `#f5f5f7` | Primary Canvas: main light sections, admin workspace background, progress/scrollbar contrast on dark/hero. |
| `--color-surface-white` | `#ffffff` | Elevated Surface: editorial containers, portfolio archive, light modals, featured active role card, hero primary CTA fill. |
| `--color-surface-subtle` | `#e8e8ed` | Subtle Fill: secondary pill tags, scrollbar track on light sections. |
| `--color-ink-primary` | `#1d1d1f` | Primary Ink: headlines, body text, strong borders on light surfaces; hero primary CTA label. |
| `--color-ink-secondary` | `#474747` | Secondary Ink: subheadings, role metadata on light surfaces. |
| `--color-ink-muted` | `#595959` | Muted Ink: captions, timestamps, legal copy on light surfaces. |
| `--color-border-hairline` | `#d2d2d7` | Light Hairline: `1px` dividers on `#f5f5f7` and `#ffffff`. |
| `--color-border-control-light` | `#76767b` | Accessible Control Border on light surfaces (forms, icon buttons). |
| `--color-surface-dark` | `#1d1d1f` | Dark Accent Section: Campaign Highlights, dark modal/admin topbar, hero outer vignette. |
| `--color-surface-dark-elevated` | `#2c2c2e` | Elevated Dark Surface: admin topbar controls and active country dial-code popover rows. |
| `--color-surface-dark-hover` | `#3a3a3c` | Elevated Dark Hover: hover fill for dark admin topbar buttons. |
| `--color-surface-black` | `#000000` | True Onyx: Contact & Footer band, lightbox media stage, marquee band. |
| `--color-ink-on-dark` | `#f5f5f7` | Primary text on `#1d1d1f`, `#000000`, and hero `#b54f26`. |
| `--color-ink-on-dark-muted` | `#a1a1a6` | Secondary metadata on `#1d1d1f` and `#000000` (do NOT use on `#b54f26`). |
| `--color-border-dark` | `#333333` | Structural `1px` dividers inside dark sections and dark modal button fill. |
| `--color-border-control-dark` | `#6e6e73` | Accessible border for interactive controls sitting directly on `#1d1d1f` / `#000000`. |
| `--color-border-control-dark-elevated` | `#858585` | Accessible border for dark modal buttons sitting on `#333333` fill (`3.42:1` on `#333333`, `4.56:1` on `#1d1d1f`). |
| `--color-scrim-dark` | `rgba(0, 0, 0, 0.65)` | Solid dark scrim over photography for WCAG AA caption legibility. |
| `--color-status-error` / `-bg` / `-on-dark` | `#b3261e` / `#fceeee` / `#ff897d` | Error state text, light surface chip, and dark-section error text. |
| `--color-status-success` / `-bg` / `-on-dark` | `#1b6d39` / `#eaf6ee` / `#6dd58c` | Success state text, light surface chip, and dark-section success text. |

### Verified WCAG 2.x Contrast Ratios
| Foreground / Element | Background | Ratio | Requirement | Status |
| :--- | :--- | :--- | :--- | :--- |
| `#ffffff` (hero H1, focus ring) | `#b54f26` | `5.11:1` | >= 4.5:1 text / 3:1 UI | PASS AA |
| `#f5f5f7` (hero body lead) | `#b54f26` | `4.69:1` | >= 4.5:1 normal text | PASS AA |
| `#1d1d1f` (hero CTA label) | `#ffffff` | `16.83:1` | >= 4.5:1 normal text | PASS AAA |
| `#f5f5f7` (hero scrollbar thumb) | `#5e2611` | `10.95:1` | >= 3.0:1 non-text UI | PASS |
| `#1d1d1f` / `#474747` / `#595959` | `#f5f5f7` | `15.46` / `8.53` / `6.43:1` | >= 4.5:1 normal text | PASS AA/AAA |
| `#f5f5f7` / `#a1a1a6` | `#1d1d1f` | `15.46` / `6.54:1` | >= 4.5:1 normal text | PASS AA/AAA |
| `#b54f26` (light scrollbar thumb) | `#f5f5f7` / `#e8e8ed` | `4.69` / `4.18:1` | >= 3.0:1 non-text UI | PASS |
| `#963f1c` (light hover thumb) | `#f5f5f7` | `6.38:1` | >= 3.0:1 non-text UI | PASS |
| `#b54f26` (dark scrollbar thumb) | `#1d1d1f` / `#000000` | `3.29` / `4.11:1` | >= 3.0:1 non-text UI | PASS |
| `#f29e7a` (dark hover thumb) | `#1d1d1f` | `7.97:1` | >= 3.0:1 non-text UI | PASS |
| `#963f1c` (hover thumb on dark) | `#1d1d1f` | `2.42:1` | >= 3.0:1 non-text UI | FAIL (banned) |
| `#6e6e73` (legacy dark modal button border) | `#333333` | `2.49:1` | >= 3.0:1 non-text UI | FAIL (replaced) |
| `#858585` (elevated dark modal button border) | `#333333` / `#1d1d1f` | `3.42` / `4.56:1` | >= 3.0:1 non-text UI | PASS |
| `#963f1c` (mobile bottom nav active/scrubbed tab on glass lens over `#000000`) | `0.88` white lens over `0.72` glass (`#f5f5f6`) | `6.37:1` | >= 4.5:1 normal text | PASS AA |
| `#963f1c` (mobile bottom nav active/scrubbed tab on glass lens over `#ffffff`) | `0.88` white lens over light glass (`#fefefe`) | `6.88:1` | >= 4.5:1 normal text | PASS AA |
| `#1d1d1f` (mobile bottom nav inactive tab over `#000000`) | `rgba(245, 245, 247, 0.72)` (`#b0b0b2`) | `7.77:1` | >= 4.5:1 normal text | PASS AAA |
| `#1d1d1f` (mobile bottom nav inactive tab over `#ffffff`) | `rgba(245, 245, 247, 0.72)` (`#f8f8fa`) | `15.87:1` | >= 4.5:1 normal text | PASS AAA |
| `#b54f26` (mobile bottom nav focus ring on light glass) | `#f8f8fa` / `#f5f5f7` | `4.77` / `4.69:1` | >= 3.0:1 non-text UI | PASS |
| `#f5f5f7` / `#a1a1a6` (country dial-code popover option & dial) | `#1d1d1f` / `#2c2c2e` | `15.46` / `6.54` / `5.42:1` | >= 4.5:1 normal text | PASS AA/AAA |
| `#ffffff` (contact profile `:focus-visible` outline) | `#000000` | `21.00:1` | >= 3.0:1 non-text UI | PASS |
| `#1d1d1f` (scrolled desktop `.nav-link` over `.nav-indicator`) | `#ffffff` | `16.83:1` | >= 4.5:1 normal text | PASS AAA |
| `#a1a1a6` (boxless `#admin-user-email` label) | `#1d1d1f` | `6.54:1` | >= 4.5:1 normal text | PASS AA |
| `#ffffff` (active admin sidebar tab text over `.admin-tab-indicator`) | `#b54f26` | `5.11:1` | >= 4.5:1 normal text | PASS AA |
| `#ffffff` (admin `Sign Out` button label) | `#b3261e` | `6.54:1` | >= 4.5:1 normal text | PASS AA |
| `#e06c65` (admin `Sign Out` button border) | `#1d1d1f` | `5.21:1` | >= 3.0:1 non-text UI | PASS |
| `#a1a1a6` (contact WhatsApp link) | `#000000` | `8.16:1` | >= 4.5:1 normal text | PASS AAA |
| `#6e6e73` (unboxed contact input border) | `#161618` | `3.56:1` | >= 3.0:1 non-text UI | PASS |

**Admin Surface Parity:** Keep dark panels, modal headers, and focus rings in `admin.html` / `css/admin.css` strictly on `--color-surface-dark` (`#1d1d1f`), `--color-surface-dark-elevated` (`#2c2c2e`), `--color-surface-dark-hover` (`#3a3a3c`), `--color-surface-black` (`#000000`), `--color-accent-auth-edge` (`#4d1f0e`), `--color-canvas-light` (`#f5f5f7`), `--color-accent-primary` (`#b54f26`), and `--color-status-error` (`#b3261e` for `Sign Out`).

## 3. Typography System
* **Google Fonts Loader (`display=swap` + `<link rel="preconnect">`):**
  `https://fonts.googleapis.com/css2?family=Archivo:wght@600;700;800&family=Inter:wght@400;500;600&display=swap`
* **Font Tokens:**
  * `--font-display`: `"Archivo", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`
  * `--font-text`: `-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", Roboto, sans-serif`
  * `--font-mono`: `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`
* **Scale & Tracking (matched to `css/tokens.css` & `css/reset.css`):**
  * Display H1: `clamp(2.25rem, 5vw, 3.5rem)` (`36px-56px`), `line-height: 1.05`, `weight: 800`, `--tracking-display: -0.025em`.
  * Section Heading H2: `clamp(1.75rem, 3.5vw, 2.5rem)` (`28px-40px`), `line-height: 1.14`, `weight: 600`, `--tracking-heading: -0.02em`.
  * Contact Heading `#contact-heading`: `clamp(1.375rem, 2.35vw, 1.9rem)` (`22px-30.4px`), `line-height: 1.24`, `weight: 600`, `max-width: 28ch` (`30ch` centered on mobile `<= 768px`).
  * Project Title H3: `clamp(1.375rem, 2.5vw, 1.75rem)` (`22px-28px`), `line-height: 1.18`, `weight: 600`, `--tracking-heading-sm: -0.015em`.
  * Subheading / Lead: `clamp(1.125rem, 1.6vw, 1.3125rem)` (`18px-21px`), `line-height: 1.32`, `weight: 400`, `--tracking-subheading: -0.005em`.
  * Body Copy: `1.0625rem` (`17px`), `line-height: 1.5`, `weight: 400`, `--tracking-body: 0em`.
  * Metadata / UI Controls: `0.875rem` (`14px`), `line-height: 1.35`, `weight: 500`, `--tracking-body-sm: 0em`.
  * Caption / Micro-label: `0.75rem` (`12px`), `line-height: 1.33`, `weight: 500`, `--tracking-caption: 0.02em` (sentence/title case; avoid wide-tracked ALL CAPS).
* **Radius Scale (`R-11`):**
  * `--radius-chip: 6px` (static metadata tags, tool chips, status chips).
  * `--radius-sm: 8px` (nested dropdown options, PDF frames, toolbar buttons).
  * `--radius-card: 12px` (cards, media frames, modals, featured ledger rows).
  * `--radius-input: 12px` (inputs, textareas, selects, rich editor).
  * `--radius-pill: 980px` (capsule CTAs, filter pills, nav links, scrolled navbar).
* **Rich Text Discipline:** `.ledger-description p + p { margin-top: var(--space-3); }`, `u { text-underline-offset: 3px; }`.

## 4. Smooth Scroll, Dynamic Scrollbar & Reading Progress Bar

### Smooth Scroll Engine (Q2: Option B)
* **Baseline:** `html.has-custom-smooth-scroll { scroll-behavior: auto !important; }` prevents native CSS smooth scrolling from colliding with JS scroll frames. All `window.scroll` listeners use `{ passive: true }` and batch DOM/CSS writes inside `requestAnimationFrame`.
* **Lenis (Desktop Fine-Pointer, Self-Hosted) + Mobile rAF Anchor Scroll:** Bundled from npm into `js/vendor/lenis.js` by `scripts/vendor.mjs`. Lenis initializes on `(pointer: fine)` desktops with `smoothWheel: true` and `syncTouch: false` regardless of OS Reduce Motion settings (keeping native 60-120Hz touch physics untouched), skips `dialog, [data-lenis-prevent]` containers, and pauses/resumes on `ft:modal-state`. On coarse-pointer/mobile devices, `smoothScrollToTarget()` animates in-page anchor taps and Liquid Glass drag releases via cubic ease-out `requestAnimationFrame` and cancels immediately on `touchstart`, `wheel`, or scroll keys.

### Dynamic Scrollbar & Progress Bar Tokens (Q3: Option B)
```css
:root {
  --scrollbar-thumb: #b54f26;
  --scrollbar-thumb-hover: #963f1c;
  --scrollbar-track: #e8e8ed;
  --scrollbar-size: 10px;
  --progress-fill: #b54f26;
}

html[data-scroll-zone="hero"] {
  --scrollbar-thumb: #f5f5f7;
  --scrollbar-thumb-hover: #ffffff;
  --scrollbar-track: #5e2611;
  --progress-fill: #f5f5f7;
}

html[data-scroll-zone="dark"] {
  --scrollbar-thumb: #b54f26;
  --scrollbar-thumb-hover: #f29e7a;
  --scrollbar-track: #1d1d1f;
  --progress-fill: #b54f26;
}

html {
  scrollbar-width: thin;
  scrollbar-color: var(--scrollbar-thumb) var(--scrollbar-track);
}

::-webkit-scrollbar {
  width: var(--scrollbar-size);
  height: var(--scrollbar-size);
}

::-webkit-scrollbar-track {
  background: var(--scrollbar-track);
}

::-webkit-scrollbar-thumb {
  background-color: var(--scrollbar-thumb);
  border-radius: var(--radius-pill);
  border: 2px solid var(--scrollbar-track);
}

::-webkit-scrollbar-thumb:hover {
  background-color: var(--scrollbar-thumb-hover);
}
```
* **Top Reading Progress Bar:** `position: fixed; top: 0; left: 0; right: 0; height: 3px; z-index: 1200; pointer-events: none; transform-origin: left center; transform: scaleX(var(--scroll-progress, 0));` with `background-color: var(--progress-fill)` (`#f5f5f7` over the terracotta hero, `#b54f26` on light/dark sections) on desktop (`>= 860px`) so overlay scrollbar users get persistent scroll position feedback. Hidden at `<= 859px` (CSS `display: none` + skipped `--scroll-progress` writes in `js/public/main.js`) and under `prefers-reduced-motion: reduce`.

## 5. Revamp 2 Components
* **Desktop Gliding Header, Static Mobile Header & Draggable Liquid Glass Bottom Nav:** On desktop (`>= 860px`), `.site-header` stays fixed while `.site-header-bar` morphs on scroll (`320ms var(--ease-editorial)`), crossfading `.brand-logo--hero` and `.brand-logo--scrolled` with a single gliding `.nav-indicator`. On mobile (`<= 859px`), `.site-header` sits statically at the top of the hero (`position: absolute`, `.is-scrolled` skipped) and `.mobile-bottom-nav` docks at `calc(18px + env(safe-area-inset-bottom))` in Liquid Glass (`rgba(245, 245, 247, 0.72)`, `blur(20px) saturate(190%)`, `touch-action: none`, `@supports not` `0.96` fallback) with a spring-snapping draggable `.mobile-bottom-nav-lens` (`scale(1.05, 1.08)` lift during horizontal scrub), `#1d1d1f` inactive tabs, `#963f1c` active/scrub-target tabs, and `calc(98px + env(safe-area-inset-bottom))` footer clearance on `.section-black`.
* **Section-Divider Marquee:** `.marquee-stage` layers a straight horizontal `#000000` front bar (`.marquee-front-bar`, `Archivo` `clamp(1.35rem, 3.2vw, 2.75rem)`, 4 repeated pairs per `.marquee-group`, geometric 8-point radial `#b54f26` `*` SVG separators) over a text-free tilted `#b54f26` back ribbon (`-2.4deg` desktop / `-3.6deg` tablet / `-5.5deg` mobile). Runs continuously at `34s` across desktop and mobile (`48s` calm drift under `prefers-reduced-motion: reduce`, exempted from the global reset) and pauses immediately on `:hover` / `:focus-within`.
* **Unboxed Contact Form, Worldwide Dial-Code Picker & Editorial Links:** `#contact-form` sits unboxed on `#000000` with `#161618` inputs (`#6e6e73` control border, `12px` radius) preserving the 4 `public.messages` fields plus honeypot. `#contact-phone` uses a composite `.phone-field-group` pairing a keyboard-accessible searchable `/data/dial-codes.json` country calling-code popover (~250 countries from `@countrystatecity/countries`, ISO-2 + `+dial` labels, Loading/Empty/Error states, smart international paste detection, and ITU-T E.164 7-to-15-digit validation). `.contact-prompt` pairs the single 16-word `#contact-heading`, `+62 851 5605 5303`, underlined `Archivo` `contact@fauzantaufiq.id`, and 3 outbound profile links (`LinkedIn`, `Behance`, `Instagram`) with single `border-bottom` rules and `2px solid #ffffff` `:focus-visible` outlines, centered horizontally on mobile (`<= 768px`).
* **Admin Header, Boxless Identity & rAF Sidebar Tab Indicator:** `#admin-user-email` renders as plain borderless `#a1a1a6` text on `#1d1d1f` (`6.54:1` WCAG AA) before `2FA Security`, `View Public Site`, and `.btn-admin-signout` (`#b3261e` fill, `#ffffff` text, `#e06c65` border) across desktop topbar and mobile `#admin-account-menu` (collapsing cleanly at `<= 959px`). `#admin-sidebar` glides a single `#b54f26` `.admin-tab-indicator` capsule across tab groups via `requestAnimationFrame` (`280ms` cubic ease-out, bypassing OS reduced-motion resets) alongside `220ms` rAF `.admin-view` entrances and desktop Lenis smooth scrolling.
* **Admin Password + Mandatory TOTP 2FA Gate & `2FA Security` Modal:** `.auth-card` drops Magic Link and the unauthenticated public return link completely (`View Public Site` remains in the authenticated topbar; track removal of the return link in FigCraft Admin Auth frames on next sync) and cycles cleanly between Email + Password login (`Sign In`), `Two-Factor Verification` (6-digit numeric monospace OTP input plus device selector when multiple factors exist), and mandatory first-run `Set Up Two-Factor Security` (`200px x 200px` white `.mfa-qr-frame` rendering a `DOMParser`-whitelisted inline `<svg>`, copyable monospace key with `44px` `Copy Key` button, and 6-digit activation). Once authenticated at `aal2`, `#mfa-security-dialog` lets the admin list verified devices, enroll named backup authenticators, and remove devices only while `>= 2` verified factors exist.
* **Wide Spotlight (12-Column Editorial Bento Grid):** `#work` uses `.container--wide` (`min(94vw, 1520px)`) with a `minmax(280px, 360px) minmax(0, 1fr)` campaign split. Each campaign resolves real loaded image orientations (`naturalWidth / naturalHeight > 1.08` -> `landscape`, else `portrait`, cached in memory + `sessionStorage` with `1200ms` pre-measure probes over a dark skeleton placeholder) before mounting `.spotlight-bento-row` tracks once with zero mid-scroll reshuffling: alternating mixed pairs (`4+8` / `8+4`, `--row-aspect: 2.4` or `2.25` for tall `9:16` stories), mixed trios (`3+3+6` at `3.2`/`2.95`, `2+5+5` at `3.6`), landscape rows (`6+6` at `3.0`, `4+4+4` at `4.5`, never 12-column full width when `items >= 2`), and portrait rows (`4+4+4` at `2.4`/`2.1`, `6+6` at `1.6`/`1.45`), collapsing at `< 640px` to a 2-column grid (`4:5` portraits, `3:2` landscapes, `overflow-x: clip`). Cards stay media-only (`12px` radius, `1px solid #333333`, `object-position: center 30%` on portraits for headline safety) and click through to the full uncropped Lightbox (`object-fit: contain`) or Document modal. Legacy `brandoctors*` campaigns display `"Chemistry Indonesia"` alongside the Admin `section.title`.
* **Freelance & Volunteer Projects Carousel & Centered Anti-Orphan Experimental Archive:** `.showcase-carousel` wraps `.showcase-track` (hidden native scrollbar, media-only `4:5` `.case-card--media-only` slides) with floating `44px x 44px` circular `.showcase-nav-btn--prev` / `--next` buttons (`#ffffff` fill, `#1d1d1f` icon, `#76767b` border, `0 4px 14px` shadow) and directional edge fade overlays (`::before` / `::after`) toggled by `[data-can-scroll-left]` / `[data-can-scroll-right]` via passive rAF scroll + `ResizeObserver` sync. `Experimental & Identity Archive` renders in sibling `.container--wide.archive-experimental-wrap` as a vertical stack of centered `.archive-flex-row` containers driven by `computeAntiOrphanRows()` (`5-up` at `>= 1360px`, `3-up` at `1024px-1359px`, `2-up` centered at `640px-1023px`, `1-up` mobile) with locked `--archive-track-cols` flex widths so cards never enlarge on partial rows and `matchMedia` re-groups existing `.archive-card` DOM nodes without resetting `.reveal.is-visible` states; at `>= 1360px`, card body padding tightens to `var(--space-4)` with `0.875rem` / `1.48` body copy.
* **Viewport-Fitted Lightbox & Desktop Carousel Drag:** `.modal-dialog--dark` clamps height (`min(90dvh, 840px)` desktop / `min(86dvh, 680px)` `<= 640px`) with `overflow: hidden` `.modal-body--media` and `max-width`/`max-height: 100%` `object-fit: contain` media so artifacts fit with zero scrollbars and steady Previous/Next footer buttons, while `.showcase-track` sliders support left-mouse drag scrolling (`> 6px` threshold, `grab`/`grabbing` cursor, trailing click suppression) alongside native touch swipe and `<` / `>` buttons.
* **Admin Agency / Company & Role Badge Pair (`.badge-pair-field`):** Dynamically populates `Agency / Company` options from the Supabase `experience` table (with `None` and `Other (Custom)` fallback), pairs with `Engagement Role`, serializes pipe-delimited values (`"Chemistry Indonesia | On-site Staff"`) into existing `portfolio_sections.badge`, and renders split `.tag-chip` badges across `/admin` and public Spotlight/Archive views without duplicating legacy client chips.
