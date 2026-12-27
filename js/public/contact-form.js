import { DB_TABLES, supabase } from "../config/supabase-client.js";
import { escapeHtml } from "../utils/dom.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SUBMISSION_COOLDOWN_MS = 60_000;
const COOLDOWN_STORAGE_KEY = "contact-last-submitted-at";
const DIAL_CODES_URL = "/data/dial-codes.json";
const FIELD_LIMITS = Object.freeze({
  name: 100,
  email: 150,
  phone: 30,
  message: 2000,
});

const DEFAULT_COUNTRY = Object.freeze({
  iso2: "ID",
  name: "Indonesia",
  dial: "+62",
});

// Fallback entries keep country selection usable if /data/dial-codes.json fails to load.
const FALLBACK_COUNTRIES = Object.freeze([
  { iso2: "AU", name: "Australia", dial: "+61" },
  { iso2: "BR", name: "Brazil", dial: "+55" },
  { iso2: "CA", name: "Canada", dial: "+1" },
  { iso2: "CH", name: "Switzerland", dial: "+41" },
  { iso2: "DE", name: "Germany", dial: "+49" },
  { iso2: "FR", name: "France", dial: "+33" },
  { iso2: "GB", name: "United Kingdom", dial: "+44" },
  { iso2: "ID", name: "Indonesia", dial: "+62" },
  { iso2: "IN", name: "India", dial: "+91" },
  { iso2: "JP", name: "Japan", dial: "+81" },
  { iso2: "KR", name: "South Korea", dial: "+82" },
  { iso2: "MY", name: "Malaysia", dial: "+60" },
  { iso2: "NL", name: "Netherlands", dial: "+31" },
  { iso2: "NZ", name: "New Zealand", dial: "+64" },
  { iso2: "PH", name: "Philippines", dial: "+63" },
  { iso2: "SG", name: "Singapore", dial: "+65" },
  { iso2: "TH", name: "Thailand", dial: "+66" },
  { iso2: "AE", name: "United Arab Emirates", dial: "+971" },
  { iso2: "US", name: "United States", dial: "+1" },
  { iso2: "VN", name: "Vietnam", dial: "+84" },
]);

const SHARED_DIAL_PREFERRED_ISO2 = Object.freeze({
  "+1": "US",
  "+7": "RU",
  "+44": "GB",
  "+61": "AU",
});

const TRUNK_ZERO_ISO2 = new Set([
  "AE", "AT", "AU", "BD", "BE", "BR", "CH", "DE", "EG", "FR",
  "GB", "ID", "IE", "IN", "JP", "KE", "KR", "MY", "NG", "NL",
  "NZ", "PH", "PK", "SA", "SE", "TH", "TR", "TW", "VN", "ZA",
]);

const ISO_SEARCH_ALIASES = Object.freeze({
  uk: "gb",
  usa: "us",
  uae: "ae",
});

const CHECK_ICON = `
  <span class="phone-country-check" aria-hidden="true">
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
      <path d="M5 13l4 4L19 7" />
    </svg>
  </span>
`;

function foldSearchText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function getRemainingCooldownSeconds() {
  try {
    const rawTimestamp = sessionStorage.getItem(COOLDOWN_STORAGE_KEY);
    if (!rawTimestamp) return 0;
    const elapsed = Date.now() - Number.parseInt(rawTimestamp, 10);
    if (Number.isNaN(elapsed) || elapsed >= SUBMISSION_COOLDOWN_MS) return 0;
    return Math.ceil((SUBMISSION_COOLDOWN_MS - elapsed) / 1000);
  } catch {
    return 0;
  }
}

function recordSubmissionTimestamp() {
  try {
    sessionStorage.setItem(COOLDOWN_STORAGE_KEY, String(Date.now()));
  } catch {
    // Ignore storage failures in restricted browsing modes.
  }
}

const STATUS_ICONS = {
  success: `
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  `,
  error: `
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  `,
};

function showFormStatus(statusEl, type, title, detail) {
  if (!statusEl) return;
  statusEl.className = `form-status form-status--${type}`;
  statusEl.setAttribute("role", type === "error" ? "alert" : "status");
  statusEl.innerHTML = `
    <span class="form-status-icon">${STATUS_ICONS[type] || ""}</span>
    <div class="form-status-copy">
      <p class="text-body-sm"><strong>${escapeHtml(title)}</strong></p>
      <p class="text-caption">${escapeHtml(detail)}</p>
    </div>
  `;
  statusEl.hidden = false;
}

