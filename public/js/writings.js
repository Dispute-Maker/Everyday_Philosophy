(function () {
  "use strict";

  function initWritingsManagement() {
    var groups = Array.prototype.slice.call(
      document.querySelectorAll("[data-delete-group]")
    );
    if (!groups.length) return;

    function closeAll(exceptGroup) {
      groups.forEach(function (group) {
        if (group === exceptGroup) return;
        var trigger = group.querySelector("[data-delete-trigger]");
        var confirmBox = group.querySelector("[data-delete-confirm]");
        if (trigger) trigger.hidden = false;
        if (confirmBox) confirmBox.hidden = true;
      });
    }

    groups.forEach(function (group) {
      var trigger = group.querySelector("[data-delete-trigger]");
      var confirmBox = group.querySelector("[data-delete-confirm]");
      var cancelBtn = group.querySelector("[data-delete-cancel]");

      if (!trigger || !confirmBox) return;

      trigger.addEventListener("click", function () {
        closeAll(group);
        trigger.hidden = true;
        confirmBox.hidden = false;
        var confirmBtn = confirmBox.querySelector('button[type="submit"]');
        if (confirmBtn) confirmBtn.focus();
      });

      if (cancelBtn) {
        cancelBtn.addEventListener("click", function () {
          confirmBox.hidden = true;
          trigger.hidden = false;
          trigger.focus();
        });
      }
    });

    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape") {
        closeAll(null);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initWritingsManagement);
  } else {
    initWritingsManagement();
  }
})();
