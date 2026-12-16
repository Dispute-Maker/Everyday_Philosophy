(function () {
  "use strict";
  try {
    window.localStorage.removeItem("blogify-theme");
  } catch (e) {
    // Ignore storage access errors in restricted contexts
  }
  document.documentElement.setAttribute("data-theme", "light");
  document.documentElement.setAttribute("data-bs-theme", "light");
})();
