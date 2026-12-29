const GA_MEASUREMENT_ID = "G-YBND9SSY72";
const GA_SCRIPT_ID = "ga4-gtag-script";
const GA_SCRIPT_SRC = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;

// Standalone GA4 loader isolated from main.js so ad-blockers never break site boot.
window.dataLayer = window.dataLayer || [];
if (typeof window.gtag !== "function") {
  window.gtag = function gtag() {
    window.dataLayer.push(arguments);
  };
}

window.gtag("js", new Date());
window.gtag("config", GA_MEASUREMENT_ID);

if (!document.getElementById(GA_SCRIPT_ID)) {
  const script = document.createElement("script");
  script.id = GA_SCRIPT_ID;
  script.async = true;
  script.src = GA_SCRIPT_SRC;
  script.onerror = () => {};
  document.head.appendChild(script);
}
