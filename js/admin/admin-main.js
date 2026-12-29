import { DB_TABLES, supabase } from "../config/supabase-client.js";
import {
  closeModalDialog,
  escapeHtml,
  normalizeDashes,
  openModalDialog,
  parseDescriptionList,
  renderErrorState,
  renderLoadingState,
  sanitizeUrl,
} from "../utils/dom.js";
import {
  closeAdminAuthDialogs,
  initAuth,
  initMfaSecurityModal,
} from "./auth.js";
import {
  initInfrastructureControls,
  loadInfrastructureMetrics,
} from "./analytics-overview.js";
import {
  getSectionDisplayTitle,
  getSectionsCache,
  invalidatePublicPortfolioCache,
  loadPortfolioItems,
  loadPortfolioSections,
  uploadCompetencyIcon,
  uploadPortfolioWebP,
} from "./crud-portfolio.js";
import {
  ensureExperienceCompaniesLoaded,
  getExperienceCompanies,
  invalidateExperienceCompaniesCache,
  loadAdminCompetencies,
  loadAdminEducation,
  loadAdminExperience,
} from "./crud-profile.js";
import {
  initInboxControls,
  loadInbox,
  updateInboxUnreadBadge,
} from "./inbox.js";
import {
  dismissOpenCityPicker,
  initCityPickers,
  renderCityComboboxFieldHtml,
  validateCityPickerField,
} from "./city-picker.js";
import {
  dismissOpenRichLinkBar,
  initRichEditors,
  renderRichEditorFieldHtml,
  serializeRichEditorValue,
} from "./rich-editor.js";

let currentTab = "overview";
let clockTimer = null;
let activeModalConfig = null;
let activeModalRequestId = 0;
let pendingConfirmAction = null;
const activeFieldCleanups = [];

let activeAdminLenis = null;
let adminModalStateListener = null;
let adminBodyResizeObserver = null;
let adminLenisResizeRafId = 0;
let activeAdminRafScrollCancel = null;
let adminTabIndicatorState = null;
let adminTabIndicatorRafId = 0;
let activeAdminViewAnim = null;
let mobileSidebarCloseTimer = 0;

const ADMIN_SCROLL_CANCEL_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  " ",
  "Spacebar",
]);

function cancelActiveAdminRafScroll() {
  if (activeAdminRafScrollCancel) {
    activeAdminRafScrollCancel();
    activeAdminRafScrollCancel = null;
  }
}

function scrollAdminInstantY(top) {
  try {
    window.scrollTo({ top, behavior: "instant" });
  } catch {
    window.scrollTo(0, top);
  }
}

