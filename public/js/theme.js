(function () {
  "use strict";

  var STORAGE_KEY = "blogify-theme";
  var DARK = "dark";
  var LIGHT = "light";

  function readStoredTheme() {
    try {
      var saved = window.localStorage.getItem(STORAGE_KEY);
      return saved === DARK || saved === LIGHT ? saved : null;
    } catch (error) {
      return null;
    }
  }

  function writeStoredTheme(theme) {
    try {
      window.localStorage.setItem(STORAGE_KEY, theme);
    } catch (error) {
      // Ignore storage errors in restricted browsing contexts.
    }
  }

  function resolveInitialTheme() {
    return readStoredTheme() || LIGHT;
  }

  function syncToggleButtons(theme) {
    var isDark = theme === DARK;
    var nextLabel = isDark ? "Switch to light theme" : "Switch to dark theme";
    var modeText = isDark ? "Light mode" : "Dark mode";
    var toggles = document.querySelectorAll("[data-theme-toggle]");

    toggles.forEach(function (button) {
      button.setAttribute("aria-pressed", String(isDark));
      button.setAttribute("aria-label", nextLabel);
      button.setAttribute("title", nextLabel);

      var textEl = button.querySelector("[data-theme-label]");
      if (textEl) {
        textEl.textContent = modeText;
      }
    });
  }

  function applyTheme(theme) {
    var normalized = theme === DARK ? DARK : LIGHT;
    document.documentElement.setAttribute("data-theme", normalized);
    document.documentElement.setAttribute("data-bs-theme", normalized);
    syncToggleButtons(normalized);
  }

  function toggleTheme() {
    var current = document.documentElement.getAttribute("data-theme") || resolveInitialTheme();
    var next = current === DARK ? LIGHT : DARK;
    writeStoredTheme(next);
    applyTheme(next);
  }

  function initThemeControls() {
    applyTheme(resolveInitialTheme());

    var toggles = document.querySelectorAll("[data-theme-toggle]");
    toggles.forEach(function (button) {
      button.addEventListener("click", toggleTheme);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initThemeControls);
  } else {
    initThemeControls();
  }
})();
