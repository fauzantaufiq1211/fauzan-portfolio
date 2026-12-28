import { DB_TABLES, supabase } from "../config/supabase-client.js";
import {
  escapeHtml,
  formatRichTextHtml,
  normalizeDashes,
  renderEmptyState,
  renderErrorState,
  renderLoadingState,
  sanitizeUrl,
} from "../utils/dom.js";
import {
  openDocumentModal,
  openLightbox,
  registerGallery,
} from "./modal-lightbox.js";

const PORTFOLIO_CACHE_KEY = "ft_portfolio_sections_v2";
const PORTFOLIO_CACHE_VERSION_KEY = "ft_portfolio_cache_ver";
const INITIAL_SPOTLIGHT_LIMIT = 6;
const SPOTLIGHT_LAYOUT_MODE = "masonry"; // "uniform" (Option A) or "masonry" (Option B)
const LEGACY_SPOTLIGHT_IDS = new Set([
  "brandoctors-2",
  "brandoctors",
  "brandoctors-3",
]);

const EMPLOYER_LEGAL_NAME = "Chemistry Indonesia";

// Optional metadata fallback only when legacy brandoctors* rows lack title, badge, or metrics.
const SPOTLIGHT_META = {
  "brandoctors-2": {
    title: "Wellfest 2025",
    client: EMPLOYER_LEGAL_NAME,
    role: "On-site Staff",
    metrics: [
      { value: "261,000+", label: "Festival Visitors Reached" },
      { value: "20+", label: "Digital & Environmental Assets" },
    ],
  },
  brandoctors: {
    title: "BPOM RI Public Health Campaign",
    client: EMPLOYER_LEGAL_NAME,
    role: "On-site Staff",
    metrics: [
      { value: "", dynamicWorkCount: true, label: "Multi-Format Campaign Visuals" },
      { value: "3 Channels", label: "Feed, Story, and Web Banner" },
    ],
  },
  "brandoctors-3": {
    title: "HAI-FEST 2025 & 61st National Health Day",
    client: EMPLOYER_LEGAL_NAME,
    role: "On-site Staff",
    metrics: [
      { value: "National", label: "CKG & SATUSEHAT Campaign Scope" },
      { value: "4 Systems", label: "Stage, Wayfinding & Credential Collateral" },
    ],
  },
};

let masonryMediaBound = false;
let memoryPortfolioCache = null;
let memoryPortfolioCacheVersion = null;

function readPortfolioCacheVersion() {
  try {
    return localStorage.getItem(PORTFOLIO_CACHE_VERSION_KEY) || "0";
  } catch {
    return "0";
  }
}

function getMasonryColumnCount(maxCols) {
  const cap = Math.max(1, Number(maxCols) || 3);
  if (window.innerWidth >= 1024) return Math.min(cap, 3);
  if (window.innerWidth >= 640) return Math.min(cap, 2);
  return 1;
}

// Re-buckets existing masonry cards round-robin across 3/2/1 columns on breakpoint changes without re-fetching data.
function syncSpotlightMasonryColumns(scope = document) {
  scope.querySelectorAll(".spotlight-masonry-grid").forEach((grid) => {
    const maxCols = Number(grid.dataset.maxCols) || 3;
    const targetCols = getMasonryColumnCount(maxCols);
    if (Number(grid.dataset.activeCols) === targetCols) return;

    const cards = Array.from(grid.querySelectorAll(".showcase-item")).sort(
      (a, b) =>
        Number(a.dataset.masonryOrder || 0) -
        Number(b.dataset.masonryOrder || 0),
    );
    if (cards.length === 0) return;

    const cols = Array.from({ length: targetCols }, () => {
      const col = document.createElement("div");
      col.className = "spotlight-masonry-col";
      return col;
    });

    cards.forEach((card, idx) => {
      cols[idx % targetCols].appendChild(card);
    });

    grid.replaceChildren(...cols);
    grid.dataset.activeCols = String(targetCols);
    grid.style.setProperty("--masonry-cols", String(targetCols));
  });
}

function bindMasonryMediaQueries() {
  if (masonryMediaBound) return;
  masonryMediaBound = true;
  const onBreakpointChange = () => syncSpotlightMasonryColumns(document);
  window
    .matchMedia("(min-width: 1024px)")
    .addEventListener?.("change", onBreakpointChange);
  window
    .matchMedia("(min-width: 640px)")
    .addEventListener?.("change", onBreakpointChange);
}

