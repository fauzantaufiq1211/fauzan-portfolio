import { DB_TABLES, supabase } from "../config/supabase-client.js";
import {
  closeModalDialog,
  escapeHtml,
  formatRichTextHtml,
  normalizeDashes,
  openModalDialog,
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

const caseStudyRegistry = new Map();
let caseStudyOrder = [];
let activeCaseStudyIndex = -1;
let activeCaseStudyTrigger = null;
let caseStudyNavBound = false;
let masonryMediaBound = false;
let memoryPortfolioCache = null;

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

function registerCaseStudy(sectionId, entry) {
  if (!caseStudyRegistry.has(sectionId)) {
    caseStudyOrder.push(sectionId);
  }
  caseStudyRegistry.set(sectionId, entry);
}

function isImageUrl(url) {
  if (!url) return false;
  return /\.(jpeg|jpg|gif|png|webp|svg)(\?.*)?$/i.test(url);
}

function isDocumentUrl(url) {
  if (!url) return false;
  return url.includes("drive.google.com") || /\.pdf(\?.*)?$/i.test(url);
}

// Legacy rows store unhosted relative paths like "images/portfolio/..." in link_url; use image_url instead.
function resolvePreviewImageUrl(item) {
  const link = item.link_url ? String(item.link_url).trim() : "";
  if (link.startsWith("http") && isImageUrl(link)) {
    return link;
  }
  return item.image_url || "";
}

function resolveExternalActionUrl(item) {
  const link = item.link_url ? String(item.link_url).trim() : "";
  if (!link || !link.startsWith("http")) return "";
  if (isImageUrl(link) || link === item.image_url) return "";
  return link;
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

    return {
      id: String(section.id || ""),
      title: normalizeDashes(section.title || "").trim(),
      tagline: normalizeDashes(section.tagline || "").trim(),
      description: normalizeDashes(section.description || ""),
      badge: normalizeDashes(section.badge || "").trim(),
      metrics: normalizeSectionMetrics(section.metrics),
      layout: String(section.layout || "slider").trim().toLowerCase(),
      sort_order: section.sort_order ?? 0,
      works: works.map((item) => ({
        title: normalizeDashes(item.title || ""),
        description: normalizeDashes(item.description || ""),
        category: normalizeDashes(item.category || ""),
        type: normalizeDashes(item.type || "Campaign Visual"),
        button_text: normalizeDashes(item.button_text || "Inspect"),
        image_url: item.image_url || "",
        link_url: item.link_url || "",
      })),
    };
  });
}

async function fetchPortfolioData(forceRefresh = false) {
  if (!forceRefresh && memoryPortfolioCache) {
    return memoryPortfolioCache;
  }

  if (!forceRefresh) {
    try {
      const cached = sessionStorage.getItem(PORTFOLIO_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) {
          memoryPortfolioCache = parsed;
          return parsed;
        }
      }
    } catch {
      // Proceed to network query if sessionStorage is unavailable.
    }
  }

  const { data, error } = await supabase
    .from(DB_TABLES.PORTFOLIO_SECTIONS)
    .select("*, works: portfolio_items(*)")
    .order("sort_order", { ascending: true });

  if (error) throw error;

  const normalized = normalizeSections(data);
  memoryPortfolioCache = normalized;

  try {
    sessionStorage.setItem(PORTFOLIO_CACHE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota errors.
  }

  return normalized;
}

