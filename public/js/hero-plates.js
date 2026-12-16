(function () {
  "use strict";

  function initHeroPlates() {
    var stage = document.querySelector("[data-poster-stage]");
    if (!stage) return;

    var tabs = Array.prototype.slice.call(
      stage.querySelectorAll("[data-plate-tab]")
    );
    var plates = Array.prototype.slice.call(
      stage.querySelectorAll("[data-plate-panel]")
    );

    if (tabs.length === 0 || plates.length === 0) return;

    function activatePlate(targetId) {
      tabs.forEach(function (tab) {
        var isActive = tab.getAttribute("data-plate-tab") === targetId;
        tab.classList.toggle("is-active", isActive);
        tab.setAttribute("aria-selected", isActive ? "true" : "false");
      });

      plates.forEach(function (plate) {
        var isMatch = plate.getAttribute("data-plate-panel") === targetId;
        plate.hidden = !isMatch;
        plate.classList.toggle("is-active", isMatch);
      });
    }

    tabs.forEach(function (tab) {
      tab.addEventListener("click", function () {
        var id = tab.getAttribute("data-plate-tab");
        if (id) activatePlate(id);
      });
    });

    // Keyboard navigation across the 3 poster plates
    var tablist = stage.querySelector("[data-plate-tablist]");
    if (tablist) {
      tablist.addEventListener("keydown", function (event) {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        var currentIndex = tabs.indexOf(document.activeElement);
        if (currentIndex === -1) return;
        event.preventDefault();
        var nextIndex =
          event.key === "ArrowRight"
            ? (currentIndex + 1) % tabs.length
            : (currentIndex - 1 + tabs.length) % tabs.length;
        tabs[nextIndex].focus();
        var nextId = tabs[nextIndex].getAttribute("data-plate-tab");
        if (nextId) activatePlate(nextId);
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initHeroPlates);
  } else {
    initHeroPlates();
  }
})();
