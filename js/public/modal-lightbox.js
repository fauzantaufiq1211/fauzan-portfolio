import { STATIC_ASSETS } from "../config/supabase-client.js";
import {
  closeModalDialog,
  openModalDialog,
  sanitizeUrl,
} from "../utils/dom.js";

const galleries = new Map();
let activeGalleryId = null;
let activeSlideIndex = 0;
let activeLightboxTrigger = null;

const LEGAL_DOCUMENTS = {
  terms: {
    title: "Terms of Service",
    updated: "Last updated: November 2026",
    html: `
      <div class="legal-prose">
        <section class="legal-section">
          <h4>1. Scope of Use</h4>
          <p>Welcome to <strong>fauzantaufiq.id</strong>. By accessing this portfolio website, you agree to these Terms of Service. If you disagree with any part of these terms, please discontinue use of the site.</p>
        </section>
        <section class="legal-section">
          <h4>2. Intellectual Property Rights</h4>
          <p>Unless credited to a specific client or public institution, Muhammad Fauzan Taufiq owns the intellectual property rights for the portfolio layout, source code, project narratives, and original visual assets on this site. Client campaign visuals remain the property of their respective brand owners and are displayed strictly for professional portfolio demonstration.</p>
        </section>
        <section class="legal-section">
          <h4>3. Usage Restrictions</h4>
          <p>Visitors are not permitted to:</p>
          <ul>
            <li>Republish, redistribute, or sell visual portfolio assets without prior written consent.</li>
            <li>Use automated scraping tools or attempt unauthorized access to the administrative backend.</li>
            <li>Misrepresent displayed client campaigns or visual identities as their own work.</li>
          </ul>
        </section>
        <section class="legal-section">
          <h4>4. Accuracy and External Links</h4>
          <p>Featured projects reflect real deliverables and reported campaign outcomes at the time of publication. This website links to external platforms including LinkedIn, Behance, Instagram, and client websites, which operate under their own terms and privacy policies.</p>
        </section>
        <section class="legal-section">
          <h4>5. Limitation of Liability</h4>
          <p>This website is provided on an "as is" basis for portfolio evaluation and professional inquiries. Muhammad Fauzan Taufiq is not liable for indirect or consequential damages arising from your access to or use of this site.</p>
        </section>
      </div>
    `,
  },
  privacy: {
    title: "Privacy Policy",
    updated: "Last updated: December 2026",
    html: `
      <div class="legal-prose">
        <section class="legal-section">
          <h4>1. Scope</h4>
          <p>This Privacy Policy applies to <strong>fauzantaufiq.id</strong>, the personal portfolio website of Muhammad Fauzan Taufiq. This site does not sell personal data or run third-party advertising networks.</p>
        </section>
        <section class="legal-section">
          <h4>2. Information You Voluntarily Provide</h4>
          <p>When you submit the contact form, the site stores your <strong>name</strong>, <strong>email address</strong>, <strong>phone or WhatsApp number</strong>, and <strong>message</strong> in Supabase strictly so I can reply to your project or hiring inquiry. Submitted contact details are never added to marketing lists or shared with third-party brokers.</p>
        </section>
        <section class="legal-section">
          <h4>3. Optional Analytics Cookies (Consent-Based)</h4>
          <p>Google Analytics 4 cookies (<code>_ga</code> and <code>_ga_*</code>) are disabled by default and load only after you choose <strong>Accept Analytics</strong> in the cookie banner. You can decline analytics on arrival or change your decision at any time through <strong>Cookie Preferences</strong> in the footer, which stops further GA4 tracking and clears analytics cookies.</p>
        </section>
        <section class="legal-section">
          <h4>4. Essential Storage and Security Infrastructure</h4>
          <p>This site uses essential browser storage (<code>localStorage</code> and <code>sessionStorage</code>) to save your cookie preference, cache published portfolio content temporarily during a visit, sync published cache updates, and enforce a 60-second contact form cooldown. Hosting and edge security run on Vercel and Cloudflare, which handle standard network delivery and DDoS mitigation. Cloudflare may set strictly necessary security cookies such as <code>cf_clearance</code> or <code>__cf_bm</code> only when a security challenge is triggered.</p>
        </section>
        <section class="legal-section">
          <h4>5. External Links and Embedded Documents</h4>
          <p>External profile links (LinkedIn, Behance, Instagram, and WhatsApp) and externally hosted document links (such as Google Drive or Google Docs) are governed by those providers' own privacy policies. The downloadable Resume PDF is hosted directly on <strong>fauzantaufiq.id</strong>.</p>
        </section>
        <section class="legal-section">
          <h4>6. Data Retention and Your Rights</h4>
          <p>Inquiry records are kept only as long as needed to handle correspondence and follow-up project discussions. Aligned with Indonesia's Personal Data Protection Law (UU PDP) and GDPR principles, you may request access to, correction of, or deletion of your submitted inquiry data at any time by emailing <a href="mailto:contact@fauzantaufiq.id">contact@fauzantaufiq.id</a>.</p>
        </section>
        <section class="legal-section">
          <h4>7. Policy Updates</h4>
          <p>This policy may be revised when site features or infrastructure change. The revision date at the top of this dialog reflects the latest update.</p>
        </section>
      </div>
    `,
  },
};

