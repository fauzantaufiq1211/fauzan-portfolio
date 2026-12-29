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
    updated: "Last updated: December 30, 2026",
    html: `
      <div class="legal-prose">
        <section class="legal-section">
          <h4>1. Acceptance of Terms</h4>
          <p>By visiting or using <strong>fauzantaufiq.id</strong>, you agree to these Terms of Service. If you do not agree with these terms, please stop using this website.</p>
        </section>
        <section class="legal-section">
          <h4>2. Purpose of the Site</h4>
          <p>This website presents the professional portfolio of Muhammad Fauzan Taufiq, including selected campaigns, independent projects, work history, education, capabilities, and a contact form for project or hiring inquiries.</p>
        </section>
        <section class="legal-section">
          <h4>3. Intellectual Property and Content Boundaries</h4>
          <p>Personal branding, the FT monogram, portrait photographs, resume files, and project narratives on this site are <strong>All Rights Reserved</strong> to Muhammad Fauzan Taufiq. Displayed client campaigns and public program visuals remain subject to the rights of their respective organizations, and third-party names, logos, and trademarks belong to their owners. Any separately licensed source code for this website does not grant rights to reuse personal content, portraits, resume files, or client visuals.</p>
        </section>
        <section class="legal-section">
          <h4>4. Permitted Use and Contact Form Submissions</h4>
          <p>You may browse this website for lawful evaluation and professional communication. You must not scrape content abusively, probe or disrupt infrastructure, or bypass security controls. Contact form submissions must contain accurate, genuine inquiries. Spam, bulk promotions, malicious links, and automated attempts to bypass the form cooldown are prohibited.</p>
        </section>
        <section class="legal-section">
          <h4>5. No Binding Contract or Confidentiality Guarantee</h4>
          <p>Submitting an inquiry or viewing this portfolio does not create a client relationship, employment offer, agency agreement, or non-disclosure obligation. Any project scope, fee, or confidentiality commitment begins only when both parties sign a separate written agreement.</p>
        </section>
        <section class="legal-section">
          <h4>6. Project Accuracy and External Links</h4>
          <p>Featured work reflects real deliverables completed within specific roles, teams, and timeframes. Portfolio entries may be updated or archived over time. Outbound links to external profiles, client sites, or hosted documents are provided for reference only, and those external services operate under their own terms.</p>
        </section>
        <section class="legal-section">
          <h4>7. Disclaimer and Limitation of Liability</h4>
          <p>This website is provided on an "as is" and "as available" basis without warranties of any kind. To the fullest extent permitted by law, Muhammad Fauzan Taufiq is not liable for any indirect, incidental, or consequential damages resulting from your access to or use of this site.</p>
        </section>
        <section class="legal-section">
          <h4>8. Governing Law</h4>
          <p>These Terms of Service are governed by and interpreted under the laws of the Republic of Indonesia.</p>
        </section>
        <section class="legal-section">
          <h4>9. Updates and Contact</h4>
          <p>These terms may be revised when site features or policies change, with the revision date shown above. Questions about these terms can be sent to <a href="mailto:contact@fauzantaufiq.id">contact@fauzantaufiq.id</a>.</p>
        </section>
      </div>
    `,
  },
  privacy: {
    title: "Privacy Policy",
    updated: "Last updated: December 30, 2026",
    html: `
      <div class="legal-prose">
        <section class="legal-section">
          <h4>1. Scope</h4>
          <p>This Privacy Policy applies to <strong>fauzantaufiq.id</strong>, the personal portfolio website operated by Muhammad Fauzan Taufiq. This site does not sell personal data or run third-party advertising networks.</p>
        </section>
        <section class="legal-section">
          <h4>2. Information You Voluntarily Provide</h4>
          <p>When you submit the contact form, the site stores your <strong>name</strong>, <strong>email address</strong>, <strong>phone or WhatsApp number</strong>, and <strong>message</strong> in Supabase strictly to reply to inquiries, collaborations, or hiring opportunities. Submitted contact details are never added to marketing lists or shared with advertisers.</p>
        </section>
        <section class="legal-section">
          <h4>3. Analytics Cookies (Google Analytics 4)</h4>
          <p>Google Analytics 4 loads automatically on the public portfolio and sets first-party cookies (<code>_ga</code> and <code>_ga_*</code>) to measure aggregated visitor trends such as page views and traffic sources. Google Analytics is never loaded on the private admin dashboard. You can block or limit analytics tracking at any time through your browser cookie or tracking settings, a content blocker, or the Google Analytics Opt-Out Browser Add-on without losing access to this site.</p>
        </section>
        <section class="legal-section">
          <h4>4. Essential Browser Storage and Security Infrastructure</h4>
          <p>This site uses essential browser storage (<code>localStorage</code> and <code>sessionStorage</code>) for a temporary portfolio session cache, cross-tab published cache synchronization, and a 60-second contact form anti-spam cooldown. Hosting and edge security run on Vercel and Cloudflare, which process standard operational request metadata for delivery and abuse protection. Cloudflare may set strictly necessary security cookies such as <code>cf_clearance</code> or <code>__cf_bm</code> when security protections or bot challenges trigger.</p>
        </section>
        <section class="legal-section">
          <h4>5. External Links and Embedded Documents</h4>
          <p>Outbound links to external profiles (LinkedIn, Behance, Instagram, and WhatsApp) and externally hosted documents (such as Google Drive or Google Docs) follow those providers' privacy policies. The built-in Resume PDF is hosted directly on <strong>fauzantaufiq.id</strong>.</p>
        </section>
        <section class="legal-section">
          <h4>6. Data Retention and Your Rights</h4>
          <p>Inquiry records are retained only as long as needed to handle correspondence and follow-up discussions, while analytics data retention follows the configured Google Analytics schedule. Aligned with Indonesia's Personal Data Protection Law (UU PDP) and GDPR where applicable, you may request access to, correction of, or deletion of your inquiry data by emailing <a href="mailto:contact@fauzantaufiq.id">contact@fauzantaufiq.id</a>.</p>
        </section>
        <section class="legal-section">
          <h4>7. Policy Updates</h4>
          <p>This policy may be updated when site features or infrastructure change. The revision date at the top of this dialog reflects the latest changes.</p>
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
