import type { CSSProperties } from "react";

export const PHILOSOPHICAL_NOTES = [
  "Why do we compare?",
  "What makes us happy?",
  "Can we control everything?",
  "What does it mean to live well?",
] as const;

export interface ClockAngles {
  hour: number;
  minute: number;
  second: number;
}

export interface HeroIllustratedWorldProps {
  activeObject: string | null;
  hoveredObject: string | null;
  focusedObject: string | null;
  noteIndex: number;
  clockAngles: ClockAngles;
  clockAnimating: boolean;
  onActivate: (id: string) => void;
  onHoverChange: (id: string | null) => void;
  onFocusChange: (id: string | null) => void;
}

export function HeroIllustratedWorld({
  activeObject,
  hoveredObject,
  focusedObject,
  noteIndex,
  clockAngles,
  clockAnimating,
  onActivate,
  onHoverChange,
  onFocusChange,
}: HeroIllustratedWorldProps) {
  const isLit = (id: string) =>
    activeObject === id || hoveredObject === id || focusedObject === id;
  const currentNote = PHILOSOPHICAL_NOTES[noteIndex % PHILOSOPHICAL_NOTES.length];

  const handTransition = clockAnimating
    ? "none"
    : "transform 440ms cubic-bezier(0.22, 1, 0.36, 1)";

  const hourStyle: CSSProperties = {
    transform: `rotate(${clockAngles.hour.toFixed(2)}deg)`,
    transition: handTransition,
  };
  const minuteStyle: CSSProperties = {
    transform: `rotate(${clockAngles.minute.toFixed(2)}deg)`,
    transition: handTransition,
  };
  const secondStyle: CSSProperties = {
    transform: `rotate(${clockAngles.second.toFixed(2)}deg)`,
    transition: handTransition,
  };

  return (
    <div className="ep-hero-world">
      {/* Subtle non-interactive decorative sky, paper texture, stars, clouds, orbit lines & horizon hills */}
      <div className="ep-hero-world__backdrop" aria-hidden="true">
        <svg className="ep-world-defs" width="0" height="0" focusable="false">
          <defs>
            <filter id="ep-paper-speckle" x="-5%" y="-5%" width="110%" height="110%">
              <feTurbulence
                type="fractalNoise"
                baseFrequency="0.82"
                numOctaves="2"
                seed="7"
                result="noise"
              />
              <feColorMatrix
                type="matrix"
                values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0.08 0"
                in="noise"
                result="softNoise"
              />
              <feComposite in="SourceGraphic" in2="softNoise" operator="over" />
            </filter>
          </defs>
        </svg>

        {/* Right textured drifting cloud */}
        <svg
          className="ep-world-deco ep-world-deco--cloud-right"
          viewBox="0 0 160 70"
          fill="none"
          focusable="false"
        >
          <path
            d="M 16 51 C 10 51 8 44 14 40 C 17 30 30 26 40 31 C 48 16 70 14 82 25 C 94 18 112 23 116 36 C 128 35 138 41 137 49 C 145 50 146 56 138 57 C 104 59 42 58 16 51 Z"
            fill="#dbd4bf"
            opacity="0.82"
          />
          <path
            d="M 28 49 C 58 46 94 47 128 51"
            stroke="#b5ad96"
            strokeWidth="1"
            strokeDasharray="2 5"
            strokeLinecap="round"
            opacity="0.5"
          />
        </svg>

        {/* Small ringed planet (upper-left sky) */}
        <svg
          className="ep-world-deco ep-world-deco--planet"
          viewBox="0 0 64 48"
          fill="none"
          focusable="false"
        >
          <circle cx="32" cy="24" r="10.5" stroke="#111110" strokeWidth="1.5" fill="#f7eed1" />
          <path d="M 23 21 Q 32 17 41 21" stroke="#111110" strokeWidth="1" opacity="0.45" />
          <ellipse
            cx="32"
            cy="24"
            rx="24"
            ry="6.5"
            transform="rotate(-19 32 24)"
            stroke="#111110"
            strokeWidth="1.45"
          />
        </svg>

        {/* Completed bottom landscape edge art blending seamlessly into the section below */}
        <svg
          className="ep-hero-hills"
          viewBox="0 0 1440 190"
          preserveAspectRatio="none"
          focusable="false"
        >
          {/* Distant soft sage-cream horizon ridge bridging paper and terrain */}
          <path
            d="M 0 190 L 0 128 C 190 104 370 132 580 156 C 720 172 860 170 1030 148 C 1210 124 1340 112 1440 124 L 1440 190 Z"
            fill="#e9e4cb"
          />

          {/* Left deep forest-green hillside & dark foreground slope */}
          <path
            d="M 0 190 L 0 88 C 115 62 230 88 335 130 C 405 158 475 174 560 190 Z"
            fill="#1f3427"
          />
          <path
            d="M 0 190 L 0 124 C 95 104 205 124 315 172 C 350 184 385 188 425 190 Z"
            fill="#17271d"
          />

          {/* Right deep forest-green hillside & dark foreground slope */}
          <path
            d="M 900 190 C 995 164 1095 104 1225 82 C 1325 66 1395 82 1440 94 L 1440 190 Z"
            fill="#1f3427"
          />
          <path
            d="M 1075 190 C 1175 152 1295 114 1440 130 L 1440 190 Z"
            fill="#17271d"
          />

          {/* Seamless foreground contour matching the Featured Writings section below */}
          <path
            className="ep-hero-hills__seam"
            d="M -4 192 L -4 166 C 145 142 300 156 465 174 C 635 190 810 190 985 172 C 1155 154 1305 144 1444 162 L 1444 192 Z"
          />
          <path
            d="M -4 166 C 145 142 300 156 465 174 C 635 190 810 190 985 172 C 1155 154 1305 144 1444 162"
            stroke="#264234"
            strokeWidth="1.15"
            strokeOpacity="0.14"
            fill="none"
          />
        </svg>
      </div>

      {/* Interactive Illustrated Objects Layer */}
      <div className="ep-hero-world__objects">
        {/* D. Torn Paper Handwritten Question Mark (Top-Left) */}
        <button
          type="button"
          className={`ep-world-obj ep-world-obj--question ${isLit("question") ? "is-active" : ""}`}
          aria-label="Curiosity — Handwritten question mark on torn paper"
          aria-pressed={activeObject === "question"}
          onClick={() => onActivate("question")}
          onMouseEnter={() => onHoverChange("question")}
          onMouseLeave={() => onHoverChange(null)}
          onFocus={() => onFocusChange("question")}
          onBlur={() => onFocusChange(null)}
        >
          <span className="ep-world-obj__inner">
            <svg viewBox="0 0 112 126" fill="none" focusable="false">
              <defs>
                <filter id="ep-torn-q-shadow" x="-15%" y="-15%" width="130%" height="135%">
                  <feDropShadow dx="2" dy="5" stdDeviation="4" floodColor="#2f2618" floodOpacity="0.16" />
                </filter>
              </defs>
              <g filter="url(#ep-torn-q-shadow)">
                <path
                  d="M 18 22 L 32 14 L 44 19 L 61 11 L 78 16 L 94 12 L 91 34 L 97 56 L 91 79 L 95 104 L 74 109 L 58 103 L 40 112 L 21 106 L 26 81 L 17 59 L 23 39 Z"
                  fill="#f3e8cb"
                  stroke="#d8caa6"
                  strokeWidth="1"
                />
                <path
                  d="M 27 32 L 82 26 M 24 88 L 86 94"
                  stroke="#dfd1ad"
                  strokeWidth="0.9"
                  opacity="0.55"
                />
              </g>
              {/* Resting faint base outline + self-drawing ink question mark */}
              <path
                className="ep-q-mark__base"
                d="M 43 44 C 42 32 54 27 63 31 C 72 35 72 47 64 53 C 58 58 55 62 56 71"
                stroke="#111110"
                strokeWidth="5.2"
                strokeLinecap="round"
                opacity="0.22"
              />
              <path
                className="ep-q-mark__stroke"
                d="M 43 44 C 42 32 54 27 63 31 C 72 35 72 47 64 53 C 58 58 55 62 56 71"
                stroke="#111110"
                strokeWidth="5.2"
                strokeLinecap="round"
              />
              <circle className="ep-q-mark__dot" cx="56.5" cy="86.5" r="3.8" fill="#111110" />
            </svg>
          </span>
        </button>

        {/* B. Open Floating Book (Upper-Mid-Left) */}
        <button
          type="button"
          className={`ep-world-obj ep-world-obj--book ${isLit("book") ? "is-active" : ""}`}
          aria-label="Open Book — Why does anything exist?"
          aria-pressed={activeObject === "book"}
          onClick={() => onActivate("book")}
          onMouseEnter={() => onHoverChange("book")}
          onMouseLeave={() => onHoverChange(null)}
          onFocus={() => onFocusChange("book")}
          onBlur={() => onFocusChange(null)}
        >
          <span className="ep-world-obj__inner">
            <svg viewBox="0 0 210 156" fill="none" focusable="false">
              {/* Terracotta burst marks above book */}
              <g className="ep-book-sparks">
                <line x1="126" y1="30" x2="123" y2="14" stroke="#cf4a26" strokeWidth="3.2" strokeLinecap="round" />
                <line x1="138" y1="33" x2="144" y2="17" stroke="#cf4a26" strokeWidth="3.2" strokeLinecap="round" />
                <line x1="147" y1="40" x2="160" y2="30" stroke="#cf4a26" strokeWidth="3.2" strokeLinecap="round" />
              </g>

              {/* Book hardcover & outer fanned leaves */}
              <g className="ep-book-body">
                <ellipse cx="106" cy="134" rx="56" ry="8" fill="#463a25" opacity="0.1" />
                <path
                  d="M 16 74 L 96 122 C 102 126 110 126 116 122 L 194 82 L 190 73 L 106 108 L 22 65 Z"
                  fill="#111110"
                />
                <ellipse cx="106" cy="117" rx="14" ry="7.5" fill="#111110" />
                {/* Left pages block */}
                <path
                  d="M 22 65 C 46 49 78 52 104 94 L 104 110 C 76 92 48 82 20 71 Z"
                  fill="#faf2d9"
                  stroke="#111110"
                  strokeWidth="1.7"
                  strokeLinejoin="round"
                />
                {/* Right pages block */}
                <path
                  d="M 190 73 C 166 56 132 58 106 94 L 106 110 C 136 93 164 87 192 80 Z"
                  fill="#f4e9c8"
                  stroke="#111110"
                  strokeWidth="1.7"
                  strokeLinejoin="round"
                />
                {/* Fanned leaf lines */}
                <path d="M 33 66 C 55 58 80 65 100 94" stroke="#111110" strokeWidth="1.15" opacity="0.45" />
                <path d="M 27 70 C 50 67 77 77 101 101" stroke="#111110" strokeWidth="1.1" opacity="0.4" />
                <path d="M 180 73 C 156 64 130 68 110 95" stroke="#111110" strokeWidth="1.15" opacity="0.45" />
                <path d="M 186 78 C 161 75 135 81 109 102" stroke="#111110" strokeWidth="1.1" opacity="0.4" />

                {/* Animated turning inner leaves */}
                <path
                  className="ep-book-leaf ep-book-leaf--1"
                  d="M 105 95 C 94 64 70 50 42 54 C 66 58 92 70 104 97 Z"
                  fill="#fffaf0"
                  stroke="#111110"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
                <path
                  className="ep-book-leaf ep-book-leaf--2"
                  d="M 106 95 C 122 65 148 56 174 61 C 150 65 125 75 107 97 Z"
                  fill="#fff9ea"
                  stroke="#111110"
                  strokeWidth="1.4"
                  strokeLinejoin="round"
                />
              </g>
            </svg>
            <span className="ep-book-reveal" aria-live="polite">
              Why does anything exist?
            </span>
          </span>
        </button>

        {/* F. Illustrated Chair (Lower-Left) */}
        <button
          type="button"
          className={`ep-world-obj ep-world-obj--chair ${isLit("chair") ? "is-active" : ""}`}
          aria-label="Chair — Open Explore page"
          onClick={() => onActivate("chair")}
          onMouseEnter={() => onHoverChange("chair")}
          onMouseLeave={() => onHoverChange(null)}
          onFocus={() => onFocusChange("chair")}
          onBlur={() => onFocusChange(null)}
        >
          <span className="ep-world-obj__inner">
            <svg viewBox="0 0 156 178" fill="none" focusable="false">
              {/* Textured floor shadow */}
              <ellipse className="ep-chair-shadow" cx="72" cy="158" rx="54" ry="8.5" fill="#d9cfba" opacity="0.9" />
              <g className="ep-chair-frame">
                {/* Back frame & spindles */}
                <path
                  d="M 38 14 L 84 36 L 94 94 L 54 78 Z"
                  fill="none"
                  stroke="#111110"
                  strokeWidth="5.2"
                  strokeLinejoin="round"
                />
                <line x1="49" y1="22" x2="61" y2="80" stroke="#111110" strokeWidth="2.4" strokeLinecap="round" />
                <line x1="60" y1="27" x2="71" y2="84" stroke="#111110" strokeWidth="2.4" strokeLinecap="round" />
                <line x1="72" y1="32" x2="82" y2="89" stroke="#111110" strokeWidth="2.4" strokeLinecap="round" />
                {/* Top crest rail */}
                <path d="M 34 12 L 88 37" stroke="#111110" strokeWidth="7" strokeLinecap="round" />

                {/* Terracotta cushioned seat */}
                <path
                  d="M 52 77 L 114 97 C 119 101 118 110 112 112 L 77 119 L 36 102 C 32 98 34 90 39 87 Z"
                  fill="#cf4a26"
                  stroke="#111110"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />
                <path d="M 46 92 L 79 104 L 110 99" stroke="#e4724f" strokeWidth="1.8" strokeLinecap="round" opacity="0.7" />
                {/* Under-seat wooden apron */}
                <path d="M 38 103 L 79 120 L 112 112" stroke="#111110" strokeWidth="5.5" strokeLinecap="round" strokeLinejoin="round" />

                {/* Four grounded chair legs */}
                <path d="M 41 104 L 24 148" stroke="#111110" strokeWidth="5.2" strokeLinecap="round" />
                <path d="M 78 120 L 68 164" stroke="#111110" strokeWidth="5.4" strokeLinecap="round" />
                <path d="M 109 113 L 101 154" stroke="#111110" strokeWidth="5" strokeLinecap="round" />
                <path d="M 62 112 L 56 140" stroke="#111110" strokeWidth="4.2" strokeLinecap="round" />
              </g>
            </svg>
            <span className="ep-chair-reveal" aria-live="polite">
              Explore
            </span>
          </span>
        </button>

        {/* C. Standing Oval Mirror (Left-Bottom below Tagline) */}
        <button
          type="button"
          className={`ep-world-obj ep-world-obj--mirror ${isLit("mirror") ? "is-active" : ""}`}
          aria-label="Mirror — Hover to see a quiet face shadow in the reflection"
          aria-pressed={activeObject === "mirror"}
          onClick={() => onActivate("mirror")}
          onMouseEnter={() => onHoverChange("mirror")}
          onMouseLeave={() => onHoverChange(null)}
          onFocus={() => onFocusChange("mirror")}
          onBlur={() => onFocusChange(null)}
        >
          <span className="ep-world-obj__inner">
            <svg viewBox="0 0 216 244" fill="none" focusable="false">
              <defs>
                <clipPath id="ep-mirror-glass-clip">
                  <ellipse cx="104" cy="112" rx="56" ry="80" transform="rotate(-8 104 112)" />
                </clipPath>
                <linearGradient id="ep-mirror-glass-grad" x1="20%" y1="0%" x2="80%" y2="100%">
                  <stop offset="0%" stopColor="#efe9d8" />
                  <stop offset="55%" stopColor="#e2decb" />
                  <stop offset="100%" stopColor="#cfd0be" />
                </linearGradient>
                <linearGradient id="ep-mirror-sheen-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
                  <stop offset="42%" stopColor="#fffdf6" stopOpacity="0.64" />
                  <stop offset="58%" stopColor="#fffdf6" stopOpacity="0.64" />
                  <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                </linearGradient>
                <radialGradient id="ep-mirror-evil-aura" cx="50%" cy="54%" r="55%">
                  <stop offset="0%" stopColor="#141110" stopOpacity="0.68" />
                  <stop offset="65%" stopColor="#1b1614" stopOpacity="0.36" />
                  <stop offset="100%" stopColor="#1b1614" stopOpacity="0" />
                </radialGradient>
                <filter id="ep-mirror-face-blur" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="1.05" />
                </filter>
              </defs>

              {/* Soft grounded shadow beneath stand */}
              <ellipse cx="110" cy="228" rx="64" ry="9" fill="#17271d" opacity="0.22" />
              <ellipse cx="108" cy="226" rx="46" ry="5.5" fill="#d9cfba" opacity="0.55" />

              {/* Small terracotta spark ticks along upper-right crest */}
              <g className="ep-mirror-sparks">
                <line x1="166" y1="54" x2="179" y2="39" stroke="#cf4a26" strokeWidth="3.4" strokeLinecap="round" />
                <line x1="176" y1="68" x2="194" y2="61" stroke="#cf4a26" strokeWidth="3.4" strokeLinecap="round" />
                <line x1="179" y1="84" x2="196" y2="87" stroke="#cf4a26" strokeWidth="3.4" strokeLinecap="round" />
              </g>

              {/* Handcrafted cheval stand legs & lower stretcher */}
              <g className="ep-mirror-stand" stroke="#111110" strokeLinecap="round" strokeLinejoin="round">
                {/* Back stabilizer leg */}
                <path d="M 140 164 L 160 218" strokeWidth="4.5" opacity="0.88" />
                {/* Left & right curved upright frame posts + splayed feet */}
                <path d="M 48 134 C 50 176 58 205 64 226" strokeWidth="5.4" />
                <path d="M 164 114 C 165 162 154 198 148 224" strokeWidth="5.4" />
                <path d="M 55 212 C 47 221 40 225 34 227" strokeWidth="4.8" />
                <path d="M 152 208 C 162 217 170 221 177 223" strokeWidth="4.8" />
                {/* Crossbar stretcher */}
                <path d="M 59 198 Q 108 206 153 192" strokeWidth="4.2" />
                {/* Pivot brass-cream knobs holding the tilted mirror */}
                <circle cx="48" cy="128" r="5" fill="#cf4a26" stroke="#111110" strokeWidth="2.2" />
                <circle cx="163" cy="110" r="5" fill="#cf4a26" stroke="#111110" strokeWidth="2.2" />
              </g>

              {/* Decorative hand-drawn top crest finial */}
              <g transform="rotate(-8 104 112)">
                <path
                  d="M 88 24 C 95 14 113 14 120 24 C 113 21 95 21 88 24 Z"
                  fill="#111110"
                />
                <circle cx="104" cy="13" r="3.4" fill="#cf4a26" stroke="#111110" strokeWidth="1.6" />
                <path d="M 79 26 C 85 20 91 20 94 23" stroke="#111110" strokeWidth="2" strokeLinecap="round" />
                <path d="M 129 26 C 123 20 117 20 114 23" stroke="#111110" strokeWidth="2" strokeLinecap="round" />
              </g>

              {/* Outer carved charcoal frame */}
              <ellipse
                cx="104"
                cy="112"
                rx="67"
                ry="91"
                transform="rotate(-8 104 112)"
                fill="#111110"
              />
              {/* Warm cream inner inlaid molding ring & bevel notches */}
              <ellipse
                cx="104"
                cy="112"
                rx="61.5"
                ry="85.5"
                transform="rotate(-8 104 112)"
                stroke="#f5ecd2"
                strokeWidth="1.35"
                strokeDasharray="10 4 2 4"
                opacity="0.72"
              />
              <ellipse
                cx="104"
                cy="112"
                rx="58.5"
                ry="82.5"
                transform="rotate(-8 104 112)"
                stroke="#2c2a26"
                strokeWidth="2.5"
              />

              {/* Inner pale reflective glass */}
              <ellipse
                cx="104"
                cy="112"
                rx="56"
                ry="80"
                transform="rotate(-8 104 112)"
                fill="url(#ep-mirror-glass-grad)"
              />

              {/* Painted sky, distant hills, clouds & emerging evil shadow inside mirror glass */}
              <g clipPath="url(#ep-mirror-glass-clip)">
                <g className="ep-mirror-clouds">
                  {/* Tiny reflected celestial crescent & pinprick stars */}
                  <path
                    d="M 125 56 A 7 7 0 1 1 118 65 A 5.5 5.5 0 1 0 125 56 Z"
                    fill="#9b9684"
                    opacity="0.72"
                  />
                  <circle cx="78" cy="52" r="1.4" fill="#8d8877" opacity="0.68" />
                  <circle cx="136" cy="76" r="1.15" fill="#8d8877" opacity="0.6" />

                  {/* Layered drifting clouds */}
                  <path
                    d="M 55 86 C 66 64 93 66 102 86 C 117 78 138 86 142 106 C 158 112 161 134 146 148 L 84 156 C 72 136 65 114 55 86 Z"
                    fill="#c8c3b1"
                    opacity="0.82"
                  />
                  <circle cx="122" cy="134" r="30" fill="#b4af9d" opacity="0.58" />
                  <circle cx="80" cy="84" r="22" fill="#d7d2c2" opacity="0.82" />

                  {/* Soft reflected hill horizon in bottom glass */}
                  <path
                    d="M 42 184 C 66 164 94 168 122 178 C 142 185 156 174 170 169 L 172 204 L 40 204 Z"
                    fill="#9ca594"
                    opacity="0.46"
                  />
                </g>

                {/* Dark evil shadow silhouette revealed on hover/active */}
                <g className="ep-mirror-face-shadow" aria-hidden="true">
                  {/* Dark smoky shadow shroud inside mirror glass */}
                  <ellipse
                    cx="104"
                    cy="115"
                    rx="54"
                    ry="76"
                    transform="rotate(-8 104 112)"
                    fill="url(#ep-mirror-evil-aura)"
                  />

                  <g transform="translate(26, 18) scale(1.04) rotate(-6 76 92)" filter="url(#ep-mirror-face-blur)">
                    {/* High dramatic pointed cloak collar & shoulders */}
                    <path
                      d="M 24 170 C 31 128 45 114 56 102 L 66 121 L 86 121 L 96 102 C 107 114 121 128 128 170 Z"
                      fill="#121110"
                    />
                    <path d="M 66 104 L 86 104 L 89 125 L 63 125 Z" fill="#121110" />

                    {/* Curved devil horns rising out of the brow */}
                    <path
                      d="M 61 58 C 52 46 47 34 52 24 C 55 34 61 45 69 52 Z"
                      fill="#121110"
                    />
                    <path
                      d="M 91 58 C 100 46 105 34 100 24 C 97 34 91 45 83 52 Z"
                      fill="#121110"
                    />

                    {/* Sharp pointed ears */}
                    <path d="M 55 75 L 43 66 L 53 86 Z" fill="#121110" />
                    <path d="M 97 75 L 109 66 L 99 86 Z" fill="#121110" />

                    {/* Angular gaunt head & sharp chin */}
                    <path
                      d="M 76 50 C 91 50 99 63 98 80 C 97 95 86 109 76 112 C 66 109 55 95 54 80 C 53 63 61 50 76 50 Z"
                      fill="#121110"
                    />
                  </g>

                  {/* Piercing glowing slanted evil eyes, sharp furrowed brows & sinister smirk */}
                  <g transform="translate(26, 18) scale(1.04) rotate(-6 76 92)">
                    {/* Sharp V-furrowed brows */}
                    <path
                      d="M 59 71 L 73 79"
                      stroke="#cf4a26"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      opacity="0.92"
                    />
                    <path
                      d="M 93 71 L 79 79"
                      stroke="#cf4a26"
                      strokeWidth="1.9"
                      strokeLinecap="round"
                      opacity="0.92"
                    />
                    {/* Glowing slanted evil eyes */}
                    <path
                      d="M 60 76 Q 66.5 78.5 72 82 Q 65.5 83.2 60 76 Z"
                      fill="#e54821"
                    />
                    <path
                      d="M 92 76 Q 85.5 78.5 80 82 Q 86.5 83.2 92 76 Z"
                      fill="#e54821"
                    />
                    {/* Tiny pale pinprick eye glint */}
                    <circle cx="67" cy="79.5" r="0.95" fill="#fff3d6" />
                    <circle cx="85" cy="79.5" r="0.95" fill="#fff3d6" />

                    {/* Gaunt cheekbone & nose bridge lines */}
                    <path d="M 76 78 L 74.5 89 L 77.5 90" stroke="#a69d88" strokeWidth="1.05" strokeLinecap="round" opacity="0.45" />
                    <path d="M 57 87 L 64 93" stroke="#7d7667" strokeWidth="1" strokeLinecap="round" opacity="0.45" />
                    <path d="M 95 87 L 88 93" stroke="#7d7667" strokeWidth="1" strokeLinecap="round" opacity="0.45" />

                    {/* Sinister curved knowing smirk */}
                    <path
                      d="M 65 95 Q 76 104 87 95"
                      stroke="#e8dcc0"
                      strokeWidth="1.45"
                      strokeLinecap="round"
                      opacity="0.82"
                    />
                    <path d="M 63.5 93.5 L 66 96" stroke="#cf4a26" strokeWidth="1.2" strokeLinecap="round" opacity="0.78" />
                    <path d="M 88.5 93.5 L 86 96" stroke="#cf4a26" strokeWidth="1.2" strokeLinecap="round" opacity="0.78" />
                  </g>
                </g>

                {/* Crisp diagonal static glass glint streaks */}
                <g opacity="0.42">
                  <line x1="62" y1="62" x2="96" y2="34" stroke="#fffdf7" strokeWidth="2.4" strokeLinecap="round" />
                  <line x1="59" y1="78" x2="80" y2="61" stroke="#fffdf7" strokeWidth="1.6" strokeLinecap="round" />
                </g>

                {/* Light sheen sweep across surface on hover/active */}
                <rect
                  className="ep-mirror-sheen"
                  x="0"
                  y="10"
                  width="48"
                  height="220"
                  fill="url(#ep-mirror-sheen-grad)"
                />
              </g>

              {/* Inner crisp glass rim highlight */}
              <ellipse
                cx="104"
                cy="112"
                rx="56"
                ry="80"
                transform="rotate(-8 104 112)"
                stroke="#faf3dd"
                strokeWidth="1.4"
                opacity="0.82"
              />
            </svg>
          </span>
        </button>

        {/* A. Antique Clock (Upper-Right) */}
        <button
          type="button"
          className={`ep-world-obj ep-world-obj--clock ${isLit("clock") ? "is-active" : ""}`}
          aria-label="Antique Clock — Hover or tap to watch time tick"
          aria-pressed={activeObject === "clock"}
          onClick={() => onActivate("clock")}
          onMouseEnter={() => onHoverChange("clock")}
          onMouseLeave={() => onHoverChange(null)}
          onFocus={() => onFocusChange("clock")}
          onBlur={() => onFocusChange(null)}
        >
          <span className="ep-world-obj__inner">
            <svg viewBox="0 0 160 176" fill="none" focusable="false">
              <defs>
                <radialGradient id="ep-clock-dial-grad" cx="42%" cy="34%" r="70%">
                  <stop offset="0%" stopColor="#fffaf0" />
                  <stop offset="70%" stopColor="#f7eed3" />
                  <stop offset="100%" stopColor="#e8dec0" />
                </radialGradient>
              </defs>

              {/* Top hanging cord / string holding the pocket watch from the top edge */}
              <g className="ep-clock-string" aria-hidden="true">
                <path
                  d="M 80 4 Q 78.6 -52 80.4 -112 Q 81.2 -148 80 -188"
                  stroke="#111110"
                  strokeWidth="1.65"
                  strokeLinecap="round"
                  fill="none"
                />
                <path
                  d="M 81.5 2 Q 80.2 -54 81.8 -112 Q 82.4 -148 81.4 -188"
                  stroke="#9c9279"
                  strokeWidth="0.7"
                  strokeDasharray="4 6"
                  strokeLinecap="round"
                  opacity="0.55"
                  fill="none"
                />
                {/* Hand-tied string knot gripping the watch bow */}
                <path
                  d="M 75.5 5.5 C 77.5 1.5 82.5 1.5 84.5 5.5 C 82 7.5 78 7.5 75.5 5.5 Z"
                  fill="#111110"
                />
                <circle cx="80" cy="4.2" r="2.2" fill="#cf4a26" stroke="#111110" strokeWidth="1.1" />
              </g>

              {/* Top pocket-watch articulated bow ring, collar & knurled winding crown */}
              <g className="ep-clock-crown">
                <path
                  d="M 65 25 C 63 11 71 4 80 4 C 89 4 97 11 95 25"
                  stroke="#111110"
                  strokeWidth="3.6"
                  strokeLinecap="round"
                  fill="none"
                />
                <path
                  d="M 68 24 C 66.5 13 73 7.5 80 7.5 C 87 7.5 93.5 13 92 24"
                  stroke="#f5ecd2"
                  strokeWidth="0.9"
                  strokeLinecap="round"
                  opacity="0.65"
                  fill="none"
                />
                {/* Stem neck & fluted crown */}
                <rect x="74.5" y="23" width="11" height="10" rx="1.8" fill="#111110" />
                <rect x="70.5" y="16" width="19" height="8" rx="3" fill="#111110" />
                <g stroke="#e6dcc0" strokeWidth="1" opacity="0.7">
                  <line x1="74" y1="17.5" x2="74" y2="22.5" />
                  <line x1="77" y1="17.5" x2="77" y2="22.5" />
                  <line x1="80" y1="17.5" x2="80" y2="22.5" />
                  <line x1="83" y1="17.5" x2="83" y2="22.5" />
                  <line x1="86" y1="17.5" x2="86" y2="22.5" />
                </g>
                <circle cx="80" cy="27.5" r="2.1" fill="#cf4a26" />
              </g>

              {/* Soft grounded shadow & stepped outer case */}
              <circle cx="82.5" cy="95.5" r="58" fill="#111110" opacity="0.12" />
              <circle cx="80" cy="91" r="58" fill="#111110" />
              {/* Outer metallic rim bevel */}
              <circle cx="80" cy="91" r="54.5" stroke="#dfd5bc" strokeWidth="1.2" opacity="0.48" />
              <circle cx="80" cy="91" r="51.5" fill="#d9d0ba" stroke="#111110" strokeWidth="1.2" />
              {/* Crisp bezel step & cream enamel dial */}
              <circle cx="80" cy="91" r="47.2" fill="url(#ep-clock-dial-grad)" stroke="#111110" strokeWidth="2.1" />
              <circle cx="80" cy="91" r="44.2" stroke="#111110" strokeWidth="0.75" opacity="0.45" />
              <circle cx="80" cy="91" r="35.5" stroke="#9e947d" strokeWidth="0.7" opacity="0.55" />

              {/* 60-tick outer railway minute track + 12 bold hour indices */}
              <g stroke="#111110" strokeLinecap="round">
                {Array.from({ length: 60 }, (_, idx) => {
                  const angle = idx * 6;
                  const isCardinal = idx % 15 === 0;
                  const isHour = idx % 5 === 0;
                  const innerR = isCardinal ? 38.2 : isHour ? 39.8 : 41.8;
                  const outerR = 44.1;
                  return (
                    <line
                      key={idx}
                      x1={80}
                      y1={91 - outerR}
                      x2={80}
                      y2={91 - innerR}
                      strokeWidth={isCardinal ? 2.2 : isHour ? 1.55 : 0.75}
                      opacity={isHour ? 0.95 : 0.55}
                      transform={`rotate(${angle} 80 91)`}
                    />
                  );
                })}
              </g>

              {/* Roman cardinal numerals */}
              <g
                fill="#111110"
                fontFamily="var(--font-reading)"
                fontSize="6.8"
                fontWeight="700"
                textAnchor="middle"
                dominantBaseline="central"
              >
                <text x="80" y="59.5" letterSpacing="-0.4">XII</text>
                <text x="111.5" y="91.2">III</text>
                <text x="80" y="122.8">VI</text>
                <text x="48.5" y="91.2">IX</text>
              </g>

              {/* Delicate recessed small-seconds / balance sub-dial at 6 o'clock */}
              <g opacity="0.88">
                <circle cx="80" cy="107.5" r="8.8" fill="#efe4c6" stroke="#111110" strokeWidth="0.95" />
                <circle cx="80" cy="107.5" r="6.8" stroke="#9e947d" strokeWidth="0.5" strokeDasharray="1.2 1.6" />
                <line x1="80" y1="107.5" x2="83.8" y2="102.8" stroke="#cf4a26" strokeWidth="1.1" strokeLinecap="round" />
                <circle cx="80" cy="107.5" r="1.2" fill="#111110" />
              </g>

              {/* Curved upper dial emblem */}
              <path d="M 73 72 Q 80 68.5 87 72" stroke="#111110" strokeWidth="0.85" opacity="0.55" strokeLinecap="round" />
              <circle cx="80" cy="67.2" r="1.1" fill="#cf4a26" opacity="0.85" />

              {/* Hour Hand (Ornate Breguet-style pierced spade) */}
              <g className="ep-clock-hand-group" style={hourStyle}>
                <path d="M 80 96 L 78.2 76 L 79.4 61.5 L 80 58.5 L 80.6 61.5 L 81.8 76 Z" fill="#111110" />
                <circle cx="80" cy="71" r="3" fill="#f7eed3" stroke="#111110" strokeWidth="1.35" />
              </g>

              {/* Minute Hand (Sleek tapered Breguet needle) */}
              <g className="ep-clock-hand-group" style={minuteStyle}>
                <path d="M 80 97 L 78.5 66 L 79.6 49.5 L 80 46.5 L 80.4 49.5 L 81.5 66 Z" fill="#111110" />
                <circle cx="80" cy="60.5" r="2.2" fill="#f7eed3" stroke="#111110" strokeWidth="1.1" />
              </g>

              {/* Terracotta Counterbalanced Sweep Second Hand */}
              <g className="ep-clock-hand-group" style={secondStyle}>
                <line x1="80" y1="104" x2="80" y2="46.5" stroke="#cf4a26" strokeWidth="1.45" strokeLinecap="round" />
                <circle cx="80" cy="100.5" r="2.2" fill="#cf4a26" />
              </g>

              {/* Center jewel arbor cap */}
              <circle cx="80" cy="91" r="3.6" fill="#111110" />
              <circle cx="80" cy="91" r="1.5" fill="#cf4a26" />

              {/* Subtle curved watch crystal highlight */}
              <path
                d="M 48 66 C 57 52 74 47 92 50"
                stroke="#ffffff"
                strokeWidth="1.7"
                strokeLinecap="round"
                opacity="0.45"
              />
            </svg>
          </span>
        </button>

        {/* E. Floating Handwritten Notes with Terracotta Backing (Mid-Right) */}
        <button
          type="button"
          className={`ep-world-obj ep-world-obj--notes ${isLit("notes") ? "is-active" : ""}`}
          aria-label={`Handwritten notes — ${currentNote}`}
          aria-pressed={activeObject === "notes"}
          onClick={() => onActivate("notes")}
          onMouseEnter={() => onHoverChange("notes")}
          onMouseLeave={() => onHoverChange(null)}
          onFocus={() => onFocusChange("notes")}
          onBlur={() => onFocusChange(null)}
        >
          <span className="ep-world-obj__inner">
            <svg viewBox="0 0 185 170" fill="none" focusable="false">
              {/* Shadowed terracotta torn backing sheet */}
              <path
                className="ep-notes-back"
                d="M 68 38 L 138 14 L 154 34 L 146 58 L 157 86 L 144 108 L 150 132 L 76 154 L 62 128 Z"
                fill="#cf4a26"
                opacity="0.92"
              />
              {/* Front tilted cream letter sheet */}
              <g className="ep-notes-front">
                <path
                  d="M 24 44 L 106 18 L 116 34 L 128 66 L 139 98 L 144 114 L 64 148 L 48 126 L 37 92 L 24 58 Z"
                  fill="#f8eed3"
                  stroke="#d5c6a3"
                  strokeWidth="1.2"
                />
                {/* Calligraphic squiggle lines */}
                <g className="ep-notes-squiggles" stroke="#111110" strokeWidth="1.5" strokeLinecap="round">
                  <path d="M 42 52 C 56 44 74 44 92 36" />
                  <path d="M 48 66 C 64 57 80 57 98 49" />
                  <path d="M 54 80 C 70 72 86 71 104 64" />
                  <path d="M 59 95 C 74 88 92 86 110 78" />
                  <path d="M 65 109 C 80 102 95 100 112 93" />
                </g>
              </g>
            </svg>
            <span className="ep-notes-reveal" aria-live="polite">
              {currentNote}
            </span>
          </span>
        </button>

        {/* E2. Falling Philosophical Sheet / Document (Slipping from Character's Hand) */}
        <button
          type="button"
          className={`ep-world-obj ep-world-obj--document ${isLit("document") ? "is-active" : ""}`}
          aria-label="Philosophical sheet — Let go"
          aria-pressed={activeObject === "document"}
          onClick={() => onActivate("document")}
          onMouseEnter={() => onHoverChange("document")}
          onMouseLeave={() => onHoverChange(null)}
          onFocus={() => onFocusChange("document")}
          onBlur={() => onFocusChange(null)}
        >
          <span className="ep-world-obj__inner">
            <svg viewBox="0 0 165 154" fill="none" focusable="false">
              {/* Soft distant ground shadow while paper floats mid-fall */}
              <ellipse className="ep-doc-shadow" cx="84" cy="142" rx="34" ry="4.5" fill="#d9cfba" opacity="0.42" />

              {/* Delicate curved drift trails suggesting it slipped downward from the character's fingers */}
              <g className="ep-doc-trails" strokeLinecap="round" fill="none">
                <path
                  d="M 118 2 C 122 14 114 23 108 32"
                  stroke="#111110"
                  strokeWidth="1.25"
                  strokeDasharray="3 4.5"
                  opacity="0.44"
                />
                <path
                  d="M 134 10 C 138 22 132 32 125 40"
                  stroke="#cf4a26"
                  strokeWidth="1.25"
                  strokeDasharray="2.5 4"
                  opacity="0.52"
                />
              </g>

              <g className="ep-doc-sheet">
                <path
                  d="M 28 38 L 106 20 L 138 100 L 58 128 Z"
                  fill="#f7edd1"
                  stroke="#111110"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
                {/* Corner curl accent */}
                <path d="M 48 124 L 58 128 L 63 118" stroke="#111110" strokeWidth="1.2" opacity="0.55" />
                {/* Handwritten "let go" text across the tilted sheet */}
                <text
                  x="81"
                  y="73"
                  textAnchor="middle"
                  dominantBaseline="central"
                  transform="rotate(-15 81 73)"
                  fill="#111110"
                  fontFamily="var(--font-reading)"
                  fontStyle="italic"
                  fontWeight="600"
                  fontSize="23"
                  letterSpacing="-0.02em"
                >
                  let go
                </text>
                {/* Animated terracotta underline revealed on hover */}
                <path
                  className="ep-doc-underline"
                  d="M 54 88 Q 84 79 112 73"
                  stroke="#cf4a26"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                />
              </g>
            </svg>
          </span>
        </button>

      </div>

      {/* Bottom Torn-Paper Tagline Strip — Exact Wording Preserved */}
      <div className="ep-torn-tagline-wrap">
        <div className="ep-torn-tagline">
          <svg
            className="ep-torn-tagline__paper"
            viewBox="0 0 760 112"
            preserveAspectRatio="none"
            aria-hidden="true"
            focusable="false"
          >
            <path
              d="M 14 22 L 48 16 L 86 21 L 136 14 L 182 19 L 236 13 L 288 18 L 348 11 L 408 17 L 468 12 L 528 18 L 584 13 L 642 19 L 694 14 L 744 21 L 751 44 L 742 66 L 748 91 L 698 96 L 648 91 L 592 98 L 534 92 L 478 97 L 418 91 L 358 98 L 298 92 L 242 97 L 184 91 L 128 98 L 74 92 L 24 96 L 16 72 L 9 48 Z"
              fill="#f9eed2"
              stroke="#dfcfab"
              strokeWidth="1.2"
              filter="url(#ep-paper-speckle)"
            />
          </svg>

          <h1 className="ep-torn-tagline__text">
            A space for{" "}
            <span className="ep-torn-tagline__accent">
              thoughts, stories and perspectives.
              <svg
                className="ep-torn-tagline__underline"
                viewBox="0 0 420 16"
                preserveAspectRatio="none"
                aria-hidden="true"
                focusable="false"
              >
                <path
                  d="M 4 11 Q 145 3 295 8 Q 368 10 416 4"
                  stroke="#cf4a26"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  fill="none"
                />
              </svg>
            </span>
          </h1>
        </div>
      </div>
    </div>
  );
}
