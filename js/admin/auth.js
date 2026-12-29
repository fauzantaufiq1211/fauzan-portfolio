import { supabase } from "../config/supabase-client.js";
import {
  closeModalDialog,
  escapeHtml,
  formatDate,
  openModalDialog,
  renderErrorState,
  renderLoadingState,
} from "../utils/dom.js";

// Restrict client-side admin workspace entry to the single active Supabase Auth administrator.
export const ALLOWED_ADMIN_EMAILS = new Set(["admin@fauzantaufiq.id"]);

const LAST_ACTIVE_STORAGE_KEY = "ft_admin_last_active_at";
const IDLE_TIMEOUT_MS = 60 * 60 * 1000;
const ACTIVITY_THROTTLE_MS = 30 * 1000;
const IDLE_CHECK_INTERVAL_MS = 30 * 1000;
const DEFAULT_PRIMARY_FACTOR_NAME = "Primary Authenticator";
const IDLE_EXPIRED_MESSAGE =
  "Your session expired after 1 hour of inactivity. Please sign in again.";

const SVG_NS = "http://www.w3.org/2000/svg";
const ALLOWED_QR_TAGS = new Set(["svg", "g", "rect", "path"]);
const SAFE_QR_COLOR_RE =
  /^(?:black|white|none|currentcolor|#[0-9a-f]{3}|#[0-9a-f]{6}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/i;
const SAFE_QR_OPACITY_RE = /^(?:0(?:\.\d+)?|1(?:\.0+)?|\.\d+)$/;
const QR_COLOR_PROPS = ["fill", "stroke"];
const QR_OPACITY_PROPS = ["fill-opacity", "stroke-opacity"];
const ALLOWED_QR_ATTRS = Object.freeze({
  svg: new Set([
    "xmlns",
    "viewBox",
    "width",
    "height",
    "preserveAspectRatio",
    "shape-rendering",
    "fill-rule",
    "clip-rule",
    "stroke-width",
  ]),
  g: new Set([
    "transform",
    "fill-rule",
    "clip-rule",
    "stroke-width",
    "shape-rendering",
  ]),
  rect: new Set([
    "x",
    "y",
    "width",
    "height",
    "rx",
    "ry",
    "transform",
    "fill-rule",
    "clip-rule",
    "stroke-width",
    "shape-rendering",
  ]),
  path: new Set([
    "d",
    "transform",
    "fill-rule",
    "clip-rule",
    "stroke-width",
    "shape-rendering",
  ]),
});

const AUTH_ICONS = {
  error: `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  `,
  success: `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  `,
  info: `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <path stroke-linecap="round" stroke-linejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  `,
};

function renderStatusBanner(statusEl, type, title, detail = "") {
  if (!statusEl) return;
  statusEl.className = `form-status form-status--${type}`;
  statusEl.setAttribute("role", type === "error" ? "alert" : "status");
  statusEl.innerHTML = `
    <span class="form-status-icon">${AUTH_ICONS[type] || ""}</span>
    <div class="form-status-copy">
      <p class="text-body-sm"><strong>${escapeHtml(title)}</strong></p>
      ${detail ? `<p class="text-caption">${escapeHtml(detail)}</p>` : ""}
    </div>
  `;
  statusEl.hidden = false;
}

function clearStatusBanner(statusEl) {
  if (!statusEl) return;
  statusEl.hidden = true;
  statusEl.innerHTML = "";
}

function purgeLegacyLocalStorageTokens() {
  try {
    const keysToRemove = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i);
      if (key && /^sb-.*-auth-token/i.test(key)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((key) => window.localStorage.removeItem(key));
  } catch {
    // Ignore storage access errors in restricted browsing contexts.
  }
}

function readLastActiveAt() {
  try {
    const raw = window.sessionStorage.getItem(LAST_ACTIVE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function writeLastActiveAt(timestamp = Date.now()) {
  try {
    window.sessionStorage.setItem(LAST_ACTIVE_STORAGE_KEY, String(timestamp));
  } catch {
    // Ignore sessionStorage quota or privacy errors.
  }
}

function clearLastActiveAt() {
  try {
    window.sessionStorage.removeItem(LAST_ACTIVE_STORAGE_KEY);
  } catch {
    // Ignore sessionStorage access errors.
  }
}

function isIdleExpired(now = Date.now()) {
  const lastActiveAt = readLastActiveAt();
  return lastActiveAt !== null && now - lastActiveAt >= IDLE_TIMEOUT_MS;
}

function normalizeTotpCode(value) {
  return String(value || "")
    .replace(/\D/g, "")
    .slice(0, 6);
}

function bindNumericOtpInput(inputEl) {
  if (!inputEl) return;
  inputEl.addEventListener("input", () => {
    const digits = normalizeTotpCode(inputEl.value);
    if (inputEl.value !== digits) {
      inputEl.value = digits;
    }
  });
}

async function copySecretWithFeedback(buttonEl, secretText) {
  const value = String(secretText || "").trim();
  if (!value || !buttonEl) return;

  const originalLabel = buttonEl.dataset.defaultLabel || "Copy Key";
  buttonEl.dataset.defaultLabel = originalLabel;

  let copied = false;
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      copied = true;
    } catch {
      copied = false;
    }
  }

  if (!copied) {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = value;
      textarea.setAttribute("readonly", "");
      textarea.className = "sr-only";
      document.body.appendChild(textarea);
      textarea.select();
      copied = document.execCommand("copy");
      document.body.removeChild(textarea);
    } catch {
      copied = false;
    }
  }

  buttonEl.textContent = copied ? "Copied" : "Select Key";
  window.clearTimeout(Number(buttonEl.dataset.copyTimer || 0));
  const timerId = window.setTimeout(() => {
    buttonEl.textContent = originalLabel;
  }, 2000);
  buttonEl.dataset.copyTimer = String(timerId);
}

function decodeQrSvgMarkup(rawQrCode) {
  const raw = String(rawQrCode || "").trim();
  if (!raw) return "";

  if (/^data:image\/svg\+xml;base64,/i.test(raw)) {
    const b64 = raw.replace(/^data:image\/svg\+xml;base64,/i, "");
    try {
      if (typeof globalThis.atob === "function") {
        return globalThis.atob(b64);
      }
      if (typeof Buffer !== "undefined") {
        return Buffer.from(b64, "base64").toString("utf8");
      }
      return "";
    } catch {
      return "";
    }
  }

  const stripped = raw.replace(
    /^data:image\/svg\+xml(?:;charset=[^;,]+|;utf-?8)*,/i,
    "",
  );
  if (stripped.trim().startsWith("<")) {
    return stripped;
  }

  try {
    return decodeURIComponent(stripped);
  } catch {
    return stripped;
  }
}

function isSafeSvgAttrValue(value) {
  const text = String(value || "").trim();
  if (!text) return false;
  return !/(?:javascript:|url\s*\(|expression\s*\()/i.test(text);
}

function parseSafeQrStyleDeclarations(rawStyle) {
  const declarations = new Map();
  if (!rawStyle) return declarations;

  String(rawStyle)
    .split(";")
    .forEach((entry) => {
      const colonIdx = entry.indexOf(":");
      if (colonIdx === -1) return;
      const prop = entry.slice(0, colonIdx).trim().toLowerCase();
      const value = entry
        .slice(colonIdx + 1)
        .replace(/\s*!important\s*$/i, "")
        .trim();
      if (prop && value) {
        declarations.set(prop, value);
      }
    });

  return declarations;
}

function parsePositiveSvgDimension(rawValue) {
  const match = String(rawValue || "")
    .trim()
    .match(/^(\d+(?:\.\d+)?)(?:px)?$/i);
  if (!match) return null;
  const num = Number.parseFloat(match[1]);
  return Number.isFinite(num) && num > 0 ? num : null;
}

// Extracts safe colors from inline styles into SVG attributes so strict CSP keeps QR modules visible.
export function renderSanitizedQrSvg(containerEl, rawQrCode) {
  if (!containerEl) return false;
  containerEl.replaceChildren();

  const markup = decodeQrSvgMarkup(rawQrCode);
  if (!markup) return false;

  const doc = new DOMParser().parseFromString(markup, "image/svg+xml");
  if (doc.querySelector("parsererror")) return false;

  const root = doc.documentElement;
  if (!root || root.localName.toLowerCase() !== "svg") return false;

  function cloneAllowedNode(sourceEl) {
    const tag = sourceEl.localName?.toLowerCase();
    if (!tag || !ALLOWED_QR_TAGS.has(tag)) return null;

    const cleanEl = document.createElementNS(SVG_NS, tag);
    const allowedAttrs = ALLOWED_QR_ATTRS[tag];
    Array.from(sourceEl.attributes).forEach((attr) => {
      const attrName = attr.name;
      if (allowedAttrs.has(attrName) && isSafeSvgAttrValue(attr.value)) {
        cleanEl.setAttribute(attrName, attr.value);
      }
    });

    const styleMap = parseSafeQrStyleDeclarations(
      sourceEl.getAttribute("style"),
    );

    QR_COLOR_PROPS.forEach((prop) => {
      const candidate = (
        styleMap.get(prop) ??
        sourceEl.getAttribute(prop) ??
        ""
      ).trim();
      if (candidate && SAFE_QR_COLOR_RE.test(candidate)) {
        cleanEl.setAttribute(prop, candidate);
      }
    });

    QR_OPACITY_PROPS.forEach((prop) => {
      const candidate = (
        styleMap.get(prop) ??
        sourceEl.getAttribute(prop) ??
        ""
      ).trim();
      if (candidate && SAFE_QR_OPACITY_RE.test(candidate)) {
        cleanEl.setAttribute(prop, candidate);
      }
    });

    Array.from(sourceEl.children).forEach((child) => {
      const cleanChild = cloneAllowedNode(child);
      if (cleanChild) cleanEl.appendChild(cleanChild);
    });

    return cleanEl;
  }

  const safeSvg = cloneAllowedNode(root);
  if (!safeSvg) return false;

  if (!safeSvg.getAttribute("viewBox")) {
    const sourceWidth = parsePositiveSvgDimension(root.getAttribute("width"));
    const sourceHeight = parsePositiveSvgDimension(root.getAttribute("height"));
    if (sourceWidth !== null && sourceHeight !== null) {
      safeSvg.setAttribute("viewBox", `0 0 ${sourceWidth} ${sourceHeight}`);
    }
  }

  safeSvg.setAttribute("xmlns", SVG_NS);
  safeSvg.setAttribute("width", "200");
  safeSvg.setAttribute("height", "200");
  safeSvg.setAttribute("shape-rendering", "crispEdges");
  safeSvg.setAttribute("class", "mfa-qr-svg");
  safeSvg.setAttribute("aria-hidden", "true");
  safeSvg.setAttribute("focusable", "false");

  containerEl.appendChild(safeSvg);
  return true;
}

async function listTotpFactors() {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw error;
  const allFactors = Array.isArray(data?.all) ? data.all : [];
  const verified = allFactors.filter(
    (factor) =>
      factor.factor_type === "totp" && factor.status === "verified",
  );
  const unverified = allFactors.filter(
    (factor) =>
      factor.factor_type === "totp" && factor.status === "unverified",
  );
  return { verified, unverified };
}

async function cleanupUnverifiedTotpFactors() {
  const { unverified } = await listTotpFactors();
  for (const factor of unverified) {
    try {
      await supabase.auth.mfa.unenroll({ factorId: factor.id });
    } catch {
      // Ignore already-removed unverified factors before enrolling a fresh one.
    }
  }
}

async function confirmAal2Session() {
  const { data: aalData, error: aalError } =
    await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aalError) throw aalError;
  if (aalData?.currentLevel === "aal2") {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return session?.user || null;
  }

  const { data: refreshData, error: refreshError } =
    await supabase.auth.refreshSession();
  if (refreshError) throw refreshError;

  const { data: refreshedAal, error: refreshedAalError } =
    await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (refreshedAalError) throw refreshedAalError;
  if (refreshedAal?.currentLevel !== "aal2") {
    throw new Error("Session did not upgrade to two-factor verification (AAL2).");
  }
  return refreshData?.session?.user || refreshData?.user || null;
}

async function verifyTotpFactorCode(factorId, code) {
  const { data: challengeData, error: challengeError } =
    await supabase.auth.mfa.challenge({ factorId });
  if (challengeError) throw challengeError;

  const { error: verifyError } = await supabase.auth.mfa.verify({
    factorId,
    challengeId: challengeData.id,
    code,
  });
  if (verifyError) throw verifyError;
}

export function initAuth({ onAuthenticated, onSignedOut } = {}) {
  purgeLegacyLocalStorageTokens();

  const authHeading = document.getElementById("auth-heading");
  const authSubheading = document.getElementById("auth-subheading");
  const statusEl = document.getElementById("auth-status");

  const loginForm = document.getElementById("login-form");
  const emailInput = document.getElementById("login-email");
  const passwordInput = document.getElementById("login-password");
  const togglePwdBtn = document.getElementById("toggle-password-btn");
  const signInBtn = document.getElementById("login-submit-btn");

  const mfaVerifyForm = document.getElementById("mfa-verify-form");
  const mfaFactorGroup = document.getElementById("mfa-factor-group");
  const mfaFactorSelect = document.getElementById("mfa-factor-select");
  const mfaVerifyCodeInput = document.getElementById("mfa-verify-code");
  const mfaVerifySubmitBtn = document.getElementById("mfa-verify-submit-btn");
  const mfaVerifySignOutBtn = document.getElementById("mfa-verify-signout-btn");

  const mfaSetupForm = document.getElementById("mfa-setup-form");
  const mfaSetupLoading = document.getElementById("mfa-setup-loading");
  const mfaSetupContent = document.getElementById("mfa-setup-content");
  const mfaSetupQrFrame = document.getElementById("mfa-setup-qr");
  const mfaSetupSecretEl = document.getElementById("mfa-setup-secret");
  const mfaSetupCopyBtn = document.getElementById("mfa-setup-copy-btn");
  const mfaSetupCodeInput = document.getElementById("mfa-setup-code");
  const mfaSetupSubmitBtn = document.getElementById("mfa-setup-submit-btn");
  const mfaSetupCancelBtn = document.getElementById("mfa-setup-cancel-btn");
  const mfaSetupRetryBtn = document.getElementById("mfa-setup-retry-btn");

  const logoutBtns = document.querySelectorAll("[data-admin-logout]");

  let activeAuthenticatedEmail = null;
  let hasResolvedInitialAuth = false;
  let isManualAuthFlow = false;
  let isHandlingIdleExpiry = false;
  let inFlightEvaluation = null;
  let lastActivityWriteMs = 0;
  let idleIntervalId = 0;

  let activeVerifiedFactors = [];
  let pendingSetupFactorId = null;
  let pendingSetupSecret = "";
  let pendingMfaUser = null;

  function setAuthCardMode(mode, { email = "" } = {}) {
    if (loginForm) loginForm.hidden = mode !== "login";
    if (mfaVerifyForm) mfaVerifyForm.hidden = mode !== "verify";
    if (mfaSetupForm) mfaSetupForm.hidden = mode !== "setup";

    if (mode === "login") {
      if (authHeading) authHeading.textContent = "Portfolio Admin Workspace";
      if (authSubheading) {
        authSubheading.textContent =
          "Sign in with your administrator email and password.";
      }
      pendingSetupFactorId = null;
      pendingSetupSecret = "";
      pendingMfaUser = null;
      activeVerifiedFactors = [];
      if (mfaVerifyCodeInput) mfaVerifyCodeInput.value = "";
      if (mfaSetupCodeInput) mfaSetupCodeInput.value = "";
      if (mfaSetupQrFrame) mfaSetupQrFrame.replaceChildren();
      if (mfaSetupSecretEl) mfaSetupSecretEl.textContent = "";
    } else if (mode === "verify") {
      if (authHeading) authHeading.textContent = "Two-Factor Verification";
      if (authSubheading) {
        authSubheading.textContent = email
          ? `Signed in as ${email}. Enter the 6-digit code from your authenticator app.`
          : "Enter the 6-digit code from your authenticator app.";
      }
    } else if (mode === "setup") {
      if (authHeading) authHeading.textContent = "Set Up Two-Factor Security";
      if (authSubheading) {
        authSubheading.textContent = email
          ? `Two-factor authentication is required for ${email}. Scan the QR code and verify a 6-digit code.`
          : "Scan the QR code with your authenticator app and verify a 6-digit code.";
      }
    }
  }

  function stopIdleMonitoring() {
    if (idleIntervalId) {
      window.clearInterval(idleIntervalId);
      idleIntervalId = 0;
    }
  }

  function startIdleMonitoring() {
    stopIdleMonitoring();
    idleIntervalId = window.setInterval(() => {
      if (activeAuthenticatedEmail && isIdleExpired()) {
        void handleIdleExpiry();
      }
    }, IDLE_CHECK_INTERVAL_MS);
  }

  function recordAdminActivity() {
    if (!activeAuthenticatedEmail) return;
    const now = Date.now();
    if (isIdleExpired(now)) {
      void handleIdleExpiry();
      return;
    }
    if (now - lastActivityWriteMs >= ACTIVITY_THROTTLE_MS) {
      lastActivityWriteMs = now;
      writeLastActiveAt(now);
    }
  }

  function notifySignedOut({ resetView = true } = {}) {
    const wasSignedIn = activeAuthenticatedEmail !== null;
    activeAuthenticatedEmail = null;
    stopIdleMonitoring();
    if (resetView) {
      setAuthCardMode("login");
    }
    if (wasSignedIn || !hasResolvedInitialAuth) {
      hasResolvedInitialAuth = true;
      if (typeof onSignedOut === "function") onSignedOut();
    }
  }

  async function handleIdleExpiry() {
    if (isHandlingIdleExpiry) return;
    isHandlingIdleExpiry = true;
    isManualAuthFlow = true;
    try {
      clearLastActiveAt();
      lastActivityWriteMs = 0;
      activeAuthenticatedEmail = null;
      stopIdleMonitoring();
      try {
        await supabase.auth.signOut();
      } catch {
        // Proceed to local sign-out state even if server revocation fails offline.
      }
      if (loginForm) loginForm.reset();
      setAuthCardMode("login");
      hasResolvedInitialAuth = true;
      if (typeof onSignedOut === "function") onSignedOut();
      renderStatusBanner(
        statusEl,
        "info",
        "Session expired",
        IDLE_EXPIRED_MESSAGE,
      );
      emailInput?.focus();
    } finally {
      isManualAuthFlow = false;
      isHandlingIdleExpiry = false;
    }
  }

  async function signOutToLogin({ unenrollPending = false } = {}) {
    isManualAuthFlow = true;
    try {
      if (unenrollPending && pendingSetupFactorId) {
        try {
          await supabase.auth.mfa.unenroll({ factorId: pendingSetupFactorId });
        } catch {
          // Ignore unenroll failure if session already expired.
        }
      }
      clearLastActiveAt();
      lastActivityWriteMs = 0;
      await supabase.auth.signOut();
      if (loginForm) loginForm.reset();
      clearStatusBanner(statusEl);
      notifySignedOut({ resetView: true });
      emailInput?.focus();
    } finally {
      isManualAuthFlow = false;
    }
  }

  function activateAuthenticatedSession(user) {
    const normalizedEmail = String(user?.email || "").trim().toLowerCase();
    hasResolvedInitialAuth = true;
    if (activeAuthenticatedEmail === normalizedEmail) {
      return;
    }

    const now = Date.now();
    lastActivityWriteMs = now;
    writeLastActiveAt(now);
    activeAuthenticatedEmail = normalizedEmail;
    clearStatusBanner(statusEl);
    setAuthCardMode("login");
    startIdleMonitoring();
    if (typeof onAuthenticated === "function") onAuthenticated(user);
  }

  function showMfaVerifyView(user, verifiedFactors) {
    pendingMfaUser = user;
    activeVerifiedFactors = verifiedFactors;
    clearStatusBanner(statusEl);
    setAuthCardMode("verify", { email: user?.email || "" });

    if (mfaFactorGroup && mfaFactorSelect) {
      if (verifiedFactors.length > 1) {
        mfaFactorSelect.innerHTML = verifiedFactors
          .map(
            (factor, idx) =>
              `<option value="${escapeHtml(factor.id)}">${escapeHtml(
                factor.friendly_name || `Authenticator ${idx + 1}`,
              )}</option>`,
          )
          .join("");
        mfaFactorGroup.hidden = false;
      } else {
        mfaFactorSelect.innerHTML = "";
        mfaFactorGroup.hidden = true;
      }
    }

    if (mfaVerifyCodeInput) {
      mfaVerifyCodeInput.value = "";
      window.requestAnimationFrame(() => mfaVerifyCodeInput.focus());
    }

    if (!hasResolvedInitialAuth) {
      hasResolvedInitialAuth = true;
      if (typeof onSignedOut === "function") onSignedOut();
    }
  }

  async function startMandatoryMfaSetup(user) {
    pendingMfaUser = user;
    pendingSetupFactorId = null;
    pendingSetupSecret = "";
    clearStatusBanner(statusEl);
    setAuthCardMode("setup", { email: user?.email || "" });

    if (mfaSetupLoading) mfaSetupLoading.hidden = false;
    if (mfaSetupContent) mfaSetupContent.hidden = true;
    if (mfaSetupSubmitBtn) mfaSetupSubmitBtn.disabled = true;
    if (mfaSetupRetryBtn) mfaSetupRetryBtn.hidden = true;

    if (!hasResolvedInitialAuth) {
      hasResolvedInitialAuth = true;
      if (typeof onSignedOut === "function") onSignedOut();
    }

    try {
      await cleanupUnverifiedTotpFactors();
      const { data: enrollData, error: enrollError } =
        await supabase.auth.mfa.enroll({
          factorType: "totp",
          friendlyName: DEFAULT_PRIMARY_FACTOR_NAME,
        });
      if (enrollError) throw enrollError;

      const qrRendered = renderSanitizedQrSvg(
        mfaSetupQrFrame,
        enrollData?.totp?.qr_code,
      );
      if (!qrRendered || !enrollData?.totp?.secret) {
        throw new Error("Authenticator QR code could not be generated safely.");
      }

      pendingSetupFactorId = enrollData.id;
      pendingSetupSecret = enrollData.totp.secret;
      if (mfaSetupSecretEl) {
        mfaSetupSecretEl.textContent = pendingSetupSecret;
      }
      if (mfaSetupLoading) mfaSetupLoading.hidden = true;
      if (mfaSetupContent) mfaSetupContent.hidden = false;
      if (mfaSetupSubmitBtn) mfaSetupSubmitBtn.disabled = false;
      if (mfaSetupCodeInput) {
        mfaSetupCodeInput.value = "";
        window.requestAnimationFrame(() => mfaSetupCodeInput.focus());
      }
    } catch (error) {
      if (mfaSetupLoading) mfaSetupLoading.hidden = true;
      if (mfaSetupRetryBtn) mfaSetupRetryBtn.hidden = false;
      renderStatusBanner(
        statusEl,
        "error",
        "Unable to initialize 2FA setup",
        error?.message || "Check your connection and retry.",
      );
    }
  }

  async function evaluateSessionAccess(user) {
    if (isIdleExpired()) {
      await handleIdleExpiry();
      return false;
    }
    if (inFlightEvaluation) return inFlightEvaluation;

    inFlightEvaluation = (async () => {
      const normalizedEmail = String(user?.email || "").trim().toLowerCase();
      if (!ALLOWED_ADMIN_EMAILS.has(normalizedEmail)) {
        await supabase.auth.signOut();
        clearLastActiveAt();
        renderStatusBanner(
          statusEl,
          "error",
          "Access denied",
          "This account is not permitted to access the Portfolio Admin Workspace.",
        );
        notifySignedOut({ resetView: true });
        return false;
      }

      if (activeAuthenticatedEmail === normalizedEmail) {
        return true;
      }

      const [aalResult, factors] = await Promise.all([
        supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
        listTotpFactors(),
      ]);
      if (aalResult.error) throw aalResult.error;

      const currentLevel = aalResult.data?.currentLevel || "aal1";
      if (currentLevel === "aal2") {
        activateAuthenticatedSession(user);
        return true;
      }

      if (factors.verified.length >= 1) {
        showMfaVerifyView(user, factors.verified);
      } else {
        await startMandatoryMfaSetup(user);
      }
      return false;
    })();

    try {
      return await inFlightEvaluation;
    } catch (error) {
      renderStatusBanner(
        statusEl,
        "error",
        "Verification check failed",
        error?.message || "Please sign in again to verify your session.",
      );
      notifySignedOut({ resetView: true });
      return false;
    } finally {
      inFlightEvaluation = null;
    }
  }

  bindNumericOtpInput(mfaVerifyCodeInput);
  bindNumericOtpInput(mfaSetupCodeInput);

  if (togglePwdBtn && passwordInput) {
    togglePwdBtn.addEventListener("click", () => {
      const isHidden = passwordInput.type === "password";
      passwordInput.type = isHidden ? "text" : "password";
      togglePwdBtn.setAttribute("aria-pressed", String(isHidden));
      togglePwdBtn.setAttribute(
        "aria-label",
        isHidden ? "Hide password" : "Show password",
      );
      togglePwdBtn.textContent = isHidden ? "Hide" : "Show";
    });
  }

  if (loginForm) {
    loginForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearStatusBanner(statusEl);

      const email = (emailInput?.value || "").trim();
      const password = passwordInput?.value || "";

      if (!email || !password) {
        renderStatusBanner(
          statusEl,
          "error",
          "Missing credentials",
          "Enter both your admin email address and password to sign in.",
        );
        return;
      }

      if (signInBtn) {
        signInBtn.disabled = true;
        signInBtn.textContent = "Signing in...";
      }

      isManualAuthFlow = true;
      try {
        clearLastActiveAt();
        lastActivityWriteMs = 0;
        const { data, error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
        if (data?.user) {
          await evaluateSessionAccess(data.user);
        }
      } catch (error) {
        renderStatusBanner(
          statusEl,
          "error",
          "Sign-in failed",
          error?.message || "Verify your email and password and try again.",
        );
      } finally {
        isManualAuthFlow = false;
        if (signInBtn) {
          signInBtn.disabled = false;
          signInBtn.textContent = "Sign In";
        }
      }
    });
  }

  if (mfaVerifyForm) {
    mfaVerifyForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearStatusBanner(statusEl);

      const code = normalizeTotpCode(mfaVerifyCodeInput?.value);
      if (code.length !== 6) {
        renderStatusBanner(
          statusEl,
          "error",
          "Invalid verification code",
          "Enter the 6-digit code from your authenticator app.",
        );
        mfaVerifyCodeInput?.focus();
        return;
      }

      const factorId =
        activeVerifiedFactors.length > 1
          ? mfaFactorSelect?.value
          : activeVerifiedFactors[0]?.id;

      if (!factorId) {
        renderStatusBanner(
          statusEl,
          "error",
          "No authenticator selected",
          "Sign out and sign in again to refresh your authenticator list.",
        );
        return;
      }

      if (mfaVerifySubmitBtn) {
        mfaVerifySubmitBtn.disabled = true;
        mfaVerifySubmitBtn.textContent = "Verifying...";
      }

      isManualAuthFlow = true;
      try {
        await verifyTotpFactorCode(factorId, code);
        const verifiedUser = (await confirmAal2Session()) || pendingMfaUser;
        activateAuthenticatedSession(verifiedUser);
      } catch (error) {
        renderStatusBanner(
          statusEl,
          "error",
          "Verification failed",
          error?.message || "Check the 6-digit code and try again.",
        );
        if (mfaVerifyCodeInput) {
          mfaVerifyCodeInput.select();
          mfaVerifyCodeInput.focus();
        }
      } finally {
        isManualAuthFlow = false;
        if (mfaVerifySubmitBtn) {
          mfaVerifySubmitBtn.disabled = false;
          mfaVerifySubmitBtn.textContent = "Verify Code";
        }
      }
    });
  }

  if (mfaVerifySignOutBtn) {
    mfaVerifySignOutBtn.addEventListener("click", () => {
      void signOutToLogin();
    });
  }

  if (mfaSetupCopyBtn) {
    mfaSetupCopyBtn.addEventListener("click", () => {
      void copySecretWithFeedback(mfaSetupCopyBtn, pendingSetupSecret);
    });
  }

  if (mfaSetupRetryBtn) {
    mfaSetupRetryBtn.addEventListener("click", () => {
      if (pendingMfaUser) {
        void startMandatoryMfaSetup(pendingMfaUser);
      }
    });
  }

  if (mfaSetupForm) {
    mfaSetupForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearStatusBanner(statusEl);

      const code = normalizeTotpCode(mfaSetupCodeInput?.value);
      if (code.length !== 6) {
        renderStatusBanner(
          statusEl,
          "error",
          "Invalid verification code",
          "Enter the 6-digit code generated after scanning the QR code.",
        );
        mfaSetupCodeInput?.focus();
        return;
      }

      if (!pendingSetupFactorId) {
        renderStatusBanner(
          statusEl,
          "error",
          "Setup session expired",
          "Retry generating a new QR code before verifying.",
        );
        return;
      }

      if (mfaSetupSubmitBtn) {
        mfaSetupSubmitBtn.disabled = true;
        mfaSetupSubmitBtn.textContent = "Verifying...";
      }

      isManualAuthFlow = true;
      try {
        await verifyTotpFactorCode(pendingSetupFactorId, code);
        const verifiedUser = (await confirmAal2Session()) || pendingMfaUser;
        pendingSetupFactorId = null;
        pendingSetupSecret = "";
        activateAuthenticatedSession(verifiedUser);
      } catch (error) {
        renderStatusBanner(
          statusEl,
          "error",
          "Verification failed",
          error?.message || "Confirm the code matches your authenticator app.",
        );
        if (mfaSetupCodeInput) {
          mfaSetupCodeInput.select();
          mfaSetupCodeInput.focus();
        }
      } finally {
        isManualAuthFlow = false;
        if (mfaSetupSubmitBtn) {
          mfaSetupSubmitBtn.disabled = false;
          mfaSetupSubmitBtn.textContent = "Verify & Enable 2FA";
        }
      }
    });
  }

  if (mfaSetupCancelBtn) {
    mfaSetupCancelBtn.addEventListener("click", () => {
      void signOutToLogin({ unenrollPending: true });
    });
  }

  logoutBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      void signOutToLogin();
    });
  });

  ["pointerdown", "keydown", "scroll", "touchstart"].forEach((evtName) => {
    window.addEventListener(evtName, recordAdminActivity, { passive: true });
  });

  document.addEventListener("visibilitychange", () => {
    if (
      document.visibilityState === "visible" &&
      activeAuthenticatedEmail &&
      isIdleExpired()
    ) {
      void handleIdleExpiry();
    }
  });

  window.addEventListener("focus", () => {
    if (activeAuthenticatedEmail && isIdleExpired()) {
      void handleIdleExpiry();
    }
  });

  supabase.auth.onAuthStateChange(async (event, session) => {
    if (event === "SIGNED_OUT") {
      if (!isHandlingIdleExpiry) {
        clearLastActiveAt();
        lastActivityWriteMs = 0;
        notifySignedOut({ resetView: true });
      }
      return;
    }

    if (
      (event === "SIGNED_IN" ||
        event === "TOKEN_REFRESHED" ||
        event === "MFA_CHALLENGE_VERIFIED") &&
      session?.user
    ) {
      const normalizedEmail = String(session.user.email || "")
        .trim()
        .toLowerCase();

      // Returning to a live tab within 1 hour skips redundant onAuthenticated() and scroll resets.
      if (activeAuthenticatedEmail === normalizedEmail) {
        if (isIdleExpired()) {
          await handleIdleExpiry();
        }
        return;
      }

      if (!isManualAuthFlow) {
        await evaluateSessionAccess(session.user);
      }
    }
  });

  supabase.auth.getSession().then(async ({ data }) => {
    if (data?.session?.user) {
      if (isIdleExpired()) {
        await handleIdleExpiry();
        return;
      }
      await evaluateSessionAccess(data.session.user);
    } else {
      clearLastActiveAt();
      notifySignedOut({ resetView: true });
    }
  });
}

