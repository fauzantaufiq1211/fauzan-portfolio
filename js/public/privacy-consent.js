export const COOKIE_CONSENT_KEY = "ft_cookie_consent";
export const GA_MEASUREMENT_ID = "G-YBND9SSY72";

const GA_DISABLE_KEY = `ga-disable-${GA_MEASUREMENT_ID}`;
const GA_SCRIPT_ID = "ga4-gtag-script";
const GA_SCRIPT_SRC = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
const GA_STREAM_COOKIE = `_ga_${GA_MEASUREMENT_ID.replace(/^G-/i, "")}`;

let hasInjectedGaScript = false;
let isGaConfigured = false;

export function getCookieConsent() {
  try {
    const value = window.localStorage.getItem(COOKIE_CONSENT_KEY);
    if (value === "accepted" || value === "declined") {
      return value;
    }
    return null;
  } catch {
    return null;
  }
}

function getCookieDomainCandidates() {
  const host = String(window.location?.hostname || "").toLowerCase();
  const candidates = new Set(["", ".fauzantaufiq.id", "fauzantaufiq.id"]);

  if (host && host !== "localhost" && !/^\d+(?:\.\d+){3}$/.test(host)) {
    candidates.add(host);
    candidates.add(`.${host}`);
    const parts = host.split(".");
    if (parts.length >= 2) {
      const apex = parts.slice(-2).join(".");
      candidates.add(apex);
      candidates.add(`.${apex}`);
    }
  }

  return Array.from(candidates);
}

// Loads gtag.js on demand without inline scripts and ignores ad-blocker script load errors.
export function loadGoogleAnalytics() {
  window[GA_DISABLE_KEY] = false;
  window.dataLayer = window.dataLayer || [];
  if (typeof window.gtag !== "function") {
    window.gtag = function gtag() {
      window.dataLayer.push(arguments);
    };
  }

  const existingScript = document.getElementById(GA_SCRIPT_ID);
  if (!hasInjectedGaScript && !existingScript) {
    const script = document.createElement("script");
    script.id = GA_SCRIPT_ID;
    script.async = true;
    script.src = GA_SCRIPT_SRC;
    script.onerror = () => {};
    document.head.appendChild(script);
    hasInjectedGaScript = true;
  }

  if (!isGaConfigured) {
    window.gtag("js", new Date());
    window.gtag("config", GA_MEASUREMENT_ID);
    isGaConfigured = true;
  }
}

export function clearAnalyticsCookies() {
  window[GA_DISABLE_KEY] = true;
  isGaConfigured = false;

  const cookieNames = new Set(["_ga", GA_STREAM_COOKIE]);
  const rawCookies = String(document.cookie || "");
  rawCookies.split(";").forEach((entry) => {
    const name = entry.split("=")[0]?.trim();
    if (name && /^_ga(?:_|$)/i.test(name)) {
      cookieNames.add(name);
    }
  });

  const domains = getCookieDomainCandidates();
  cookieNames.forEach((name) => {
    domains.forEach((domain) => {
      const domainPart = domain ? `; domain=${domain}` : "";
      document.cookie = `${name}=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domainPart}; SameSite=Lax`;
    });
  });
}

export function setCookieConsent(status) {
  const normalized = status === "accepted" ? "accepted" : "declined";
  try {
    window.localStorage.setItem(COOKIE_CONSENT_KEY, normalized);
  } catch {
    // Ignore localStorage quota or private-mode restrictions.
  }

  if (normalized === "accepted") {
    loadGoogleAnalytics();
  } else {
    clearAnalyticsCookies();
  }
  return normalized;
}

// Prior blocking keeps GA4 disabled on page load unless consent was previously accepted.
export function initAnalyticsFromConsent() {
  const consent = getCookieConsent();
  if (consent === "accepted") {
    loadGoogleAnalytics();
  } else {
    window[GA_DISABLE_KEY] = true;
  }
  return consent;
}