export function registerGallery(galleryId, items) {
  if (!galleryId || !Array.isArray(items)) return;
  galleries.set(galleryId, items);
}

function updateLightboxView() {
  const items = galleries.get(activeGalleryId) || [];
  if (items.length === 0) return;

  const current = items[activeSlideIndex];
  const imgEl = document.getElementById("lightbox-image");
  const titleEl = document.getElementById("lightbox-title");
  const metaEl = document.getElementById("lightbox-meta");
  const counterEl = document.getElementById("lightbox-counter");
  const externalLinkEl = document.getElementById("lightbox-external-link");
  const prevBtn = document.getElementById("lightbox-prev");
  const nextBtn = document.getElementById("lightbox-next");

  if (imgEl) {
    imgEl.src = sanitizeUrl(current.src);
    imgEl.alt = current.title || "Campaign artifact preview";
  }
  if (titleEl) {
    titleEl.textContent = current.title || "Campaign Artifact";
  }
  if (metaEl) {
    metaEl.textContent = current.subtitle || "";
  }
  if (counterEl) {
    counterEl.textContent = `${activeSlideIndex + 1} of ${items.length}`;
  }

  if (externalLinkEl) {
    const safeExternal = sanitizeUrl(current.externalUrl);
    if (safeExternal) {
      externalLinkEl.href = safeExternal;
      externalLinkEl.textContent = current.actionLabel || "View Project";
      externalLinkEl.hidden = false;
      if (current.isDocument) {
        externalLinkEl.setAttribute("data-lightbox-document", "true");
      } else {
        externalLinkEl.removeAttribute("data-lightbox-document");
      }
    } else {
      const hadFocus = document.activeElement === externalLinkEl;
      externalLinkEl.hidden = true;
      externalLinkEl.removeAttribute("href");
      externalLinkEl.textContent = "";
      externalLinkEl.removeAttribute("data-lightbox-document");
      if (hadFocus) {
        const fallbackFocus =
          (nextBtn && !nextBtn.disabled && nextBtn) ||
          document.querySelector("#lightbox-dialog [data-close-modal]");
        fallbackFocus?.focus();
      }
    }
  }

  const hasMultiple = items.length > 1;
  if (prevBtn) {
    prevBtn.disabled = !hasMultiple;
    prevBtn.setAttribute("aria-disabled", String(!hasMultiple));
  }
  if (nextBtn) {
    nextBtn.disabled = !hasMultiple;
    nextBtn.setAttribute("aria-disabled", String(!hasMultiple));
  }
}

export function stepLightbox(delta) {
  const items = galleries.get(activeGalleryId) || [];
  if (items.length <= 1) return;
  activeSlideIndex = (activeSlideIndex + delta + items.length) % items.length;
  updateLightboxView();
}