export function initMfaSecurityModal({ openConfirmModal, showToast } = {}) {
  const triggerBtn = document.getElementById("admin-mfa-btn");
  const dialog = document.getElementById("mfa-security-dialog");
  const dialogStatus = document.getElementById("mfa-dialog-status");
  const factorsListEl = document.getElementById("mfa-factors-list");
  const addDeviceBtn = document.getElementById("mfa-add-device-btn");

  const enrollPanel = document.getElementById("mfa-enroll-panel");
  const backupNameForm = document.getElementById("mfa-backup-name-form");
  const backupNameInput = document.getElementById("mfa-backup-name");
  const generateBackupBtn = document.getElementById("mfa-generate-backup-btn");
  const cancelBackupNameBtn = document.getElementById(
    "mfa-cancel-backup-name-btn",
  );

  const backupVerifyForm = document.getElementById("mfa-backup-verify-form");
  const backupQrFrame = document.getElementById("mfa-backup-qr");
  const backupSecretEl = document.getElementById("mfa-backup-secret");
  const backupCopyBtn = document.getElementById("mfa-backup-copy-btn");
  const backupCodeInput = document.getElementById("mfa-backup-code");
  const backupVerifySubmitBtn = document.getElementById(
    "mfa-backup-verify-btn",
  );
  const backupCancelVerifyBtn = document.getElementById(
    "mfa-cancel-backup-verify-btn",
  );

  if (!triggerBtn || !dialog || !factorsListEl) return;

  let currentVerifiedFactors = [];
  let pendingBackupFactorId = null;
  let pendingBackupSecret = "";

  bindNumericOtpInput(backupCodeInput);

  async function resetBackupEnrollment({ unenroll = false } = {}) {
    const factorToClean = pendingBackupFactorId;
    pendingBackupFactorId = null;
    pendingBackupSecret = "";

    if (enrollPanel) enrollPanel.hidden = true;
    if (backupNameForm) backupNameForm.hidden = false;
    if (backupVerifyForm) backupVerifyForm.hidden = true;
    if (addDeviceBtn) addDeviceBtn.hidden = false;
    if (backupNameInput) backupNameInput.value = "Backup Authenticator";
    if (backupCodeInput) backupCodeInput.value = "";
    if (backupQrFrame) backupQrFrame.replaceChildren();
    if (backupSecretEl) backupSecretEl.textContent = "";

    if (unenroll && factorToClean) {
      try {
        await supabase.auth.mfa.unenroll({ factorId: factorToClean });
      } catch {
        // Ignore already-removed temporary factors.
      }
    }
  }

  function renderFactorsList(factors) {
    currentVerifiedFactors = factors;
    const canRemove = factors.length >= 2;

    if (factors.length === 0) {
      factorsListEl.innerHTML = `
        <p class="text-body-sm text-secondary">
          No active authenticator devices found.
        </p>
      `;
      return;
    }

    const rowsHtml = factors
      .map((factor, idx) => {
        const label = factor.friendly_name || `Authenticator ${idx + 1}`;
        const createdText = formatDate(factor.created_at);
        const disabledAttr = canRemove ? "" : 'disabled aria-disabled="true"';

        return `
          <div class="mfa-factor-item">
            <div class="mfa-factor-meta">
              <p class="text-body-sm"><strong>${escapeHtml(label)}</strong></p>
              <p class="text-caption">Added ${escapeHtml(createdText)}</p>
            </div>
            <button
              type="button"
              class="btn btn-danger-outline btn-compact"
              data-remove-mfa-factor="${escapeHtml(factor.id)}"
              data-factor-name="${escapeHtml(label)}"
              ${disabledAttr}
            >
              Remove
            </button>
          </div>
        `;
      })
      .join("");

    const guardHtml = canRemove
      ? ""
      : '<p class="text-caption mfa-guard-note">Keep at least one active authenticator enabled.</p>';

    factorsListEl.innerHTML = `<div class="mfa-factor-list">${rowsHtml}</div>${guardHtml}`;

    factorsListEl.querySelectorAll("[data-remove-mfa-factor]").forEach((btn) => {
      if (btn.disabled) return;
      btn.addEventListener("click", () => {
        const factorId = btn.getAttribute("data-remove-mfa-factor");
        const factorName = btn.getAttribute("data-factor-name") || "this device";
        if (!factorId) return;

        openConfirmModal?.({
          title: "Remove Authenticator Device",
          message: `Remove "${factorName}" from your account? Codes from that device will no longer unlock Portfolio Admin.`,
          confirmLabel: "Remove Device",
          triggerEl: btn,
          onConfirm: async () => {
            clearStatusBanner(dialogStatus);
            const { verified } = await listTotpFactors();
            if (verified.length < 2) {
              renderStatusBanner(
                dialogStatus,
                "error",
                "Cannot remove last authenticator",
                "Keep at least one active authenticator enabled.",
              );
              await loadFactorsIntoModal();
              return;
            }
            const { error } = await supabase.auth.mfa.unenroll({ factorId });
            if (error) {
              renderStatusBanner(
                dialogStatus,
                "error",
                "Unable to remove device",
                error.message || "Try again in a moment.",
              );
              return;
            }
            showToast?.(`Removed "${factorName}".`);
            await loadFactorsIntoModal();
          },
        });
      });
    });
  }

  async function loadFactorsIntoModal() {
    clearStatusBanner(dialogStatus);
    renderLoadingState(factorsListEl, {
      title: "Loading authenticator devices",
      count: 1,
    });
    try {
      const { verified } = await listTotpFactors();
      renderFactorsList(verified);
    } catch (error) {
      renderErrorState(factorsListEl, {
        title: "Unable to load authenticator devices",
        message: error?.message || "Check your connection and retry.",
        onRetry: loadFactorsIntoModal,
      });
    }
  }

  triggerBtn.addEventListener("click", () => {
    void resetBackupEnrollment({ unenroll: false });
    openModalDialog(dialog, triggerBtn);
    void loadFactorsIntoModal();
  });

  if (addDeviceBtn) {
    addDeviceBtn.addEventListener("click", () => {
      clearStatusBanner(dialogStatus);
      if (enrollPanel) enrollPanel.hidden = false;
      if (backupNameForm) backupNameForm.hidden = false;
      if (backupVerifyForm) backupVerifyForm.hidden = true;
      addDeviceBtn.hidden = true;
      if (backupNameInput) {
        const hasDefault = currentVerifiedFactors.some(
          (f) =>
            String(f.friendly_name || "").toLowerCase() ===
            "backup authenticator",
        );
        backupNameInput.value = hasDefault
          ? `Backup Authenticator ${currentVerifiedFactors.length + 1}`
          : "Backup Authenticator";
        backupNameInput.focus();
        backupNameInput.select();
      }
    });
  }

  if (cancelBackupNameBtn) {
    cancelBackupNameBtn.addEventListener("click", () => {
      clearStatusBanner(dialogStatus);
      void resetBackupEnrollment({ unenroll: false });
    });
  }

  if (backupNameForm) {
    backupNameForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearStatusBanner(dialogStatus);

      const friendlyName = String(backupNameInput?.value || "").trim();
      if (!friendlyName) {
        renderStatusBanner(
          dialogStatus,
          "error",
          "Device name required",
          "Enter a label such as Backup Authenticator or Work Phone.",
        );
        backupNameInput?.focus();
        return;
      }

      const isDuplicate = currentVerifiedFactors.some(
        (factor) =>
          String(factor.friendly_name || "").trim().toLowerCase() ===
          friendlyName.toLowerCase(),
      );
      if (isDuplicate) {
        renderStatusBanner(
          dialogStatus,
          "error",
          "Duplicate device name",
          "Choose a unique name that is not already assigned to another device.",
        );
        backupNameInput?.focus();
        return;
      }

      if (generateBackupBtn) {
        generateBackupBtn.disabled = true;
        generateBackupBtn.textContent = "Generating...";
      }

      try {
        await cleanupUnverifiedTotpFactors();
        const { data: enrollData, error: enrollError } =
          await supabase.auth.mfa.enroll({
            factorType: "totp",
            friendlyName,
          });
        if (enrollError) throw enrollError;

        const qrRendered = renderSanitizedQrSvg(
          backupQrFrame,
          enrollData?.totp?.qr_code,
        );
        if (!qrRendered || !enrollData?.totp?.secret) {
          throw new Error("Backup authenticator QR code could not be rendered.");
        }

        pendingBackupFactorId = enrollData.id;
        pendingBackupSecret = enrollData.totp.secret;
        if (backupSecretEl) backupSecretEl.textContent = pendingBackupSecret;
        backupNameForm.hidden = true;
        if (backupVerifyForm) backupVerifyForm.hidden = false;
        if (backupCodeInput) {
          backupCodeInput.value = "";
          window.requestAnimationFrame(() => backupCodeInput.focus());
        }
      } catch (error) {
        renderStatusBanner(
          dialogStatus,
          "error",
          "Unable to create backup authenticator",
          error?.message || "Try a different device name and retry.",
        );
      } finally {
        if (generateBackupBtn) {
          generateBackupBtn.disabled = false;
          generateBackupBtn.textContent = "Generate QR Code";
        }
      }
    });
  }

  if (backupCopyBtn) {
    backupCopyBtn.addEventListener("click", () => {
      void copySecretWithFeedback(backupCopyBtn, pendingBackupSecret);
    });
  }

  if (backupCancelVerifyBtn) {
    backupCancelVerifyBtn.addEventListener("click", () => {
      clearStatusBanner(dialogStatus);
      void resetBackupEnrollment({ unenroll: true });
    });
  }

  if (backupVerifyForm) {
    backupVerifyForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      clearStatusBanner(dialogStatus);

      const code = normalizeTotpCode(backupCodeInput?.value);
      if (code.length !== 6) {
        renderStatusBanner(
          dialogStatus,
          "error",
          "Invalid verification code",
          "Enter the 6-digit code from the new authenticator device.",
        );
        backupCodeInput?.focus();
        return;
      }

      if (!pendingBackupFactorId) {
        renderStatusBanner(
          dialogStatus,
          "error",
          "Enrollment expired",
          "Generate a new QR code to finish adding this device.",
        );
        return;
      }

      if (backupVerifySubmitBtn) {
        backupVerifySubmitBtn.disabled = true;
        backupVerifySubmitBtn.textContent = "Verifying...";
      }

      try {
        await verifyTotpFactorCode(pendingBackupFactorId, code);
        await confirmAal2Session();
        pendingBackupFactorId = null;
        pendingBackupSecret = "";
        await resetBackupEnrollment({ unenroll: false });
        showToast?.("Backup authenticator added.");
        await loadFactorsIntoModal();
      } catch (error) {
        renderStatusBanner(
          dialogStatus,
          "error",
          "Verification failed",
          error?.message || "Check the 6-digit code and try again.",
        );
        if (backupCodeInput) {
          backupCodeInput.select();
          backupCodeInput.focus();
        }
      } finally {
        if (backupVerifySubmitBtn) {
          backupVerifySubmitBtn.disabled = false;
          backupVerifySubmitBtn.textContent = "Verify & Add Device";
        }
      }
    });
  }

  dialog.addEventListener("close", () => {
    void resetBackupEnrollment({ unenroll: true });
    clearStatusBanner(dialogStatus);
  });
}

export function closeAdminAuthDialogs() {
  ["mfa-security-dialog", "crud-dialog", "confirm-dialog"].forEach((id) => {
    const el = document.getElementById(id);
    if (el && el.open) {
      closeModalDialog(el);
    }
  });
}
