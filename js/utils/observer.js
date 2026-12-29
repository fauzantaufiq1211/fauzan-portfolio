// MOTION 2 directional scroll-reveal observer; bypasses OS reduced-motion flags for intentional reveals.
export function initScrollReveal(root = document, options = {}) {
  const selector = options.selector || ".reveal:not(.is-visible)";
  const observed = new WeakSet();
  let revealIndex = 0;

  function tagRevealDirection(el) {
    if (!el.hasAttribute("data-reveal-dir")) {
      el.setAttribute("data-reveal-dir", revealIndex % 2 === 0 ? "left" : "right");
      revealIndex += 1;
    }
  }

  if (!("IntersectionObserver" in window)) {
    root.querySelectorAll(selector).forEach((el) => {
      tagRevealDirection(el);
      el.classList.add("is-visible");
    });
    return {
      observeNew(scope = document) {
        scope.querySelectorAll(selector).forEach((el) => {
          tagRevealDirection(el);
          el.classList.add("is-visible");
        });
      },
      disconnect() {},
    };
  }

  const isMobileViewport = window.matchMedia("(max-width: 859px)").matches;
  const defaultRootMargin = isMobileViewport
    ? "0px 0px -10% 0px"
    : "0px 0px -14% 0px";

  // Delay .is-visible by one rAF so dynamic elements paint their initial offset before transitioning.
  const observer = new IntersectionObserver(
    (entries, obs) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting || entry.boundingClientRect.bottom < 0) {
          const target = entry.target;
          obs.unobserve(target);
          window.requestAnimationFrame(() => {
            if (target.isConnected) {
              target.classList.add("is-visible");
            }
          });
        }
      });
    },
    {
      threshold: options.threshold ?? 0.01,
      rootMargin: options.rootMargin ?? defaultRootMargin,
    },
  );

  function observeNew(scope = document) {
    scope.querySelectorAll(selector).forEach((el) => {
      if (observed.has(el)) return;
      observed.add(el);
      tagRevealDirection(el);
      observer.observe(el);
    });
  }

  document.documentElement.classList.add("reveal-ready");
  observeNew(root);

  return {
    observeNew,
    disconnect() {
      observer.disconnect();
    },
  };
}

export default initScrollReveal;