// Smoothly scrolls the admin viewport across OS motion settings, cancelling on user input.
function smoothScrollAdminToY(
  targetY,
  { duration = 480, immediate = false } = {},
) {
  const safeY = Math.max(0, Number(targetY) || 0);
  cancelActiveAdminRafScroll();

  if (immediate) {
    if (activeAdminLenis) {
      activeAdminLenis.scrollTo(safeY, { immediate: true, force: true });
    } else {
      scrollAdminInstantY(safeY);
    }
    return;
  }

  if (activeAdminLenis) {
    activeAdminLenis.scrollTo(safeY, { duration: 0.65 });
    return;
  }

  const rootEl = document.documentElement;
  const startY = window.scrollY || rootEl.scrollTop || 0;
  const maxScrollY = Math.max(0, rootEl.scrollHeight - window.innerHeight);
  const clampedY = Math.min(maxScrollY, safeY);
  const deltaY = clampedY - startY;
  if (Math.abs(deltaY) < 1) return;

  let rafId = 0;
  let stopped = false;
  const startTime = performance.now();

  function cleanup() {
    if (stopped) return;
    stopped = true;
    if (rafId) window.cancelAnimationFrame(rafId);
    window.removeEventListener("touchstart", cleanup);
    window.removeEventListener("wheel", cleanup);
    window.removeEventListener("keydown", handleKeyCancel);
    if (activeAdminRafScrollCancel === cleanup) {
      activeAdminRafScrollCancel = null;
    }
  }

  function handleKeyCancel(event) {
    if (ADMIN_SCROLL_CANCEL_KEYS.has(event.key) || event.code === "Space") {
      cleanup();
    }
  }

  activeAdminRafScrollCancel = cleanup;
  window.addEventListener("touchstart", cleanup, { passive: true });
  window.addEventListener("wheel", cleanup, { passive: true });
  window.addEventListener("keydown", handleKeyCancel);

  function step(now) {
    if (stopped) return;
    const progress = Math.min(1, (now - startTime) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    scrollAdminInstantY(startY + deltaY * eased);

    if (progress < 1) {
      rafId = window.requestAnimationFrame(step);
    } else {
      cleanup();
    }
  }

  rafId = window.requestAnimationFrame(step);
}

function scheduleAdminLenisResize() {
  if (!activeAdminLenis || adminLenisResizeRafId) return;
  adminLenisResizeRafId = window.requestAnimationFrame(() => {
    adminLenisResizeRafId = 0;
    activeAdminLenis?.resize();
  });
}

// Load Lenis lazily on fine-pointer desktops so admin scrolling stays smooth regardless of OS animation flags.
async function initAdminDesktopLenis() {
  if (activeAdminLenis) return;
  if (!window.matchMedia("(pointer: fine)").matches) return;

  try {
    const { default: Lenis } = await import("../vendor/lenis.js");
    if (activeAdminLenis) return;

    activeAdminLenis = new Lenis({
      lerp: 0.1,
      smoothWheel: true,
      syncTouch: false,
      allowNestedScroll: true,
      autoRaf: true,
      respectReducedMotion: false,
      prevent: (node) =>
        Boolean(
          node.closest(
            "dialog, [data-lenis-prevent], .city-listbox, .rich-editor-surface",
          ),
        ),
    });

    adminModalStateListener = (event) => {
      if (!activeAdminLenis) return;
      if (event.detail?.locked) activeAdminLenis.stop();
      else activeAdminLenis.start();
    };
    document.addEventListener("ft:modal-state", adminModalStateListener);

    if ("ResizeObserver" in window && document.body) {
      adminBodyResizeObserver = new ResizeObserver(scheduleAdminLenisResize);
      adminBodyResizeObserver.observe(document.body);
    }
  } catch (error) {
    console.warn("Admin Lenis smooth scroll skipped; using native scroll.", error);
  }
}

function cancelActiveAdminViewAnimation() {
  if (!activeAdminViewAnim) return;
  window.cancelAnimationFrame(activeAdminViewAnim.rafId);
  activeAdminViewAnim.el.style.opacity = "";
  activeAdminViewAnim.el.style.transform = "";
  activeAdminViewAnim = null;
}

function animateAdminViewEntrance(viewEl) {
  cancelActiveAdminViewAnimation();
  if (!viewEl) return;

  const duration = 220;
  const startTime = performance.now();
  viewEl.style.opacity = "0";
  viewEl.style.transform = "translate3d(0, 10px, 0)";

  const state = { el: viewEl, rafId: 0 };
  activeAdminViewAnim = state;

  function step(now) {
    if (activeAdminViewAnim !== state) return;
    const progress = Math.min(1, (now - startTime) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    viewEl.style.opacity = eased.toFixed(4);
    viewEl.style.transform = `translate3d(0, ${((1 - eased) * 10).toFixed(2)}px, 0)`;

    if (progress < 1) {
      state.rafId = window.requestAnimationFrame(step);
    } else {
      viewEl.style.opacity = "";
      viewEl.style.transform = "";
      activeAdminViewAnim = null;
    }
  }

  state.rafId = window.requestAnimationFrame(step);
}

function measureAdminTabRect(sidebarEl, targetBtn) {
  if (!sidebarEl || !targetBtn) return null;
  const sidebarRect = sidebarEl.getBoundingClientRect();
  const btnRect = targetBtn.getBoundingClientRect();
  if (btnRect.width <= 0 || btnRect.height <= 0) return null;
  const styles = window.getComputedStyle(sidebarEl);
  const borderLeft = Number.parseFloat(styles.borderLeftWidth) || 0;
  const borderTop = Number.parseFloat(styles.borderTopWidth) || 0;
  return {
    x: btnRect.left - sidebarRect.left - borderLeft + sidebarEl.scrollLeft,
    y: btnRect.top - sidebarRect.top - borderTop + sidebarEl.scrollTop,
    width: btnRect.width,
    height: btnRect.height,
  };
}

function applyAdminTabIndicatorFrame(indicatorEl, rect) {
  indicatorEl.style.transform = `translate3d(${rect.x}px, ${rect.y}px, 0)`;
  indicatorEl.style.width = `${rect.width}px`;
  indicatorEl.style.height = `${rect.height}px`;
  indicatorEl.classList.add("is-ready");
}

function animateAdminTabIndicator(targetBtn, { immediate = false } = {}) {
  const sidebarEl = document.getElementById("admin-sidebar");
  const indicatorEl = document.getElementById("admin-tab-indicator");
  if (!sidebarEl || !indicatorEl || !targetBtn) return;

  sidebarEl.classList.add("has-tab-indicator");
  const targetRect = measureAdminTabRect(sidebarEl, targetBtn);
  if (!targetRect) return;

  if (adminTabIndicatorRafId) {
    window.cancelAnimationFrame(adminTabIndicatorRafId);
    adminTabIndicatorRafId = 0;
  }

  if (immediate || !adminTabIndicatorState) {
    adminTabIndicatorState = { ...targetRect };
    applyAdminTabIndicatorFrame(indicatorEl, adminTabIndicatorState);
    return;
  }

  const startRect = { ...adminTabIndicatorState };
  const duration = 280;
  const startTime = performance.now();

  function step(now) {
    const progress = Math.min(1, (now - startTime) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    adminTabIndicatorState = {
      x: startRect.x + (targetRect.x - startRect.x) * eased,
      y: startRect.y + (targetRect.y - startRect.y) * eased,
      width: startRect.width + (targetRect.width - startRect.width) * eased,
      height: startRect.height + (targetRect.height - startRect.height) * eased,
    };
    applyAdminTabIndicatorFrame(indicatorEl, adminTabIndicatorState);

    if (progress < 1) {
      adminTabIndicatorRafId = window.requestAnimationFrame(step);
    } else {
      adminTabIndicatorRafId = 0;
    }
  }

  adminTabIndicatorRafId = window.requestAnimationFrame(step);
}

function syncActiveAdminTabIndicator(options = {}) {
  const activeBtn = document.querySelector(
    `[data-admin-tab="${currentTab}"]`,
  );
  if (activeBtn) animateAdminTabIndicator(activeBtn, options);
}

function destroyAdminLenis() {
  cancelActiveAdminRafScroll();
  cancelActiveAdminViewAnimation();
  if (adminTabIndicatorRafId) {
    window.cancelAnimationFrame(adminTabIndicatorRafId);
    adminTabIndicatorRafId = 0;
  }
  if (adminLenisResizeRafId) {
    window.cancelAnimationFrame(adminLenisResizeRafId);
    adminLenisResizeRafId = 0;
  }
  if (mobileSidebarCloseTimer) {
    window.clearTimeout(mobileSidebarCloseTimer);
    mobileSidebarCloseTimer = 0;
  }
  if (adminBodyResizeObserver) {
    adminBodyResizeObserver.disconnect();
    adminBodyResizeObserver = null;
  }
  if (adminModalStateListener) {
    document.removeEventListener("ft:modal-state", adminModalStateListener);
    adminModalStateListener = null;
  }
  if (!activeAdminLenis) return;
  activeAdminLenis.stop();
  activeAdminLenis.destroy();
  activeAdminLenis = null;
}

function runActiveFieldCleanups() {
  while (activeFieldCleanups.length > 0) {
    const cleanupFn = activeFieldCleanups.pop();
    if (typeof cleanupFn === "function") cleanupFn();
  }
}

function formatMetricsFieldValue(rawMetrics) {
  if (!rawMetrics) return "";
  let list = rawMetrics;
  if (typeof rawMetrics === "string") {
    try {
      list = JSON.parse(rawMetrics);
    } catch {
      return "";
    }
  }
  if (!Array.isArray(list)) return "";
  return list
    .filter((item) => item && (item.label || item.value))
    .map(
      (item) =>
        `${String(item.label || "").trim()} | ${String(item.value || "").trim()}`,
    )
    .join("\n");
}

function parseMetricsFieldInput(rawText) {
  const trimmed = String(rawText || "").trim();
  if (!trimmed) return { metrics: [], invalidLine: null };

  const metrics = [];
  const lines = trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    const pipeIdx = line.indexOf("|");
    if (pipeIdx === -1) {
      return { metrics: [], invalidLine: line };
    }
    const label = line.slice(0, pipeIdx).trim();
    const value = line.slice(pipeIdx + 1).trim();
    if (!label || !value) {
      return { metrics: [], invalidLine: line };
    }
    metrics.push({ label, value });
  }

  return { metrics, invalidLine: null };
}

const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const MONTH_LOOKUP = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function parseMonthYearPart(partText) {
  const clean = String(partText || "").trim();
  if (!clean) return { month: null, year: null };

  const monthYearMatch = clean.match(/^([A-Za-z]+)\.?\s+(\d{4})$/);
  if (monthYearMatch) {
    const monthNum = MONTH_LOOKUP[monthYearMatch[1].toLowerCase()] || null;
    const yearNum = Number.parseInt(monthYearMatch[2], 10);
    return { month: monthNum, year: yearNum };
  }

  const yearOnlyMatch = clean.match(/^(\d{4})$/);
  if (yearOnlyMatch) {
    return { month: null, year: Number.parseInt(yearOnlyMatch[1], 10) };
  }

  return { month: null, year: null };
}

export function parsePeriodString(rawPeriod, fallbackOngoing = false) {
  const normalized = normalizeDashes(String(rawPeriod || "")).trim();
  if (!normalized) {
    return {
      startMonth: null,
      startYear: null,
      endMonth: null,
      endYear: null,
      isOngoing: Boolean(fallbackOngoing),
    };
  }

  const parts = normalized
    .split(/\s*-\s*|\s+to\s+/i)
    .map((p) => p.trim())
    .filter(Boolean);

  const start = parseMonthYearPart(parts[0] || "");
  const rightRaw = parts[1] || "";
  const isPresent = /\b(present|current|now|ongoing)\b/i.test(rightRaw);

  if (isPresent || (!rightRaw && fallbackOngoing)) {
    return {
      startMonth: start.month,
      startYear: start.year,
      endMonth: null,
      endYear: null,
      isOngoing: true,
    };
  }

  const end = parseMonthYearPart(rightRaw);
  return {
    startMonth: start.month,
    startYear: start.year,
    endMonth: end.month,
    endYear: end.year,
    isOngoing: Boolean(fallbackOngoing),
  };
}

export function serializePeriodSelection({
  startMonth,
  startYear,
  endMonth,
  endYear,
  isOngoing,
}) {
  const sMonth = Number.parseInt(String(startMonth || ""), 10);
  const sYear = Number.parseInt(String(startYear || ""), 10);

  if (!sMonth || sMonth < 1 || sMonth > 12 || !sYear) {
    return { value: null, error: "Select both a Start Month and Start Year." };
  }

  const startLabel = `${MONTH_LABELS[sMonth - 1]} ${sYear}`;
  if (isOngoing) {
    return { value: `${startLabel} - Present`, error: null };
  }

  const eMonth = Number.parseInt(String(endMonth || ""), 10);
  const eYear = Number.parseInt(String(endYear || ""), 10);
  if (!eMonth || eMonth < 1 || eMonth > 12 || !eYear) {
    return {
      value: null,
      error: "Select an End Month and End Year, or mark the period as Present.",
    };
  }

  if (eYear * 12 + eMonth < sYear * 12 + sMonth) {
    return {
      value: null,
      error: "End date cannot be earlier than start date.",
    };
  }

  const endLabel = `${MONTH_LABELS[eMonth - 1]} ${eYear}`;
  return { value: `${startLabel} - ${endLabel}`, error: null };
}

const CUSTOM_AGENCY_VALUE = "__custom__";

export function parseBadgePairValue(rawBadge, companies = []) {
  const companyList = Array.isArray(companies) ? companies : [];
  const parts = String(rawBadge || "")
    .split("|")
    .map((part) => normalizeDashes(part).trim())
    .filter(Boolean);

  if (parts.length === 0) {
    return { agencySelect: "", customAgency: "", role: "" };
  }

  if (parts.length === 1) {
    const matchedCompany = companyList.find(
      (company) => company.toLowerCase() === parts[0].toLowerCase(),
    );
    if (matchedCompany) {
      return { agencySelect: matchedCompany, customAgency: "", role: "" };
    }
    return { agencySelect: "", customAgency: "", role: parts[0] };
  }

  const agencyRaw = parts[0];
  const roleRaw = parts.slice(1).join(" - ");
  const matchedCompany = companyList.find(
    (company) => company.toLowerCase() === agencyRaw.toLowerCase(),
  );
  if (matchedCompany) {
    return { agencySelect: matchedCompany, customAgency: "", role: roleRaw };
  }
  return {
    agencySelect: CUSTOM_AGENCY_VALUE,
    customAgency: agencyRaw,
    role: roleRaw,
  };
}

export function serializeBadgePairSelection({
  agencySelect,
  customAgency,
  role,
}) {
  const selected = String(agencySelect || "").trim();
  const cleanCustom = String(customAgency || "")
    .replace(/\s*\|+\s*/g, " ")
    .trim();

  if (selected === CUSTOM_AGENCY_VALUE && !cleanCustom) {
    return {
      value: null,
      error: "Enter a custom agency/company name or choose None.",
    };
  }

  const cleanAgency = (
    selected === CUSTOM_AGENCY_VALUE ? cleanCustom : selected
  )
    .replace(/\s*\|+\s*/g, " ")
    .trim();
  const cleanRole = String(role || "")
    .replace(/\s*\|+\s*/g, " ")
    .trim();

  const parts = [cleanAgency, cleanRole].filter(Boolean);
  return {
    value: parts.length > 0 ? parts.join(" | ") : null,
    error: null,
  };
}

function buildYearOptionsList(...extraYears) {
  const maxYear = new Date().getFullYear() + 1;
  const years = new Set();
  for (let y = maxYear; y >= 2010; y -= 1) {
    years.add(y);
  }
  extraYears.forEach((yr) => {
    if (Number.isInteger(yr) && yr >= 1970 && yr <= maxYear + 5) {
      years.add(yr);
    }
  });
  return Array.from(years).sort((a, b) => b - a);
}

const PLAYGROUND_ONLY_ITEM_FIELDS = new Set([
  "title",
  "description",
  "category",
]);
const NON_PLAYGROUND_ONLY_ITEM_FIELDS = new Set(["type"]);

function isPlaygroundSectionId(sectionId) {
  const normalizedId = String(sectionId || "").trim();
  if (!normalizedId) return false;
  if (normalizedId.toLowerCase() === "personal") return true;
  const section = getSectionsCache().find(
    (sec) => String(sec.id) === normalizedId,
  );
  return String(section?.layout || "").trim().toLowerCase() === "grid";
}

const FORM_SCHEMAS = {
  [DB_TABLES.PORTFOLIO_SECTIONS]: {
    title: "Portfolio Section",
    fields: [
      {
        key: "id",
        label: "Section ID (Slug)",
        type: "text",
        required: true,
        placeholder: "e.g. brand-campaign-2026",
        hint: "Unique identifier slug. Locked after creation.",
        lockOnEdit: true,
      },
      {
        key: "title",
        label: "Section or Client Title",
        type: "text",
        required: true,
        placeholder: "Client or Campaign Name",
      },
      {
        key: "tagline",
        label: "Editorial Tagline",
        type: "text",
        placeholder: "Concise positioning line",
      },
      {
        key: "description",
        label: "Project Narrative",
        type: "richtext",
        placeholder: "Describe the brief, deliverables, and measurable outcome...",
      },
      {
        key: "badge",
        label: "Agency / Company & Role Badge",
        type: "badge_pair",
        placeholder: "e.g. On-site Staff or Remote Freelance",
      },
      {
        key: "metrics",
        label: "Highlight Metrics (Optional: Label | Value, one per line)",
        type: "metrics",
        placeholder:
          "Festival Visitors Reached | 261,000+\nDigital & Environmental Assets | 20+",
      },
      {
        key: "layout",
        label: "Display Layout",
        type: "select",
        options: [
          { value: "spotlight", label: "Spotlight (Campaign Highlights)" },
          { value: "slider", label: "Slider (Independent Engagements)" },
          { value: "grid", label: "Grid (Personal Playground)" },
        ],
      },
      {
        key: "sort_order",
        label: "Sort Order",
        type: "number",
        placeholder: "1",
      },
    ],
  },
  [DB_TABLES.PORTFOLIO_ITEMS]: {
    title: "Portfolio Item",
    fields: [
      {
        key: "section_id",
        label: "Parent Section",
        type: "section_select",
        required: true,
      },
      {
        key: "image_url",
        label: "Artifact Image (WebP Upload or URL)",
        type: "image_upload",
        required: true,
        placeholder: "https://...",
        hint: "Uploaded files are automatically resized to max 1600px and compressed to WebP under 200 KB.",
      },
      {
        key: "link_url",
        label: "External Post or Document URL",
        type: "text",
        placeholder: "https://www.instagram.com/p/...",
      },
      {
        key: "type",
        label: "Deliverable Format",
        type: "text",
        placeholder: "e.g. Instagram Feed, Instagram Story, Stage Backdrop",
      },
      {
        key: "button_text",
        label: "Action Button Label",
        type: "text",
        placeholder:
          "Optional (auto-detected from URL, e.g. View Post, View Project)",
        hint: "Displayed verbatim when filled. Leave blank to auto-detect from the external URL.",
      },
      {
        key: "title",
        label: "Artifact Title (Optional)",
        type: "text",
        placeholder: "Project or artifact title",
      },
      {
        key: "description",
        label: "Artifact Description (Optional)",
        type: "textarea",
        placeholder: "Context for archive or playground items...",
      },
      {
        key: "category",
        label: "Discipline Category (Optional)",
        type: "text",
        placeholder: "e.g. Visual Identity, Social Media Management",
      },
      {
        key: "sort_order",
        label: "Sort Order",
        type: "number",
        placeholder: "1",
      },
    ],
  },
  [DB_TABLES.EXPERIENCE]: {
    title: "Work Experience",
    fields: [
      {
        key: "role",
        label: "Role or Position",
        type: "text",
        required: true,
        placeholder: "Graphic Designer",
      },
      {
        key: "company",
        label: "Company or Organization",
        type: "text",
        required: true,
        placeholder: "Company Name",
      },
      {
        key: "company_link",
        label: "Company Website URL",
        type: "text",
        placeholder: "https://...",
      },
      {
        key: "location",
        label: "Location",
        type: "location_search",
        placeholder: "Search city worldwide (e.g. Jakarta, Tokyo, London)...",
      },
      {
        key: "period",
        label: "Engagement Period",
        type: "period_range",
        ongoingLabel: "Currently working here (Present)",
      },
      {
        key: "type",
        label: "Engagement Type",
        type: "select",
        allowEmpty: true,
        emptyLabel: "Select work type (optional)...",
        preserveCustom: true,
        options: ["On-site", "Remote", "Hybrid", "Freelance", "Volunteer"],
      },
      {
        key: "description",
        label: "Key Achievements",
        type: "bullets",
        placeholder: "Designed visual systems for national campaigns",
      },
      {
        key: "is_featured",
        label: "Highlight as Featured Role",
        type: "checkbox",
      },
      {
        key: "sort_order",
        label: "Sort Order",
        type: "number",
        placeholder: "1",
      },
    ],
  },
  [DB_TABLES.EDUCATION]: {
    title: "Education",
    fields: [
      {
        key: "institution",
        label: "University or Institution",
        type: "text",
        required: true,
        placeholder: "University Name",
      },
      {
        key: "institution_link",
        label: "Institution Website URL",
        type: "text",
        placeholder: "https://...",
      },
      {
        key: "period",
        label: "Study Period",
        type: "period_range",
        ongoingLabel: "Currently Enrolled (Present)",
        syncCheckboxKey: "is_active",
      },
      {
        key: "degree",
        label: "Degree or Major",
        type: "text",
        placeholder: "Bachelor of Information Systems",
      },
      {
        key: "score_value",
        label: "GPA (Optional)",
        type: "text",
        placeholder: "e.g. 3.67",
        hint: "Leave blank for non-GPA records (such as high school).",
      },
      {
        key: "description",
        label: "Academic Notes",
        type: "richtext",
        placeholder: "Coursework, honors, or thesis focus...",
      },
      {
        key: "sort_order",
        label: "Sort Order",
        type: "number",
        placeholder: "1",
      },
    ],
  },
  [DB_TABLES.COMPETENCIES]: {
    title: "Competency or Tool",
    fields: [
      {
        key: "name",
        label: "Tool or Capability Name",
        type: "text",
        required: true,
        placeholder: "e.g. Adobe Illustrator",
      },
      {
        key: "category",
        label: "Group",
        type: "select",
        options: [
          { value: "arsenal", label: "Core Creative Software (arsenal)" },
          {
            value: "other",
            label: "Strategic & Production Capabilities (other)",
          },
        ],
      },
      {
        key: "icon_url",
        label: "Software Icon (SVG, WebP, PNG, JPG, or URL)",
        type: "icon_upload",
        placeholder: "https://... or /images/...",
        hint: "SVGs are sanitized (< 100 KB); raster icons are resized to 128px WebP (< 40 KB).",
      },
      {
        key: "sort_order",
        label: "Sort Order",
        type: "number",
        placeholder: "1",
      },
    ],
  },
};

export function showToast(message, type = "success") {
  const region = document.getElementById("toast-region");
  if (!region) return;

  const banner = document.createElement("div");
  banner.className = `toast-banner toast-banner--${type}`;
  banner.setAttribute("role", type === "error" ? "alert" : "status");
  banner.innerHTML = `
    <span>${escapeHtml(message)}</span>
    <button type="button" class="text-link-btn toast-dismiss" aria-label="Dismiss notification">Dismiss</button>
  `;

  const dismissBtn = banner.querySelector("button");
  dismissBtn?.addEventListener("click", () => banner.remove());
  region.appendChild(banner);

  setTimeout(() => {
    if (banner.isConnected) banner.remove();
  }, 4200);
}

function startOverviewClock() {
  const greetingEl = document.getElementById("overview-greeting");
  const dateEl = document.getElementById("overview-date");
  const clockEl = document.getElementById("overview-clock");
  const tzEl = document.getElementById("overview-timezone");

  function tick() {
    const now = new Date();
    const hour = now.getHours();
    if (greetingEl) {
      greetingEl.textContent =
        hour < 12
          ? "Good Morning"
          : hour < 17
            ? "Good Afternoon"
            : "Good Evening";
    }
    if (dateEl) {
      dateEl.textContent = now.toLocaleDateString("en-US", {
        weekday: "long",
        year: "numeric",
        month: "long",
        day: "numeric",
      });
    }
    if (clockEl) {
      clockEl.textContent = now.toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
      });
    }
    if (tzEl) {
      tzEl.textContent = Intl.DateTimeFormat().resolvedOptions().timeZone;
    }
  }

  tick();
  if (clockTimer) clearInterval(clockTimer);
  clockTimer = setInterval(tick, 1000);
}

