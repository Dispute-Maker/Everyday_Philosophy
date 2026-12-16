(function () {
  "use strict";

  var MAX_FILE_BYTES = 8 * 1024 * 1024; // Matches Multer 8 MB limit
  var RECOMMENDED_TITLE_MAX = 160;

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return "0 B";
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  }

  function countWords(text) {
    if (typeof text !== "string") return 0;
    var trimmed = text.trim();
    if (!trimmed) return 0;
    return trimmed.split(/\s+/).filter(Boolean).length;
  }

  function splitParagraphs(text) {
    if (typeof text !== "string") return [];
    return text
      .replace(/\r\n/g, "\n")
      .split(/\n\s*\n/)
      .map(function (paragraph) {
        return paragraph.trim();
      })
      .filter(Boolean);
  }

  function getMonogram(title) {
    if (typeof title === "string") {
      var match = title.trim().match(/[A-Za-z0-9]/);
      if (match) return match[0].toUpperCase();
    }
    return "E";
  }

  function formatToday() {
    return new Date().toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  }

  function initWritingStudio() {
    var form = document.querySelector("[data-studio-form]");
    if (!form) return;

    var titleInput = form.querySelector("#title");
    var topicInput = form.querySelector("#topic");
    var bodyInput = form.querySelector("#body");
    var fileInput = form.querySelector("#coverImage");
    var intentInput = form.querySelector("[data-intent-input]");
    var removeCoverFlag = form.querySelector("[data-cover-remove-flag]");

    var titleCountEl = document.querySelector("[data-title-count]");
    var wordCountEl = document.querySelector("[data-word-count]");
    var readTimeEl = document.querySelector("[data-reading-time]");
    var paragraphCountEl = document.querySelector("[data-paragraph-count]");

    var titleErrorEl = document.querySelector("[data-title-error]");
    var bodyErrorEl = document.querySelector("[data-body-error]");
    var coverErrorEl = document.querySelector("[data-cover-error]");
    var formStatusEl = document.querySelector("[data-form-status]");

    var dropzone = document.querySelector("[data-cover-dropzone]");
    var previewCard = document.querySelector("[data-cover-preview]");
    var previewImg = document.querySelector("[data-cover-preview-img]");
    var previewNameEl = document.querySelector("[data-cover-filename]");
    var previewSizeEl = document.querySelector("[data-cover-filesize]");
    var replaceBtn = document.querySelector("[data-cover-replace]");
    var removeBtn = document.querySelector("[data-cover-remove]");

    var tabButtons = Array.prototype.slice.call(
      document.querySelectorAll("[data-mode-tab]")
    );
    var writePanel = document.querySelector('[data-mode-panel="write"]');
    var previewPanel = document.querySelector('[data-mode-panel="preview"]');

    var previewTopicWrap = document.querySelector("[data-preview-topic-wrap]");
    var previewTopicEl = document.querySelector("[data-preview-topic]");
    var previewTitleEl = document.querySelector("[data-preview-title]");
    var previewDateEl = document.querySelector("[data-preview-date]");
    var previewReadTimeEl = document.querySelector("[data-preview-read-time]");
    var previewCoverWrap = document.querySelector("[data-preview-cover-wrap]");
    var previewMediaFrame = document.querySelector("[data-preview-media-frame]");
    var previewMediaImg = document.querySelector("[data-preview-media-img]");
    var previewMonogramEl = document.querySelector("[data-preview-monogram]");
    var previewProseEl = document.querySelector("[data-preview-prose]");

    var submitButtons = Array.prototype.slice.call(
      document.querySelectorAll("[data-submit-intent]")
    );
    var publishButtons = Array.prototype.slice.call(
      document.querySelectorAll("[data-publish-btn]")
    );
    var draftButtons = Array.prototype.slice.call(
      document.querySelectorAll("[data-draft-btn]")
    );

    var existingCoverUrl = (form.getAttribute("data-existing-cover") || "").trim();
    var publishBusyLabel = form.getAttribute("data-publish-busy") || "Publishing…";
    var currentObjectUrl = null;
    var activeIntent = "published";
    var isSubmitting = false;

    function revokeCurrentUrl() {
      if (currentObjectUrl) {
        URL.revokeObjectURL(currentObjectUrl);
        currentObjectUrl = null;
      }
    }

    function getActiveCoverPreviewUrl() {
      if (currentObjectUrl) return currentObjectUrl;
      if (
        existingCoverUrl &&
        (!removeCoverFlag || removeCoverFlag.value !== "1")
      ) {
        return existingCoverUrl;
      }
      return "";
    }

    function setFieldError(input, errorEl, message) {
      if (!input || !errorEl) return;
      if (message) {
        input.setAttribute("aria-invalid", "true");
        errorEl.textContent = message;
        errorEl.hidden = false;
      } else {
        input.removeAttribute("aria-invalid");
        errorEl.textContent = "";
        errorEl.hidden = true;
      }
    }

    function setCoverError(message) {
      if (!coverErrorEl) return;
      if (message) {
        coverErrorEl.textContent = message;
        coverErrorEl.hidden = false;
      } else {
        coverErrorEl.textContent = "";
        coverErrorEl.hidden = true;
      }
    }

    function setFormStatus(message) {
      if (!formStatusEl) return;
      if (message) {
        formStatusEl.textContent = message;
        formStatusEl.hidden = false;
      } else {
        formStatusEl.textContent = "";
        formStatusEl.hidden = true;
      }
    }

    function autoResizeTextarea() {
      if (!bodyInput) return;
      bodyInput.style.height = "auto";
      var minHeight = 360;
      var nextHeight = Math.max(minHeight, bodyInput.scrollHeight);
      bodyInput.style.height = nextHeight + "px";
    }

    function updateMetrics() {
      var titleVal = titleInput ? titleInput.value : "";
      var bodyVal = bodyInput ? bodyInput.value : "";
      var titleLen = titleVal.trim().length;
      var words = countWords(bodyVal);
      var paragraphs = splitParagraphs(bodyVal).length;
      var minutes = words > 0 ? Math.max(1, Math.ceil(words / 200)) : 0;

      if (titleCountEl) {
        titleCountEl.textContent =
          titleLen + " / " + RECOMMENDED_TITLE_MAX + " characters";
        titleCountEl.classList.toggle(
          "is-warning",
          titleLen > RECOMMENDED_TITLE_MAX
        );
      }

      if (wordCountEl) {
        wordCountEl.textContent = words + (words === 1 ? " word" : " words");
      }

      if (paragraphCountEl) {
        paragraphCountEl.textContent =
          paragraphs + (paragraphs === 1 ? " paragraph" : " paragraphs");
      }

      if (readTimeEl) {
        readTimeEl.textContent =
          minutes > 0 ? minutes + " min read" : "0 min read";
      }
    }

    function resetCoverSelection(markRemoved) {
      revokeCurrentUrl();
      if (fileInput) {
        fileInput.value = "";
      }
      if (markRemoved && removeCoverFlag) {
        removeCoverFlag.value = "1";
      }
      if (previewImg) {
        previewImg.removeAttribute("src");
      }
      if (previewCard) {
        previewCard.hidden = true;
      }
      if (dropzone) {
        dropzone.hidden = false;
      }
    }

    function applyCoverFile(file) {
      setCoverError("");

      if (!file) {
        if (existingCoverUrl && (!removeCoverFlag || removeCoverFlag.value !== "1")) {
          if (previewImg) previewImg.src = existingCoverUrl;
          if (previewNameEl) previewNameEl.textContent = "Current cover image";
          if (previewSizeEl) previewSizeEl.textContent = "";
          if (dropzone) dropzone.hidden = true;
          if (previewCard) previewCard.hidden = false;
        } else {
          resetCoverSelection(false);
        }
        return;
      }

      if (!file.type || file.type.indexOf("image/") !== 0) {
        resetCoverSelection(false);
        setCoverError(
          "Unsupported file format. Please choose a JPG, PNG, WebP, or GIF image."
        );
        return;
      }

      if (file.size > MAX_FILE_BYTES) {
        resetCoverSelection(false);
        setCoverError(
          "This image exceeds the 8 MB upload limit (" +
            formatBytes(file.size) +
            "). Please choose a smaller image."
        );
        return;
      }

      revokeCurrentUrl();
      currentObjectUrl = URL.createObjectURL(file);
      if (removeCoverFlag) {
        removeCoverFlag.value = "0";
      }

      if (previewImg) {
        previewImg.src = currentObjectUrl;
        previewImg.alt = "Selected cover preview: " + file.name;
      }
      if (previewNameEl) {
        previewNameEl.textContent = file.name;
      }
      if (previewSizeEl) {
        previewSizeEl.textContent = formatBytes(file.size);
      }
      if (dropzone) {
        dropzone.hidden = true;
      }
      if (previewCard) {
        previewCard.hidden = false;
      }
    }

    function assignFileToInput(file) {
      if (!fileInput) return;
      if (typeof DataTransfer === "function") {
        var dt = new DataTransfer();
        dt.items.add(file);
        fileInput.files = dt.files;
      }
      applyCoverFile(file);
    }

    if (previewImg) {
      previewImg.addEventListener("error", function () {
        if (!currentObjectUrl) return;
        resetCoverSelection(false);
        setCoverError(
          "We could not preview this image. The file may be corrupted or unsupported."
        );
      });
    }

    if (fileInput) {
      fileInput.addEventListener("change", function () {
        var file = fileInput.files && fileInput.files[0];
        applyCoverFile(file || null);
      });
    }

    if (dropzone && fileInput) {
      dropzone.addEventListener("click", function () {
        fileInput.click();
      });

      dropzone.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          fileInput.click();
        }
      });

      ["dragenter", "dragover"].forEach(function (eventName) {
        dropzone.addEventListener(eventName, function (event) {
          event.preventDefault();
          event.stopPropagation();
          dropzone.classList.add("is-dragover");
        });
      });

      ["dragleave", "dragend"].forEach(function (eventName) {
        dropzone.addEventListener(eventName, function (event) {
          event.preventDefault();
          event.stopPropagation();
          dropzone.classList.remove("is-dragover");
        });
      });

      dropzone.addEventListener("drop", function (event) {
        event.preventDefault();
        event.stopPropagation();
        dropzone.classList.remove("is-dragover");

        var files = event.dataTransfer && event.dataTransfer.files;
        if (!files || !files.length) return;
        assignFileToInput(files[0]);
      });
    }

    if (replaceBtn && fileInput) {
      replaceBtn.addEventListener("click", function () {
        fileInput.click();
      });
    }

    if (removeBtn) {
      removeBtn.addEventListener("click", function () {
        setCoverError("");
        resetCoverSelection(true);
        if (dropzone) {
          dropzone.focus();
        }
      });
    }

    submitButtons.forEach(function (button) {
      button.addEventListener("click", function () {
        var intent = button.getAttribute("data-submit-intent");
        if (intent === "draft" || intent === "published") {
          activeIntent = intent;
          if (intentInput) {
            intentInput.value = intent;
          }
        }
      });
    });

    function renderLivePreview() {
      var rawTitle = titleInput ? titleInput.value.trim() : "";
      var rawTopic = topicInput ? topicInput.value.replace(/\s+/g, " ").trim() : "";
      var rawBody = bodyInput ? bodyInput.value : "";
      var words = countWords(rawBody);
      var readTimeText =
        words > 0 ? Math.max(1, Math.ceil(words / 200)) + " min read" : "0 min read";

      if (previewTopicWrap && previewTopicEl) {
        if (rawTopic) {
          previewTopicEl.textContent = rawTopic;
          previewTopicWrap.hidden = false;
        } else {
          previewTopicEl.textContent = "";
          previewTopicWrap.hidden = true;
        }
      }

      if (previewTitleEl) {
        previewTitleEl.textContent = rawTitle || "Untitled writing";
        previewTitleEl.classList.toggle("is-placeholder", !rawTitle);
      }

      if (previewDateEl) {
        previewDateEl.textContent = formatToday();
      }

      if (previewReadTimeEl) {
        previewReadTimeEl.textContent = readTimeText;
      }

      if (previewMonogramEl) {
        previewMonogramEl.textContent = getMonogram(rawTitle);
      }

      var coverUrl = getActiveCoverPreviewUrl();
      if (previewCoverWrap) {
        previewCoverWrap.hidden = !coverUrl;
      }
      if (previewMediaFrame && previewMediaImg) {
        if (coverUrl) {
          previewMediaImg.src = coverUrl;
          previewMediaImg.alt = rawTitle || "Cover image preview";
          previewMediaFrame.classList.remove("is-fallback");
        } else {
          previewMediaImg.removeAttribute("src");
          previewMediaFrame.classList.add("is-fallback");
        }
      }

      if (previewProseEl) {
        while (previewProseEl.firstChild) {
          previewProseEl.removeChild(previewProseEl.firstChild);
        }

        var paragraphs = splitParagraphs(rawBody);
        if (paragraphs.length === 0) {
          var emptyNote = document.createElement("p");
          emptyNote.className = "studio-preview__empty";
          emptyNote.textContent =
            "Nothing written yet. Return to Write to begin your page.";
          previewProseEl.appendChild(emptyNote);
        } else {
          paragraphs.forEach(function (paragraph) {
            var pEl = document.createElement("p");
            var lines = paragraph.split("\n");
            lines.forEach(function (line, index) {
              pEl.appendChild(document.createTextNode(line));
              if (index < lines.length - 1) {
                pEl.appendChild(document.createElement("br"));
              }
            });
            previewProseEl.appendChild(pEl);
          });
        }
      }
    }

    function setActiveMode(mode) {
      var isPreview = mode === "preview";

      tabButtons.forEach(function (btn) {
        var active = btn.getAttribute("data-mode-tab") === mode;
        btn.setAttribute("aria-selected", String(active));
        btn.setAttribute("tabindex", active ? "0" : "-1");
        btn.classList.toggle("is-active", active);
      });

      if (writePanel) {
        writePanel.hidden = isPreview;
      }
      if (previewPanel) {
        previewPanel.hidden = !isPreview;
      }

      if (isPreview) {
        renderLivePreview();
      } else {
        autoResizeTextarea();
      }
    }

    tabButtons.forEach(function (btn, index) {
      btn.addEventListener("click", function () {
        setActiveMode(btn.getAttribute("data-mode-tab"));
      });

      btn.addEventListener("keydown", function (event) {
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
          event.preventDefault();
          var nextIndex = (index + 1) % tabButtons.length;
          var nextBtn = tabButtons[nextIndex];
          setActiveMode(nextBtn.getAttribute("data-mode-tab"));
          nextBtn.focus();
        }
      });
    });

    if (titleInput) {
      titleInput.addEventListener("input", function () {
        updateMetrics();
        if (titleInput.value.trim()) {
          setFieldError(titleInput, titleErrorEl, "");
          setFormStatus("");
        }
      });
    }

    if (bodyInput) {
      bodyInput.addEventListener("input", function () {
        autoResizeTextarea();
        updateMetrics();
        if (bodyInput.value.trim()) {
          setFieldError(bodyInput, bodyErrorEl, "");
          setFormStatus("");
        }
      });
    }

    form.addEventListener("submit", function (event) {
      if (isSubmitting) {
        event.preventDefault();
        return;
      }

      if (event.submitter) {
        var submitterIntent = event.submitter.getAttribute("data-submit-intent");
        if (submitterIntent === "draft" || submitterIntent === "published") {
          activeIntent = submitterIntent;
        }
      }

      if (intentInput) {
        intentInput.value = activeIntent;
      }

      var isDraft = activeIntent === "draft";
      var titleVal = titleInput ? titleInput.value.trim() : "";
      var bodyVal = bodyInput ? bodyInput.value.trim() : "";
      var firstInvalid = null;

      if (!titleVal) {
        setFieldError(
          titleInput,
          titleErrorEl,
          isDraft
            ? "Give your draft a title before saving."
            : "Please enter a title before publishing."
        );
        firstInvalid = firstInvalid || titleInput;
      } else {
        setFieldError(titleInput, titleErrorEl, "");
      }

      if (!isDraft && !bodyVal) {
        setFieldError(
          bodyInput,
          bodyErrorEl,
          "Write a few thoughts in the body before publishing, or save this as a draft."
        );
        firstInvalid = firstInvalid || bodyInput;
      } else {
        setFieldError(bodyInput, bodyErrorEl, "");
      }

      if (firstInvalid) {
        event.preventDefault();
        setActiveMode("write");
        setFormStatus(
          isDraft
            ? "Add a title so we can save your draft."
            : "Please complete the highlighted fields before publishing."
        );
        firstInvalid.focus();
        return;
      }

      isSubmitting = true;
      setFormStatus("");

      submitButtons.forEach(function (button) {
        button.disabled = true;
        button.setAttribute("aria-busy", "true");
      });

      if (isDraft) {
        draftButtons.forEach(function (button) {
          button.textContent = "Saving draft…";
        });
      } else {
        publishButtons.forEach(function (button) {
          button.textContent = publishBusyLabel;
        });
      }
    });

    window.addEventListener("beforeunload", revokeCurrentUrl);

    autoResizeTextarea();
    updateMetrics();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initWritingStudio);
  } else {
    initWritingStudio();
  }
})();
