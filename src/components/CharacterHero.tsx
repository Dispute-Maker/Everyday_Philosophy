import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  HeroIllustratedWorld,
  PHILOSOPHICAL_NOTES,
  type ClockAngles,
} from "./HeroIllustratedWorld";

const EYE_ANGLE_RAD = (5.5 * Math.PI) / 180;
const COS_A = Math.cos(-EYE_ANGLE_RAD);
const SIN_A = Math.sin(-EYE_ANGLE_RAD);
const MAX_OFFSET_X = 9.8;
const MAX_OFFSET_Y = 3.6;

// Coherent resting antique clock time: 10:09:20
const RESTING_CLOCK_ANGLES: ClockAngles = {
  hour: 304.67,
  minute: 56,
  second: 120,
};

function buildAlmondPath(ry: number, openness: number): string {
  const closedY = 2.0;
  const cornerY = 1.35 * (1 - openness);
  const topY = -ry * openness + closedY * (1 - openness);
  const botY = ry * openness + closedY * (1 - openness);
  return (
    `M -21,${cornerY.toFixed(2)} ` +
    `Q 0,${topY.toFixed(2)} 21,${cornerY.toFixed(2)} ` +
    `Q 0,${botY.toFixed(2)} -21,${cornerY.toFixed(2)} Z`
  );
}