async function loadOverviewSummary() {
  const container = document.getElementById("overview-stats-container");
  if (!container) return;

  renderLoadingState(container, {
    title: "Loading live database counts",
    count: 3,
  });

  try {
    const [sectionsRes, itemsRes, expRes, eduRes, compRes, msgRes] =
      await Promise.all([
        supabase
          .from(DB_TABLES.PORTFOLIO_SECTIONS)
          .select("*", { count: "exact", head: true }),
        supabase
          .from(DB_TABLES.PORTFOLIO_ITEMS)
          .select("*", { count: "exact", head: true }),
        supabase
          .from(DB_TABLES.EXPERIENCE)
          .select("*", { count: "exact", head: true }),
        supabase
          .from(DB_TABLES.EDUCATION)
          .select("*", { count: "exact", head: true }),
        supabase
          .from(DB_TABLES.COMPETENCIES)
          .select("*", { count: "exact", head: true }),
        supabase
          .from(DB_TABLES.MESSAGES)
          .select("*", { count: "exact", head: true }),
      ]);

    const failedQuery = [
      sectionsRes,
      itemsRes,
      expRes,
      eduRes,
      compRes,
      msgRes,
    ].find((res) => res?.error);
    if (failedQuery?.error) throw failedQuery.error;

    const cards = [
      {
        tab: "inbox",
        label: "Project Inquiries",
        count: msgRes.count ?? 0,
        action: "Open Inbox",
      },
      {
        tab: "portfolio-sections",
        label: "Campaign Sections",
        count: sectionsRes.count ?? 0,
        action: "Manage Sections",
      },
      {
        tab: "portfolio-items",
        label: "Portfolio Artifacts",
        count: itemsRes.count ?? 0,
        action: "Manage Items",
      },
      {
        tab: "experience",
        label: "Work Experience",
        count: expRes.count ?? 0,
        action: "Manage Roles",
      },
      {
        tab: "education",
        label: "Education Records",
        count: eduRes.count ?? 0,
        action: "Manage Degrees",
      },
      {
        tab: "competencies",
        label: "Tools & Capabilities",
        count: compRes.count ?? 0,
        action: "Manage Toolset",
      },
    ];

    container.innerHTML = `
      <div class="stats-ledger">
        ${cards
          .map(
            (card) => `
          <button
            type="button"
            class="stat-panel"
            data-jump-tab="${escapeHtml(card.tab)}"
          >
            <span class="text-caption">${escapeHtml(card.label)}</span>
            <span class="stat-value">${card.count}</span>
            <span class="text-body-sm text-secondary">${escapeHtml(card.action)}</span>
          </button>
        `,
          )
          .join("")}
      </div>
    `;

    container.querySelectorAll("[data-jump-tab]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const targetTab = btn.getAttribute("data-jump-tab");
        if (targetTab) switchAdminTab(targetTab);
      });
    });
  } catch (error) {
    renderErrorState(container, {
      title: "Unable to load overview summary",
      message: error?.message || "Check your connection and retry.",
      onRetry: loadOverviewSummary,
    });
  }
}

