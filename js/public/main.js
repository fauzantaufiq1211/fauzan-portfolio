import { closeModalDialog, openModalDialog } from "../utils/dom.js";
import { initScrollReveal } from "../utils/observer.js";
import { initContactForm } from "./contact-form.js";
import { initModals, openLegalModal } from "./modal-lightbox.js";
import { initPortfolio } from "./render-portfolio.js";
import { initProfile } from "./render-profile.js";

let activeLenis = null;
let modalStateListener = null;
let activeRafScrollCancel = null;
let isProgrammaticScrolling = false;

const SCROLL_CANCEL_KEYS = new Set([
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  " ",
  "Spacebar",
]);

function cancelActiveRafScroll() {
  if (activeRafScrollCancel) {
    activeRafScrollCancel();
    activeRafScrollCancel = null;
  }
}

function scrollToInstantY(top) {
  try {
    window.scrollTo({ top, behavior: "instant" });
  } catch {
    window.scrollTo(0, top);
  }
}

// Smoothly scrolls to an in-page target across OS motion settings, cancelling immediately on user input.
function smoothScrollToTarget(targetEl, { duration = 560, offset = 0 } = {}) {
  if (!targetEl) return;
  cancelActiveRafScroll();

  if (activeLenis) {
    activeLenis.scrollTo(targetEl, { offset, duration: 0.9 });
    return;
  }

  const rootEl = document.documentElement;
  const startY = window.scrollY || rootEl.scrollTop || 0;
  const scrollMarginTop =
    Number.parseFloat(window.getComputedStyle(targetEl).scrollMarginTop) || 0;
  const maxScrollY = Math.max(0, rootEl.scrollHeight - window.innerHeight);
  const targetY = Math.max(
    0,
    Math.min(
      maxScrollY,
      targetEl.getBoundingClientRect().top + startY - scrollMarginTop + offset,
    ),
  );
  const deltaY = targetY - startY;

  if (Math.abs(deltaY) < 1) return;

  let rafId = 0;
  let stopped = false;
  const startTime = performance.now();
  isProgrammaticScrolling = true;

  function cleanup() {
    if (stopped) return;
    stopped = true;
    isProgrammaticScrolling = false;
    if (rafId) window.cancelAnimationFrame(rafId);
    window.removeEventListener("touchstart", handleCancel);
    window.removeEventListener("wheel", handleCancel);
    window.removeEventListener("keydown", handleKeyCancel);
    if (activeRafScrollCancel === cleanup) {
      activeRafScrollCancel = null;
    }
  }

  function handleCancel() {
    cleanup();
  }

  function handleKeyCancel(event) {
    if (SCROLL_CANCEL_KEYS.has(event.key) || event.code === "Space") {
      cleanup();
    }
  }

  activeRafScrollCancel = cleanup;
  window.addEventListener("touchstart", handleCancel, { passive: true });
  window.addEventListener("wheel", handleCancel, { passive: true });
  window.addEventListener("keydown", handleKeyCancel);

  function step(now) {
    if (stopped) return;
    const elapsed = now - startTime;
    const progress = Math.min(1, elapsed / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    scrollToInstantY(startY + deltaY * eased);

    if (progress < 1) {
      rafId = window.requestAnimationFrame(step);
    } else {
      cleanup();
    }
  }

  rafId = window.requestAnimationFrame(step);
}

function destroyDesktopLenis() {
  cancelActiveRafScroll();
  if (modalStateListener) {
    document.removeEventListener("ft:modal-state", modalStateListener);
    modalStateListener = null;
  }
  if (!activeLenis) return;
  activeLenis.stop();
  activeLenis.destroy();
  activeLenis = null;
}

function initScrollEffects(reducedMotionQuery) {
  const siteHeader = document.querySelector(".site-header");
  const rootEl = document.documentElement;
  const mobileViewportQuery = window.matchMedia("(max-width: 859px)");
  let lastScrolledState = null;
  let cachedMaxScroll = 1;
  let rafPending = false;

  function measureMaxScroll() {
    cachedMaxScroll = Math.max(1, rootEl.scrollHeight - window.innerHeight);
  }

  function applyScrollFrame() {
    rafPending = false;
    // Perform all layout reads before DOM/style writes to avoid layout thrashing.
    const isMobile = mobileViewportQuery.matches;
    const scrollY = window.scrollY || rootEl.scrollTop || 0;
    const isScrolled = !isMobile && scrollY > 24;
    const skipProgress = reducedMotionQuery.matches || isMobile;
    const progress = skipProgress
      ? 0
      : Math.max(0, Math.min(1, scrollY / cachedMaxScroll));

    if (siteHeader) {
      if (isMobile) {
        if (lastScrolledState !== false || siteHeader.classList.contains("is-scrolled")) {
          siteHeader.classList.remove("is-scrolled");
          lastScrolledState = false;
        }
      } else if (isScrolled !== lastScrolledState) {
        siteHeader.classList.toggle("is-scrolled", isScrolled);
        lastScrolledState = isScrolled;
      }
    }

    if (!skipProgress) {
      rootEl.style.setProperty("--scroll-progress", progress.toFixed(4));
    }
  }

  function scheduleScrollSync() {
    if (rafPending) return;
    rafPending = true;
    window.requestAnimationFrame(applyScrollFrame);
  }

  function handleLayoutResize() {
    measureMaxScroll();
    scheduleScrollSync();
  }

  measureMaxScroll();
  applyScrollFrame();
  window.addEventListener("scroll", scheduleScrollSync, { passive: true });
  window.addEventListener("resize", handleLayoutResize, { passive: true });
  mobileViewportQuery.addEventListener?.("change", handleLayoutResize);

  if ("ResizeObserver" in window && document.body) {
    const bodyResizeObserver = new ResizeObserver(handleLayoutResize);
    bodyResizeObserver.observe(document.body);
  }

  // Switch scrollbar and progress bar zone tokens based on the band behind the top edge.
  if ("IntersectionObserver" in window) {
    const zoneTargets = Array.from(
      document.querySelectorAll("main [data-scroll-zone]"),
    );
    const visibleZones = new Set();

    const zoneObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) visibleZones.add(entry.target);
          else visibleZones.delete(entry.target);
        });

        const topTarget = zoneTargets.find((el) => visibleZones.has(el));
        const nextZone = topTarget?.getAttribute("data-scroll-zone") || "hero";
        if (rootEl.getAttribute("data-scroll-zone") !== nextZone) {
          rootEl.setAttribute("data-scroll-zone", nextZone);
        }
      },
      { rootMargin: "-64px 0px -85% 0px", threshold: 0 },
    );

    zoneTargets.forEach((el) => zoneObserver.observe(el));
  }

  return scheduleScrollSync;
}

