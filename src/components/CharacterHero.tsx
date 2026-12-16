import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

const EYE_ANGLE_RAD = (5.5 * Math.PI) / 180;
const COS_A = Math.cos(-EYE_ANGLE_RAD);
const SIN_A = Math.sin(-EYE_ANGLE_RAD);
const MAX_OFFSET_X = 9.8;
const MAX_OFFSET_Y = 3.6;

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
  const { user, loading } = useAuth();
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

  useEffect(() => {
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
    }

    function onPointerLeave() {
      pointerActive = false;
      idleTargetX = 0;
      idleTargetY = 0;
    }

    function onBlur() {
      pointerActive = false;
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

    const portals = stage?.querySelectorAll("[data-poster-portal]") || [];
    let lastFocusedPortal: Element | null = null;
    const portalHandlers: Array<{
      el: Element;
      onFocus: () => void;
      onEnter: () => void;
    }> = [];

    portals.forEach((portal) => {
      const onFocus = () => {
        const rect = portal.getBoundingClientRect();
        pointerActive = true;
        pointerX = rect.left + rect.width * 0.5;
        pointerY = rect.top + rect.height * 0.4;
        lastPointerMoveAt = performance.now();
        if (lastFocusedPortal && lastFocusedPortal !== portal) {
          triggerBlink(performance.now());
        }
        lastFocusedPortal = portal;
      };
      const onEnter = () => {
        if (lastFocusedPortal && lastFocusedPortal !== portal) {
          triggerBlink(performance.now());
        }
        lastFocusedPortal = portal;
      };
      portal.addEventListener("focus", onFocus);
      portal.addEventListener("pointerenter", onEnter);
      portalHandlers.push({ el: portal, onFocus, onEnter });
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
      for (const h of portalHandlers) {
        h.el.removeEventListener("focus", h.onFocus);
        h.el.removeEventListener("pointerenter", h.onEnter);
      }
    };
  }, []);

  const writeHref =
    user || loading
      ? "/blog/add-new"
      : "/user/signin?next=%2Fblog%2Fadd-new&reason=auth";

  return (
    <div className="ep-poster-hero">
      <div className="ep-poster-hero__inner">
        <div className="ep-plate-panel is-active" id="plate-panel-looking">
          <section
            ref={stageRef}
            className="ep-poster-stage"
            aria-label="Everyday Philosophy hero"
          >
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

            <div className="ep-hero-copy">
              <div className="ep-hero-copy__lead">
                <span className="ep-section-head__eyebrow">
                  An Open Community
                </span>
                <h1 className="ep-hero-copy__title">
                  Start with ordinary life.{" "}
                  <em>Discover philosophy along the way.</em>
                </h1>
              </div>
            </div>

            <nav className="ep-poster-portals" aria-label="Explore and write">
              <Link
                className="ep-poster-portal ep-poster-portal--explore"
                to="/explore"
                data-poster-portal="explore"
                aria-label="Explore — Read everyday thoughts"
              >
                <span className="ep-poster-portal__art" aria-hidden="true">
                  <svg
                    className="ep-portal-svg ep-portal-svg--explore"
                    viewBox="0 0 210 166"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    focusable="false"
                  >
                    {/* Engraved leafy bough suspending the reader's lantern */}
                    <path
                      d="M 48 25 C 76 14 134 14 162 25"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    />
                    <path
                      d="M 65 20 C 60 11 50 11 48 18 C 55 21 61 21 65 20 Z"
                      fill="currentColor"
                    />
                    <path
                      d="M 145 20 C 150 11 160 11 162 18 C 155 21 149 21 145 20 Z"
                      fill="currentColor"
                    />
                    <circle cx="38" cy="36" r="1.4" fill="currentColor" opacity="0.55" />
                    <circle cx="173" cy="37" r="1.5" fill="currentColor" opacity="0.6" />

                    {/* Swinging woodcut reading lantern with glowing terracotta flame & rays */}
                    <g className="ep-portal-svg__lantern">
                      <line
                        x1="105"
                        y1="17"
                        x2="105"
                        y2="29"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                      />
                      <circle
                        cx="105"
                        cy="29"
                        r="3"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        fill="var(--color-bg)"
                      />
                      {/* Lantern pitched cap & chimney */}
                      <path
                        d="M 90 39 L 105 30 L 120 39 Z"
                        fill="currentColor"
                      />
                      <path
                        d="M 86 39 H 124"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                      />
                      {/* Lantern glass housing */}
                      <path
                        d="M 92 40 L 89 65 L 121 65 L 118 40 Z"
                        fill="currentColor"
                      />
                      {/* Cream carved glass window opening */}
                      <path
                        d="M 96 43 L 94 61 L 116 61 L 114 43 Z"
                        fill="var(--color-bg)"
                      />
                      {/* Inner lantern mullions */}
                      <line
                        x1="105"
                        y1="43"
                        x2="105"
                        y2="61"
                        stroke="currentColor"
                        strokeWidth="1"
                        opacity="0.32"
                      />
                      {/* Warm flame */}
                      <path
                        className="ep-portal-svg__flame"
                        d="M 105 46 C 105 46 100.5 51.5 100.5 54.8 C 100.5 57.5 102.5 59.3 105 59.3 C 107.5 59.3 109.5 57.5 109.5 54.8 C 109.5 51.5 105 46 105 46 Z"
                        fill="var(--color-accent)"
                      />
                      {/* Lantern base & finial */}
                      <path
                        d="M 85 65 H 125 L 118 71 H 92 Z"
                        fill="currentColor"
                      />
                      {/* Carved light rays spilling onto the open pages */}
                      <g className="ep-portal-svg__rays">
                        <line
                          x1="84"
                          y1="72"
                          x2="72"
                          y2="82"
                          stroke="var(--color-accent)"
                          strokeWidth="1.35"
                          strokeLinecap="round"
                        />
                        <line
                          x1="105"
                          y1="74"
                          x2="105"
                          y2="84"
                          stroke="var(--color-accent)"
                          strokeWidth="1.35"
                          strokeLinecap="round"
                        />
                        <line
                          x1="126"
                          y1="72"
                          x2="138"
                          y2="82"
                          stroke="var(--color-accent)"
                          strokeWidth="1.35"
                          strokeLinecap="round"
                        />
                      </g>
                    </g>

                    {/* Open woodcut storybook with carved prose & winding path illustration */}
                    <g className="ep-portal-svg__book">
                      {/* Dark cover binding & under-shadow */}
                      <path
                        d="M 21 100 L 24 143 C 52 135 80 137 105 148 C 130 137 158 135 186 143 L 189 100 C 162 91 132 92 105 102 C 78 92 48 91 21 100 Z"
                        fill="currentColor"
                      />
                      {/* Left paper page (warm butter-cream cutout framed by woodcut ink) */}
                      <path
                        d="M 27 97 C 52 87 80 89 103 99 L 103 137 C 79 128 52 127 29 135 Z"
                        fill="var(--color-bg)"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinejoin="round"
                      />
                      {/* Right paper page */}
                      <path
                        d="M 183 97 C 158 87 130 89 107 99 L 107 137 C 131 128 158 127 181 135 Z"
                        fill="var(--color-bg)"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinejoin="round"
                      />
                      {/* Stacked page-edge contours */}
                      <path
                        d="M 27 139 C 52 131 79 132 103 142"
                        stroke="var(--color-bg)"
                        strokeWidth="1.2"
                        strokeLinecap="round"
                        opacity="0.82"
                      />
                      <path
                        d="M 183 139 C 158 131 131 132 107 142"
                        stroke="var(--color-bg)"
                        strokeWidth="1.2"
                        strokeLinecap="round"
                        opacity="0.82"
                      />

                      {/* Left page: woodcut heading & engraved lines of thought */}
                      <path
                        d="M 38 103 C 54 99 74 100 91 105"
                        stroke="currentColor"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                      />
                      <path
                        d="M 38 111 C 55 107 75 108 93 113"
                        stroke="currentColor"
                        strokeWidth="1.3"
                        strokeLinecap="round"
                        opacity="0.82"
                      />
                      <path
                        d="M 38 118 C 54 114.5 72 115 88 119.5"
                        stroke="currentColor"
                        strokeWidth="1.3"
                        strokeLinecap="round"
                        opacity="0.78"
                      />
                      <path
                        d="M 39 125 C 52 122 66 122.5 79 125.5"
                        stroke="currentColor"
                        strokeWidth="1.3"
                        strokeLinecap="round"
                        opacity="0.72"
                      />

                      {/* Right page: woodcut horizon hill, morning sun & footpath */}
                      <circle
                        cx="155"
                        cy="104"
                        r="4.2"
                        fill="var(--color-accent)"
                      />
                      <path
                        d="M 116 123 C 132 114 156 115 174 123"
                        stroke="currentColor"
                        strokeWidth="1.45"
                        strokeLinecap="round"
                      />
                      <path
                        d="M 134 130 C 138 124 148 122 152 117"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                      />
                      <path
                        d="M 145 130 C 149 124 154 121 156 117"
                        stroke="currentColor"
                        strokeWidth="1.2"
                        strokeLinecap="round"
                        opacity="0.65"
                      />

                      {/* Vermilion ribbon bookmark hanging from center spine */}
                      <path
                        className="ep-portal-svg__bookmark"
                        d="M 103 136 L 97 157 L 103 153 L 109 158 L 107 136 Z"
                        fill="var(--color-accent)"
                      />
                    </g>
                  </svg>
                </span>
                <span className="ep-poster-portal__text">
                  <span className="ep-poster-portal__title">Explore</span>
                  <svg
                    className="ep-poster-portal__rule"
                    viewBox="0 0 120 10"
                    fill="none"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path
                      d="M 3 7 Q 42 1.5 84 6.5 Q 103 8.5 117 3.5"
                      stroke="currentColor"
                      strokeWidth="1.45"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="ep-poster-portal__caption">
                    Read everyday thoughts
                  </span>
                </span>
              </Link>

              <Link
                className="ep-poster-portal ep-poster-portal--write"
                to={writeHref}
                data-poster-portal="write"
                aria-label={
                  user
                    ? "Write — Open your notebook"
                    : "Write — Sign in or register to write"
                }
              >
                <span className="ep-poster-portal__art" aria-hidden="true">
                  <svg
                    className="ep-portal-svg ep-portal-svg--write"
                    viewBox="0 0 210 166"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    focusable="false"
                  >
                    {/* Subtle celestial ink dots in the upper margin */}
                    <circle cx="38" cy="40" r="1.5" fill="currentColor" opacity="0.55" />
                    <circle cx="56" cy="28" r="1.8" fill="currentColor" opacity="0.7" />
                    <path
                      d="M 28 54 Q 46 32 76 28"
                      stroke="currentColor"
                      strokeWidth="0.95"
                      strokeDasharray="2.5 5"
                      strokeLinecap="round"
                      opacity="0.45"
                    />

                    {/* Curled manuscript page with woodcut border & ruled lines */}
                    <g className="ep-portal-svg__sheet">
                      {/* Ink shadow base beneath paper */}
                      <path
                        d="M 27 66 L 122 57 L 138 72 L 142 143 C 102 150 61 151 23 145 Z"
                        fill="currentColor"
                      />
                      {/* Main warm paper sheet */}
                      <path
                        d="M 23 62 L 118 53 L 134 68 L 138 139 C 98 146 57 147 19 141 Z"
                        fill="var(--color-bg)"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        strokeLinejoin="round"
                      />
                      {/* Folded dog-ear corner */}
                      <path
                        d="M 118 53 L 119 69 L 134 68"
                        fill="var(--color-bg)"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinejoin="round"
                      />
                      {/* Faint ruled lines across the manuscript */}
                      <line x1="34" y1="82" x2="112" y2="78" stroke="currentColor" strokeWidth="1" opacity="0.32" />
                      <line x1="34" y1="95" x2="118" y2="91" stroke="currentColor" strokeWidth="1" opacity="0.32" />
                      <line x1="34" y1="108" x2="120" y2="104" stroke="currentColor" strokeWidth="1" opacity="0.32" />
                      <line x1="34" y1="121" x2="116" y2="117" stroke="currentColor" strokeWidth="1" opacity="0.32" />
                      <line x1="34" y1="133" x2="94" y2="130" stroke="currentColor" strokeWidth="1" opacity="0.32" />

                      {/* Written ink opening mark + live terracotta script line */}
                      <path
                        d="M 35 80 C 44 77 56 78 65 78"
                        stroke="currentColor"
                        strokeWidth="1.65"
                        strokeLinecap="round"
                      />
                      <path
                        className="ep-portal-svg__script-base"
                        d="M 35 94 C 46 90 54 95 66 91 C 72 89 75 94 79 92"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                      />
                      <path
                        className="ep-portal-svg__script"
                        d="M 35 107 C 48 103 58 109 71 104 C 81 100 88 106 99 103"
                        stroke="var(--color-accent)"
                        strokeWidth="1.85"
                        strokeLinecap="round"
                      />
                    </g>

                    {/* Faceted woodcut inkwell resting beside the manuscript */}
                    <g className="ep-portal-svg__inkwell">
                      {/* Ground shadow */}
                      <ellipse
                        cx="166"
                        cy="141"
                        rx="22"
                        ry="4.5"
                        fill="currentColor"
                        opacity="0.2"
                      />
                      {/* Inkpot faceted glass body */}
                      <path
                        d="M 154 106 L 146 135 C 146 139 186 139 186 135 L 178 106 Z"
                        fill="currentColor"
                      />
                      {/* Inkpot collar & neck */}
                      <rect
                        x="156"
                        y="98"
                        width="20"
                        height="8"
                        rx="2"
                        fill="currentColor"
                      />
                      <ellipse
                        cx="166"
                        cy="98"
                        rx="11"
                        ry="3.2"
                        fill="var(--color-bg)"
                        stroke="currentColor"
                        strokeWidth="1.7"
                      />
                      {/* Cream woodcut facet highlights carved into inkpot */}
                      <path
                        d="M 157 112 L 153 130"
                        stroke="var(--color-bg)"
                        strokeWidth="1.7"
                        strokeLinecap="round"
                      />
                      <path
                        d="M 176 113 L 180 129"
                        stroke="var(--color-bg)"
                        strokeWidth="1.15"
                        strokeLinecap="round"
                        opacity="0.7"
                      />
                      <path
                        d="M 153 133 C 161 135 171 135 179 133"
                        stroke="var(--color-bg)"
                        strokeWidth="1.1"
                        strokeLinecap="round"
                        opacity="0.6"
                      />
                    </g>

                    {/* Sculpted woodcut goose-feather quill poised on the page */}
                    <g className="ep-portal-svg__quill">
                      {/* Ink droplet spark near nib */}
                      <circle
                        className="ep-portal-svg__drop"
                        cx="79"
                        cy="107"
                        r="2.8"
                        fill="var(--color-accent)"
                      />
                      {/* Quill plume silhouette with hand-carved feather notches */}
                      <path
                        d="M 96 90 C 102 68 117 44 139 27 C 154 16 171 11 180 13 C 181 24 173 43 158 60 C 143 76 121 88 99 93 L 96 90 Z"
                        fill="currentColor"
                      />
                      {/* Woodcut cream cutouts along feather edge */}
                      <path
                        d="M 134 31 L 143 37 L 138 28 Z"
                        fill="var(--color-bg)"
                      />
                      <path
                        d="M 114 55 L 125 60 L 118 50 Z"
                        fill="var(--color-bg)"
                      />
                      <path
                        d="M 156 58 L 145 55 L 152 63 Z"
                        fill="var(--color-bg)"
                      />
                      {/* Cream central spine & carved barb lines inside the feather */}
                      <path
                        d="M 80 106 C 104 82 138 46 177 15"
                        stroke="var(--color-bg)"
                        strokeWidth="2.1"
                        strokeLinecap="round"
                      />
                      <path
                        d="M 118 71 C 127 65 137 59 145 55"
                        stroke="var(--color-bg)"
                        strokeWidth="1.2"
                        strokeLinecap="round"
                        opacity="0.85"
                      />
                      <path
                        d="M 132 56 C 142 48 153 41 162 36"
                        stroke="var(--color-bg)"
                        strokeWidth="1.15"
                        strokeLinecap="round"
                        opacity="0.8"
                      />
                      <path
                        d="M 108 77 C 110 66 115 56 121 48"
                        stroke="var(--color-bg)"
                        strokeWidth="1.15"
                        strokeLinecap="round"
                        opacity="0.8"
                      />
                      {/* Lower tapered quill barrel & metal nib */}
                      <path
                        d="M 80 106 L 96 87 L 103 93 Z"
                        fill="currentColor"
                      />
                      <line
                        x1="81"
                        y1="105"
                        x2="92"
                        y2="94"
                        stroke="var(--color-bg)"
                        strokeWidth="1.2"
                        strokeLinecap="round"
                      />
                    </g>
                  </svg>
                </span>
                <span className="ep-poster-portal__text">
                  <span className="ep-poster-portal__title">Write</span>
                  <svg
                    className="ep-poster-portal__rule"
                    viewBox="0 0 120 10"
                    fill="none"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <path
                      d="M 4 6.5 Q 46 2 88 7 Q 105 8.5 117 3.5"
                      stroke="currentColor"
                      strokeWidth="1.45"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span className="ep-poster-portal__caption">
                    {user ? "Open your notebook" : "Leave a thought behind"}
                  </span>
                </span>
              </Link>
            </nav>
          </section>
        </div>
      </div>
    </div>
  );
}