function openConfirmModal({
  title,
  message,
  confirmLabel = "Confirm Delete",
  onConfirm,
  triggerEl,
} = {}) {
  const dialog = document.getElementById("confirm-dialog");
  const titleEl = document.getElementById("confirm-dialog-title");
  const msgEl = document.getElementById("confirm-dialog-message");
  const acceptBtn = document.getElementById("confirm-accept-btn");
  if (!dialog) return;

  if (titleEl) titleEl.textContent = title || "Confirm action";
  if (msgEl) msgEl.textContent = message || "This action cannot be undone.";
  if (acceptBtn) acceptBtn.textContent = confirmLabel;
  pendingConfirmAction = onConfirm || null;

  openModalDialog(dialog, triggerEl);
}

async function openFormModal(
  table,
  existingRecord = null,
  triggerEl = document.activeElement,
) {
  const dialog = document.getElementById("crud-dialog");
  const titleEl = document.getElementById("crud-dialog-title");
  const fieldsContainer = document.getElementById("crud-form-fields");
  const submitBtn = document.getElementById("crud-submit-btn");
  const schema = FORM_SCHEMAS[table];
  if (!dialog || !fieldsContainer || !schema) return;

  const requestId = ++activeModalRequestId;
  let experienceCompanies = getExperienceCompanies();
  let experienceCompaniesError = null;
  if (table === DB_TABLES.PORTFOLIO_SECTIONS) {
    const result = await ensureExperienceCompaniesLoaded();
    if (requestId !== activeModalRequestId) return;
    experienceCompanies = result.companies || [];
    experienceCompaniesError = result.error || null;
  }

  const isEdit = Boolean(
    existingRecord && String(existingRecord.id ?? "").trim() !== "",
  );
  activeModalConfig = {
    table,
    mode: isEdit ? "edit" : "create",
    editId: isEdit ? existingRecord.id : null,
  };

  if (titleEl) {
    titleEl.textContent = `${isEdit ? "Edit" : "New"} ${schema.title}`;
  }
  if (submitBtn) {
    submitBtn.textContent = isEdit ? "Save Changes" : "Create Record";
  }

  const sections = getSectionsCache();
  runActiveFieldCleanups();

  fieldsContainer.innerHTML = schema.fields
    .map((field) => {
      const rawVal = existingRecord ? (existingRecord[field.key] ?? "") : "";
      const isLocked = Boolean(isEdit && field.lockOnEdit);
      const reqAttr = field.required && !isLocked ? "required" : "";
      const disabledAttr = isLocked ? "disabled" : "";
      const lockedAttrs = isLocked
        ? 'disabled readonly aria-disabled="true" tabindex="-1"'
        : "";
      const inputClass = isLocked
        ? "form-input form-input--locked"
        : "form-input";
      const inputId = `crud-field-${field.key}`;
      const isPlaygroundOnly =
        table === DB_TABLES.PORTFOLIO_ITEMS &&
        PLAYGROUND_ONLY_ITEM_FIELDS.has(field.key);
      const isNonPlaygroundOnly =
        table === DB_TABLES.PORTFOLIO_ITEMS &&
        NON_PLAYGROUND_ONLY_ITEM_FIELDS.has(field.key);
      const conditionalFieldAttr = isPlaygroundOnly
        ? ' data-playground-only="true"'
        : isNonPlaygroundOnly
          ? ' data-non-playground-only="true"'
          : "";

      const hintHtml = field.hint
        ? `<p class="form-hint">${escapeHtml(field.hint)}</p>`
        : "";

      if (field.type === "checkbox") {
        return `
          <div class="checkbox-row">
            <input
              type="checkbox"
              id="${escapeHtml(inputId)}"
              name="${escapeHtml(field.key)}"
              ${rawVal ? "checked" : ""}
            />
            <label for="${escapeHtml(inputId)}" class="form-label">${escapeHtml(field.label)}</label>
          </div>
        `;
      }

      if (field.type === "select") {
        const strVal = String(rawVal ?? "").trim();
        const optionEntries = field.options.map((opt) =>
          typeof opt === "object" ? opt : { value: opt, label: opt },
        );
        const hasMatch = optionEntries.some((opt) => opt.value === strVal);
        if (field.preserveCustom && strVal && !hasMatch) {
          optionEntries.push({ value: strVal, label: strVal });
        }

        const emptyOptionHtml = field.allowEmpty
          ? `<option value="" ${strVal === "" ? "selected" : ""}>${escapeHtml(field.emptyLabel || "Select option...")}</option>`
          : "";

        return `
          <div class="form-group">
            <label for="${escapeHtml(inputId)}" class="form-label">${escapeHtml(field.label)}</label>
            <select
              id="${escapeHtml(inputId)}"
              name="${escapeHtml(field.key)}"
              class="form-select"
              ${disabledAttr}
            >
              ${emptyOptionHtml}
              ${optionEntries
                .map(
                  (opt) =>
                    `<option value="${escapeHtml(opt.value)}" ${strVal === opt.value ? "selected" : ""}>${escapeHtml(opt.label)}</option>`,
                )
                .join("")}
            </select>
          </div>
        `;
      }

      if (field.type === "location_search") {
        return renderCityComboboxFieldHtml({
          inputId,
          name: field.key,
          label: field.label,
          rawValue: rawVal,
          placeholder: field.placeholder || "",
          hint: field.hint || "",
        });
      }

      if (field.type === "period_range") {
        const syncActive = field.syncCheckboxKey
          ? Boolean(existingRecord?.[field.syncCheckboxKey])
          : false;
        const parsed = parsePeriodString(rawVal, syncActive);
        const years = buildYearOptionsList(parsed.startYear, parsed.endYear);
        const ongoingId = field.syncCheckboxKey
          ? `crud-field-${field.syncCheckboxKey}`
          : `crud-field-${field.key}-ongoing`;
        const ongoingNameAttr = field.syncCheckboxKey
          ? `name="${escapeHtml(field.syncCheckboxKey)}"`
          : "";
        const endDisabledAttr = parsed.isOngoing
          ? 'disabled aria-disabled="true"'
          : "";

        const renderMonthOptions = (selectedMonth, placeholderLabel) =>
          `<option value="">${escapeHtml(placeholderLabel)}</option>` +
          MONTH_LABELS.map(
            (mLabel, idx) =>
              `<option value="${idx + 1}" ${selectedMonth === idx + 1 ? "selected" : ""}>${mLabel}</option>`,
          ).join("");

        const renderYearOptions = (selectedYear, placeholderLabel) =>
          `<option value="">${escapeHtml(placeholderLabel)}</option>` +
          years
            .map(
              (yr) =>
                `<option value="${yr}" ${selectedYear === yr ? "selected" : ""}>${yr}</option>`,
            )
            .join("");

        return `
          <fieldset class="form-group period-picker" data-period-picker="${escapeHtml(field.key)}">
            <legend class="form-label">${escapeHtml(field.label)}</legend>
            <div class="period-picker-block">
              <span class="period-picker-sublabel">Start Date</span>
              <div class="period-picker-grid">
                <div>
                  <label for="${escapeHtml(inputId)}-start-month" class="sr-only">Start Month</label>
                  <select id="${escapeHtml(inputId)}-start-month" class="form-select" data-period-start-month>
                    ${renderMonthOptions(parsed.startMonth, "Start Month")}
                  </select>
                </div>
                <div>
                  <label for="${escapeHtml(inputId)}-start-year" class="sr-only">Start Year</label>
                  <select id="${escapeHtml(inputId)}-start-year" class="form-select" data-period-start-year>
                    ${renderYearOptions(parsed.startYear, "Start Year")}
                  </select>
                </div>
              </div>
            </div>

            <div class="checkbox-row period-ongoing-row">
              <input
                type="checkbox"
                id="${escapeHtml(ongoingId)}"
                ${ongoingNameAttr}
                data-period-ongoing
                ${parsed.isOngoing ? "checked" : ""}
              />
              <label for="${escapeHtml(ongoingId)}" class="form-label">${escapeHtml(field.ongoingLabel || "Present")}</label>
            </div>

            <div class="period-picker-block" data-period-end-block data-disabled="${String(parsed.isOngoing)}">
              <span class="period-picker-sublabel">End Date</span>
              <div class="period-picker-grid">
                <div>
                  <label for="${escapeHtml(inputId)}-end-month" class="sr-only">End Month</label>
                  <select id="${escapeHtml(inputId)}-end-month" class="form-select" data-period-end-month ${endDisabledAttr}>
                    ${renderMonthOptions(parsed.endMonth, "End Month")}
                  </select>
                </div>
                <div>
                  <label for="${escapeHtml(inputId)}-end-year" class="sr-only">End Year</label>
                  <select id="${escapeHtml(inputId)}-end-year" class="form-select" data-period-end-year ${endDisabledAttr}>
                    ${renderYearOptions(parsed.endYear, "End Year")}
                  </select>
                </div>
              </div>
            </div>
          </fieldset>
        `;
      }

      if (field.type === "badge_pair") {
        const parsed = parseBadgePairValue(rawVal, experienceCompanies);
        const isCustom = parsed.agencySelect === CUSTOM_AGENCY_VALUE;
        const companyOptionsHtml = experienceCompanies
          .map(
            (company) =>
              `<option value="${escapeHtml(company)}" ${parsed.agencySelect === company ? "selected" : ""}>${escapeHtml(company)}</option>`,
          )
          .join("");
        const lookupErrorHtml = experienceCompaniesError
          ? '<p class="form-hint badge-pair-hint-error" role="status">Could not load companies from Experience. Use Custom below.</p>'
          : "";

        return `
          <fieldset class="form-group badge-pair-field" data-badge-pair="${escapeHtml(field.key)}">
            <legend class="form-label">${escapeHtml(field.label)}</legend>
            ${hintHtml}
            ${lookupErrorHtml}
            <div class="badge-pair-grid">
              <div class="badge-pair-col">
                <label for="${escapeHtml(inputId)}-agency" class="badge-pair-sublabel">Agency / Company (Optional)</label>
                <select
                  id="${escapeHtml(inputId)}-agency"
                  class="form-select"
                  data-badge-agency
                >
                  <option value="" ${parsed.agencySelect === "" ? "selected" : ""}>None (Direct / Independent)</option>
                  ${companyOptionsHtml}
                  <option value="${CUSTOM_AGENCY_VALUE}" ${isCustom ? "selected" : ""}>Other (Custom)</option>
                </select>
              </div>
              <div class="badge-pair-col">
                <label for="${escapeHtml(inputId)}-role" class="badge-pair-sublabel">Engagement Role (Optional)</label>
                <input
                  type="text"
                  id="${escapeHtml(inputId)}-role"
                  class="form-input"
                  value="${escapeHtml(parsed.role)}"
                  placeholder="${escapeHtml(field.placeholder || "e.g. On-site Staff or Remote Freelance")}"
                  data-badge-role
                />
              </div>
            </div>
            <div
              class="badge-pair-custom"
              data-badge-custom-wrap
              ${isCustom ? "" : "hidden"}
            >
              <label for="${escapeHtml(inputId)}-custom-agency" class="badge-pair-sublabel">Custom Agency / Company</label>
              <input
                type="text"
                id="${escapeHtml(inputId)}-custom-agency"
                class="form-input"
                value="${escapeHtml(parsed.customAgency)}"
                placeholder="e.g. Agency or Studio Name"
                data-badge-custom
                ${isCustom ? "" : "disabled"}
              />
            </div>
          </fieldset>
        `;
      }

      if (field.type === "icon_upload") {
        const currentCategory = String(
          existingRecord?.category || "arsenal",
        ).toLowerCase();
        const isHidden = currentCategory === "other";
        const safePreviewUrl = sanitizeUrl(String(rawVal || ""));

        return `
          <div class="form-group" id="crud-icon-upload-group" ${isHidden ? "hidden" : ""}>
            <label for="${escapeHtml(inputId)}" class="form-label">${escapeHtml(field.label)}</label>
            ${hintHtml}
            <div class="upload-panel">
              <input
                type="file"
                id="crud-icon-file-input"
                accept=".svg,image/svg+xml,image/webp,image/png,image/jpeg"
                class="form-input"
              />
              <p id="crud-icon-status" class="text-caption">Upload an SVG or raster icon, or paste an icon URL below.</p>
            </div>
            <div class="icon-upload-url-row">
              <div class="icon-upload-preview" id="crud-icon-preview" aria-hidden="true">
                ${
                  safePreviewUrl
                    ? `<img src="${escapeHtml(safePreviewUrl)}" alt="" width="28" height="28" />`
                    : '<span class="text-caption">None</span>'
                }
              </div>
              <input
                type="text"
                id="${escapeHtml(inputId)}"
                name="${escapeHtml(field.key)}"
                value="${escapeHtml(String(rawVal))}"
                placeholder="${escapeHtml(field.placeholder || "")}"
                class="form-input"
              />
            </div>
          </div>
        `;
      }

      if (field.type === "section_select") {
        return `
          <div class="form-group">
            <label for="${escapeHtml(inputId)}" class="form-label">${escapeHtml(field.label)}</label>
            <select
              id="${escapeHtml(inputId)}"
              name="${escapeHtml(field.key)}"
              class="form-select"
              required
            >
              <option value="">Select section...</option>
              ${sections
                .map(
                  (sec) =>
                    `<option value="${escapeHtml(sec.id)}" ${rawVal === sec.id ? "selected" : ""}>${escapeHtml(getSectionDisplayTitle(sec))}</option>`,
                )
                .join("")}
            </select>
          </div>
        `;
      }

      if (field.type === "image_upload") {
        return `
          <div class="form-group">
            <label for="${escapeHtml(inputId)}" class="form-label">${escapeHtml(field.label)}</label>
            ${hintHtml}
            <div class="upload-panel">
              <input
                type="file"
                id="crud-webp-file-input"
                accept="image/png,image/jpeg,image/webp"
                class="form-input"
              />
              <p id="crud-webp-status" class="text-caption">Select a local image to compress to WebP (&lt; 200 KB, max 1600px) and upload to Supabase Storage.</p>
            </div>
            <input
              type="text"
              id="${escapeHtml(inputId)}"
              name="${escapeHtml(field.key)}"
              value="${escapeHtml(String(rawVal))}"
              placeholder="${escapeHtml(field.placeholder || "")}"
              class="form-input"
              ${reqAttr}
            />
          </div>
        `;
      }

      if (field.type === "metrics") {
        const metricsText = formatMetricsFieldValue(rawVal);
        return `
          <div class="form-group">
            <label for="${escapeHtml(inputId)}" class="form-label">${escapeHtml(field.label)}</label>
            ${hintHtml}
            <textarea
              id="${escapeHtml(inputId)}"
              name="${escapeHtml(field.key)}"
              rows="4"
              placeholder="${escapeHtml(field.placeholder || "")}"
              class="form-textarea"
            >${escapeHtml(metricsText)}</textarea>
          </div>
        `;
      }

      if (field.type === "richtext" || field.type === "bullets") {
        return renderRichEditorFieldHtml({
          inputId,
          name: field.key,
          label: field.label,
          hint: field.hint || "",
          mode: field.type === "bullets" ? "bullets" : "prose",
          rawValue: rawVal,
          placeholder: field.placeholder || "",
        });
      }

      if (field.type === "textarea") {
        return `
          <div class="form-group"${conditionalFieldAttr}>
            <label for="${escapeHtml(inputId)}" class="form-label">${escapeHtml(field.label)}</label>
            <textarea
              id="${escapeHtml(inputId)}"
              name="${escapeHtml(field.key)}"
              rows="3"
              placeholder="${escapeHtml(field.placeholder || "")}"
              class="form-textarea"
              ${reqAttr}
            >${escapeHtml(String(rawVal))}</textarea>
          </div>
        `;
      }

      return `
        <div class="form-group"${conditionalFieldAttr}>
          <label for="${escapeHtml(inputId)}" class="form-label">${escapeHtml(field.label)}</label>
          ${hintHtml}
          <input
            type="${escapeHtml(field.type)}"
            id="${escapeHtml(inputId)}"
            name="${escapeHtml(field.key)}"
            value="${escapeHtml(String(rawVal))}"
            placeholder="${escapeHtml(field.placeholder || "")}"
            class="${inputClass}"
            ${reqAttr}
            ${lockedAttrs}
          />
        </div>
      `;
    })
    .join("");

  const cleanupRich = initRichEditors(fieldsContainer, { showToast });
  const cleanupCity = initCityPickers(fieldsContainer);
  if (typeof cleanupRich === "function") activeFieldCleanups.push(cleanupRich);
  if (typeof cleanupCity === "function") activeFieldCleanups.push(cleanupCity);

  fieldsContainer.querySelectorAll("[data-badge-pair]").forEach((pairEl) => {
    const agencySelect = pairEl.querySelector("[data-badge-agency]");
    const customWrap = pairEl.querySelector("[data-badge-custom-wrap]");
    const customInput = pairEl.querySelector("[data-badge-custom]");

    agencySelect?.addEventListener("change", () => {
      const showCustom = agencySelect.value === CUSTOM_AGENCY_VALUE;
      if (customWrap) customWrap.hidden = !showCustom;
      if (customInput) {
        customInput.disabled = !showCustom;
        if (showCustom) customInput.focus();
      }
    });
  });

  fieldsContainer.querySelectorAll("[data-period-picker]").forEach((pickerEl) => {
    const ongoingCb = pickerEl.querySelector("[data-period-ongoing]");
    const endBlock = pickerEl.querySelector("[data-period-end-block]");
    const endMonth = pickerEl.querySelector("[data-period-end-month]");
    const endYear = pickerEl.querySelector("[data-period-end-year]");

    ongoingCb?.addEventListener("change", () => {
      const isOngoing = Boolean(ongoingCb.checked);
      if (endBlock) endBlock.setAttribute("data-disabled", String(isOngoing));
      [endMonth, endYear].forEach((sel) => {
        if (!sel) return;
        sel.disabled = isOngoing;
        if (isOngoing) sel.setAttribute("aria-disabled", "true");
        else sel.removeAttribute("aria-disabled");
      });
    });
  });

  const categorySelect = document.getElementById("crud-field-category");
  const iconUploadGroup = document.getElementById("crud-icon-upload-group");
  const iconFileInput = document.getElementById("crud-icon-file-input");
  const iconStatus = document.getElementById("crud-icon-status");
  const iconPreview = document.getElementById("crud-icon-preview");
  const iconUrlInput = document.getElementById("crud-field-icon_url");

  function updateIconPreviewBox(rawUrl) {
    if (!iconPreview) return;
    const safeUrl = sanitizeUrl(String(rawUrl || "").trim());
    if (!safeUrl) {
      iconPreview.innerHTML = '<span class="text-caption">None</span>';
      return;
    }
    iconPreview.innerHTML = `<img src="${escapeHtml(safeUrl)}" alt="" width="28" height="28" />`;
    const imgEl = iconPreview.querySelector("img");
    imgEl?.addEventListener("error", () => {
      iconPreview.innerHTML = '<span class="text-caption">None</span>';
    });
  }

  if (categorySelect && iconUploadGroup) {
    categorySelect.addEventListener("change", () => {
      iconUploadGroup.hidden = categorySelect.value === "other";
    });
  }

  if (iconUrlInput) {
    iconUrlInput.addEventListener("input", () => {
      updateIconPreviewBox(iconUrlInput.value);
    });
  }

  if (iconFileInput && iconUrlInput) {
    iconFileInput.addEventListener("change", async () => {
      const file = iconFileInput.files?.[0];
      if (!file) return;

      if (iconStatus) {
        iconStatus.textContent = "Sanitizing/compressing icon and uploading...";
      }
      if (submitBtn) submitBtn.disabled = true;

      try {
        const result = await uploadCompetencyIcon(file);
        iconUrlInput.value = result.publicUrl;
        updateIconPreviewBox(result.publicUrl);
        if (iconStatus) {
          iconStatus.textContent = `Uploaded ${result.format} icon (${result.sizeKb} KB) to Supabase Storage.`;
        }
        showToast(`Uploaded ${result.format} icon (${result.sizeKb} KB).`);
      } catch (error) {
        if (iconStatus) {
          iconStatus.textContent =
            error?.message || "Icon upload failed. Paste a direct URL below.";
        }
        showToast(error?.message || "Icon upload failed.", "error");
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  const fileInput = document.getElementById("crud-webp-file-input");
  const uploadStatus = document.getElementById("crud-webp-status");
  const urlInput = document.getElementById("crud-field-image_url");
  const sectionSelect = document.getElementById("crud-field-section_id");

  function setConditionalFieldGroupVisible(groupEl, isVisible) {
    groupEl.hidden = !isVisible;
    groupEl.querySelectorAll("input, textarea, select").forEach((control) => {
      control.disabled = !isVisible;
      if (isVisible) {
        control.removeAttribute("aria-disabled");
      } else {
        control.setAttribute("aria-disabled", "true");
      }
    });
  }

  // Keep inactive section fields disabled so keyboard Tab order and validation skip them.
  function syncPlaygroundOnlyFields(sectionId) {
    const isPlayground = isPlaygroundSectionId(sectionId);
    fieldsContainer
      .querySelectorAll('[data-playground-only="true"]')
      .forEach((groupEl) =>
        setConditionalFieldGroupVisible(groupEl, isPlayground),
      );
    fieldsContainer
      .querySelectorAll('[data-non-playground-only="true"]')
      .forEach((groupEl) =>
        setConditionalFieldGroupVisible(groupEl, !isPlayground),
      );
  }

  if (table === DB_TABLES.PORTFOLIO_ITEMS) {
    const initialSectionId =
      sectionSelect?.value ?? existingRecord?.section_id ?? "";
    syncPlaygroundOnlyFields(initialSectionId);
    sectionSelect?.addEventListener("change", () => {
      syncPlaygroundOnlyFields(sectionSelect.value);
    });
  }

  if (fileInput && urlInput) {
    fileInput.addEventListener("change", async () => {
      const file = fileInput.files?.[0];
      if (!file) return;

      const targetSection = sectionSelect?.value || "general";
      if (uploadStatus) {
        uploadStatus.textContent = "Compressing image to WebP (max 1600px, < 200 KB) and uploading...";
      }
      if (submitBtn) submitBtn.disabled = true;

      try {
        const result = await uploadPortfolioWebP(file, targetSection);
        urlInput.value = result.publicUrl;
        if (uploadStatus) {
          uploadStatus.textContent = `Uploaded WebP (${result.sizeKb} KB, ${result.width}x${result.height}px) with 1-year Cache-Control.`;
        }
        showToast(`Compressed and uploaded WebP (${result.sizeKb} KB).`);
      } catch (error) {
        if (uploadStatus) {
          uploadStatus.textContent =
            error?.message || "Upload failed. You can still paste a direct image URL below.";
        }
        showToast(error?.message || "Image upload failed.", "error");
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }

  openModalDialog(dialog, triggerEl);
}

function getSharedCallbacks() {
  return {
    openFormModal,
    openConfirmModal,
    showToast,
    onCountsChanged: () => {
      updateInboxUnreadBadge();
    },
  };
}

function switchAdminTab(
  tabName,
  { preserveScroll = false, immediateIndicator = false } = {},
) {
  const isDifferentTab = tabName !== currentTab;
  const shouldPreserveScroll = Boolean(preserveScroll && !isDifferentTab);
  const prevScrollY = shouldPreserveScroll ? window.scrollY : 0;
  currentTab = tabName;

  let activeViewEl = null;
  document.querySelectorAll(".admin-view").forEach((view) => {
    const isTarget = view.id === `view-${tabName}`;
    view.classList.toggle("is-active", isTarget);
    view.hidden = !isTarget;
    if (isTarget) activeViewEl = view;
  });

  let activeTabBtn = null;
  document.querySelectorAll("[data-admin-tab]").forEach((btn) => {
    const isCurrent = btn.getAttribute("data-admin-tab") === tabName;
    btn.classList.toggle("is-active", isCurrent);
    if (isCurrent) {
      btn.setAttribute("aria-current", "page");
      activeTabBtn = btn;
    } else {
      btn.removeAttribute("aria-current");
    }
  });

  const sidebar = document.getElementById("admin-sidebar");
  const navToggle = document.getElementById("admin-nav-toggle");
  const isMobileSidebarOpen = Boolean(
    sidebar &&
      navToggle &&
      window.innerWidth <= 959 &&
      sidebar.getAttribute("data-open") === "true",
  );

  if (mobileSidebarCloseTimer) {
    window.clearTimeout(mobileSidebarCloseTimer);
    mobileSidebarCloseTimer = 0;
  }

  if (activeTabBtn) {
    animateAdminTabIndicator(activeTabBtn, {
      immediate: immediateIndicator || (!isDifferentTab && !isMobileSidebarOpen),
    });
  }

  if (sidebar && navToggle) {
    if (isMobileSidebarOpen && isDifferentTab) {
      // Wait for the 280ms rAF pill glide before collapsing the mobile section drawer.
      mobileSidebarCloseTimer = window.setTimeout(() => {
        mobileSidebarCloseTimer = 0;
        sidebar.setAttribute("data-open", "false");
        navToggle.setAttribute("aria-expanded", "false");
      }, 290);
    } else {
      sidebar.setAttribute("data-open", "false");
      navToggle.setAttribute("aria-expanded", "false");
    }
  }

  if (isDifferentTab) {
    animateAdminViewEntrance(activeViewEl);
    if (window.scrollY > 24) {
      smoothScrollAdminToY(0);
    }
  }

  const callbacks = getSharedCallbacks();
  let loadPromise = null;
  if (tabName === "overview") {
    loadPromise = Promise.all([
      loadOverviewSummary(),
      loadInfrastructureMetrics({ showToast }),
    ]);
  } else if (tabName === "inbox") loadPromise = loadInbox(callbacks);
  else if (tabName === "portfolio-sections") {
    loadPromise = loadPortfolioSections(callbacks);
  } else if (tabName === "portfolio-items") {
    loadPromise = loadPortfolioItems(callbacks);
  } else if (tabName === "experience") {
    loadPromise = loadAdminExperience(callbacks);
  } else if (tabName === "education") {
    loadPromise = loadAdminEducation(callbacks);
  } else if (tabName === "competencies") {
    loadPromise = loadAdminCompetencies(callbacks);
  }

  if (loadPromise) {
    Promise.resolve(loadPromise).finally(() => {
      activeAdminLenis?.resize();
      if (!shouldPreserveScroll) return;

      const restoreScroll = () => {
        activeAdminLenis?.resize();
        smoothScrollAdminToY(prevScrollY, { immediate: true });
      };
      restoreScroll();
      if (document.body.classList.contains("is-scroll-locked")) {
        const onUnlock = (evt) => {
          if (evt.detail?.locked === false) {
            document.removeEventListener("ft:modal-state", onUnlock);
            restoreScroll();
          }
        };
        document.addEventListener("ft:modal-state", onUnlock);
      }
    });
  }

  return loadPromise;
}

function initAdminModalsAndControls() {
  const crudDialog = document.getElementById("crud-dialog");
  const crudForm = document.getElementById("crud-form");
  const confirmDialog = document.getElementById("confirm-dialog");
  const confirmAcceptBtn = document.getElementById("confirm-accept-btn");
  const filterSelect = document.getElementById("items-section-filter");
  const navToggle = document.getElementById("admin-nav-toggle");
  const sidebar = document.getElementById("admin-sidebar");
  const accountToggle = document.getElementById("admin-account-toggle");
  const accountMenu = document.getElementById("admin-account-menu");

  function closeSidebar() {
    if (mobileSidebarCloseTimer) {
      window.clearTimeout(mobileSidebarCloseTimer);
      mobileSidebarCloseTimer = 0;
    }
    if (!sidebar || !navToggle) return;
    sidebar.setAttribute("data-open", "false");
    navToggle.setAttribute("aria-expanded", "false");
  }

  function closeAccountMenu() {
    if (!accountToggle || !accountMenu) return;
    accountMenu.setAttribute("data-open", "false");
    accountToggle.setAttribute("aria-expanded", "false");
  }

  if (navToggle && sidebar) {
    navToggle.addEventListener("click", (event) => {
      event.stopPropagation();
      if (mobileSidebarCloseTimer) {
        window.clearTimeout(mobileSidebarCloseTimer);
        mobileSidebarCloseTimer = 0;
      }
      const isOpen = sidebar.getAttribute("data-open") === "true";
      sidebar.setAttribute("data-open", String(!isOpen));
      navToggle.setAttribute("aria-expanded", String(!isOpen));
      if (!isOpen) {
        closeAccountMenu();
        syncActiveAdminTabIndicator({ immediate: true });
      }
    });

    document.addEventListener("keydown", (event) => {
      if (
        event.key === "Escape" &&
        sidebar.getAttribute("data-open") === "true" &&
        !document.querySelector("dialog[open]")
      ) {
        closeSidebar();
        navToggle.focus();
      }
    });

    document.addEventListener("click", (event) => {
      if (
        sidebar.getAttribute("data-open") === "true" &&
        !sidebar.contains(event.target) &&
        !navToggle.contains(event.target)
      ) {
        closeSidebar();
      }
    });
  }

  if (accountToggle && accountMenu) {
    accountToggle.addEventListener("click", (event) => {
      event.stopPropagation();
      const isOpen = accountMenu.getAttribute("data-open") === "true";
      accountMenu.setAttribute("data-open", String(!isOpen));
      accountToggle.setAttribute("aria-expanded", String(!isOpen));
      if (!isOpen) closeSidebar();
    });

    document.addEventListener("keydown", (event) => {
      if (
        event.key === "Escape" &&
        accountMenu.getAttribute("data-open") === "true" &&
        !document.querySelector("dialog[open]")
      ) {
        closeAccountMenu();
        accountToggle.focus();
      }
    });

    document.addEventListener("click", (event) => {
      if (
        accountMenu.getAttribute("data-open") === "true" &&
        !accountMenu.contains(event.target) &&
        !accountToggle.contains(event.target)
      ) {
        closeAccountMenu();
      }
    });

    accountMenu.querySelectorAll("a, button").forEach((el) => {
      el.addEventListener("click", () => {
        closeAccountMenu();
      });
    });
  }

  document.querySelectorAll("[data-admin-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tab = btn.getAttribute("data-admin-tab");
      if (tab) switchAdminTab(tab);
    });
  });

  document.querySelectorAll("[data-create-record]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const table = btn.getAttribute("data-create-record");
      if (table) openFormModal(table, null, btn);
    });
  });

  if (filterSelect) {
    filterSelect.addEventListener("change", () => {
      loadPortfolioItems(getSharedCallbacks());
    });
  }

  document.querySelectorAll("[data-close-dialog]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const dialog = btn.closest("dialog");
      if (dialog) closeModalDialog(dialog);
    });
  });

  if (confirmAcceptBtn && confirmDialog) {
    confirmAcceptBtn.addEventListener("click", async () => {
      if (typeof pendingConfirmAction === "function") {
        confirmAcceptBtn.disabled = true;
        try {
          await pendingConfirmAction();
        } finally {
          confirmAcceptBtn.disabled = false;
          pendingConfirmAction = null;
        }
      }
      closeModalDialog(confirmDialog);
    });
  }

  if (crudDialog) {
    let lastInnerPopoverEscapeAt = 0;

    function dismissActiveCrudPopover() {
      if (dismissOpenCityPicker(crudDialog)) return true;
      if (dismissOpenRichLinkBar(crudDialog)) return true;
      return false;
    }

    crudDialog.addEventListener("cancel", (event) => {
      if (
        dismissActiveCrudPopover() ||
        Date.now() - lastInnerPopoverEscapeAt < 100
      ) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    });

    crudDialog.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape" && dismissActiveCrudPopover()) {
          lastInnerPopoverEscapeAt = Date.now();
          event.preventDefault();
          event.stopPropagation();
        }
      },
      true,
    );

    crudDialog.addEventListener("close", () => {
      runActiveFieldCleanups();
    });
  }

  if (crudForm && crudDialog) {
    crudForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!activeModalConfig) return;

      const { table, mode, editId } = activeModalConfig;
      const schema = FORM_SCHEMAS[table];
      if (!schema) return;

      for (const el of crudForm.elements) {
        if (
          el.disabled ||
          el.type === "file" ||
          el.type === "checkbox" ||
          el.tagName === "SELECT" ||
          el.tagName === "BUTTON"
        ) {
          continue;
        }
        if (typeof el.value === "string") {
          el.value = el.value.trim();
        }
      }

      let firstInvalidField = null;
      let firstInvalidLabel = "";

      for (const field of schema.fields) {
        if (mode === "edit" && field.lockOnEdit) continue;

        if (field.type === "period_range") {
          const pickerEl = crudForm.querySelector(
            `[data-period-picker="${field.key}"]`,
          );
          if (!pickerEl) continue;
          const startMonthEl = pickerEl.querySelector("[data-period-start-month]");
          const startYearEl = pickerEl.querySelector("[data-period-start-year]");
          const endMonthEl = pickerEl.querySelector("[data-period-end-month]");
          const endYearEl = pickerEl.querySelector("[data-period-end-year]");
          const ongoingEl = pickerEl.querySelector("[data-period-ongoing]");
          const isOngoing = Boolean(ongoingEl?.checked);

          const result = serializePeriodSelection({
            startMonth: startMonthEl?.value,
            startYear: startYearEl?.value,
            endMonth: endMonthEl?.value,
            endYear: endYearEl?.value,
            isOngoing,
          });

          if (result.error) {
            const focusTarget =
              !startMonthEl?.value
                ? startMonthEl
                : !startYearEl?.value
                  ? startYearEl
                  : !endMonthEl?.value
                    ? endMonthEl
                    : endYearEl;
            focusTarget?.focus();
            showToast(`${field.label}: ${result.error}`, "error");
            return;
          }
          continue;
        }

        if (field.type === "badge_pair") {
          const pairEl = crudForm.querySelector(
            `[data-badge-pair="${field.key}"]`,
          );
          if (!pairEl) continue;
          const agencyEl = pairEl.querySelector("[data-badge-agency]");
          const customEl = pairEl.querySelector("[data-badge-custom]");
          const roleEl = pairEl.querySelector("[data-badge-role]");
          const badgeCheck = serializeBadgePairSelection({
            agencySelect: agencyEl?.value,
            customAgency: customEl?.value,
            role: roleEl?.value,
          });
          if (badgeCheck.error) {
            customEl?.focus();
            showToast(badgeCheck.error, "error");
            return;
          }
          continue;
        }

        if (field.type === "location_search") {
          const check = validateCityPickerField(crudForm);
          if (!check.valid) {
            check.inputEl?.focus();
            showToast(check.error, "error");
            return;
          }
          continue;
        }

        const inputEl = crudForm.querySelector(`[name="${field.key}"]`);
        if (!inputEl || inputEl.disabled) continue;

        if (field.type === "metrics") {
          const { invalidLine } = parseMetricsFieldInput(inputEl.value);
          if (invalidLine) {
            inputEl.focus();
            showToast(
              'Format each Highlight Metrics line as "Label | Value".',
              "error",
            );
            return;
          }
        }

        const isEmptyRequired =
          field.required &&
          field.type !== "checkbox" &&
          String(inputEl.value || "").trim() === "";

        if (isEmptyRequired || !inputEl.checkValidity()) {
          firstInvalidField = inputEl;
          firstInvalidLabel = field.label || field.key;
          break;
        }
      }

      if (!firstInvalidField && !crudForm.checkValidity()) {
        firstInvalidField = crudForm.querySelector(":invalid");
        firstInvalidLabel =
          firstInvalidField?.getAttribute("name") || "required field";
      }

      if (firstInvalidField) {
        crudForm.reportValidity();
        firstInvalidField.focus();
        showToast(
          `Please complete "${firstInvalidLabel}" with a valid value.`,
          "error",
        );
        return;
      }

      const formData = new FormData(crudForm);
      const record = {};

      schema.fields.forEach((field) => {
        if (mode === "edit" && field.lockOnEdit) return;

        if (field.type === "checkbox") {
          const checkbox = crudForm.querySelector(`[name="${field.key}"]`);
          record[field.key] = Boolean(checkbox?.checked);
        } else if (field.type === "number") {
          const val = formData.get(field.key);
          record[field.key] = val ? Number.parseInt(String(val), 10) : 0;
        } else if (field.type === "metrics") {
          const { metrics } = parseMetricsFieldInput(formData.get(field.key));
          record[field.key] = metrics;
        } else if (field.type === "richtext" || field.type === "bullets") {
          const editorRoot = crudForm.querySelector(
            `[data-rich-editor][data-field-name="${field.key}"]`,
          );
          record[field.key] = serializeRichEditorValue(editorRoot);
        } else if (field.type === "period_range") {
          const pickerEl = crudForm.querySelector(
            `[data-period-picker="${field.key}"]`,
          );
          const ongoingEl = pickerEl?.querySelector("[data-period-ongoing]");
          const isOngoing = Boolean(ongoingEl?.checked);
          const { value } = serializePeriodSelection({
            startMonth: pickerEl?.querySelector("[data-period-start-month]")
              ?.value,
            startYear: pickerEl?.querySelector("[data-period-start-year]")
              ?.value,
            endMonth: pickerEl?.querySelector("[data-period-end-month]")?.value,
            endYear: pickerEl?.querySelector("[data-period-end-year]")?.value,
            isOngoing,
          });
          record[field.key] = value;
          if (field.syncCheckboxKey) {
            record[field.syncCheckboxKey] = isOngoing;
          }
        } else if (field.type === "badge_pair") {
          const pairEl = crudForm.querySelector(
            `[data-badge-pair="${field.key}"]`,
          );
          const { value } = serializeBadgePairSelection({
            agencySelect: pairEl?.querySelector("[data-badge-agency]")?.value,
            customAgency: pairEl?.querySelector("[data-badge-custom]")?.value,
            role: pairEl?.querySelector("[data-badge-role]")?.value,
          });
          record[field.key] = value;
        } else if (field.type === "location_search") {
          const { value } = validateCityPickerField(crudForm);
          record[field.key] = value;
        } else {
          const val = String(formData.get(field.key) || "").trim();
          record[field.key] = val || null;
        }
      });

      if (table === DB_TABLES.EDUCATION) {
        const gpaVal = String(record.score_value || "").trim();
        if (gpaVal) {
          record.score_label = "GPA";
          record.score_value = gpaVal;
        } else {
          record.score_label = null;
          record.score_value = null;
        }
      }

      if (table === DB_TABLES.COMPETENCIES && record.category === "other") {
        record.icon_url = null;
      }

      if (table === DB_TABLES.PORTFOLIO_ITEMS) {
        if (isPlaygroundSectionId(record.section_id)) {
          record.type = null;
        } else {
          record.title = null;
          record.description = null;
          record.category = null;
        }
      }

      if (mode === "edit") {
        schema.fields.forEach((field) => {
          if (field.lockOnEdit) delete record[field.key];
        });
      }

      const submitBtn = document.getElementById("crud-submit-btn");
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Saving...";
      }

      try {
        if (mode === "create") {
          const { error } = await supabase.from(table).insert([record]);
          if (error) throw error;
          showToast(`${schema.title} created.`);
        } else {
          const { error } = await supabase
            .from(table)
            .update(record)
            .eq("id", editId);
          if (error) throw error;
          showToast(`${schema.title} updated.`);
        }

        if (
          table === DB_TABLES.PORTFOLIO_SECTIONS ||
          table === DB_TABLES.PORTFOLIO_ITEMS
        ) {
          invalidatePublicPortfolioCache();
        }

        if (table === DB_TABLES.EXPERIENCE) {
          invalidateExperienceCompaniesCache();
          void ensureExperienceCompaniesLoaded(true);
        }

        closeModalDialog(crudDialog);
        switchAdminTab(currentTab, { preserveScroll: true });
      } catch (error) {
        showToast(error?.message || "Unable to save record.", "error");
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent =
            mode === "edit" ? "Save Changes" : "Create Record";
        }
      }
    });
  }

  const resyncTabIndicatorImmediate = () =>
    syncActiveAdminTabIndicator({ immediate: true });
  window.addEventListener("resize", resyncTabIndicatorImmediate, {
    passive: true,
  });
  document.fonts?.ready?.then(resyncTabIndicatorImmediate);

  initInboxControls(getSharedCallbacks());
  initInfrastructureControls({ showToast });
  initMfaSecurityModal({ openConfirmModal, showToast });
}

