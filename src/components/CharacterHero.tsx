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
              <div className="ep-hero-copy__frame" aria-hidden="true">
                {/* Whisper-thin inner book-margin folio rules */}
                <svg
                  className="ep-hero-copy__edge ep-hero-copy__edge--top"
                  viewBox="0 0 1000 12"
                  preserveAspectRatio="none"
                  fill="none"
                  focusable="false"
                >
                  <path
                    d="M 28 7 H 468 M 532 7 H 972"
                    stroke="currentColor"
                    strokeWidth="0.75"
                    strokeLinecap="round"
                    opacity="0.16"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                <svg
                  className="ep-hero-copy__edge ep-hero-copy__edge--bottom"
                  viewBox="0 0 1000 12"
                  preserveAspectRatio="none"
                  fill="none"
                  focusable="false"
                >
                  <path
                    d="M 28 5 H 474 M 526 5 H 972"
                    stroke="currentColor"
                    strokeWidth="0.75"
                    strokeLinecap="round"
                    opacity="0.14"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>

                {/* Nearly unnoticeable faint page-margin corner ticks */}
                <svg
                  className="ep-hero-copy__corner ep-hero-copy__corner--tl"
                  viewBox="0 0 24 24"
                  fill="none"
                  focusable="false"
                >
                  <path
                    d="M 6 15 V 9 Q 6 6 9 6 H 15"
                    stroke="currentColor"
                    strokeWidth="0.8"
                    strokeLinecap="round"
                    opacity="0.18"
                  />
                </svg>
                <svg
                  className="ep-hero-copy__corner ep-hero-copy__corner--tr"
                  viewBox="0 0 24 24"
                  fill="none"
                  focusable="false"
                >
                  <path
                    d="M 9 6 H 15 Q 18 6 18 9 V 15"
                    stroke="currentColor"
                    strokeWidth="0.8"
                    strokeLinecap="round"
                    opacity="0.18"
                  />
                </svg>
                <svg
                  className="ep-hero-copy__corner ep-hero-copy__corner--bl"
                  viewBox="0 0 24 24"
                  fill="none"
                  focusable="false"
                >
                  <path
                    d="M 6 9 V 15 Q 6 18 9 18 H 15"
                    stroke="currentColor"
                    strokeWidth="0.8"
                    strokeLinecap="round"
                    opacity="0.18"
                  />
                </svg>
                <svg
                  className="ep-hero-copy__corner ep-hero-copy__corner--br"
                  viewBox="0 0 24 24"
                  fill="none"
                  focusable="false"
                >
                  <path
                    d="M 9 18 H 15 Q 18 18 18 15 V 9"
                    stroke="currentColor"
                    strokeWidth="0.8"
                    strokeLinecap="round"
                    opacity="0.18"
                  />
                </svg>

                {/* Subtle center bookplate stitch ornament */}
                <span className="ep-hero-copy__crest ep-hero-copy__crest--top">
                  <svg width="24" height="12" viewBox="0 0 24 12" fill="none" focusable="false">
                    <path d="M 12 2.5 L 14.5 6 L 12 9.5 L 9.5 6 Z" fill="var(--color-accent)" opacity="0.68" />
                    <circle cx="5" cy="6" r="1.1" fill="currentColor" opacity="0.32" />
                    <circle cx="19" cy="6" r="1.1" fill="currentColor" opacity="0.32" />
                  </svg>
                </span>
              </div>

              <div className="ep-hero-copy__lead">
                <span className="ep-section-head__eyebrow">
                  An Open Community
                </span>
                <h1 className="ep-hero-copy__title">
                  A space for thoughts, stories and perspectives.
                </h1>
                <p className="ep-hero-copy__subtitle">
                  Read what others think about everyday life, or share something
                  you&apos;ve been thinking about.
                </p>
              </div>
            </div>

            <nav className="ep-poster-portals" aria-label="Explore and write">
              <Link
                className="ep-poster-portal ep-poster-portal--explore"
                to="/explore"
                data-poster-portal="explore"
                aria-label="Explore — Read what others think"
              >
                <span className="ep-poster-portal__art" aria-hidden="true">
                  <svg
                    className="ep-portal-svg ep-portal-svg--explore"
                    viewBox="0 0 220 176"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    focusable="false"
                  >
                    {/* Celestial compass arch & starry upper horizon */}
                    <path
                      d="M 32 98 A 78 78 0 0 1 188 98"
                      stroke="currentColor"
                      strokeWidth="1.25"
                      strokeDasharray="3 5"
                      strokeLinecap="round"
                      opacity="0.45"
                    />
                    <path
                      d="M 46 98 A 64 64 0 0 1 174 98"
                      stroke="currentColor"
                      strokeWidth="1"
                      opacity="0.22"
                    />
                    {/* Compass cardinal ticks */}
                    <path d="M 110 14 V 23" stroke="var(--color-accent)" strokeWidth="1.8" strokeLinecap="round" />
                    <path d="M 55 43 L 61 49" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" opacity="0.55" />
                    <path d="M 165 43 L 159 49" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" opacity="0.55" />

                    {/* Twinkling editorial stars & drifting thought-birds */}
                    <g className="ep-portal-svg__birds">
                      <path
                        d="M 48 56 Q 53 50 58 56 Q 63 50 68 56"
                        stroke="currentColor"
                        strokeWidth="1.45"
                        strokeLinecap="round"
                      />
                      <path
                        d="M 152 60 Q 156 55 160 60 Q 164 55 168 60"
                        stroke="currentColor"
                        strokeWidth="1.35"
                        strokeLinecap="round"
                      />
                      <path
                        d="M 76 34 L 78 39 L 83 41 L 78 43 L 76 48 L 74 43 L 69 41 L 74 39 Z"
                        fill="var(--color-accent)"
                        opacity="0.82"
                      />
                      <circle cx="144" cy="36" r="1.8" fill="currentColor" opacity="0.6" />
                    </g>

                    {/* Swinging woodcut reading lantern casting warm rays */}
                    <g className="ep-portal-svg__lantern">
                      <line
                        x1="110"
                        y1="22"
                        x2="110"
                        y2="34"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinecap="round"
                      />
                      <circle
                        cx="110"
                        cy="35"
                        r="3"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        fill="var(--color-bg)"
                      />
                      <path d="M 96 44 L 110 36 L 124 44 Z" fill="currentColor" />
                      <path
                        d="M 92 44 H 128"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        strokeLinecap="round"
                      />
                      <path d="M 97 45 L 95 69 L 125 69 L 123 45 Z" fill="currentColor" />
                      <path
                        d="M 101 48 L 99 65 L 121 65 L 119 48 Z"
                        fill="var(--color-bg)"
                      />
                      <path
                        className="ep-portal-svg__flame"
                        d="M 110 50.5 C 110 50.5 105.5 55.8 105.5 59 C 105.5 61.7 107.5 63.5 110 63.5 C 112.5 63.5 114.5 61.7 114.5 59 C 114.5 55.8 110 50.5 110 50.5 Z"
                        fill="var(--color-accent)"
                      />
                      <path d="M 92 69 H 128 L 121 75 H 99 Z" fill="currentColor" />
                      <g className="ep-portal-svg__rays">
                        <line x1="88" y1="76" x2="73" y2="87" stroke="var(--color-accent)" strokeWidth="1.4" strokeLinecap="round" />
                        <line x1="110" y1="78" x2="110" y2="89" stroke="var(--color-accent)" strokeWidth="1.4" strokeLinecap="round" />
                        <line x1="132" y1="76" x2="147" y2="87" stroke="var(--color-accent)" strokeWidth="1.4" strokeLinecap="round" />
                      </g>
                    </g>

                    {/* Open storybook turning into a sunlit hillside footpath & botanical doorway */}
                    <g className="ep-portal-svg__book">
                      <path
                        d="M 22 104 L 26 149 C 54 140 84 142 110 154 C 136 142 166 140 194 149 L 198 104 C 170 94 138 95 110 106 C 82 95 50 94 22 104 Z"
                        fill="currentColor"
                      />
                      {/* Left page: woodcut prose & botanical olive sprig */}
                      <path
                        d="M 28 101 C 54 91 84 93 108 103 L 108 142 C 83 133 54 132 30 140 Z"
                        fill="var(--color-bg)"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinejoin="round"
                      />
                      {/* Right page: open hillside portal & rising terracotta sun */}
                      <path
                        d="M 192 101 C 166 91 136 93 112 103 L 112 142 C 137 133 166 132 190 140 Z"
                        fill="var(--color-bg)"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinejoin="round"
                      />
                      <path d="M 28 145 C 54 136 83 137 108 147" stroke="var(--color-bg)" strokeWidth="1.2" strokeLinecap="round" opacity="0.82" />
                      <path d="M 192 145 C 166 136 137 137 112 147" stroke="var(--color-bg)" strokeWidth="1.2" strokeLinecap="round" opacity="0.82" />

                      {/* Left page lines */}
                      <path d="M 40 108 C 58 104 78 105 96 110" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
                      <path d="M 40 116 C 58 112 79 113 98 118" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" opacity="0.82" />
                      <path d="M 40 123 C 57 119.5 75 120 92 124.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" opacity="0.78" />
                      <path d="M 41 130 C 55 127 70 127.5 84 130.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" opacity="0.72" />

                      {/* Right page: sunlit rolling hills, cypress silhouette & winding trail */}
                      <circle cx="164" cy="110" r="6" fill="var(--color-accent)" />
                      <path d="M 121 128 C 138 118 164 119 183 128" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                      <path d="M 136 136 C 143 129 154 126 161 121" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
                      <path d="M 149 136 C 155 130 160 126 164 121" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.65" />
                      {/* Tiny tree by the path */}
                      <path d="M 131 124 C 127 117 135 113 135 122 Z" fill="currentColor" />

                      {/* Terracotta ribbon bookmark */}
                      <path
                        className="ep-portal-svg__bookmark"
                        d="M 108 141 L 101 164 L 108 159.5 L 115 165 L 112 141 Z"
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
                    Read what others think
                  </span>
                </span>
              </Link>

              <Link
                className="ep-poster-portal ep-poster-portal--write"
                to={writeHref}
                data-poster-portal="write"
                aria-label={
                  user
                    ? "Write — Share something in your notebook"
                    : "Write — Share something"
                }
              >
                <span className="ep-poster-portal__art" aria-hidden="true">
                  <svg
                    className="ep-portal-svg ep-portal-svg--write"
                    viewBox="0 0 220 176"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    focusable="false"
                  >
                    {/* Rising paper swallows / floating thought sparks lifting off the inked page */}
                    <g className="ep-portal-svg__thought-flight">
                      <path
                        d="M 36 42 L 52 34 L 46 47 L 42 43 Z"
                        fill="var(--color-accent)"
                      />
                      <path
                        d="M 52 34 L 43 43 L 46 47"
                        stroke="currentColor"
                        strokeWidth="1.2"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M 68 25 L 80 19 L 76 29 L 73 26 Z"
                        fill="currentColor"
                        opacity="0.82"
                      />
                      <path
                        d="M 32 62 Q 48 50 62 42"
                        stroke="currentColor"
                        strokeWidth="1"
                        strokeDasharray="2.5 5"
                        strokeLinecap="round"
                        opacity="0.45"
                      />
                      <circle cx="93" cy="30" r="1.7" fill="var(--color-accent)" opacity="0.75" />
                    </g>

                    {/* Open notebook scroll catching light */}
                    <g className="ep-portal-svg__sheet">
                      <path
                        d="M 27 72 L 126 62 L 143 78 L 147 151 C 106 158 62 159 23 153 Z"
                        fill="currentColor"
                      />
                      <path
                        d="M 23 68 L 122 58 L 139 74 L 143 147 C 102 154 58 155 19 149 Z"
                        fill="var(--color-bg)"
                        stroke="currentColor"
                        strokeWidth="1.9"
                        strokeLinejoin="round"
                      />
                      {/* Curled corner */}
                      <path
                        d="M 122 58 L 123 75 L 139 74"
                        fill="var(--color-bg)"
                        stroke="currentColor"
                        strokeWidth="1.6"
                        strokeLinejoin="round"
                      />
                      {/* Ruled paper lines */}
                      <line x1="34" y1="88" x2="114" y2="84" stroke="currentColor" strokeWidth="1" opacity="0.3" />
                      <line x1="34" y1="101" x2="122" y2="97" stroke="currentColor" strokeWidth="1" opacity="0.3" />
                      <line x1="34" y1="114" x2="125" y2="110" stroke="currentColor" strokeWidth="1" opacity="0.3" />
                      <line x1="34" y1="127" x2="120" y2="123" stroke="currentColor" strokeWidth="1" opacity="0.3" />
                      <line x1="34" y1="140" x2="96" y2="137" stroke="currentColor" strokeWidth="1" opacity="0.3" />

                      {/* Expressive ink lines & animated terracotta script flourish */}
                      <path
                        d="M 35 86 C 46 82 58 84 69 83"
                        stroke="currentColor"
                        strokeWidth="1.75"
                        strokeLinecap="round"
                      />
                      <path
                        className="ep-portal-svg__script-base"
                        d="M 35 100 C 48 96 57 101 70 97 C 76 95 79 100 84 98"
                        stroke="currentColor"
                        strokeWidth="1.65"
                        strokeLinecap="round"
                      />
                      <path
                        className="ep-portal-svg__script"
                        d="M 35 113 C 49 109 61 115 74 110 C 85 106 94 112 106 109"
                        stroke="var(--color-accent)"
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                      {/* Wax seal stamp on bottom-left corner */}
                      <circle cx="43" cy="137" r="6" fill="var(--color-accent)" opacity="0.9" />
                      <circle cx="43" cy="137" r="3" stroke="var(--color-bg)" strokeWidth="1.1" />
                    </g>

                    {/* Faceted crystal inkwell */}
                    <g className="ep-portal-svg__inkwell">
                      <ellipse cx="174" cy="148" rx="23" ry="4.5" fill="currentColor" opacity="0.2" />
                      <path
                        d="M 161 112 L 152 142 C 152 146 196 146 196 142 L 187 112 Z"
                        fill="currentColor"
                      />
                      <rect x="163" y="104" width="22" height="8" rx="2" fill="currentColor" />
                      <ellipse
                        cx="174"
                        cy="104"
                        rx="11.5"
                        ry="3.4"
                        fill="var(--color-bg)"
                        stroke="currentColor"
                        strokeWidth="1.7"
                      />
                      <path d="M 164 118 L 160 137" stroke="var(--color-bg)" strokeWidth="1.7" strokeLinecap="round" />
                      <path d="M 184 119 L 188 136" stroke="var(--color-bg)" strokeWidth="1.15" strokeLinecap="round" opacity="0.7" />
                      <path d="M 160 140 C 169 142 179 142 188 140" stroke="var(--color-bg)" strokeWidth="1.1" strokeLinecap="round" opacity="0.6" />
                    </g>

                    {/* Winged woodcut quill poised dynamically over the active script line */}
                    <g className="ep-portal-svg__quill">
                      <circle
                        className="ep-portal-svg__drop"
                        cx="84"
                        cy="113"
                        r="3"
                        fill="var(--color-accent)"
                      />
                      <path
                        d="M 102 95 C 109 72 126 46 150 28 C 166 16 184 11 194 13 C 195 25 186 46 169 64 C 153 81 129 94 105 98 L 102 95 Z"
                        fill="currentColor"
                      />
                      <path d="M 143 32 L 153 38 L 148 29 Z" fill="var(--color-bg)" />
                      <path d="M 122 57 L 134 62 L 126 52 Z" fill="var(--color-bg)" />
                      <path d="M 167 61 L 155 58 L 163 66 Z" fill="var(--color-bg)" />
                      <path
                        d="M 85 112 C 111 86 148 48 190 15"
                        stroke="var(--color-bg)"
                        strokeWidth="2.15"
                        strokeLinecap="round"
                      />
                      <path d="M 126 75 C 136 69 146 63 155 58" stroke="var(--color-bg)" strokeWidth="1.2" strokeLinecap="round" opacity="0.85" />
                      <path d="M 141 59 C 152 51 163 43 173 38" stroke="var(--color-bg)" strokeWidth="1.15" strokeLinecap="round" opacity="0.8" />
                      <path d="M 115 81 C 117 70 123 59 129 50" stroke="var(--color-bg)" strokeWidth="1.15" strokeLinecap="round" opacity="0.8" />
                      <path d="M 85 112 L 102 92 L 109 98 Z" fill="currentColor" />
                      <line x1="86" y1="111" x2="98" y2="99" stroke="var(--color-bg)" strokeWidth="1.2" strokeLinecap="round" />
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
                    Share something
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