function buildGalleryAndRegister(galleryId, sectionTitle, works) {
  const galleryItems = works.map((work, idx) => ({
    src: resolvePreviewImageUrl(work),
    title: work.title || `${sectionTitle}: ${work.type || `Artifact ${idx + 1}`}`,
    subtitle: work.category || work.type || sectionTitle,
    externalUrl: isDocumentUrl(work.link_url) ? "" : resolveExternalActionUrl(work),
    actionLabel: work.button_text || "Open Live Post",
  }));
  registerGallery(galleryId, galleryItems);
  return galleryItems;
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
      title: "No featured campaigns published",
      message: "Featured campaign case studies will appear here once published.",
    });
    return;
  }

  container.innerHTML = spotlightSections
    .map((section) => {
      const fallbackMeta = SPOTLIGHT_META[section.id] || null;
      const displayTitle =
        section.title || fallbackMeta?.title || "Featured Campaign";
      const roleLabel = section.badge || fallbackMeta?.role || "";
      const metaChipsHtml = [
        fallbackMeta?.client
          ? `<span class="tag-chip">${escapeHtml(fallbackMeta.client)}</span>`
          : "",
        roleLabel
          ? `<span class="tag-chip">${escapeHtml(roleLabel)}</span>`
          : "",
      ]
        .filter(Boolean)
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

      registerCaseStudy(section.id, {
        section,
        displayTitle,
        client: displayTitle,
        role: roleLabel || "Contributor",
        galleryId,
        metrics: resolvedMetrics,
      });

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
              <button
                type="button"
                class="btn btn-secondary"
                data-open-case-study="${escapeHtml(section.id)}"
              >
                Read Case Study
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
      title: "No archive projects published yet",
      message: "Client deliverables and visual studies will appear here once published.",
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

        registerCaseStudy(section.id, {
          section,
          displayTitle: section.title || section.id,
          client: section.title || section.id,
          role: section.badge || "Contributor",
          galleryId,
          metrics: Array.isArray(section.metrics) ? section.metrics : [],
        });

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

        return `
          <article class="archive-featured-block reveal">
            <div class="archive-featured-info">
              <div class="spotlight-meta">
                ${section.badge ? `<span class="tag-chip">${escapeHtml(section.badge)}</span>` : ""}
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
                  <button
                    type="button"
                    class="btn btn-subtle btn-compact"
                    data-open-case-study="${escapeHtml(section.id)}"
                  >
                    Case Study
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
              ${escapeHtml(work.button_text || "View Project")}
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
              ${escapeHtml(work.button_text || "View Project")}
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

function renderCaseStudyContent(sectionId) {
  const entry = caseStudyRegistry.get(sectionId);
  const dialog = document.getElementById("case-study-dialog");
  const titleEl = document.getElementById("case-study-title");
  const kickerEl = document.getElementById("case-study-kicker");
  const bodyEl = document.getElementById("case-study-body");
  const counterEl = document.getElementById("case-study-counter");
  const prevBtn = document.getElementById("case-study-prev");
  const nextBtn = document.getElementById("case-study-next");
  const galleryBtn = document.getElementById("case-study-gallery-btn");
  if (!entry || !dialog || !bodyEl) return false;

  const { section, displayTitle, client, role, galleryId, metrics } = entry;
  const works = Array.isArray(section.works) ? section.works : [];
  const uniqueFormats = Array.from(
    new Set(works.map((w) => String(w.type || "").trim()).filter(Boolean)),
  );
  const uniqueCategories = Array.from(
    new Set(works.map((w) => String(w.category || "").trim()).filter(Boolean)),
  );
  const scopeSummary =
    uniqueFormats.length > 0 ? uniqueFormats.join(", ") : "Visual Campaign";
  const categorySummary =
    uniqueCategories.length > 0
      ? uniqueCategories.join(", ")
      : section.layout === "spotlight"
        ? "Featured Campaign"
        : "Client Campaign";

  if (kickerEl) kickerEl.textContent = role || "Case Study";
  if (titleEl) titleEl.textContent = displayTitle;

  const totalStudies = caseStudyOrder.length;
  const hasMultiple = totalStudies > 1;
  if (counterEl) {
    counterEl.textContent = `${activeCaseStudyIndex + 1} of ${totalStudies}`;
  }
  if (prevBtn) {
    prevBtn.disabled = !hasMultiple;
    prevBtn.setAttribute("aria-disabled", String(!hasMultiple));
  }
  if (nextBtn) {
    nextBtn.disabled = !hasMultiple;
    nextBtn.setAttribute("aria-disabled", String(!hasMultiple));
  }
  if (galleryBtn) {
    galleryBtn.hidden = works.length === 0;
    galleryBtn.setAttribute("data-cs-lightbox-gallery", galleryId);
    galleryBtn.setAttribute("data-cs-lightbox-index", "0");
  }

  const descriptionHtml = formatRichTextHtml(section.description);
  const hasBrief = Boolean(section.tagline || descriptionHtml);
  const verifiedMetrics = Array.isArray(metrics) ? metrics.filter((m) => m.label || m.value) : [];

  const thumbsHtml = works
    .map((work, idx) => {
      const safeImg = sanitizeUrl(work.image_url);
      const label = work.title || work.type || `Artifact ${idx + 1}`;
      return `
        <button
          type="button"
          class="case-study-thumb-btn"
          data-cs-lightbox-gallery="${escapeHtml(galleryId)}"
          data-cs-lightbox-index="${idx}"
          aria-label="Preview ${escapeHtml(label)}"
        >
          <img src="${escapeHtml(safeImg)}" alt="${escapeHtml(label)}" loading="lazy" decoding="async" />
        </button>
      `;
    })
    .join("");

  let sectionNum = 1;
  const nextSectionLabel = (heading) =>
    `${String(sectionNum++).padStart(2, "0")}. ${heading}`;

  const briefSectionHtml = hasBrief
    ? `
      <section class="case-study-section">
        <p class="case-study-section-kicker">${escapeHtml(nextSectionLabel("Challenge & Brief"))}</p>
        ${section.tagline ? `<h4 class="text-heading-sm">${escapeHtml(section.tagline)}</h4>` : ""}
        ${descriptionHtml ? `<div class="text-body text-secondary ledger-description">${descriptionHtml}</div>` : ""}
      </section>
    `
    : "";

  const solutionSectionHtml =
    works.length > 0
      ? `
        <section class="case-study-section">
          <p class="case-study-section-kicker">${escapeHtml(nextSectionLabel("Solution & Deliverables"))}</p>
          <p class="text-body-sm text-secondary">
            ${works.length} ${works.length === 1 ? "deliverable" : "deliverables"} produced across ${escapeHtml(scopeSummary)}.
          </p>
          <div class="case-study-deliverables-grid">${thumbsHtml}</div>
        </section>
      `
      : "";

  const impactSectionHtml =
    verifiedMetrics.length > 0
      ? `
        <section class="case-study-section">
          <p class="case-study-section-kicker">${escapeHtml(nextSectionLabel("Impact"))}</p>
          <div class="case-study-metrics-grid">
            ${verifiedMetrics
              .map(
                (m) => `
              <div class="case-study-metric-box">
                <span class="case-study-metric-val">${escapeHtml(m.value)}</span>
                <span class="text-caption">${escapeHtml(m.label)}</span>
              </div>
            `,
              )
              .join("")}
          </div>
        </section>
      `
      : "";

  bodyEl.innerHTML = `
    <aside class="case-study-sidebar" aria-label="Project metadata">
      <dl class="case-study-meta-list">
        <div class="case-study-meta-item">
          <dt class="case-study-meta-label">Category</dt>
          <dd class="case-study-meta-value">${escapeHtml(categorySummary)}</dd>
        </div>
        <div class="case-study-meta-item">
          <dt class="case-study-meta-label">Client</dt>
          <dd class="case-study-meta-value">${escapeHtml(client)}</dd>
        </div>
        <div class="case-study-meta-item">
          <dt class="case-study-meta-label">Role</dt>
          <dd class="case-study-meta-value">${escapeHtml(role)}</dd>
        </div>
        <div class="case-study-meta-item">
          <dt class="case-study-meta-label">Deliverables</dt>
          <dd class="case-study-meta-value">${works.length} ${works.length === 1 ? "artifact" : "artifacts"}</dd>
        </div>
        <div class="case-study-meta-item">
          <dt class="case-study-meta-label">Scope</dt>
          <dd class="case-study-meta-value">${escapeHtml(scopeSummary)}</dd>
        </div>
      </dl>
    </aside>

    <div class="case-study-main">
      ${briefSectionHtml}
      ${solutionSectionHtml}
      ${impactSectionHtml}
    </div>
  `;

  bodyEl.scrollTop = 0;
  const mainPane = bodyEl.querySelector(".case-study-main");
  if (mainPane) mainPane.scrollTop = 0;

  bodyEl.querySelectorAll("[data-cs-lightbox-gallery]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const targetGallery = btn.getAttribute("data-cs-lightbox-gallery");
      const targetIdx = Number.parseInt(
        btn.getAttribute("data-cs-lightbox-index") || "0",
        10,
      );
      closeModalDialog(dialog);
      if (dialog.open) {
        dialog.addEventListener(
          "close",
          () => openLightbox(targetGallery, targetIdx, activeCaseStudyTrigger),
          { once: true },
        );
      } else {
        openLightbox(targetGallery, targetIdx, activeCaseStudyTrigger);
      }
    });
  });

  return true;
}

function stepCaseStudy(delta) {
  if (caseStudyOrder.length <= 1) return;
  activeCaseStudyIndex =
    (activeCaseStudyIndex + delta + caseStudyOrder.length) %
    caseStudyOrder.length;
  renderCaseStudyContent(caseStudyOrder[activeCaseStudyIndex]);
}

function bindCaseStudyDialogControls() {
  if (caseStudyNavBound) return;
  caseStudyNavBound = true;

  const dialog = document.getElementById("case-study-dialog");
  const prevBtn = document.getElementById("case-study-prev");
  const nextBtn = document.getElementById("case-study-next");
  const galleryBtn = document.getElementById("case-study-gallery-btn");

  prevBtn?.addEventListener("click", () => stepCaseStudy(-1));
  nextBtn?.addEventListener("click", () => stepCaseStudy(1));

  galleryBtn?.addEventListener("click", () => {
    const targetGallery = galleryBtn.getAttribute("data-cs-lightbox-gallery");
    if (!targetGallery || !dialog) return;
    closeModalDialog(dialog);
    if (dialog.open) {
      dialog.addEventListener(
        "close",
        () => openLightbox(targetGallery, 0, activeCaseStudyTrigger),
        { once: true },
      );
    } else {
      openLightbox(targetGallery, 0, activeCaseStudyTrigger);
    }
  });

  document.addEventListener("keydown", (event) => {
    if (!dialog || !dialog.open) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      stepCaseStudy(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      stepCaseStudy(1);
    }
  });
}

function openCaseStudyModal(sectionId, triggerEl = document.activeElement) {
  const dialog = document.getElementById("case-study-dialog");
  const idx = caseStudyOrder.indexOf(sectionId);
  if (!dialog || idx === -1) return;

  bindCaseStudyDialogControls();
  activeCaseStudyIndex = idx;
  activeCaseStudyTrigger = triggerEl;
  if (!renderCaseStudyContent(sectionId)) return;
  openModalDialog(dialog, triggerEl);
}

function bindPortfolioInteractions(scope) {
  scope.querySelectorAll("[data-open-case-study]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const sectionId = btn.getAttribute("data-open-case-study");
      if (sectionId) openCaseStudyModal(sectionId, btn);
    });
  });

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
      title: "Loading featured campaign case studies",
      count: 2,
    });
    renderLoadingState(archiveContainer, {
      title: "Loading client and experimental work archive",
      count: 3,
    });
    if (experimentalContainer) experimentalContainer.innerHTML = "";

    try {
      const sections = await fetchPortfolioData(forceRefresh);
      if (!sections || sections.length === 0) {
        renderEmptyState(spotlightContainer, {
          title: "No campaigns available",
          message: "Campaign case studies will appear here once published.",
        });
        renderEmptyState(archiveContainer, {
          title: "No archive items available",
          message: "Client and experimental projects will appear here once published.",
        });
        if (experimentalContainer) experimentalContainer.innerHTML = "";
        return;
      }

      caseStudyRegistry.clear();
      caseStudyOrder = [];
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
        title: "Unable to load featured campaigns",
        message: error?.message || "Please check your connection and try again.",
        onRetry: retry,
      });
      renderErrorState(archiveContainer, {
        title: "Unable to load curated work archive",
        message: error?.message || "Please check your connection and try again.",
        onRetry: retry,
      });
      if (experimentalContainer) experimentalContainer.innerHTML = "";
    }
  }

  await loadAndRender(false);
}