document.addEventListener("DOMContentLoaded", () => {
  document.documentElement.classList.add("has-custom-smooth-scroll");
  const authScreen = document.getElementById("auth-screen");
  const adminShell = document.getElementById("admin-shell");
  const adminUserEmailEl = document.getElementById("admin-user-email");

  initAdminDesktopLenis();
  window.addEventListener("pagehide", destroyAdminLenis);
  initAdminModalsAndControls();

  initAuth({
    onAuthenticated(user) {
      if (authScreen) authScreen.hidden = true;
      if (adminShell) adminShell.hidden = false;
      if (adminUserEmailEl) {
        const email = user?.email || "";
        adminUserEmailEl.textContent = email;
        adminUserEmailEl.hidden = !email;
      }
      startOverviewClock();
      updateInboxUnreadBadge();
      void ensureExperienceCompaniesLoaded();
      switchAdminTab(currentTab, { immediateIndicator: true });
      window.requestAnimationFrame(() =>
        syncActiveAdminTabIndicator({ immediate: true }),
      );
    },
    onSignedOut() {
      closeAdminAuthDialogs();
      if (adminShell) adminShell.hidden = true;
      if (authScreen) authScreen.hidden = false;
      if (adminUserEmailEl) {
        adminUserEmailEl.textContent = "";
        adminUserEmailEl.hidden = true;
      }
      adminTabIndicatorState = null;
      cancelActiveAdminViewAnimation();
      if (clockTimer) clearInterval(clockTimer);
      invalidateExperienceCompaniesCache();
    },
  });
});