function isImageUrl(url) {
  if (!url) return false;
  return /\.(jpeg|jpg|gif|png|webp|avif|svg)(?:[?#].*)?$/i.test(url);
}

function isDocumentUrl(url) {
  if (!url) return false;
  const trimmed = String(url).trim();
  if (/\.pdf(?:[?#].*)?$/i.test(trimmed)) return true;
  try {
    const host = new URL(trimmed, window.location.origin).hostname.toLowerCase();
    return (
      host === "drive.google.com" ||
      host.endsWith(".drive.google.com") ||
      host === "docs.google.com"
    );
  } catch {
    return false;
  }
}

// Legacy rows store unhosted relative paths like "images/portfolio/..." in link_url; use image_url instead.
function resolvePreviewImageUrl(item) {
  const link = item.link_url ? String(item.link_url).trim() : "";
  if (/^https?:\/\//i.test(link) && isImageUrl(link)) {
    return link;
  }
  return item.image_url || "";
}

function resolveExternalActionUrl(item) {
  const link = item.link_url ? String(item.link_url).trim() : "";
  if (!link) return "";
  if (isImageUrl(link) || link === item.image_url) return "";
  if (/^https?:\/\//i.test(link)) return link;
  if (link.startsWith("/") && isDocumentUrl(link)) return link;
  return "";
}

function isSocialPostUrl(url) {
  try {
    const parsed = new URL(url, window.location.origin);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname;
    if (host === "instagram.com" || host.endsWith(".instagram.com")) {
      return (
        /^\/(?:p|reel|reels|tv|share)\/[^/]+/i.test(path) ||
        /^\/[^/]+\/(?:p|reel|reels|tv)\/[^/]+/i.test(path)
      );
    }
    if (host === "linkedin.com" || host.endsWith(".linkedin.com")) {
      return /^\/(?:posts|feed\/update)\/[^/]+/i.test(path);
    }
    if (
      host === "x.com" ||
      host.endsWith(".x.com") ||
      host === "twitter.com" ||
      host.endsWith(".twitter.com")
    ) {
      return /\/status\/\d+/i.test(path);
    }
    if (
      host === "threads.net" ||
      host.endsWith(".threads.net") ||
      host === "threads.com" ||
      host.endsWith(".threads.com")
    ) {
      return /\/post\/[^/]+/i.test(path);
    }
    if (host === "fb.watch" || host.endsWith(".fb.watch")) {
      return true;
    }
    if (host === "facebook.com" || host.endsWith(".facebook.com")) {
      return (
        /\/(?:posts|photos|photo|videos|reel|reels|watch|share|p|permalink\.php|story\.php|photo\.php)(?:\/|$)/i.test(
          path,
        ) ||
        parsed.searchParams.has("story_fbid") ||
        parsed.searchParams.has("fbid") ||
        parsed.searchParams.has("v")
      );
    }
    if (host === "tiktok.com" || host.endsWith(".tiktok.com")) {
      if (host === "vm.tiktok.com" || host === "vt.tiktok.com") {
        return /^\/[^/]+/i.test(path);
      }
      return /\/(?:video|photo)\/\d+/i.test(path) || /^\/t\/[^/]+/i.test(path);
    }
    return false;
  } catch {
    return false;
  }
}

function resolveExternalActionLabel(work, externalUrl) {
  const safeUrl = String(externalUrl || "").trim();
  if (!safeUrl) return "";

  const customLabel = String(work?.button_text || "").trim();
  if (customLabel) {
    return customLabel;
  }

  if (isDocumentUrl(safeUrl)) return "Open Document";
  if (isSocialPostUrl(safeUrl)) return "View Post";

  try {
    const parsed = new URL(safeUrl, window.location.origin);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.replace(/\/+$/, "");

    if (host === "instagram.com" || host.endsWith(".instagram.com")) {
      const segments = path.split("/").filter(Boolean);
      const reserved = new Set([
        "explore",
        "accounts",
        "stories",
        "direct",
        "reel",
        "reels",
        "p",
        "tv",
        "share",
      ]);
      if (
        segments.length === 1 &&
        !reserved.has(segments[0].toLowerCase())
      ) {
        return "View Profile";
      }
    }

    if (host === "behance.net" || host.endsWith(".behance.net")) {
      return "View on Behance";
    }

    if (
      host === "youtube.com" ||
      host.endsWith(".youtube.com") ||
      host === "youtu.be" ||
      host === "vimeo.com" ||
      host.endsWith(".vimeo.com")
    ) {
      return "Watch Video";
    }
  } catch {
    // Fall through to generic label when URL parsing fails.
  }

  return "View Project";
}

function isWideArtifact(item) {
  const descriptor = `${item.type || ""} ${item.title || ""} ${item.image_url || ""}`.toLowerCase();
  return /banner|backdrop|giant-map|led-content|cue-card|voucher/.test(descriptor);
}

function renderSpotlightCard({
  work,
  galleryIndex,
  masonryOrder,
  galleryId,
  displayTitle,
  isWide,
  isSolo,
  isMasonry,
}) {
  const docUrl = isDocumentUrl(work.link_url) ? work.link_url : "";
  const safeImg = sanitizeUrl(work.image_url);
  const itemLabel = work.title || work.type || `Artifact ${galleryIndex + 1}`;

  const itemClass = isWide
    ? "showcase-item showcase-item--wide"
    : isSolo
      ? "showcase-item showcase-item--solo"
      : "showcase-item";
  const frameClass =
    isWide || isMasonry
      ? "media-frame media-frame--natural"
      : "media-frame media-aspect-feed media-frame--uniform";
  const orderAttr =
    typeof masonryOrder === "number"
      ? ` data-masonry-order="${masonryOrder}"`
      : "";

  const triggerAttrs = docUrl
    ? `data-doc-url="${escapeHtml(sanitizeUrl(docUrl))}" data-doc-title="${escapeHtml(itemLabel)}" aria-label="Open document ${escapeHtml(itemLabel)} from ${escapeHtml(displayTitle)}"`
    : `data-lightbox-gallery="${escapeHtml(galleryId)}" data-lightbox-index="${galleryIndex}" aria-label="Open ${escapeHtml(itemLabel)} from ${escapeHtml(displayTitle)}"`;

  return `
    <article class="${itemClass}"${orderAttr}>
      <div class="${frameClass}">
        <button
          type="button"
          class="media-trigger"
          ${triggerAttrs}
        >
          <img
            src="${escapeHtml(safeImg)}"
            alt="${escapeHtml(itemLabel)} for ${escapeHtml(displayTitle)}"
            loading="lazy"
            decoding="async"
          />
        </button>
      </div>
    </article>
  `;
}

function normalizeSectionMetrics(rawMetrics) {
  if (rawMetrics === null || rawMetrics === undefined) return null;
  let parsed = rawMetrics;
  if (typeof rawMetrics === "string") {
    const trimmed = rawMetrics.trim();
    if (!trimmed) return null;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(parsed)) return null;
  if (parsed.length === 0) return [];
  return parsed
    .filter((item) => item && typeof item === "object")
    .map((item) => ({
      label: normalizeDashes(item.label || "").trim(),
      value: normalizeDashes(item.value || "").trim(),
    }))
    .filter((item) => item.label || item.value);
}

function normalizeSections(rawSections) {
  return (rawSections || []).map((section) => {
    const works = Array.isArray(section.works)
      ? [...section.works].sort(
          (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0),
        )
      : [];
    const layout = String(section.layout || "slider").trim().toLowerCase();
    const isGridLayout =
      layout === "grid" ||
      String(section.id || "").trim().toLowerCase() === "personal";

    return {
      id: String(section.id || ""),
      title: normalizeDashes(section.title || "").trim(),
      tagline: normalizeDashes(section.tagline || "").trim(),
      description: normalizeDashes(section.description || ""),
      badge: normalizeDashes(section.badge || "").trim(),
      metrics: normalizeSectionMetrics(section.metrics),
      layout,
      sort_order: section.sort_order ?? 0,
      works: works.map((item) => ({
        title: normalizeDashes(item.title || "").trim(),
        description: normalizeDashes(item.description || ""),
        category: normalizeDashes(item.category || "").trim(),
        // Omit synthetic Campaign Visual fallback on Personal Playground grid items.
        type: isGridLayout ? "" : normalizeDashes(item.type || "Campaign Visual"),
        button_text: normalizeDashes(item.button_text || "").trim(),
        image_url: item.image_url || "",
        link_url: item.link_url || "",
      })),
    };
  });
}

async function fetchPortfolioData(forceRefresh = false) {
  const latestVersion = readPortfolioCacheVersion();

  if (
    !forceRefresh &&
    memoryPortfolioCache &&
    memoryPortfolioCacheVersion === latestVersion
  ) {
    return memoryPortfolioCache;
  }

  if (!forceRefresh) {
    try {
      const cached = sessionStorage.getItem(PORTFOLIO_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (
          parsed &&
          !Array.isArray(parsed) &&
          String(parsed.version ?? "") === latestVersion &&
          Array.isArray(parsed.sections) &&
          parsed.sections.length > 0
        ) {
          memoryPortfolioCache = parsed.sections;
          memoryPortfolioCacheVersion = latestVersion;
          return parsed.sections;
        }
      }
    } catch {
      // Proceed to network query if sessionStorage is unavailable.
    }
  }

  const fetchVersion = readPortfolioCacheVersion();
  const { data, error } = await supabase
    .from(DB_TABLES.PORTFOLIO_SECTIONS)
    .select("*, works: portfolio_items(*)")
    .order("sort_order", { ascending: true });

  if (error) throw error;

  const normalized = normalizeSections(data);
  memoryPortfolioCache = normalized;
  memoryPortfolioCacheVersion = fetchVersion;

  try {
    sessionStorage.setItem(
      PORTFOLIO_CACHE_KEY,
      JSON.stringify({ version: fetchVersion, sections: normalized }),
    );
  } catch {
    // Ignore storage quota errors.
  }

  return normalized;
}

function buildGalleryAndRegister(galleryId, sectionTitle, works) {
  const galleryItems = works.map((work, idx) => {
    const externalUrl = resolveExternalActionUrl(work);
    const isDoc = Boolean(externalUrl && isDocumentUrl(externalUrl));
    return {
      src: resolvePreviewImageUrl(work),
      title: work.title || `${sectionTitle}: ${work.type || `Artifact ${idx + 1}`}`,
      subtitle: work.category || work.type || sectionTitle,
      externalUrl,
      isDocument: isDoc,
      actionLabel: resolveExternalActionLabel(work, externalUrl),
    };
  });
  registerGallery(galleryId, galleryItems);
  return galleryItems;
}

export function parseBadgeChips(rawBadge) {
  const seen = new Set();
  const chips = [];
  String(rawBadge || "")
    .split("|")
    .map((part) => normalizeDashes(part).trim())
    .filter(Boolean)
    .forEach((chip) => {
      const key = chip.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      chips.push(chip);
    });
  return chips;
}

export function isSpotlightSection(section) {
  if (!section) return false;
  if (section.layout === "spotlight") return true;
  return LEGACY_SPOTLIGHT_IDS.has(section.id) && section.layout !== "grid";
}

function renderSpotlightSection(sections, container, revealController) {
  if (!container) return;

  const spotlightSections = [...sections]
    .filter((s) => isSpotlightSection(s))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

  if (spotlightSections.length === 0) {
    renderEmptyState(container, {
      title: "No agency campaigns published",
      message: "Agency campaign highlights will appear here once published.",
    });
    return;
  }

  container.innerHTML = spotlightSections
    .map((section) => {
      const fallbackMeta = SPOTLIGHT_META[section.id] || null;
      const displayTitle =
        section.title || fallbackMeta?.title || "Featured Campaign";
      const badgeChips = parseBadgeChips(section.badge);
      if (badgeChips.length === 0 && fallbackMeta?.role) {
        badgeChips.push(fallbackMeta.role);
      }
      if (
        LEGACY_SPOTLIGHT_IDS.has(section.id) &&
        fallbackMeta?.client &&
        !badgeChips.some(
          (chip) => chip.toLowerCase() === fallbackMeta.client.toLowerCase(),
        )
      ) {
        badgeChips.unshift(fallbackMeta.client);
      }
      const metaChipsHtml = badgeChips
        .map((chip) => `<span class="tag-chip">${escapeHtml(chip)}</span>`)
        .join("");
      const galleryId = `spotlight-${section.id}`;
      buildGalleryAndRegister(galleryId, displayTitle, section.works);

      const visibleWorks = section.works.slice(0, INITIAL_SPOTLIGHT_LIMIT);
      const resolvedMetrics = Array.isArray(section.metrics)
        ? section.metrics
        : (fallbackMeta?.metrics || []).map((metric) =>
            metric.dynamicWorkCount ||
            (section.id === "brandoctors" &&
              metric.label === "Multi-Format Campaign Visuals")
              ? { ...metric, value: String(section.works.length) }
              : metric,
          );

      const metricsHtml =
        resolvedMetrics.length > 0
          ? `<dl class="spotlight-metrics">
              ${resolvedMetrics
                .map(
                  (m) => `
                <div class="spotlight-metric-item">
                  <dt class="text-caption">${escapeHtml(m.label)}</dt>
                  <dd class="spotlight-metric-value">${escapeHtml(m.value)}</dd>
                </div>
              `,
                )
                .join("")}
            </dl>`
          : "";

      const indexedWorks = visibleWorks.map((work, galleryIndex) => ({
        work,
        galleryIndex,
        isWide: isWideArtifact(work),
      }));
      const standardEntries = indexedWorks.filter((entry) => !entry.isWide);
      const wideEntries = indexedWorks.filter((entry) => entry.isWide);

      const isMasonry = SPOTLIGHT_LAYOUT_MODE === "masonry";
      const showcaseClass = isMasonry
        ? "spotlight-showcase spotlight-showcase--masonry"
        : "spotlight-showcase spotlight-showcase--uniform";

      let showcaseContentHtml = "";
      if (isMasonry) {
        let masonryGridHtml = "";
        if (standardEntries.length > 0) {
          const maxCols = Math.min(3, standardEntries.length);
          const colCount = getMasonryColumnCount(maxCols);
          const buckets = Array.from({ length: colCount }, () => []);
          standardEntries.forEach(({ work, galleryIndex }, orderIdx) => {
            buckets[orderIdx % colCount].push(
              renderSpotlightCard({
                work,
                galleryIndex,
                masonryOrder: orderIdx,
                galleryId,
                displayTitle,
                isWide: false,
                isSolo: false,
                isMasonry: true,
              }),
            );
          });
          const colsHtml = buckets
            .map(
              (colItems) =>
                `<div class="spotlight-masonry-col">${colItems.join("")}</div>`,
            )
            .join("");
          masonryGridHtml = `<div class="spotlight-masonry-grid" data-max-cols="${maxCols}" data-active-cols="${colCount}" style="--masonry-cols: ${colCount};">${colsHtml}</div>`;
        }
        const wideCardsHtml = wideEntries
          .map(({ work, galleryIndex }) =>
            renderSpotlightCard({
              work,
              galleryIndex,
              galleryId,
              displayTitle,
              isWide: true,
              isSolo: false,
              isMasonry: true,
            }),
          )
          .join("");
        showcaseContentHtml = `
          ${masonryGridHtml}
          ${wideCardsHtml ? `<div class="spotlight-wide-stack">${wideCardsHtml}</div>` : ""}
        `;
      } else {
        const hasOddStandard = standardEntries.length % 2 === 1;
        const standardCardsHtml = standardEntries
          .map(({ work, galleryIndex }, idx) =>
            renderSpotlightCard({
              work,
              galleryIndex,
              galleryId,
              displayTitle,
              isWide: false,
              isSolo: hasOddStandard && idx === standardEntries.length - 1,
              isMasonry: false,
            }),
          )
          .join("");
        const wideCardsHtml = wideEntries
          .map(({ work, galleryIndex }) =>
            renderSpotlightCard({
              work,
              galleryIndex,
              galleryId,
              displayTitle,
              isWide: true,
              isSolo: false,
              isMasonry: false,
            }),
          )
          .join("");
        showcaseContentHtml = `${standardCardsHtml}${wideCardsHtml}`;
      }

      return `
        <article class="spotlight-campaign reveal" data-campaign-id="${escapeHtml(section.id)}">
          <div class="spotlight-narrative">
            ${metaChipsHtml ? `<div class="spotlight-meta">${metaChipsHtml}</div>` : ""}
            <div>
              <p class="text-caption spotlight-tagline">${escapeHtml(section.tagline)}</p>
              <h3 class="text-heading">${escapeHtml(displayTitle)}</h3>
            </div>
            <div class="text-body text-secondary spotlight-description">
              ${formatRichTextHtml(section.description)}
            </div>
            ${metricsHtml}
            <div class="spotlight-actions">
              <button
                type="button"
                class="btn btn-primary"
                data-lightbox-gallery="${escapeHtml(galleryId)}"
                data-lightbox-index="0"
              >
                Inspect Campaign Gallery
              </button>
            </div>
          </div>
          <div class="${showcaseClass}" id="showcase-${escapeHtml(section.id)}">
            ${showcaseContentHtml}
          </div>
        </article>
      `;
    })
    .join("");

  bindPortfolioInteractions(container);
  if (SPOTLIGHT_LAYOUT_MODE === "masonry") {
    bindMasonryMediaQueries();
    syncSpotlightMasonryColumns(container);
  }
  if (revealController) revealController.observeNew(container);
}

function renderArchiveSection(
  sections,
  container,
  experimentalContainer,
  revealController,
) {
  if (!container) return;
  if (experimentalContainer) experimentalContainer.innerHTML = "";

  const archiveSections = [...sections]
    .filter((s) => !isSpotlightSection(s))
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));

  const clientSections = [];
  const gridWorks = [];

  archiveSections.forEach((section) => {
    if (!section.works || section.works.length === 0) return;

    if (section.layout === "grid") {
      section.works.forEach((work) => {
        gridWorks.push({ section, work });
      });
    } else {
      clientSections.push(section);
    }
  });

  if (clientSections.length === 0 && gridWorks.length === 0) {
    renderEmptyState(container, {
      title: "No independent projects published yet",
      message:
        "Freelance, volunteer, and playground projects will appear here once published.",
    });
    return;
  }

  let clientHtml = "";

  if (clientSections.length > 0) {
    clientHtml = clientSections
      .map((section) => {
        const galleryId = `client-${section.id}`;
        buildGalleryAndRegister(galleryId, section.title, section.works);
        const trackId = `track-${section.id}`;

        const slidesHtml = section.works
          .map((work, idx) => {
            const safeImg = sanitizeUrl(work.image_url);
            const itemLabel = work.title || work.type || `Visual ${idx + 1}`;
            const docUrl = isDocumentUrl(work.link_url) ? work.link_url : "";
            const triggerAttrs = docUrl
              ? `data-doc-url="${escapeHtml(sanitizeUrl(docUrl))}" data-doc-title="${escapeHtml(itemLabel)}" aria-label="Open document ${escapeHtml(itemLabel)} from ${escapeHtml(section.title)}"`
              : `data-lightbox-gallery="${escapeHtml(galleryId)}" data-lightbox-index="${idx}" aria-label="Preview ${escapeHtml(itemLabel)} from ${escapeHtml(section.title)}"`;

            return `
              <div class="showcase-slide">
                <div class="case-card case-card--media-only">
                  <div class="media-frame media-aspect-feed">
                    <button
                      type="button"
                      class="media-trigger"
                      ${triggerAttrs}
                    >
                      <img
                        src="${escapeHtml(safeImg)}"
                        alt="${escapeHtml(itemLabel)} for ${escapeHtml(section.title)}"
                        draggable="false"
                        loading="lazy"
                        decoding="async"
                      />
                    </button>
                  </div>
                </div>
              </div>
            `;
          })
          .join("");

        const archiveBadgeChipsHtml = parseBadgeChips(section.badge)
          .map((chip) => `<span class="tag-chip">${escapeHtml(chip)}</span>`)
          .join("");

        return `
          <article class="archive-featured-block reveal">
            <div class="archive-featured-info">
              <div class="spotlight-meta">
                ${archiveBadgeChipsHtml}
                <span class="tag-chip">${section.works.length} Deliverables</span>
              </div>
              <div>
                <p class="text-caption">${escapeHtml(section.tagline)}</p>
                <h3 class="text-heading-sm">${escapeHtml(section.title)}</h3>
              </div>
              <div class="text-body-sm text-secondary ledger-description">
                ${formatRichTextHtml(section.description)}
              </div>
              <div class="archive-featured-controls">
                <div class="spotlight-actions">
                  <button
                    type="button"
                    class="btn btn-secondary btn-compact"
                    data-lightbox-gallery="${escapeHtml(galleryId)}"
                    data-lightbox-index="0"
                  >
                    Open Gallery
                  </button>
                </div>
              </div>
            </div>
            <div class="archive-featured-gallery">
              <div
                class="showcase-carousel"
                data-can-scroll-left="false"
                data-can-scroll-right="false"
              >
                <button
                  type="button"
                  class="showcase-nav-btn showcase-nav-btn--prev"
                  data-scroll-track="${escapeHtml(trackId)}"
                  data-scroll-dir="-1"
                  aria-label="Scroll ${escapeHtml(section.title)} gallery left"
                  disabled
                  aria-disabled="true"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7" />
                  </svg>
                </button>
                <div class="showcase-track" id="${escapeHtml(trackId)}" tabindex="0" aria-label="${escapeHtml(section.title)} deliverables">
                  ${slidesHtml}
                </div>
                <button
                  type="button"
                  class="showcase-nav-btn showcase-nav-btn--next"
                  data-scroll-track="${escapeHtml(trackId)}"
                  data-scroll-dir="1"
                  aria-label="Scroll ${escapeHtml(section.title)} gallery right"
                  disabled
                  aria-disabled="true"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  let experimentalHtml = "";
  if (gridWorks.length > 0) {
    const expGalleryId = "experimental-archive";
    buildGalleryAndRegister(
      expGalleryId,
      "Experimental & Visual Identity Archive",
      gridWorks.map((entry) => entry.work),
    );

    const cardsHtml = gridWorks
      .map(({ work }, idx) => {
        const safeImg = sanitizeUrl(work.image_url);
        const title = work.title || work.type || "Visual Exploration";
        const categoryLabel = work.category || work.type || "Archive";
        const docUrl = isDocumentUrl(work.link_url) ? work.link_url : "";
        const externalUrl = resolveExternalActionUrl(work);

        let primaryActionHtml = "";
        if (docUrl) {
          primaryActionHtml = `
            <button
              type="button"
              class="btn btn-secondary btn-compact"
              data-doc-url="${escapeHtml(sanitizeUrl(docUrl))}"
              data-doc-title="${escapeHtml(title)}"
            >
              ${escapeHtml(resolveExternalActionLabel(work, docUrl) || "Open Document")}
            </button>
          `;
        } else if (externalUrl) {
          primaryActionHtml = `
            <a
              href="${escapeHtml(sanitizeUrl(externalUrl))}"
              target="_blank"
              rel="noopener noreferrer"
              class="btn btn-secondary btn-compact"
            >
              ${escapeHtml(resolveExternalActionLabel(work, externalUrl) || "View Project")}
            </a>
          `;
        } else {
          primaryActionHtml = `
            <button
              type="button"
              class="btn btn-secondary btn-compact"
              data-lightbox-gallery="${escapeHtml(expGalleryId)}"
              data-lightbox-index="${idx}"
            >
              ${escapeHtml(work.button_text || "View Project")}
            </button>
          `;
        }

        return `
          <article class="case-card archive-card reveal">
            <div class="media-frame media-aspect-wide">
              <button
                type="button"
                class="media-trigger"
                data-lightbox-gallery="${escapeHtml(expGalleryId)}"
                data-lightbox-index="${idx}"
                aria-label="Open ${escapeHtml(title)}"
              >
                <img
                  src="${escapeHtml(safeImg)}"
                  alt="${escapeHtml(title)}"
                  loading="lazy"
                  decoding="async"
                />
              </button>
            </div>
            <div class="case-card-body">
              <div class="spotlight-meta">
                <span class="tag-chip">${escapeHtml(categoryLabel)}</span>
              </div>
              <h3 class="text-heading-sm">${escapeHtml(title)}</h3>
              ${work.description ? `<p class="text-body-sm text-secondary">${escapeHtml(work.description)}</p>` : ""}
              <div class="case-card-footer">
                ${primaryActionHtml}
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    const expColsWide =
      gridWorks.length < 3
        ? gridWorks.length
        : Math.min(4, Math.max(3, gridWorks.length));

    experimentalHtml = `
      <div class="archive-experimental-block">
        <div class="archive-experimental-header reveal">
          <p class="text-caption">Selected Studies &amp; Identity Systems</p>
          <h3 class="text-heading-sm">Experimental &amp; Identity Archive</h3>
        </div>
        <div class="archive-asymmetric-grid" style="--exp-cols-wide: ${expColsWide};">
          ${cardsHtml}
        </div>
      </div>
    `;
  }

  if (experimentalContainer) {
    container.innerHTML = clientHtml;
    experimentalContainer.innerHTML = experimentalHtml;
    bindPortfolioInteractions(container);
    bindPortfolioInteractions(experimentalContainer);
    if (revealController) {
      revealController.observeNew(container);
      revealController.observeNew(experimentalContainer);
    }
  } else {
    container.innerHTML = `${clientHtml}${experimentalHtml}`;
    bindPortfolioInteractions(container);
    if (revealController) revealController.observeNew(container);
  }
}

function bindPortfolioInteractions(scope) {
  scope.querySelectorAll("[data-lightbox-gallery]").forEach((trigger) => {
    trigger.addEventListener("click", () => {
      const galleryId = trigger.getAttribute("data-lightbox-gallery");
      const index = Number.parseInt(
        trigger.getAttribute("data-lightbox-index") || "0",
        10,
      );
      openLightbox(galleryId, index, trigger);
    });
  });

  scope.querySelectorAll("[data-doc-url]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const url = btn.getAttribute("data-doc-url");
      const title = btn.getAttribute("data-doc-title") || "Document Preview";
      openDocumentModal(url, title, btn);
    });
  });

  scope.querySelectorAll("[data-scroll-track]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const trackId = btn.getAttribute("data-scroll-track");
      const direction = Number.parseInt(
        btn.getAttribute("data-scroll-dir") || "1",
        10,
      );
      const track = document.getElementById(trackId);
      if (!track) return;
      const step = Math.max(280, Math.floor(track.clientWidth * 0.75));
      track.scrollBy({ left: direction * step, behavior: "smooth" });
    });
  });

  // Sync carousel edge fade states and floating arrow disabled states on scroll and resize.
  scope.querySelectorAll(".showcase-carousel").forEach((carousel) => {
    const track = carousel.querySelector(".showcase-track");
    if (!track) return;
    const prevBtn = carousel.querySelector(".showcase-nav-btn--prev");
    const nextBtn = carousel.querySelector(".showcase-nav-btn--next");
    let rafPending = false;

    const syncCarouselState = () => {
      rafPending = false;
      const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
      const canLeft = track.scrollLeft > 2;
      const canRight = maxScroll > 2 && track.scrollLeft < maxScroll - 2;

      carousel.setAttribute("data-can-scroll-left", String(canLeft));
      carousel.setAttribute("data-can-scroll-right", String(canRight));

      if (prevBtn) {
        prevBtn.disabled = !canLeft;
        prevBtn.setAttribute("aria-disabled", String(!canLeft));
      }
      if (nextBtn) {
        nextBtn.disabled = !canRight;
        nextBtn.setAttribute("aria-disabled", String(!canRight));
      }
    };

    const scheduleSync = () => {
      if (rafPending) return;
      rafPending = true;
      window.requestAnimationFrame(syncCarouselState);
    };

    track.addEventListener("scroll", scheduleSync, { passive: true });
    if ("ResizeObserver" in window) {
      const ro = new ResizeObserver(scheduleSync);
      ro.observe(track);
    } else {
      window.addEventListener("resize", scheduleSync, { passive: true });
    }
    window.requestAnimationFrame(syncCarouselState);

    // Primary left-mouse drag scrolling for desktop carousels while leaving touch swipe native.
    const DRAG_THRESHOLD = 6;
    let isPointerDown = false;
    let hasDragged = false;
    let suppressNextClick = false;
    let activePointerId = null;
    let startX = 0;
    let startScrollLeft = 0;

    track.addEventListener("dragstart", (event) => {
      event.preventDefault();
    });

    track.addEventListener(
      "click",
      (event) => {
        if (!suppressNextClick) return;
        suppressNextClick = false;
        event.preventDefault();
        event.stopPropagation();
      },
      true,
    );

    const finishDrag = () => {
      if (!isPointerDown) return;
      const didDrag = hasDragged;
      isPointerDown = false;
      hasDragged = false;
      activePointerId = null;
      track.classList.remove("is-dragging");
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("blur", finishDrag);

      if (didDrag) {
        suppressNextClick = true;
        window.setTimeout(() => {
          suppressNextClick = false;
        }, 0);
      }
    };

    const onPointerMove = (event) => {
      if (!isPointerDown || event.pointerId !== activePointerId) return;
      const deltaX = event.clientX - startX;
      if (!hasDragged && Math.abs(deltaX) > DRAG_THRESHOLD) {
        hasDragged = true;
        track.classList.add("is-dragging");
      }
      if (hasDragged) {
        track.scrollLeft = startScrollLeft - deltaX;
      }
    };

    const onPointerUp = (event) => {
      if (activePointerId !== null && event.pointerId !== activePointerId) return;
      finishDrag();
    };

    track.addEventListener("pointerdown", (event) => {
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      if (track.scrollWidth <= track.clientWidth + 2) return;

      isPointerDown = true;
      hasDragged = false;
      suppressNextClick = false;
      activePointerId = event.pointerId;
      startX = event.clientX;
      startScrollLeft = track.scrollLeft;

      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("pointercancel", onPointerUp);
      window.addEventListener("blur", finishDrag);
    });
  });
}

