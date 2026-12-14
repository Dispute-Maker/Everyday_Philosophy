(function () {
  "use strict";

  function initAccountMenu() {
    var menu = document.querySelector("[data-account-menu]");
    if (!menu) return;

    var trigger = menu.querySelector("[data-account-trigger]");
    var dropdown = menu.querySelector("[data-account-dropdown]");
    if (!trigger || !dropdown) return;

    function isOpen() {
      return trigger.getAttribute("aria-expanded") === "true";
    }

    function openMenu() {
      trigger.setAttribute("aria-expanded", "true");
      dropdown.hidden = false;
    }

    function closeMenu(restoreFocus) {
      if (!isOpen()) return;
      trigger.setAttribute("aria-expanded", "false");
      dropdown.hidden = true;
      if (restoreFocus) {
        trigger.focus();
      }
    }

    trigger.addEventListener("click", function (event) {
      event.stopPropagation();
      if (isOpen()) {
        closeMenu(false);
      } else {
        openMenu();
      }
    });

    document.addEventListener("click", function (event) {
      if (!menu.contains(event.target)) {
        closeMenu(false);
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && isOpen()) {
        closeMenu(true);
      }
    });
  }

  function initMobileDrawer() {
    var openButton = document.querySelector("[data-nav-open]");
    var closeButton = document.querySelector("[data-nav-close]");
    var drawer = document.getElementById("mobile-nav-drawer");
    var backdrop = document.querySelector("[data-nav-backdrop]");

    if (!openButton || !drawer || !backdrop) return;

    var closeTimer = null;

    function getFocusableElements() {
      return drawer.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
    }

    function isOpen() {
      return openButton.getAttribute("aria-expanded") === "true";
    }

    function openDrawer() {
      if (closeTimer) {
        window.clearTimeout(closeTimer);
        closeTimer = null;
      }

      drawer.hidden = false;
      backdrop.hidden = false;
      openButton.setAttribute("aria-expanded", "true");
      document.body.classList.add("nav-scroll-lock");

      window.requestAnimationFrame(function () {
        drawer.classList.add("is-open");
        backdrop.classList.add("is-open");
        if (closeButton) {
          closeButton.focus();
        }
      });
    }

    function closeDrawer(restoreFocus) {
      if (!isOpen()) return;

      drawer.classList.remove("is-open");
      backdrop.classList.remove("is-open");
      openButton.setAttribute("aria-expanded", "false");
      document.body.classList.remove("nav-scroll-lock");

      closeTimer = window.setTimeout(function () {
        drawer.hidden = true;
        backdrop.hidden = true;
        closeTimer = null;
      }, 280);

      if (restoreFocus) {
        openButton.focus();
      }
    }

    openButton.addEventListener("click", openDrawer);

    if (closeButton) {
      closeButton.addEventListener("click", function () {
        closeDrawer(true);
      });
    }

    backdrop.addEventListener("click", function () {
      closeDrawer(true);
    });

    document.addEventListener("keydown", function (event) {
      if (!isOpen()) return;

      if (event.key === "Escape") {
        event.preventDefault();
        closeDrawer(true);
        return;
      }

      if (event.key === "Tab") {
        var focusables = getFocusableElements();
        if (!focusables.length) return;
        var first = focusables[0];
        var last = focusables[focusables.length - 1];

        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    });

    var desktopMedia = window.matchMedia("(min-width: 768px)");
    var handleViewportChange = function (event) {
      if (event.matches && isOpen()) {
        closeDrawer(false);
      }
    };

    if (typeof desktopMedia.addEventListener === "function") {
      desktopMedia.addEventListener("change", handleViewportChange);
    } else if (typeof desktopMedia.addListener === "function") {
      desktopMedia.addListener(handleViewportChange);
    }
  }

  function initNavigation() {
    initAccountMenu();
    initMobileDrawer();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initNavigation);
  } else {
    initNavigation();
  }
})();