export function CharacterHero() {
  const heroRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLElement | null>(null);
  const rigRef = useRef<HTMLDivElement | null>(null);
  const leftAnchorRef = useRef<SVGGElement | null>(null);
  const rightAnchorRef = useRef<SVGGElement | null>(null);
  const leftPupilRef = useRef<SVGEllipseElement | null>(null);
  const rightPupilRef = useRef<SVGEllipseElement | null>(null);
  const leftClipRef = useRef<SVGPathElement | null>(null);
  const rightClipRef = useRef<SVGPathElement | null>(null);
  const leftScleraRef = useRef<SVGPathElement | null>(null);
  const rightScleraRef = useRef<SVGPathElement | null>(null);

  const [activeObject, setActiveObject] = useState<string | null>(null);
  const [hoveredObject, setHoveredObject] = useState<string | null>(null);
  const [focusedObject, setFocusedObject] = useState<string | null>(null);
  const [noteIndex, setNoteIndex] = useState(0);
  const [clockAngles, setClockAngles] = useState<ClockAngles>(RESTING_CLOCK_ANGLES);

  const clockActive =
    activeObject === "clock" ||
    hoveredObject === "clock" ||
    focusedObject === "clock";

  const navigate = useNavigate();

  const handleActivateObject = useCallback(
    (id: string) => {
      if (id === "chair") {
        navigate("/explore");
        return;
      }
      if (id === "notes") {
        if (activeObject === "notes") {
          setNoteIndex((prev) => (prev + 1) % PHILOSOPHICAL_NOTES.length);
        } else {
          setActiveObject("notes");
        }
        return;
      }
      setActiveObject((prev) => (prev === id ? null : id));
    },
    [activeObject, navigate]
  );

  const handleHoverChange = useCallback((id: string | null) => {
    setHoveredObject(id);
    if (id === null) {
      return;
    }
  }, []);

  // Rotate handwritten note prompt cleanly on fresh hover when not pinned
  const prevHoverRef = useRef<string | null>(null);
  useEffect(() => {
    if (hoveredObject === "notes" && prevHoverRef.current !== "notes" && activeObject !== "notes") {
      setNoteIndex((prev) => (prev + 1) % PHILOSOPHICAL_NOTES.length);
    }
    prevHoverRef.current = hoveredObject;
  }, [hoveredObject, activeObject]);

  // Clear touch-activated state when tapping outside any illustrated object
  useEffect(() => {
    if (!activeObject) return;
    function onDocumentPointerDown(event: PointerEvent) {
      const target = event.target as HTMLElement | null;
      if (target && target.closest(".ep-world-obj")) {
        return;
      }
      setActiveObject(null);
    }
    document.addEventListener("pointerdown", onDocumentPointerDown);
    return () => document.removeEventListener("pointerdown", onDocumentPointerDown);
  }, [activeObject]);

  // Clock interaction: ticks smoothly only while hovered/active, returns smoothly to resting time
  useEffect(() => {
    const prefersReduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!clockActive || prefersReduced) {
      setClockAngles(RESTING_CLOCK_ANGLES);
      return;
    }

    let rafId = 0;
    let lastTime = performance.now();
    let curAngles: ClockAngles = { ...RESTING_CLOCK_ANGLES };

    function step(now: number) {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      // Second hand glides smoothly at 36 deg/sec; minute and hour advance proportionally
      const secondDelta = 36 * dt;
      const minuteDelta = secondDelta / 60;
      const hourDelta = minuteDelta / 12;

      curAngles = {
        second: curAngles.second + secondDelta,
        minute: curAngles.minute + minuteDelta,
        hour: curAngles.hour + hourDelta,
      };
      setClockAngles(curAngles);
      rafId = window.requestAnimationFrame(step);
    }

    rafId = window.requestAnimationFrame(step);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [clockActive]);

  // Preserved central character eye tracking & blinking + subtle decorative backdrop parallax
  useEffect(() => {
    const hero = heroRef.current;
    const rig = rigRef.current;
    const stage = stageRef.current;
    const leftAnchor = leftAnchorRef.current;
    const rightAnchor = rightAnchorRef.current;
    const leftPupil = leftPupilRef.current;
    const rightPupil = rightPupilRef.current;
    const leftClip = leftClipRef.current;
    const rightClip = rightClipRef.current;
    const leftSclera = leftScleraRef.current;
    const rightSclera = rightScleraRef.current;

    if (
      !rig ||
      !leftAnchor ||
      !rightAnchor ||
      !leftPupil ||
      !rightPupil ||
      !leftClip ||
      !rightClip ||
      !leftSclera ||
      !rightSclera
    ) {
      return;
    }

    const prefersReduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      return;
    }

    const eyes = [
      {
        anchor: leftAnchor,
        pupil: leftPupil,
        clipPath: leftClip,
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
        clipPath: rightClip,
        sclera: rightSclera,
        ry: 15.5,
        curX: 0,
        curY: 0,
        targetX: 0,
        targetY: 0,
      },
    ];

    let pointerActive = false;
    let pointerX = 0;
    let pointerY = 0;
    let lastPointerMoveAt = 0;
    let idleTargetX = 0;
    let idleTargetY = 0;
    let nextIdleShiftAt = performance.now() + 3600;
    let parallaxX = 0;
    let parallaxY = 0;
    let targetParallaxX = 0;
    let targetParallaxY = 0;

    const blinkState = {
      active: false,
      startAt: 0,
      closeMs: 75,
      holdMs: 38,
      openMs: 125,
      pendingDouble: false,
      nextBlinkAt: performance.now() + 1450,
    };

    function applyEyeOpenness(openness: number) {
      for (const eye of eyes) {
        const d = buildAlmondPath(eye.ry, openness);
        eye.clipPath.setAttribute("d", d);
        eye.sclera.setAttribute("d", d);
      }
    }

    function scheduleNextBlink(now: number, isDoubleFollowup: boolean) {
      if (isDoubleFollowup) {
        blinkState.nextBlinkAt = now + 135 + Math.random() * 65;
        blinkState.pendingDouble = false;
      } else {
        blinkState.nextBlinkAt = now + 2400 + Math.random() * 3800;
        blinkState.pendingDouble = Math.random() < 0.18;
      }
    }

    function triggerBlink(now: number) {
      if (blinkState.active) return;
      blinkState.active = true;
      blinkState.startAt = now;
      blinkState.closeMs = 68 + Math.random() * 20;
      blinkState.holdMs = 30 + Math.random() * 24;
      blinkState.openMs = 110 + Math.random() * 35;
    }

    function computeBlinkOpenness(now: number): number {
      if (!blinkState.active) {
        if (now >= blinkState.nextBlinkAt) {
          triggerBlink(now);
        } else {
          return 1;
        }
      }

      const elapsed = now - blinkState.startAt;
      const closeEnd = blinkState.closeMs;
      const holdEnd = closeEnd + blinkState.holdMs;
      const total = holdEnd + blinkState.openMs;

      if (elapsed < closeEnd) {
        const tClose = elapsed / closeEnd;
        return 1 - tClose * tClose * tClose;
      }
      if (elapsed < holdEnd) {
        return 0;
      }
      if (elapsed < total) {
        const tOpen = (elapsed - holdEnd) / blinkState.openMs;
        return 1 - Math.pow(1 - tOpen, 2.4);
      }

      blinkState.active = false;
      scheduleNextBlink(now, blinkState.pendingDouble);
      return 1;
    }

    function updateGazeTargets(now: number) {
      const idleElapsed = now - lastPointerMoveAt;
      const usePointer = pointerActive && idleElapsed < 4800;

      if (usePointer) {
        for (const eye of eyes) {
          const rect = eye.anchor.getBoundingClientRect();
          if (!rect.width && !rect.height) continue;

          const cx = rect.left + rect.width * 0.5;
          const cy = rect.top + rect.height * 0.5;
          const vx = pointerX - cx;
          const vy = pointerY - cy;

          const lx = vx * COS_A - vy * SIN_A;
          const ly = vx * SIN_A + vy * COS_A;

          const dist = Math.hypot(lx, ly);
          if (dist < 0.001) {
            eye.targetX = 0;
            eye.targetY = 0;
            continue;
          }

          const reach = 1 - Math.exp(-dist / 135);
          const nx = lx / dist;
          const ny = ly / dist;

          eye.targetX = nx * MAX_OFFSET_X * reach;
          eye.targetY = ny * MAX_OFFSET_Y * reach;
        }
      } else {
        if (now >= nextIdleShiftAt) {
          if (Math.random() < 0.45) {
            idleTargetX = 0;
            idleTargetY = 0;
          } else {
            idleTargetX = (Math.random() * 2 - 1) * 5.2;
            idleTargetY = (Math.random() * 2 - 1) * 1.6;
          }
          nextIdleShiftAt = now + 2600 + Math.random() * 3400;
        }

        for (const eye of eyes) {
          eye.targetX = idleTargetX;
          eye.targetY = idleTargetY;
        }
      }
    }

    function onPointerMove(event: PointerEvent) {
      if (event.pointerType === "touch") return;
      pointerActive = true;
      pointerX = event.clientX;
      pointerY = event.clientY;
      lastPointerMoveAt = performance.now();

      if (hero) {
        const rect = hero.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
          const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
          targetParallaxX = Math.max(-1, Math.min(1, nx));
          targetParallaxY = Math.max(-1, Math.min(1, ny));
        }
      }
    }

    function onPointerLeave() {
      pointerActive = false;
      idleTargetX = 0;
      idleTargetY = 0;
      targetParallaxX = 0;
      targetParallaxY = 0;
    }

    function onBlur() {
      pointerActive = false;
      targetParallaxX = 0;
      targetParallaxY = 0;
    }

    function onStagePointerDown(event: PointerEvent) {
      if (event.pointerType === "touch") {
        pointerActive = true;
        pointerX = event.clientX;
        pointerY = event.clientY;
        lastPointerMoveAt = performance.now();
      }
      triggerBlink(performance.now());
    }

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("blur", onBlur);
    stage?.addEventListener("pointerdown", onStagePointerDown);

    // Let character eyes glance gently toward keyboard-focused world objects
    const worldObjects = stage?.querySelectorAll(".ep-world-obj") || [];
    let lastFocusedObj: Element | null = null;
    const objHandlers: Array<{ el: Element; onFocus: () => void }> = [];

    worldObjects.forEach((obj) => {
      const onFocus = () => {
        const rect = obj.getBoundingClientRect();
        pointerActive = true;
        pointerX = rect.left + rect.width * 0.5;
        pointerY = rect.top + rect.height * 0.5;
        lastPointerMoveAt = performance.now();
        if (lastFocusedObj && lastFocusedObj !== obj) {
          triggerBlink(performance.now());
        }
        lastFocusedObj = obj;
      };
      obj.addEventListener("focus", onFocus);
      objHandlers.push({ el: obj, onFocus });
    });

    let lastFrameAt = performance.now();
    let lastOpenness = 1;
    let rafId = 0;

    function tick(now: number) {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameAt) / 1000));
      lastFrameAt = now;

      if (!document.hidden) {
        updateGazeTargets(now);

        const openness = computeBlinkOpenness(now);
        if (Math.abs(openness - lastOpenness) > 0.001) {
          applyEyeOpenness(openness);
          lastOpenness = openness;
        }

        const smooth = 1 - Math.exp(-dt * 11.5);
        const blinkDipY = (1 - openness) * 1.3;

        for (const eye of eyes) {
          eye.curX += (eye.targetX - eye.curX) * smooth;
          eye.curY += (eye.targetY - eye.curY) * smooth;
          eye.pupil.setAttribute("cx", eye.curX.toFixed(2));
          eye.pupil.setAttribute("cy", (eye.curY + blinkDipY).toFixed(2));
        }

        const pSmooth = 1 - Math.exp(-dt * 4.5);
        parallaxX += (targetParallaxX - parallaxX) * pSmooth;
        parallaxY += (targetParallaxY - parallaxY) * pSmooth;
        if (hero) {
          hero.style.setProperty("--ep-px", parallaxX.toFixed(3));
          hero.style.setProperty("--ep-py", parallaxY.toFixed(3));
        }
      }

      rafId = window.requestAnimationFrame(tick);
    }

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("blur", onBlur);
      stage?.removeEventListener("pointerdown", onStagePointerDown);
      for (const h of objHandlers) {
        h.el.removeEventListener("focus", h.onFocus);
      }
    };
  }, []);

  return (
    <div ref={heroRef} className="ep-poster-hero ep-poster-hero--world">
      <div className="ep-poster-hero__inner">
        <div className="ep-plate-panel is-active" id="plate-panel-looking">
          <section
            ref={stageRef}
            className="ep-poster-stage"
            aria-label="Everyday Philosophy hero"
          >
            {/* Preserved Central Black Illustrated Character — Untouched Anchor */}
            <div className="ep-poster-artwork-wrap ep-poster-artwork-wrap--character">
              <div ref={rigRef} className="ep-character-rig" data-character-rig>
                <img
                  className="ep-poster-artwork ep-poster-artwork--character"
                  src="/images/editorial/ep-hero-character.png?v=2"
                  alt="Minimalist black ink figure leaning upside-down across a delicate sweeping horizon line, raising one open hand and reaching downward with the other on warm butter-cream paper."
                  width={1400}
                  height={1360}
                  fetchPriority="high"
                  referrerPolicy="no-referrer"
                />
                <svg
                  className="ep-character-eyes"
                  viewBox="0 0 1400 1360"
                  preserveAspectRatio="xMidYMid meet"
                  aria-hidden="true"
                  focusable="false"
                >
                  <defs>
                    <clipPath id="ep-eye-clip-left">
                      <path
                        ref={leftClipRef}
                        data-eye-clip="left"
                        d="M -21,0 Q 0,-15 21,0 Q 0,15 -21,0 Z"
                      />
                    </clipPath>
                    <clipPath id="ep-eye-clip-right">
                      <path
                        ref={rightClipRef}
                        data-eye-clip="right"
                        d="M -21,0 Q 0,-15.5 21,0 Q 0,15.5 -21,0 Z"
                      />
                    </clipPath>
                  </defs>

                  <g
                    ref={leftAnchorRef}
                    transform="translate(885.5 613.5) rotate(5.5)"
                    data-eye-anchor="left"
                  >
                    <g clipPath="url(#ep-eye-clip-left)">
                      <path
                        ref={leftScleraRef}
                        className="ep-eye-sclera"
                        data-eye-sclera="left"
                        d="M -21,0 Q 0,-15 21,0 Q 0,15 -21,0 Z"
                      />
                      <ellipse
                        ref={leftPupilRef}
                        className="ep-eye-pupil"
                        data-eye-pupil="left"
                        cx="0"
                        cy="0"
                        rx="9.5"
                        ry="9.2"
                      />
                    </g>
                  </g>

                  <g
                    ref={rightAnchorRef}
                    transform="translate(955.5 619.0) rotate(5.5)"
                    data-eye-anchor="right"
                  >
                    <g clipPath="url(#ep-eye-clip-right)">
                      <path
                        ref={rightScleraRef}
                        className="ep-eye-sclera"
                        data-eye-sclera="right"
                        d="M -21,0 Q 0,-15.5 21,0 Q 0,15.5 -21,0 Z"
                      />
                      <ellipse
                        ref={rightPupilRef}
                        className="ep-eye-pupil"
                        data-eye-pupil="right"
                        cx="0"
                        cy="0"
                        rx="9.5"
                        ry="9.2"
                      />
                    </g>
                  </g>
                </svg>
              </div>
            </div>

            {/* Interactive Illustrated World Surrounding the Character + Torn-Paper Tagline */}
            <HeroIllustratedWorld
              activeObject={activeObject}
              hoveredObject={hoveredObject}
              focusedObject={focusedObject}
              noteIndex={noteIndex}
              clockAngles={clockAngles}
              clockAnimating={clockActive}
              onActivate={handleActivateObject}
              onHoverChange={handleHoverChange}
              onFocusChange={setFocusedObject}
            />
          </section>
        </div>
      </div>
    </div>
  );
}