// Load Lenis lazily on fine-pointer desktops regardless of OS animation flags; touch inertia stays native.
async function initDesktopLenis(scheduleScrollSync) {
  if (activeLenis) return;
  if (!window.matchMedia("(pointer: fine)").matches) return;

  try {
    const { default: Lenis } = await import("../vendor/lenis.js");
    if (activeLenis) return;

    activeLenis = new Lenis({
      lerp: 0.1,
      smoothWheel: true,
      syncTouch: false,
      allowNestedScroll: true,
      autoRaf: true,
      respectReducedMotion: false,
      prevent: (node) =>
        Boolean(node.closest("dialog, [data-lenis-prevent]")),
    });

    activeLenis.on("scroll", scheduleScrollSync);

    modalStateListener = (event) => {
      if (!activeLenis) return;
      if (event.detail?.locked) activeLenis.stop();
      else activeLenis.start();
    };
    document.addEventListener("ft:modal-state", modalStateListener);
  } catch (error) {
    console.warn("Lenis smooth scroll skipped; using native scroll.", error);
  }
}

function initNavigation() {
  const navLinksContainer = document.querySelector(".nav-links");
  const navIndicator = navLinksContainer?.querySelector(".nav-indicator");
  const mobileNav = document.querySelector(".mobile-bottom-nav");
  const mobileLens = mobileNav?.querySelector(".mobile-bottom-nav-lens");
  const desktopNavLinks = Array.from(
    document.querySelectorAll(".nav-link[href^='#']"),
  );
  const mobileNavLinks = Array.from(
    document.querySelectorAll(".mobile-bottom-nav-link[href^='#']"),
  );
  const allNavLinks = [...desktopNavLinks, ...mobileNavLinks];
  const anchorLinks = document.querySelectorAll("a[href^='#']:not([href='#'])");

  let activeSectionId =
    desktopNavLinks
      .find((link) => link.classList.contains("is-active"))
      ?.getAttribute("href") || "#about";
  let pointerTargetLink = null;
  let indicatorInitialized = false;
  let mobileLensInitialized = false;
  let isMobileDragging = false;

  function moveNavIndicator(targetLink, { immediate = false } = {}) {
    if (!navLinksContainer || !navIndicator || !targetLink) return;
    if (window.innerWidth < 860) return;

    const width = targetLink.offsetWidth;
    const left = targetLink.offsetLeft;
    if (width <= 0) return;

    if (immediate || !indicatorInitialized) {
      navIndicator.style.transition = "none";
      navIndicator.style.width = `${width}px`;
      navIndicator.style.transform = `translate3d(${left}px, 0, 0)`;
      navIndicator.classList.add("is-ready");
      void navIndicator.offsetWidth;
      navIndicator.style.transition = "";
      indicatorInitialized = true;
      return;
    }

    navIndicator.style.width = `${width}px`;
    navIndicator.style.transform = `translate3d(${left}px, 0, 0)`;
    navIndicator.classList.add("is-ready");
  }

  function getActiveDesktopLink() {
    return (
      desktopNavLinks.find(
        (link) => link.getAttribute("href") === activeSectionId,
      ) || desktopNavLinks[0]
    );
  }

  function getActiveMobileLink() {
    return (
      mobileNavLinks.find(
        (link) => link.getAttribute("href") === activeSectionId,
      ) || mobileNavLinks[0]
    );
  }

  function moveMobileLens(left, width, { immediate = false } = {}) {
    if (!mobileNav || !mobileLens || window.innerWidth >= 860 || width <= 0) {
      return;
    }

    if (immediate || !mobileLensInitialized) {
      mobileLens.style.transition = "none";
      mobileLens.style.width = `${width}px`;
      mobileLens.style.setProperty("--lens-x", `${left}px`);
      mobileLens.classList.add("is-ready");
      void mobileLens.offsetWidth;
      mobileLens.style.transition = "";
      mobileLensInitialized = true;
      return;
    }

    mobileLens.style.width = `${width}px`;
    mobileLens.style.setProperty("--lens-x", `${left}px`);
    mobileLens.classList.add("is-ready");
  }

  function syncMobileLens(options = {}) {
    if (isMobileDragging) return;
    const target = getActiveMobileLink();
    if (!target) return;
    moveMobileLens(target.offsetLeft, target.offsetWidth, options);
  }

  function syncNavIndicator(options = {}) {
    const target = pointerTargetLink || getActiveDesktopLink();
    moveNavIndicator(target, options);
  }

  function setActiveSection(id) {
    if (!id) return;
    activeSectionId = id;
    allNavLinks.forEach((link) => {
      const isMatch = link.getAttribute("href") === id;
      link.classList.toggle("is-active", isMatch);
      if (isMatch) {
        link.setAttribute("aria-current", "true");
      } else {
        link.removeAttribute("aria-current");
      }
    });
    if (!pointerTargetLink) {
      moveNavIndicator(getActiveDesktopLink());
    }
    if (!isMobileDragging) {
      syncMobileLens();
    }
  }

  if (navLinksContainer && navIndicator && desktopNavLinks.length > 0) {
    navLinksContainer.classList.add("has-nav-indicator");

    desktopNavLinks.forEach((link) => {
      link.addEventListener("pointerenter", () => {
        pointerTargetLink = link;
        moveNavIndicator(link);
      });
      link.addEventListener("focus", () => {
        pointerTargetLink = link;
        moveNavIndicator(link);
      });
    });

    navLinksContainer.addEventListener("pointerleave", () => {
      const focusedLink = desktopNavLinks.find(
        (link) => link === document.activeElement,
      );
      pointerTargetLink = focusedLink || null;
      syncNavIndicator();
    });

    navLinksContainer.addEventListener("focusout", (event) => {
      if (!navLinksContainer.contains(event.relatedTarget)) {
        pointerTargetLink = null;
        syncNavIndicator();
      }
    });

    const resyncImmediate = () => syncNavIndicator({ immediate: true });
    window.addEventListener("resize", resyncImmediate, { passive: true });
    document.fonts?.ready?.then(resyncImmediate);
    window.requestAnimationFrame(resyncImmediate);
  }

  // Interactive tap + horizontal drag/scrub controller for the mobile Liquid Glass lens.
  if (mobileNav && mobileLens && mobileNavLinks.length > 0) {
    mobileNav.classList.add("has-glass-lens");

    let dragPointerId = null;
    let dragStartX = 0;
    let dragStartCenter = 0;
    let dragMinCenter = 0;
    let dragMaxCenter = 0;
    let dragLeftBound = 6;
    let dragRightBound = 6;
    let tabMetrics = [];
    let scrubTargetLink = null;
    let suppressNextClick = false;
    let suppressTimer = 0;

    // Linearly interpolate lens width between adjacent variable-width tabs during horizontal drag.
    function getInterpolatedLensWidth(centerX) {
      if (tabMetrics.length === 0) return 0;
      if (centerX <= tabMetrics[0].center) return tabMetrics[0].width;
      const last = tabMetrics[tabMetrics.length - 1];
      if (centerX >= last.center) return last.width;

      for (let i = 0; i < tabMetrics.length - 1; i += 1) {
        const a = tabMetrics[i];
        const b = tabMetrics[i + 1];
        if (centerX >= a.center && centerX <= b.center) {
          const span = b.center - a.center;
          const t = span > 0 ? (centerX - a.center) / span : 0;
          return a.width + (b.width - a.width) * t;
        }
      }
      return last.width;
    }

    function clearScrubTargets() {
      mobileNavLinks.forEach((link) => link.classList.remove("is-scrub-target"));
      scrubTargetLink = null;
    }

    function updateScrubTarget(lensCenterX) {
      let nearest = tabMetrics[0];
      let nearestDist = Infinity;
      for (const metric of tabMetrics) {
        const dist = Math.abs(metric.center - lensCenterX);
        if (dist < nearestDist) {
          nearestDist = dist;
          nearest = metric;
        }
      }
      if (!nearest || nearest.link === scrubTargetLink) return;
      clearScrubTargets();
      scrubTargetLink = nearest.link;
      scrubTargetLink.classList.add("is-scrub-target");
    }

    function finishDrag(event, shouldNavigate) {
      if (dragPointerId === null || event.pointerId !== dragPointerId) return;
      const wasDragging = isMobileDragging;
      const targetLink = scrubTargetLink;
      dragPointerId = null;
      isMobileDragging = false;
      mobileNav.classList.remove("is-dragging");
      clearScrubTargets();

      if (mobileNav.hasPointerCapture?.(event.pointerId)) {
        mobileNav.releasePointerCapture(event.pointerId);
      }

      if (!wasDragging) return;

      suppressNextClick = true;
      window.clearTimeout(suppressTimer);
      suppressTimer = window.setTimeout(() => {
        suppressNextClick = false;
      }, 400);

      if (shouldNavigate && targetLink) {
        const href = targetLink.getAttribute("href");
        const section = href ? document.querySelector(href) : null;
        if (href) {
          setActiveSection(href);
          if (section) {
            smoothScrollToTarget(section, { offset: 0 });
            window.history.replaceState(null, "", href);
          }
        }
      } else {
        syncMobileLens();
      }
    }

    mobileNav.addEventListener("pointerdown", (event) => {
      if (!event.isPrimary || window.innerWidth >= 860) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;

      tabMetrics = mobileNavLinks.map((link) => ({
        link,
        left: link.offsetLeft,
        width: link.offsetWidth,
        center: link.offsetLeft + link.offsetWidth / 2,
      }));
      if (!tabMetrics.length || tabMetrics[0].width <= 0) return;

      const pressedLink =
        event.target.closest(".mobile-bottom-nav-link") || getActiveMobileLink();
      const startMetric =
        tabMetrics.find((m) => m.link === pressedLink) || tabMetrics[0];

      const firstMetric = tabMetrics[0];
      const lastMetric = tabMetrics[tabMetrics.length - 1];

      dragPointerId = event.pointerId;
      dragStartX = event.clientX;
      dragStartCenter = startMetric.center;
      dragMinCenter = firstMetric.center;
      dragMaxCenter = lastMetric.center;
      dragLeftBound = firstMetric.left;
      dragRightBound = lastMetric.left + lastMetric.width;
      isMobileDragging = false;
      scrubTargetLink = null;
    });

    mobileNav.addEventListener("pointermove", (event) => {
      if (dragPointerId === null || event.pointerId !== dragPointerId) return;
      const deltaX = event.clientX - dragStartX;

      if (!isMobileDragging && Math.abs(deltaX) > 6) {
        isMobileDragging = true;
        mobileNav.classList.add("is-dragging");
        try {
          mobileNav.setPointerCapture(event.pointerId);
        } catch {
          // Ignore capture failures for synthetic pointer events.
        }
      }

      if (!isMobileDragging) return;

      const clampedCenter = Math.max(
        dragMinCenter,
        Math.min(dragMaxCenter, dragStartCenter + deltaX),
      );
      const liveWidth = getInterpolatedLensWidth(clampedCenter);
      const maxX = Math.max(dragLeftBound, dragRightBound - liveWidth);
      const clampedX = Math.max(
        dragLeftBound,
        Math.min(maxX, clampedCenter - liveWidth / 2),
      );
      mobileLens.style.width = `${liveWidth}px`;
      mobileLens.style.setProperty("--lens-x", `${clampedX}px`);
      mobileLens.classList.add("is-ready");
      updateScrubTarget(clampedX + liveWidth / 2);
    });

    mobileNav.addEventListener("pointerup", (event) => finishDrag(event, true));
    mobileNav.addEventListener("pointercancel", (event) =>
      finishDrag(event, false),
    );

    mobileNav.addEventListener(
      "click",
      (event) => {
        if (!suppressNextClick) return;
        event.preventDefault();
        event.stopPropagation();
        suppressNextClick = false;
      },
      true,
    );

    const resyncMobileImmediate = () => syncMobileLens({ immediate: true });
    window.addEventListener("resize", resyncMobileImmediate, { passive: true });
    window.addEventListener("orientationchange", resyncMobileImmediate, {
      passive: true,
    });
    document.fonts?.ready?.then(resyncMobileImmediate);
    window.requestAnimationFrame(resyncMobileImmediate);
  }

  anchorLinks.forEach((link) => {
    link.addEventListener("click", (event) => {
      const href = link.getAttribute("href");
      if (!href || href === "#main-content") return;
      const target = document.querySelector(href);
      if (!target) return;

      event.preventDefault();

      if (desktopNavLinks.some((nav) => nav.getAttribute("href") === href)) {
        pointerTargetLink = null;
        setActiveSection(href);
      }

      const isDesktop = window.innerWidth >= 860;
      const offset = isDesktop && href !== "#about" ? -80 : 0;
      smoothScrollToTarget(target, { offset });
      window.history.replaceState(null, "", href);
    });
  });

  if ("IntersectionObserver" in window) {
    const sections = desktopNavLinks
      .map((link) => document.querySelector(link.getAttribute("href")))
      .filter(Boolean);

    const navObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (
            !entry.isIntersecting ||
            isMobileDragging ||
            isProgrammaticScrolling
          ) {
            return;
          }
          setActiveSection(`#${entry.target.id}`);
        });
      },
      { rootMargin: "-35% 0px -55% 0px", threshold: 0 },
    );

    sections.forEach((section) => navObserver.observe(section));
  }
}

