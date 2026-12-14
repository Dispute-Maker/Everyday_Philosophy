(function () {
  "use strict";

  const pendingKeys = new Set();
  let toastTimer = null;

  function showToast(message, isError) {
    const toast = document.querySelector("[data-editorial-toast]");
    if (!toast || !message) return;

    toast.textContent = message;
    toast.classList.toggle("is-error", Boolean(isError));
    toast.hidden = false;
    toast.classList.add("is-visible");

    if (toastTimer) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(function () {
      toast.classList.remove("is-visible");
      toastTimer = window.setTimeout(function () {
        toast.hidden = true;
      }, 220);
    }, 2600);
  }

  function setButtonsPending(selector, pending) {
    document.querySelectorAll(selector).forEach(function (button) {
      button.disabled = pending;
      button.classList.toggle("is-pending", pending);
    });
  }

  function syncLikeButtons(storyId, liked, likeCount) {
    const selector = `[data-like-btn][data-story-id="${CSS.escape(storyId)}"]`;
    document.querySelectorAll(selector).forEach(function (button) {
      button.classList.toggle("is-active", Boolean(liked));
      button.setAttribute("aria-pressed", liked ? "true" : "false");
      button.setAttribute("aria-label", liked ? "Unlike story" : "Like story");

      const countEl = button.querySelector("[data-like-count]");
      if (countEl) {
        countEl.textContent = String(likeCount);
      }

      const labelEl = button.querySelector("[data-like-label]");
      if (labelEl) {
        labelEl.textContent = likeCount === 1 ? "Like" : "Likes";
      }
    });
  }

  function syncBookmarkButtons(storyId, bookmarked) {
    const selector = `[data-bookmark-btn][data-story-id="${CSS.escape(storyId)}"]`;
    let shouldRemoveCard = false;

    document.querySelectorAll(selector).forEach(function (button) {
      button.classList.toggle("is-active", Boolean(bookmarked));
      button.setAttribute("aria-pressed", bookmarked ? "true" : "false");
      button.setAttribute(
        "aria-label",
        bookmarked ? "Remove bookmark" : "Bookmark story"
      );

      const labelEl = button.querySelector("[data-bookmark-label]");
      if (labelEl) {
        labelEl.textContent = bookmarked ? "Saved" : "Save";
      }

      if (
        !bookmarked &&
        button.getAttribute("data-remove-on-unbookmark") === "true"
      ) {
        shouldRemoveCard = true;
      }
    });

    if (shouldRemoveCard) {
      const grid = document.querySelector("[data-bookmarks-grid]");
      const card = document.querySelector(
        `[data-bookmarks-grid] [data-story-card="${CSS.escape(storyId)}"]`
      );
      if (card) {
        card.remove();
      }
      if (grid) {
        const remaining = grid.querySelectorAll("[data-story-card]").length;
        const countEl = document.querySelector("[data-bookmarks-count]");
        const metaEl = document.querySelector("[data-bookmarks-meta]");
        const emptyEl = document.querySelector("[data-bookmarks-empty]");

        if (countEl) {
          countEl.textContent =
            remaining + (remaining === 1 ? " saved story" : " saved stories");
        }
        if (metaEl) {
          metaEl.textContent =
            remaining + (remaining === 1 ? " article" : " articles");
        }
        if (remaining === 0) {
          grid.hidden = true;
          if (emptyEl) {
            emptyEl.hidden = false;
          }
        }
      }
    }
  }

  async function handleActionSubmit(event, type) {
    const form = event.target.closest(
      type === "like" ? "[data-like-form]" : "[data-bookmark-form]"
    );
    if (!form) return;

    event.preventDefault();

    const button = form.querySelector(
      type === "like" ? "[data-like-btn]" : "[data-bookmark-btn]"
    );
    if (!button) return;

    const storyId = button.getAttribute("data-story-id");
    if (!storyId) return;

    const requestKey = `${type}:${storyId}`;
    if (pendingKeys.has(requestKey)) return;

    const btnSelector =
      type === "like"
        ? `[data-like-btn][data-story-id="${CSS.escape(storyId)}"]`
        : `[data-bookmark-btn][data-story-id="${CSS.escape(storyId)}"]`;

    pendingKeys.add(requestKey);
    setButtonsPending(btnSelector, true);

    try {
      const response = await fetch(form.action, {
        method: "POST",
        headers: {
          Accept: "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        credentials: "same-origin",
      });

      if (response.status === 401) {
        let redirectTo = "/user/signin";
        try {
          const payload = await response.json();
          if (payload && typeof payload.redirectTo === "string") {
            redirectTo = payload.redirectTo;
          }
        } catch {
          // Ignore JSON parse issues on auth redirect
        }
        window.location.href = redirectTo;
        return;
      }

      const data = await response.json();
      if (!response.ok) {
        showToast(
          (data && data.error) || "Unable to update right now. Please try again.",
          true
        );
        return;
      }

      if (type === "like") {
        syncLikeButtons(storyId, Boolean(data.liked), Number(data.likeCount) || 0);
        showToast(data.liked ? "Story liked." : "Like removed.", false);
      } else {
        syncBookmarkButtons(storyId, Boolean(data.bookmarked));
        showToast(
          data.bookmarked ? "Saved to your bookmarks." : "Removed from bookmarks.",
          false
        );
      }
    } catch {
      showToast("Network error. Please try again.", true);
    } finally {
      pendingKeys.delete(requestKey);
      setButtonsPending(btnSelector, false);
    }
  }

  document.addEventListener("submit", function (event) {
    if (event.target.matches("[data-like-form]")) {
      handleActionSubmit(event, "like");
    } else if (event.target.matches("[data-bookmark-form]")) {
      handleActionSubmit(event, "bookmark");
    }
  });
})();
