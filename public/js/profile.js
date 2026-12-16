(function () {
  "use strict";

  var MAX_FILE_BYTES = 8 * 1024 * 1024;
  var DEFAULT_AVATAR = "/images/default.png";

  function initProfileEditor() {
    var form = document.querySelector("[data-profile-form]");
    if (!form) return;

    var nameInput = form.querySelector("#fullName");
    var bioInput = form.querySelector("#bio");
    var fileInput = form.querySelector("#profileImage");
    var removeCheckbox = form.querySelector("#removeProfileImage");
    var avatarImg = document.querySelector("[data-profile-avatar-preview]");
    var fileHintEl = document.querySelector("[data-profile-file-hint]");
    var fileErrorEl = document.querySelector("[data-profile-file-error]");
    var nameErrorEl = document.querySelector("[data-profile-name-error]");
    var bioErrorEl = document.querySelector("[data-profile-bio-error]");
    var bioCountEl = document.querySelector("[data-profile-bio-count]");
    var submitBtn = form.querySelector("[data-profile-submit]");

    var originalAvatar = avatarImg
      ? avatarImg.getAttribute("data-original-src") || DEFAULT_AVATAR
      : DEFAULT_AVATAR;
    var currentObjectUrl = null;
    var isSubmitting = false;

    function revokeUrl() {
      if (currentObjectUrl) {
        URL.revokeObjectURL(currentObjectUrl);
        currentObjectUrl = null;
      }
    }

    function setError(el, message, input) {
      if (el) {
        if (message) {
          el.textContent = message;
          el.hidden = false;
        } else {
          el.textContent = "";
          el.hidden = true;
        }
      }
      if (input) {
        if (message) {
          input.setAttribute("aria-invalid", "true");
        } else {
          input.removeAttribute("aria-invalid");
        }
      }
    }

    if (fileInput) {
      fileInput.addEventListener("change", function () {
        setError(fileErrorEl, "", fileInput);
        var file = fileInput.files && fileInput.files[0];

        if (!file) {
          revokeUrl();
          if (avatarImg) {
            avatarImg.src =
              removeCheckbox && removeCheckbox.checked
                ? DEFAULT_AVATAR
                : originalAvatar;
          }
          if (fileHintEl) {
            fileHintEl.textContent = "JPG, PNG, WebP, or GIF up to 8 MB.";
          }
          return;
        }

        if (!file.type || file.type.indexOf("image/") !== 0) {
          fileInput.value = "";
          revokeUrl();
          setError(
            fileErrorEl,
            "Please select a valid image file (JPG, PNG, WebP, or GIF).",
            fileInput
          );
          return;
        }

        if (file.size > MAX_FILE_BYTES) {
          fileInput.value = "";
          revokeUrl();
          setError(
            fileErrorEl,
            "Profile image must be 8 MB or smaller.",
            fileInput
          );
          return;
        }

        if (removeCheckbox) {
          removeCheckbox.checked = false;
        }

        revokeUrl();
        currentObjectUrl = URL.createObjectURL(file);
        if (avatarImg) {
          avatarImg.src = currentObjectUrl;
        }
        if (fileHintEl) {
          fileHintEl.textContent = "Selected: " + file.name;
        }
      });
    }

    if (avatarImg) {
      avatarImg.addEventListener("error", function () {
        if (currentObjectUrl) {
          revokeUrl();
          if (fileInput) fileInput.value = "";
          setError(
            fileErrorEl,
            "Unable to preview this image file. Please choose another image.",
            fileInput
          );
        }
        avatarImg.src = DEFAULT_AVATAR;
      });
    }

    if (removeCheckbox) {
      removeCheckbox.addEventListener("change", function () {
        if (removeCheckbox.checked) {
          revokeUrl();
          if (fileInput) fileInput.value = "";
          setError(fileErrorEl, "", fileInput);
          if (avatarImg) avatarImg.src = DEFAULT_AVATAR;
          if (fileHintEl) {
            fileHintEl.textContent =
              "Your profile photo will reset to the default avatar when saved.";
          }
        } else if (avatarImg && !currentObjectUrl) {
          avatarImg.src = originalAvatar;
          if (fileHintEl) {
            fileHintEl.textContent = "JPG, PNG, WebP, or GIF up to 8 MB.";
          }
        }
      });
    }

    if (nameInput) {
      nameInput.addEventListener("input", function () {
        if (nameInput.value.trim()) {
          setError(nameErrorEl, "", nameInput);
        }
      });
    }

    function updateBioCount() {
      if (!bioInput || !bioCountEl) return;
      var len = bioInput.value.length;
      bioCountEl.textContent = len + " / 240";
      bioCountEl.classList.toggle("is-warning", len > 240);
      if (len <= 240) {
        setError(bioErrorEl, "", bioInput);
      }
    }

    if (bioInput) {
      bioInput.addEventListener("input", updateBioCount);
      updateBioCount();
    }

    form.addEventListener("submit", function (event) {
      if (isSubmitting) {
        event.preventDefault();
        return;
      }

      var nameVal = nameInput ? nameInput.value.trim() : "";
      if (!nameVal || nameVal.length > 100) {
        event.preventDefault();
        setError(
          nameErrorEl,
          "Please enter a name or pen name between 1 and 100 characters.",
          nameInput
        );
        if (nameInput) nameInput.focus();
        return;
      }

      if (bioInput && bioInput.value.trim().length > 240) {
        event.preventDefault();
        setError(
          bioErrorEl,
          "Short bio must be 240 characters or fewer.",
          bioInput
        );
        bioInput.focus();
        return;
      }

      isSubmitting = true;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.setAttribute("aria-busy", "true");
        submitBtn.textContent = "Saving…";
      }
    });

    window.addEventListener("beforeunload", revokeUrl);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initProfileEditor);
  } else {
    initProfileEditor();
  }
})();