export async function initPortfolio(revealController) {
  const spotlightContainer = document.getElementById("spotlight-container");
  const archiveContainer = document.getElementById("archive-container");
  const experimentalContainer = document.getElementById(
    "archive-experimental-container",
  );

  async function loadAndRender(forceRefresh = false) {
    renderLoadingState(spotlightContainer, {
      title: "Loading agency campaigns",
      count: 2,
    });
    renderLoadingState(archiveContainer, {
      title: "Loading independent work",
      count: 3,
    });
    if (experimentalContainer) experimentalContainer.innerHTML = "";

    try {
      const sections = await fetchPortfolioData(forceRefresh);
      if (!sections || sections.length === 0) {
        renderEmptyState(spotlightContainer, {
          title: "No agency campaigns published",
          message: "Agency campaign highlights will appear here once published.",
        });
        renderEmptyState(archiveContainer, {
          title: "No independent projects published yet",
          message:
            "Freelance, volunteer, and playground projects will appear here once published.",
        });
        if (experimentalContainer) experimentalContainer.innerHTML = "";
        return;
      }

      renderSpotlightSection(sections, spotlightContainer, revealController);
      renderArchiveSection(
        sections,
        archiveContainer,
        experimentalContainer,
        revealController,
      );
    } catch (error) {
      const retry = () => loadAndRender(true);
      renderErrorState(spotlightContainer, {
        title: "Unable to load agency campaigns",
        message: error?.message || "Please check your connection and try again.",
        onRetry: retry,
      });
      renderErrorState(archiveContainer, {
        title: "Unable to load independent work",
        message: error?.message || "Please check your connection and try again.",
        onRetry: retry,
      });
      if (experimentalContainer) experimentalContainer.innerHTML = "";
    }
  }

  await loadAndRender(false);
}