function setFieldInvalid(inputEl, errorEl, errorMessage) {
  if (!inputEl) return;
  if (errorMessage) {
    inputEl.setAttribute("aria-invalid", "true");
    if (errorEl) {
      errorEl.textContent = errorMessage;
      errorEl.hidden = false;
    }
  } else {
    inputEl.removeAttribute("aria-invalid");
    if (errorEl) {
      errorEl.textContent = "";
      errorEl.hidden = true;
    }
  }
}

// Writes to the live "messages" table first and falls back to "contact_messages" if migrated.
async function insertInquiryRecord(payload) {
  const primaryResult = await supabase
    .from(DB_TABLES.MESSAGES)
    .insert([payload]);

  if (!primaryResult.error) return primaryResult;

  const errCode = primaryResult.error.code || "";
  const errMsg = (primaryResult.error.message || "").toLowerCase();
  if (
    errCode === "42P01" ||
    errCode === "PGRST205" ||
    errMsg.includes("messages")
  ) {
    return supabase.from("contact_messages").insert([payload]);
  }

  return primaryResult;
}

function initDialCodePicker(phoneInput) {
  const container = phoneInput?.closest(".phone-field-container");
  const triggerBtn = document.getElementById("contact-phone-country-btn");
  const popover = document.getElementById("contact-phone-country-popover");
  const searchInput = document.getElementById("contact-phone-country-search");
  const listEl = document.getElementById("contact-phone-country-list");
  const triggerIso = triggerBtn?.querySelector(".phone-country-iso");
  const triggerDial = triggerBtn?.querySelector(".phone-country-dial");

  if (!container || !triggerBtn || !popover || !searchInput || !listEl) {
    return {
      getSelectedCountry: () => DEFAULT_COUNTRY,
      reset: () => {},
    };
  }

  let selectedCountry = { ...DEFAULT_COUNTRY };
  let countries = [];
  let filteredCountries = [];
  let activeIndex = -1;
  let loadState = "idle"; // idle | loading | loaded | error
  let loadPromise = null;
  let isOpen = false;

  function applySelectedCountry(country) {
    if (!country) return;
    selectedCountry = {
      iso2: country.iso2,
      name: country.name,
      dial: country.dial,
    };
    if (triggerIso) triggerIso.textContent = selectedCountry.iso2;
    if (triggerDial) triggerDial.textContent = selectedCountry.dial;
    triggerBtn.setAttribute(
      "aria-label",
      `Country calling code: ${selectedCountry.name} ${selectedCountry.dial}`,
    );
  }

  function buildSearchIndex(list) {
    return list.map((item) => ({
      ...item,
      foldedName: foldSearchText(item.name),
      foldedIso: item.iso2.toLowerCase(),
      dialDigits: item.dial.replace(/\D/g, ""),
    }));
  }

  function loadCountries() {
    if (loadPromise) return loadPromise;
    loadState = "loading";
    if (isOpen) renderList();

    loadPromise = fetch(DIAL_CODES_URL, { credentials: "same-origin" })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (!Array.isArray(data) || data.length === 0) {
          throw new Error("Empty country dataset");
        }
        countries = buildSearchIndex(data);
        loadState = "loaded";
        if (isOpen) filterAndRender(searchInput.value);
        return countries;
      })
      .catch(() => {
        countries = buildSearchIndex(FALLBACK_COUNTRIES);
        loadState = "error";
        if (isOpen) filterAndRender(searchInput.value);
        return countries;
      });

    return loadPromise;
  }

  function getActivePool() {
    return countries.length > 0
      ? countries
      : buildSearchIndex(FALLBACK_COUNTRIES);
  }

  function filterCountries(rawQuery) {
    const pool = getActivePool();
    const folded = foldSearchText(rawQuery);
    if (!folded) return pool;

    const aliasIso = ISO_SEARCH_ALIASES[folded] || "";
    const digitsQuery = folded.replace(/[^\d]/g, "");
    const startsWithPlus = folded.startsWith("+");

    const scored = [];
    for (const item of pool) {
      let score = 99;
      if (item.foldedIso === folded || (aliasIso && item.foldedIso === aliasIso)) {
        score = 0;
      } else if (
        digitsQuery &&
        (item.dial === `+${digitsQuery}` || item.dialDigits === digitsQuery)
      ) {
        score = 1;
      } else if (item.foldedName.startsWith(folded)) {
        score = 2;
      } else if (digitsQuery && item.dialDigits.startsWith(digitsQuery)) {
        score = 3;
      } else if (!startsWithPlus && item.foldedName.includes(folded)) {
        score = 4;
      }

      if (score < 99) scored.push({ item, score });
    }

    scored.sort(
      (a, b) => a.score - b.score || a.item.name.localeCompare(b.item.name),
    );
    return scored.map((entry) => entry.item);
  }

  function syncActiveOption() {
    const optionEls = listEl.querySelectorAll(".phone-country-option");
    optionEls.forEach((el, idx) => {
      const isCurrent = idx === activeIndex;
      el.classList.toggle("is-active", isCurrent);
      if (isCurrent) {
        searchInput.setAttribute("aria-activedescendant", el.id);
        el.scrollIntoView({ block: "nearest" });
      }
    });
    if (activeIndex < 0 || activeIndex >= optionEls.length) {
      searchInput.removeAttribute("aria-activedescendant");
    }
  }

  function renderList() {
    if (loadState === "loading") {
      listEl.innerHTML = `<li class="phone-country-state" role="status">Loading countries...</li>`;
      searchInput.removeAttribute("aria-activedescendant");
      return;
    }

    const noticeHtml =
      loadState === "error"
        ? `<li class="phone-country-state phone-country-state--notice" role="status">Showing common country codes. Full list unavailable right now.</li>`
        : "";

    if (filteredCountries.length === 0) {
      listEl.innerHTML = `${noticeHtml}<li class="phone-country-state" role="status">No matching country found.</li>`;
      activeIndex = -1;
      searchInput.removeAttribute("aria-activedescendant");
      return;
    }

    const itemsHtml = filteredCountries
      .map((item, idx) => {
        const isSelected = item.iso2 === selectedCountry.iso2;
        const isActive = idx === activeIndex;
        const optionId = `phone-country-opt-${item.iso2}`;
        return `
          <li
            id="${optionId}"
            role="option"
            class="phone-country-option${isActive ? " is-active" : ""}"
            data-iso2="${escapeHtml(item.iso2)}"
            aria-selected="${isSelected ? "true" : "false"}"
          >
            <span class="phone-country-option-main">
              <span class="phone-country-option-iso">${escapeHtml(item.iso2)}</span>
              <span class="phone-country-option-name">${escapeHtml(item.name)}</span>
            </span>
            <span class="phone-country-option-right">
              <span class="phone-country-option-dial">${escapeHtml(item.dial)}</span>
              ${isSelected ? CHECK_ICON : ""}
            </span>
          </li>
        `;
      })
      .join("");

    listEl.innerHTML = noticeHtml + itemsHtml;
    syncActiveOption();
  }

  function filterAndRender(query) {
    filteredCountries = filterCountries(query);
    if (filteredCountries.length === 0) {
      activeIndex = -1;
    } else if (!query.trim()) {
      const selectedIdx = filteredCountries.findIndex(
        (c) => c.iso2 === selectedCountry.iso2,
      );
      activeIndex = selectedIdx >= 0 ? selectedIdx : 0;
    } else {
      activeIndex = 0;
    }
    renderList();
  }

  function positionPopover() {
    const rect = container.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    popover.classList.toggle(
      "phone-country-popover--above",
      spaceBelow < 290 && spaceAbove > spaceBelow,
    );
  }

  function openPopover() {
    if (isOpen) return;
    isOpen = true;
    popover.hidden = false;
    triggerBtn.setAttribute("aria-expanded", "true");
    positionPopover();
    searchInput.value = "";

    if (loadState === "idle") {
      loadCountries();
    } else {
      filterAndRender("");
    }

    window.requestAnimationFrame(() => {
      searchInput.focus({ preventScroll: true });
      searchInput.scrollIntoView({ block: "nearest" });
    });
  }

  function closePopover({ returnFocusTo = null } = {}) {
    if (!isOpen) return;
    isOpen = false;
    popover.hidden = true;
    triggerBtn.setAttribute("aria-expanded", "false");
    searchInput.removeAttribute("aria-activedescendant");
    if (returnFocusTo) {
      returnFocusTo.focus({ preventScroll: true });
    }
  }

  function selectOptionByIso2(iso2) {
    const match = getActivePool().find((item) => item.iso2 === iso2);
    if (!match) return;
    applySelectedCountry(match);
    closePopover({ returnFocusTo: phoneInput });
  }

  // Detect pasted full international numbers like "+44 7700 900077" using longest dial-code prefix.
  function detectInternationalPaste(rawValue) {
    const trimmed = String(rawValue || "").trim();
    if (!trimmed.startsWith("+")) return false;

    const allDigits = trimmed.replace(/\D/g, "");
    if (allDigits.length < 2) return false;

    const pool = getActivePool();
    const sortedByDialLen = [...pool].sort(
      (a, b) => b.dialDigits.length - a.dialDigits.length,
    );

    const matchedDial = sortedByDialLen.find((item) =>
      allDigits.startsWith(item.dialDigits),
    );
    if (!matchedDial) return false;

    const preferredIso = SHARED_DIAL_PREFERRED_ISO2[matchedDial.dial];
    const resolved =
      (preferredIso && pool.find((item) => item.iso2 === preferredIso)) ||
      matchedDial;

    const remainingRaw = trimmed
      .replace(/^\+/, "")
      .replace(new RegExp(`^${resolved.dialDigits}[\\s-]*`), "")
      .replace(/[^0-9\s()-]/g, "")
      .trim();

    applySelectedCountry(resolved);
    phoneInput.value = remainingRaw;
    return true;
  }

  applySelectedCountry(DEFAULT_COUNTRY);

  triggerBtn.addEventListener("click", () => {
    if (isOpen) closePopover();
    else openPopover();
  });

  triggerBtn.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      openPopover();
    } else if (event.key === "Escape" && isOpen) {
      event.preventDefault();
      closePopover({ returnFocusTo: triggerBtn });
    }
  });

  searchInput.addEventListener("input", () => {
    filterAndRender(searchInput.value);
  });

  searchInput.addEventListener("focus", () => {
    searchInput.scrollIntoView({ block: "nearest" });
  });

  searchInput.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!filteredCountries.length) return;
      activeIndex = (activeIndex + 1) % filteredCountries.length;
      syncActiveOption();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!filteredCountries.length) return;
      activeIndex =
        activeIndex <= 0 ? filteredCountries.length - 1 : activeIndex - 1;
      syncActiveOption();
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = filteredCountries[activeIndex];
      if (target) selectOptionByIso2(target.iso2);
    } else if (event.key === "Escape") {
      event.preventDefault();
      closePopover({ returnFocusTo: triggerBtn });
    } else if (event.key === "Tab") {
      closePopover();
    }
  });

  listEl.addEventListener("click", (event) => {
    const option = event.target.closest(".phone-country-option");
    if (!option) return;
    selectOptionByIso2(option.dataset.iso2);
  });

  document.addEventListener("pointerdown", (event) => {
    if (!isOpen) return;
    if (!container.contains(event.target)) {
      closePopover();
    }
  });

  phoneInput.addEventListener("focus", () => {
    loadCountries();
    phoneInput.scrollIntoView({ block: "nearest" });
  });

  phoneInput.addEventListener("paste", () => {
    loadCountries();
    window.requestAnimationFrame(() => {
      const val = phoneInput.value;
      if (val.trim().startsWith("+")) {
        if (!detectInternationalPaste(val) && loadState === "loading") {
          loadCountries().then(() => {
            if (phoneInput.value.trim().startsWith("+")) {
              detectInternationalPaste(phoneInput.value);
            }
          });
        }
      }
    });
  });

  phoneInput.addEventListener("input", () => {
    const raw = phoneInput.value;
    if (raw.trim().startsWith("+")) {
      const sanitizedIntl = `+${raw.slice(1).replace(/[^0-9\s()-]/g, "")}`;
      phoneInput.value = sanitizedIntl;
      if (sanitizedIntl.replace(/\D/g, "").length >= 4) {
        detectInternationalPaste(sanitizedIntl);
      }
      return;
    }
    phoneInput.value = raw.replace(/[^0-9\s()-]/g, "");
  });

  return {
    getSelectedCountry: () => selectedCountry,
    reset: () => {
      closePopover();
      applySelectedCountry(DEFAULT_COUNTRY);
    },
  };
}