export function openLightbox(galleryId, index = 0, triggerEl = document.activeElement) {
  const dialog = document.getElementById("lightbox-dialog");
  const items = galleries.get(galleryId) || [];
  if (!dialog || items.length === 0) return;

  activeGalleryId = galleryId;
  activeSlideIndex = Math.max(0, Math.min(index, items.length - 1));
  activeLightboxTrigger = triggerEl;
  updateLightboxView();
  openModalDialog(dialog, triggerEl);
}

function isSafariOrWebKitBrowser() {
  const ua = window.navigator?.userAgent || "";
  const isSafari =
    /Safari/i.test(ua) &&
    !/Chrome|Chromium|CriOS|Edg|OPR|FxiOS|Firefox/i.test(ua);
  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (window.navigator?.platform === "MacIntel" &&
      (window.navigator?.maxTouchPoints || 0) > 1);
  return isSafari || isIOS;
}

function toGoogleDrivePreviewUrl(url) {
  return url.replace(/\/view(?:\?[^#]*)?$/i, "/preview");
}

function shouldUsePdfFallbackView() {
  const inlinePdfUnsupported = window.navigator?.pdfViewerEnabled === false;
  return (
    isSafariOrWebKitBrowser() ||
    window.innerWidth < 768 ||
    inlinePdfUnsupported
  );
}

function showDocumentFallbackState() {
  const embedWrap = document.getElementById("document-embed-wrap");
  const frame = document.getElementById("document-frame");
  const fallbackCard = document.getElementById("document-fallback-card");
  const inlineBar = document.getElementById("document-inline-bar");
  const downloadLink = document.getElementById("document-download-link");

  if (downloadLink) downloadLink.hidden = true;
  if (embedWrap) embedWrap.hidden = true;
  if (frame) frame.src = "about:blank";
  if (fallbackCard) fallbackCard.hidden = false;
  if (inlineBar) inlineBar.hidden = true;
}

// Opens dialog before binding iframe src so CSP object-src 'none' stays clean; Safari/iOS uses fallback card.
export function openDocumentModal(
  url,
  title = "Document Preview",
  triggerEl = document.activeElement,
) {
  const dialog = document.getElementById("document-dialog");
  const embedWrap = document.getElementById("document-embed-wrap");
  const frame = document.getElementById("document-frame");
  const titleEl = document.getElementById("document-title");
  const downloadLink = document.getElementById("document-download-link");
  const openLink = document.getElementById("document-open-link");
  const fallbackCard = document.getElementById("document-fallback-card");
  const fallbackOpen = document.getElementById("document-fallback-open");
  const fallbackDownload = document.getElementById("document-fallback-download");
  const inlineBar = document.getElementById("document-inline-bar");

  const safeUrl = sanitizeUrl(url);
  if (!dialog || !frame || !safeUrl) return;

  const isResume =
    safeUrl === STATIC_ASSETS.RESUME_PDF || /resume|cv/i.test(title);
  const downloadLabel = isResume ? "Download PDF Resume" : "Download PDF";

  if (titleEl) titleEl.textContent = title;
  [downloadLink, fallbackDownload].forEach((linkEl) => {
    if (!linkEl) return;
    linkEl.href = safeUrl;
    linkEl.textContent = downloadLabel;
    if (isResume) {
      linkEl.setAttribute("download", "Muhammad-Fauzan-Taufiq-Resume.pdf");
    } else {
      linkEl.setAttribute("download", "");
    }
  });
  if (openLink) openLink.href = safeUrl;
  if (fallbackOpen) fallbackOpen.href = safeUrl;

  let parsedHost = "";
  try {
    parsedHost = new URL(safeUrl, window.location.origin).hostname.toLowerCase();
  } catch {
    parsedHost = "";
  }

  const isGoogleDriveHost =
    parsedHost === "drive.google.com" ||
    parsedHost.endsWith(".drive.google.com");

  if (!isGoogleDriveHost && shouldUsePdfFallbackView()) {
    showDocumentFallbackState();
    openModalDialog(dialog, triggerEl);
    return;
  }

  if (downloadLink) downloadLink.hidden = false;
  if (embedWrap) embedWrap.hidden = false;
  if (fallbackCard) fallbackCard.hidden = true;
  if (inlineBar) inlineBar.hidden = false;

  openModalDialog(dialog, triggerEl);
  void dialog.offsetHeight;

  if (isGoogleDriveHost) {
    frame.src = toGoogleDrivePreviewUrl(safeUrl);
    return;
  }

  const isSameOrigin =
    safeUrl.startsWith("/") || safeUrl.startsWith(window.location.origin);
  frame.src = isSameOrigin ? `${safeUrl}#view=FitH` : safeUrl;
}

export function openResumeModal(triggerEl = document.activeElement) {
  openDocumentModal(
    STATIC_ASSETS.RESUME_PDF,
    "Resume: Muhammad Fauzan Taufiq",
    triggerEl,
  );
}

export function openLegalModal(type, triggerEl = document.activeElement) {
  const dialog = document.getElementById("legal-dialog");
  const titleEl = document.getElementById("legal-title");
  const updatedEl = document.getElementById("legal-updated");
  const bodyEl = document.getElementById("legal-body");

  const doc = LEGAL_DOCUMENTS[type];
  if (!dialog || !doc) return;

  if (titleEl) titleEl.textContent = doc.title;
  if (updatedEl) updatedEl.textContent = doc.updated;
  if (bodyEl) bodyEl.innerHTML = doc.html;

  openModalDialog(dialog, triggerEl);
}

export function initModals() {
  const lightboxDialog = document.getElementById("lightbox-dialog");
  const documentDialog = document.getElementById("document-dialog");

  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const dialog = btn.closest("dialog");
      if (dialog) closeModalDialog(dialog);
    });
  });

  const prevBtn = document.getElementById("lightbox-prev");
  const nextBtn = document.getElementById("lightbox-next");
  if (prevBtn) prevBtn.addEventListener("click", () => stepLightbox(-1));
  if (nextBtn) nextBtn.addEventListener("click", () => stepLightbox(1));

  const externalLinkEl = document.getElementById("lightbox-external-link");
  if (externalLinkEl && lightboxDialog) {
    externalLinkEl.addEventListener("click", (event) => {
      if (
        externalLinkEl.getAttribute("data-lightbox-document") !== "true" ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey ||
        event.button !== 0
      ) {
        return;
      }

      const items = galleries.get(activeGalleryId) || [];
      const current = items[activeSlideIndex];
      const safeDocUrl = sanitizeUrl(current?.externalUrl);
      if (!safeDocUrl) return;

      event.preventDefault();
      const docTitle = current?.title || "Document Preview";
      const restoreTarget = activeLightboxTrigger;
      closeModalDialog(lightboxDialog);
      if (lightboxDialog.open) {
        lightboxDialog.addEventListener(
          "close",
          () => openDocumentModal(safeDocUrl, docTitle, restoreTarget),
          { once: true },
        );
      } else {
        openDocumentModal(safeDocUrl, docTitle, restoreTarget);
      }
    });
  }

  document.addEventListener("keydown", (event) => {
    if (!lightboxDialog || !lightboxDialog.open) return;
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      stepLightbox(-1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      stepLightbox(1);
    }
  });

  document.querySelectorAll("[data-open-resume]").forEach((btn) => {
    btn.addEventListener("click", (event) => {
      event.preventDefault();
      openResumeModal(btn);
    });
  });

  document.querySelectorAll("[data-open-legal]").forEach((btn) => {
    btn.addEventListener("click", (event) => {
      event.preventDefault();
      const legalType = btn.getAttribute("data-open-legal");
      openLegalModal(legalType, btn);
    });
  });

  if (documentDialog) {
    documentDialog.addEventListener("close", () => {
      const embedWrap = document.getElementById("document-embed-wrap");
      const frame = document.getElementById("document-frame");
      const fallbackCard = document.getElementById("document-fallback-card");
      const inlineBar = document.getElementById("document-inline-bar");
      const downloadLink = document.getElementById("document-download-link");
      if (frame) frame.src = "about:blank";
      if (downloadLink) downloadLink.hidden = false;
      if (embedWrap) embedWrap.hidden = false;
      if (fallbackCard) fallbackCard.hidden = true;
      if (inlineBar) inlineBar.hidden = false;
    });
  }
}
