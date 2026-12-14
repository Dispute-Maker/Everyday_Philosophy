(function () {
  "use strict";

  function initReadingProgress() {
    var container = document.querySelector("[data-reading-progress]");
    var bar = document.querySelector("[data-reading-progress-bar]");
    if (!container || !bar) return;

    var article = document.querySelector("[data-article-content]");
    var ticking = false;

    function computeProgress() {
      var viewportHeight =
        window.innerHeight || document.documentElement.clientHeight || 0;
      var scrollY = window.scrollY || window.pageYOffset || 0;
      var totalDocScroll =
        document.documentElement.scrollHeight - viewportHeight;

      // Handle short pages safely where no meaningful scrolling occurs.
      if (totalDocScroll <= 80) {
        container.classList.remove("is-visible");
        bar.style.transform = "scaleX(0)";
        container.setAttribute("aria-valuenow", "0");
        return;
      }

      var progress = 0;

      if (article) {
        var rect = article.getBoundingClientRect();
        var articleTop = rect.top + scrollY;
        var articleBottom = articleTop + rect.height;
        var start = Math.max(0, articleTop - 80);
        var end = Math.max(start + 1, articleBottom - viewportHeight * 0.65);

        if (end <= start + 1) {
          progress = scrollY / totalDocScroll;
        } else {
          progress = (scrollY - start) / (end - start);
        }
      } else {
        progress = scrollY / totalDocScroll;
      }

      progress = Math.max(0, Math.min(1, progress));

      if (scrollY > 12) {
        container.classList.add("is-visible");
      } else {
        container.classList.remove("is-visible");
      }

      bar.style.transform = "scaleX(" + progress.toFixed(4) + ")";
      container.setAttribute("aria-valuenow", String(Math.round(progress * 100)));
    }

    function requestUpdate() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(function () {
        computeProgress();
        ticking = false;
      });
    }

    computeProgress();
    window.addEventListener("scroll", requestUpdate, { passive: true });
    window.addEventListener("resize", requestUpdate, { passive: true });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initReadingProgress);
  } else {
    initReadingProgress();
  }
})();