function buildNormalizedE164Phone(country, rawLocal) {
  let local = String(rawLocal || "")
    .replace(/[^0-9\s()-]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (TRUNK_ZERO_ISO2.has(country.iso2) && /^0\d/.test(local)) {
    local = local.slice(1).trim();
  }

  return local ? `${country.dial} ${local}` : "";
}

export function initContactForm() {
  const form = document.getElementById("contact-form");
  if (!form) return;

  const nameInput = document.getElementById("contact-name");
  const emailInput = document.getElementById("contact-email");
  const phoneInput = document.getElementById("contact-phone");
  const messageInput = document.getElementById("contact-message");
  const honeypotInput = document.getElementById("contact-website");
  const submitBtn = document.getElementById("contact-submit");
  const statusEl = document.getElementById("contact-status");

  const nameError = document.getElementById("contact-name-error");
  const emailError = document.getElementById("contact-email-error");
  const phoneError = document.getElementById("contact-phone-error");
  const messageError = document.getElementById("contact-message-error");

  const dialPicker = initDialCodePicker(phoneInput);

  form.addEventListener("reset", () => {
    dialPicker.reset();
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (statusEl) statusEl.hidden = true;

    // Silently abort when an automated bot populates the hidden honeypot trap.
    if (honeypotInput && honeypotInput.value.trim() !== "") {
      return;
    }

    const remainingCooldown = getRemainingCooldownSeconds();
    if (remainingCooldown > 0) {
      showFormStatus(
        statusEl,
        "error",
        "Submission cooldown active",
        `Please wait ${remainingCooldown} seconds before sending another inquiry.`,
      );
      return;
    }

    const name = (nameInput?.value || "").trim();
    const email = (emailInput?.value || "").trim();
    const selectedCountry = dialPicker.getSelectedCountry();
    const localPhone = (phoneInput?.value || "").trim();
    const combinedPhone = buildNormalizedE164Phone(selectedCountry, localPhone);
    const phoneDigits = combinedPhone.replace(/\D/g, "");
    const message = (messageInput?.value || "").trim();

    let hasValidationError = false;

    if (name.length < 2 || name.length > FIELD_LIMITS.name) {
      setFieldInvalid(
        nameInput,
        nameError,
        name.length < 2
          ? "Enter your full name."
          : `Full name must be ${FIELD_LIMITS.name} characters or fewer.`,
      );
      hasValidationError = true;
    } else {
      setFieldInvalid(nameInput, nameError, "");
    }

    if (!EMAIL_PATTERN.test(email) || email.length > FIELD_LIMITS.email) {
      setFieldInvalid(
        emailInput,
        emailError,
        email.length > FIELD_LIMITS.email
          ? `Email address must be ${FIELD_LIMITS.email} characters or fewer.`
          : "Enter a valid email address (for example, name@company.com).",
      );
      hasValidationError = true;
    } else {
      setFieldInvalid(emailInput, emailError, "");
    }

    if (
      !localPhone ||
      phoneDigits.length < 7 ||
      phoneDigits.length > 15 ||
      combinedPhone.length > FIELD_LIMITS.phone
    ) {
      setFieldInvalid(
        phoneInput,
        phoneError,
        combinedPhone.length > FIELD_LIMITS.phone || phoneDigits.length > 15
          ? "Enter a valid international phone number (7 to 15 digits total)."
          : "Enter a valid phone or WhatsApp number (7 to 15 digits with country code).",
      );
      hasValidationError = true;
    } else {
      setFieldInvalid(phoneInput, phoneError, "");
    }

    if (message.length < 10 || message.length > FIELD_LIMITS.message) {
      setFieldInvalid(
        messageInput,
        messageError,
        message.length > FIELD_LIMITS.message
          ? `Message must be ${FIELD_LIMITS.message} characters or fewer.`
          : "Include a short project brief or inquiry message (at least 10 characters).",
      );
      hasValidationError = true;
    } else {
      setFieldInvalid(messageInput, messageError, "");
    }

    if (hasValidationError) {
      showFormStatus(
        statusEl,
        "error",
        "Please check the highlighted fields",
        "Complete all required contact details before sending your inquiry.",
      );
      return;
    }

    const originalLabel = submitBtn
      ? submitBtn.textContent
      : "Send Project Inquiry";
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.setAttribute("aria-busy", "true");
      submitBtn.textContent = "Sending inquiry...";
    }

    try {
      const { error } = await insertInquiryRecord({
        name: name.slice(0, FIELD_LIMITS.name),
        email: email.slice(0, FIELD_LIMITS.email),
        phone: combinedPhone.slice(0, FIELD_LIMITS.phone),
        message: message.slice(0, FIELD_LIMITS.message),
      });

      if (error) throw error;

      recordSubmissionTimestamp();
      form.reset();
      showFormStatus(
        statusEl,
        "success",
        "Inquiry received",
        "Thank you for reaching out. I will review your brief and reply via email or WhatsApp shortly.",
      );
    } catch (error) {
      showFormStatus(
        statusEl,
        "error",
        "Unable to send your inquiry right now",
        error?.message ||
          "Please try again or contact me directly at contact@fauzantaufiq.id.",
      );
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.removeAttribute("aria-busy");
        submitBtn.textContent = originalLabel;
      }
    }
  });
}
