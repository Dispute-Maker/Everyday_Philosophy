(function () {
  "use strict";

  function initCharacterEyes() {
    var rig = document.querySelector("[data-character-rig]");
    if (!rig) return;

    var leftAnchor = rig.querySelector('[data-eye-anchor="left"]');
    var rightAnchor = rig.querySelector('[data-eye-anchor="right"]');
    var leftPupil = rig.querySelector('[data-eye-pupil="left"]');
    var rightPupil = rig.querySelector('[data-eye-pupil="right"]');
    var leftClipPath = rig.querySelector('[data-eye-clip="left"]');
    var rightClipPath = rig.querySelector('[data-eye-clip="right"]');
    var leftSclera = rig.querySelector('[data-eye-sclera="left"]');
    var rightSclera = rig.querySelector('[data-eye-sclera="right"]');

    if (
      !leftAnchor ||
      !rightAnchor ||
      !leftPupil ||
      !rightPupil ||
      !leftClipPath ||
      !rightClipPath ||
      !leftSclera ||
      !rightSclera
    ) {
      return;
    }

    var prefersReduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReduced) {
      return;
    }

    // Eye tilt matches the character's head inclination (+5.5 deg)
    var EYE_ANGLE_RAD = (5.5 * Math.PI) / 180;
    var COS_A = Math.cos(-EYE_ANGLE_RAD);
    var SIN_A = Math.sin(-EYE_ANGLE_RAD);

    var MAX_OFFSET_X = 9.8;
    var MAX_OFFSET_Y = 3.6;

    var eyes = [
      {
        anchor: leftAnchor,
        pupil: leftPupil,
        clipPath: leftClipPath,
        sclera: leftSclera,
        ry: 15.0,
        curX: 0,
        curY: 0,
        targetX: 0,
        targetY: 0,
      },
      {
        anchor: rightAnchor,
        pupil: rightPupil,
        clipPath: rightClipPath,
        sclera: rightSclera,
        ry: 15.5,
        curX: 0,
        curY: 0,
        targetX: 0,
        targetY: 0,
      },
    ];

    var pointerActive = false;
    var pointerX = 0;
    var pointerY = 0;
    var lastPointerMoveAt = 0;

    // Gentle idle curiosity when the cursor rests still
    var idleTargetX = 0;
    var idleTargetY = 0;
    var nextIdleShiftAt = performance.now() + 3600;

    // Natural blink timeline state
    var blinkState = {
      active: false,
      startAt: 0,
      closeMs: 75,
      holdMs: 38,
      openMs: 125,
      pendingDouble: false,
      nextBlinkAt: performance.now() + 1450,
    };

    function buildAlmondPath(ry, openness) {
      // Upper lid travels ~80% downward while lower lid rises ~20% upward
      var closedY = 2.0;
      var cornerY = 1.35 * (1 - openness);
      var topY = -ry * openness + closedY * (1 - openness);
      var botY = ry * openness + closedY * (1 - openness);
      return (
        "M -21," +
        cornerY.toFixed(2) +
        " Q 0," +
        topY.toFixed(2) +
        " 21," +
        cornerY.toFixed(2) +
        " Q 0," +
        botY.toFixed(2) +
        " -21," +
        cornerY.toFixed(2) +
        " Z"
      );
    }

    function applyEyeOpenness(openness) {
      for (var i = 0; i < eyes.length; i++) {
        var eye = eyes[i];
        var d = buildAlmondPath(eye.ry, openness);
        eye.clipPath.setAttribute("d", d);
        eye.sclera.setAttribute("d", d);
      }
    }

    function scheduleNextBlink(now, isDoubleFollowup) {
      if (isDoubleFollowup) {
        blinkState.nextBlinkAt = now + 135 + Math.random() * 65;
        blinkState.pendingDouble = false;
      } else {
        // Organic human blink interval (~2.4s to 6.2s)
        blinkState.nextBlinkAt = now + 2400 + Math.random() * 3800;
        blinkState.pendingDouble = Math.random() < 0.18;
      }
    }

    function triggerBlink(now) {
      if (blinkState.active) return;
      blinkState.active = true;
      blinkState.startAt = now;
      blinkState.closeMs = 68 + Math.random() * 20;
      blinkState.holdMs = 30 + Math.random() * 24;
      blinkState.openMs = 110 + Math.random() * 35;
    }

    function computeBlinkOpenness(now) {
      if (!blinkState.active) {
        if (now >= blinkState.nextBlinkAt) {
          triggerBlink(now);
        } else {
          return 1;
        }
      }

      var elapsed = now - blinkState.startAt;
      var closeEnd = blinkState.closeMs;
      var holdEnd = closeEnd + blinkState.holdMs;
      var total = holdEnd + blinkState.openMs;

      if (elapsed < closeEnd) {
        var tClose = elapsed / closeEnd;
        // Fast ease-in lid drop
        return 1 - tClose * tClose * tClose;
      }
      if (elapsed < holdEnd) {
        return 0;
      }
      if (elapsed < total) {
        var tOpen = (elapsed - holdEnd) / blinkState.openMs;
        // Smooth ease-out lid lift
        return 1 - Math.pow(1 - tOpen, 2.4);
      }

      blinkState.active = false;
      scheduleNextBlink(now, blinkState.pendingDouble);
      return 1;
    }

    function updateGazeTargets(now) {
      var idleElapsed = now - lastPointerMoveAt;
      var usePointer = pointerActive && idleElapsed < 4800;

      if (usePointer) {
        for (var i = 0; i < eyes.length; i++) {
          var eye = eyes[i];
          var rect = eye.anchor.getBoundingClientRect();
          if (!rect.width && !rect.height) continue;

          var cx = rect.left + rect.width * 0.5;
          var cy = rect.top + rect.height * 0.5;
          var vx = pointerX - cx;
          var vy = pointerY - cy;

          // Transform vector into eye's local tilted coordinate frame
          var lx = vx * COS_A - vy * SIN_A;
          var ly = vx * SIN_A + vy * COS_A;

          var dist = Math.hypot(lx, ly);
          if (dist < 0.001) {
            eye.targetX = 0;
            eye.targetY = 0;
            continue;
          }

          // Smooth organic gaze reach that responds sensitively nearby and clamps softly far away
          var reach = 1 - Math.exp(-dist / 135);
          var nx = lx / dist;
          var ny = ly / dist;

          eye.targetX = nx * MAX_OFFSET_X * reach;
          eye.targetY = ny * MAX_OFFSET_Y * reach;
        }
      } else {
        if (now >= nextIdleShiftAt) {
          // Occasional quiet, contemplative glance when no cursor is moving
          if (Math.random() < 0.45) {
            idleTargetX = 0;
            idleTargetY = 0;
          } else {
            idleTargetX = (Math.random() * 2 - 1) * 5.2;
            idleTargetY = (Math.random() * 2 - 1) * 1.6;
          }
          nextIdleShiftAt = now + 2600 + Math.random() * 3400;
        }

        for (var j = 0; j < eyes.length; j++) {
          eyes[j].targetX = idleTargetX;
          eyes[j].targetY = idleTargetY;
        }
      }
    }

    window.addEventListener(
      "pointermove",
      function (event) {
        if (event.pointerType === "touch") return;
        pointerActive = true;
        pointerX = event.clientX;
        pointerY = event.clientY;
        lastPointerMoveAt = performance.now();
      },
      { passive: true }
    );

    document.addEventListener("pointerleave", function () {
      pointerActive = false;
      idleTargetX = 0;
      idleTargetY = 0;
    });

    window.addEventListener("blur", function () {
      pointerActive = false;
    });

    // Subtle responsive blink on tap/click near the hero stage
    rig.closest("main") &&
      rig.closest("main").addEventListener("pointerdown", function (event) {
        if (event.pointerType === "touch") {
          pointerActive = true;
          pointerX = event.clientX;
          pointerY = event.clientY;
          lastPointerMoveAt = performance.now();
        }
        triggerBlink(performance.now());
      });

    // Direct the character's gaze cleanly when focusing or switching between Explore & Write portals
    var portals = document.querySelectorAll("[data-poster-portal]");
    var lastFocusedPortal = null;
    portals.forEach(function (portal) {
      portal.addEventListener("focus", function () {
        var rect = portal.getBoundingClientRect();
        pointerActive = true;
        pointerX = rect.left + rect.width * 0.5;
        pointerY = rect.top + rect.height * 0.4;
        lastPointerMoveAt = performance.now();
        if (lastFocusedPortal && lastFocusedPortal !== portal) {
          triggerBlink(performance.now());
        }
        lastFocusedPortal = portal;
      });
      portal.addEventListener("pointerenter", function () {
        if (lastFocusedPortal && lastFocusedPortal !== portal) {
          triggerBlink(performance.now());
        }
        lastFocusedPortal = portal;
      });
    });

    var lastFrameAt = performance.now();
    var lastOpenness = 1;

    function tick(now) {
      var dt = Math.min(0.05, Math.max(0.001, (now - lastFrameAt) / 1000));
      lastFrameAt = now;

      if (!document.hidden) {
        updateGazeTargets(now);

        var openness = computeBlinkOpenness(now);
        if (Math.abs(openness - lastOpenness) > 0.001) {
          applyEyeOpenness(openness);
          lastOpenness = openness;
        }

        // Frame-rate-independent smooth spring damping
        var smooth = 1 - Math.exp(-dt * 11.5);
        // Subtle natural downward micro-dip of pupils during blink closure
        var blinkDipY = (1 - openness) * 1.3;

        for (var i = 0; i < eyes.length; i++) {
          var eye = eyes[i];
          eye.curX += (eye.targetX - eye.curX) * smooth;
          eye.curY += (eye.targetY - eye.curY) * smooth;
          eye.pupil.setAttribute("cx", eye.curX.toFixed(2));
          eye.pupil.setAttribute("cy", (eye.curY + blinkDipY).toFixed(2));
        }
      }

      window.requestAnimationFrame(tick);
    }

    window.requestAnimationFrame(tick);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initCharacterEyes);
  } else {
    initCharacterEyes();
  }
})();
