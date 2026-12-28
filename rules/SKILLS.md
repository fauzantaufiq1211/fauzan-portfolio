# SKILLS.md: Project Skills Registry & Routing

## 1. Directory Convention
Global Antigravity skills live in `C:\Users\FT\.gemini\config\skills\<skill-name>\SKILL.md`. Skills act as quality filters and checklists; they never override `rules/PRD.md` facts or `rules/AGENTS.md` security guardrails.

## 2. Installed & Referenced Skills (Mode 1: DURING per Q1)
| Skill | Path | Primary Responsibility on `fauzantaufiq.id` |
| :--- | :--- | :--- |
| `antislop` (core) | `C:\Users\FT\.gemini\config\skills\antislop\SKILL.md` | Hard Gate filter (R-02, R-03, R-17, R-18, R-23..R-38), dials, and Delivery Gate report. |
| `antislop-ui` | `C:\Users\FT\.gemini\config\skills\antislop-ui\SKILL.md` | Visual hierarchy, palette cap (`#b54f26` + neutrals), flat elevation, glass dose cap, motion purpose, scrollbar contrast. |
| `antislop-copywriting` | `C:\Users\FT\.gemini\config\skills\antislop-copywriting\SKILL.md` | Zero em dashes, specific CTAs (`See Resume`, `View Projects`, `Inspect Campaign Gallery`), factual headlines. |
| `antislop-human` | `C:\Users\FT\.gemini\config\skills\antislop-human\SKILL.md` | WCAG 2.x contrast verification, keyboard navigation (`Tab`, `Enter`, `Space`, `Escape`), visible `:focus-visible`, UI states. |
| `antislop-layoutmobile` | `C:\Users\FT\.gemini\config\skills\antislop-layoutmobile\SKILL.md` | Zero horizontal overflow (`375px` to `1440px`), `>= 44px` tap targets, mobile hero ordering, portrait baseline. |
| `antislop-code` | `C:\Users\FT\.gemini\config\skills\antislop-code\SKILL.md` | Remove generic AI comments, keep concise why-comments (CSP reasons, scroll throttling, Supabase locks). |
| `de-ai-ify` | `C:\Users\FT\.gemini\config\skills\de-ai-ify\SKILL.md` | 47-pattern prose cleanup and human-ness score (`>= 8/10`) for hero lead, marquee labels, project copy, and UI labels. |

## 3. Task-to-Skill Activation Matrix
| Task in Revamp 2 | Load Before Executing | Mandatory Check Output |
| :--- | :--- | :--- |
| Reconciling FigCraft MCP Design System (Q6) | `antislop`, `antislop-ui`, `antislop-human` | Sync confirmation against `rules/DESIGN.md` & `css/tokens.css`, zero em dashes, contrast verified. |
| Smooth scroll (Lenis), dynamic scrollbar & progress bar (Q2/Q3) | `antislop`, `antislop-ui`, `antislop-human`, `antislop-code` | `passive`/`rAF` check, `data-lenis-prevent`, `prefers-reduced-motion` check, dark hover thumb `#f29e7a` (`7.97:1`). |
| Studio cutout hero & crossed section-divider marquee | `antislop`, `antislop-ui`, `antislop-human`, `antislop-layoutmobile` | Contrast table on `#b54f26` & `#000000`, `375px`/`768px`/`820px`/`1440px` overflow & alignment confirmation. |
| Portfolio presentation & `de-ai-ify` pass (Q7/Q8) | `antislop`, `antislop-ui`, `antislop-copywriting`, `de-ai-ify` | Derived from live DB columns only (zero fabricated prose/metrics), `de-ai-ify` score + change log. |
| Safari PDF fallback & `audit-003` cleanup (Q7/Q9) | `antislop`, `antislop-human`, `antislop-layoutmobile`, `antislop-code` | Persistent fallback bar outside `<object>`, `#858585` dark modal button border, zero inline styles, CV PDF untouched. |
| Final Pre-Deploy Sign-Off | All 7 skills above | Full Delivery Gate PASS/FAIL report backed by `npm run build` and click-through logs. |

## 4. Project-Specific Guards
* **FigCraft MCP Diff Guard:** Assert zero `#F63E04` / `#0A0A0A` / `Sora` / `Geist` / Olivia green-mustard tokens, `--color-accent-primary` remains `#b54f26`, `--font-display` is `Archivo` and `--font-text` is OS-aware `-apple-system` / `SF Pro Text` / `Inter` (zero `Bricolage Grotesque`, `Public Sans`, `Barlow`, `Space Grotesk`, `Sora`, or `Geist`), zero `"Case Study"` wording, and zero em dashes in labels.
* **De-AI-ify Portfolio Voice Rules:** Prefer active verbs and concrete deliverables over vague claims. Avoid em dashes and buzzwords.
* **Security & Licensing Guard:** Zero external JS CDNs (vendor `lenis` locally), zero new Supabase Storage URLs for static assets, zero inline scripts/event handlers, preserve dual-scope `LICENSE` / `LICENSE-CODE` (`AGPL-3.0-only`) / `LICENSE-CONTENT` (`All Rights Reserved`).
