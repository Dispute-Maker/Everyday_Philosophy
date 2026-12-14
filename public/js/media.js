(function () {
  "use strict";

  function handleMediaError(event) {
    var target = event.target;
    if (!target || target.tagName !== "IMG") return;

    if (target.hasAttribute("data-cover-image")) {
      var frame = target.closest(".story-media-frame");
      if (frame) {
        frame.classList.add("is-fallback");
      }
      return;
    }

    if (
      target.hasAttribute("data-avatar-image") &&
      !target.dataset.fallbackApplied
    ) {
      target.dataset.fallbackApplied = "true";
      target.src = "/images/default.png";
    }
  }

  document.addEventListener("error", handleMediaError, true);

  function checkBrokenImages() {
    var covers = document.querySelectorAll("img[data-cover-image]");
    covers.forEach(function (img) {
      if (img.complete && img.naturalWidth === 0) {
        var frame = img.closest(".story-media-frame");
        if (frame) {
          frame.classList.add("is-fallback");
        }
      }
    });

    var avatars = document.querySelectorAll("img[data-avatar-image]");
    avatars.forEach(function (img) {
      if (img.complete && img.naturalWidth === 0 && !img.dataset.fallbackApplied) {
        img.dataset.fallbackApplied = "true";
        img.src = "/images/default.png";
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", checkBrokenImages);
  } else {
    checkBrokenImages();
  }
})();
