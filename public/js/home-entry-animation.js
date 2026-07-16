(() => {
  const HOME_ENTRY_ANIMATION_ENABLED = true;
  const RUN_ONCE_PER_SESSION = true;
  const SESSION_KEY = "easyfix-home-entry-played";
  const SOCIAL_STAGGER_MS = 120;
  const SOCIAL_BASE_DELAY_MS = 900;
  const CLEANUP_DELAY_MS = 2200;

  let hasPlayedInRuntime = false;

  function sessionStorageAvailable() {
    try {
      const testKey = `${SESSION_KEY}-test`;
      window.sessionStorage.setItem(testKey, "1");
      window.sessionStorage.removeItem(testKey);
      return true;
    } catch {
      return false;
    }
  }

  function hasSessionPlayed() {
    if (!RUN_ONCE_PER_SESSION) return false;
    if (!sessionStorageAvailable()) return true;
    return window.sessionStorage.getItem(SESSION_KEY) === "1";
  }

  function markSessionPlayed() {
    if (!RUN_ONCE_PER_SESSION) return;
    try {
      window.sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      // If sessionStorage fails, keep the page visible and do not retry.
    }
  }

  function prefersReducedMotion() {
    return window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  }

  function play() {
    if (!HOME_ENTRY_ANIMATION_ENABLED || hasPlayedInRuntime || hasSessionPlayed()) return;
    if (document.body.classList.contains("admin-route")) return;

    const heroImage = document.querySelector('[data-entry-animation="hero-image"]');
    const header = document.querySelector('[data-entry-animation="header"]');
    if (!heroImage || !header) return;

    hasPlayedInRuntime = true;
    markSessionPlayed();

    if (prefersReducedMotion()) return;

    document.querySelectorAll('[data-entry-animation="social-card"]').forEach((card, index) => {
      card.style.setProperty("--entry-delay", `${SOCIAL_BASE_DELAY_MS + (index * SOCIAL_STAGGER_MS)}ms`);
    });

    const root = document.documentElement;
    root.classList.add("entry-animation-ready");

    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        root.classList.add("entry-animation-playing");
      });
    });

    window.setTimeout(() => {
      document.querySelectorAll("[data-entry-animation]").forEach((element) => {
        element.style.removeProperty("--entry-delay");
      });
      root.classList.remove("entry-animation-ready", "entry-animation-playing");
    }, CLEANUP_DELAY_MS);
  }

  window.EasyFixHomeEntryAnimation = { play };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", play, { once: true });
  } else {
    play();
  }
})();