const FALLBACK_CONSENT_KEY = "ft_cookie_consent";

function createFallbackConsentApi() {
  return {
    getCookieConsent() {
      try {
        const value = window.localStorage.getItem(FALLBACK_CONSENT_KEY);
        return value === "accepted" || value === "declined" ? value : null;
      } catch {
        return null;
      }
    },
    setCookieConsent(status) {
      const normalized = status === "accepted" ? "accepted" : "declined";
      try {
        window.localStorage.setItem(FALLBACK_CONSENT_KEY, normalized);
      } catch {
        // Ignore storage errors when blocked by browser privacy settings.
      }
      return normalized;
    },
  };
}

// Dynamically import consent logic so ad-blockers can never abort the main module graph.
async function initCookieConsentUi(reducedMotionQuery) {
  const banner = document.getElementById("cookie-banner");
  const acceptBtn = document.getElementById("cookie-accept-btn");
  const declineBtn = document.getElementById("cookie-decline-btn");
  const preferencesBtn = document.getElementById("open-cookie-preferences");
  const prefsDialog = document.getElementById("privacy-preferences-dialog");
  const prefsStatusEl = document.getElementById("privacy-dialog-status");
  const prefsPolicyBtn = document.getElementById("privacy-dialog-policy-btn");
  const prefsAcceptBtn = document.getElementById("privacy-accept-btn");
  const prefsDeclineBtn = document.getElementById("privacy-decline-btn");

  let consentApi = null;
  let loadedModule = false;
  let initialConsent = null;

  try {
    consentApi = await import("./privacy-consent.js");
    loadedModule = true;
    initialConsent = consentApi.initAnalyticsFromConsent();
  } catch {
    consentApi = createFallbackConsentApi();
    initialConsent = consentApi.getCookieConsent();
  }

  let hideTimerId = 0;

  function formatConsentStatus(consent) {
    if (consent === "accepted") return "Current setting: Analytics enabled";
    if (consent === "declined") return "Current setting: Essential only";
    return "Current setting: Not set (analytics off)";
  }

  function syncPreferencesDialogStatus() {
    if (!prefsStatusEl) return;
    prefsStatusEl.textContent = formatConsentStatus(
      consentApi.getCookieConsent(),
    );
  }

  function openBanner() {
    if (!banner) return;
    window.clearTimeout(hideTimerId);
    hideTimerId = 0;

    if (banner.hidden) {
      banner.hidden = false;
      window.requestAnimationFrame(() => {
        banner.classList.add("is-visible");
      });
    } else {
      banner.classList.add("is-visible");
    }
  }

  function closeBanner() {
    if (!banner || banner.hidden) return;
    window.clearTimeout(hideTimerId);
    banner.classList.remove("is-visible");

    const finalizeHide = () => {
      hideTimerId = 0;
      banner.hidden = true;
    };

    if (reducedMotionQuery?.matches) {
      finalizeHide();
      return;
    }
    hideTimerId = window.setTimeout(finalizeHide, 240);
  }

  function applyConsentChoice(status, { fromDialog = false } = {}) {
    consentApi.setCookieConsent(status);
    syncPreferencesDialogStatus();
    closeBanner();
    if (fromDialog && prefsDialog?.open) {
      closeModalDialog(prefsDialog);
    }
  }

  acceptBtn?.addEventListener("click", () => {
    applyConsentChoice("accepted");
  });

  declineBtn?.addEventListener("click", () => {
    applyConsentChoice("declined");
  });

  prefsAcceptBtn?.addEventListener("click", () => {
    applyConsentChoice("accepted", { fromDialog: true });
  });

  prefsDeclineBtn?.addEventListener("click", () => {
    applyConsentChoice("declined", { fromDialog: true });
  });

  preferencesBtn?.addEventListener("click", () => {
    if (!prefsDialog) return;
    syncPreferencesDialogStatus();
    openModalDialog(prefsDialog, preferencesBtn);
  });

  // Close the preferences modal before opening Privacy Policy so Escape traps never stack.
  prefsPolicyBtn?.addEventListener("click", () => {
    if (!prefsDialog?.open) {
      openLegalModal("privacy", preferencesBtn || prefsPolicyBtn);
      return;
    }
    const triggerTarget = preferencesBtn || prefsPolicyBtn;
    closeModalDialog(prefsDialog);
    if (prefsDialog.open) {
      prefsDialog.addEventListener(
        "close",
        () => openLegalModal("privacy", triggerTarget),
        { once: true },
      );
    } else {
      openLegalModal("privacy", triggerTarget);
    }
  });

  if (banner) {
    if (loadedModule && initialConsent === null) {
      openBanner();
    } else {
      banner.hidden = true;
    }
  }
}

document.addEventListener("DOMContentLoaded", () => {
  document.documentElement.classList.add("has-custom-smooth-scroll");
  const reducedMotionQuery = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  );
  const revealController = initScrollReveal(document);
  const scheduleScrollSync = initScrollEffects(reducedMotionQuery);
  initDesktopLenis(scheduleScrollSync);

  const handleReducedMotionChange = (event) => {
    if (event.matches) {
      document.documentElement.style.removeProperty("--scroll-progress");
    } else {
      scheduleScrollSync();
    }
  };
  reducedMotionQuery.addEventListener?.("change", handleReducedMotionChange);
  window.addEventListener("pagehide", destroyDesktopLenis);

  initNavigation();
  initModals();
  initContactForm();
  initPortfolio(revealController);
  initProfile(revealController);
  void initCookieConsentUi(reducedMotionQuery);
});
