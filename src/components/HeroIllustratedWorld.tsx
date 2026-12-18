export const PHILOSOPHICAL_NOTES = [
  "Why do we compare?",
  "What makes us happy?",
  "Can we control everything?",
  "What does it mean to live well?",
] as const;

export interface HeroNotesArtProps {
  isActive: boolean;
  isPinned: boolean;
  noteIndex: number;
  onActivate: () => void;
  onHoverChange: (hovered: boolean) => void;
  onFocusChange: (focused: boolean) => void;
}

export function HeroNotesArt({
  isActive,
  isPinned,
  noteIndex,
  onActivate,
  onHoverChange,
  onFocusChange,
}: HeroNotesArtProps) {
  const currentNote = PHILOSOPHICAL_NOTES[noteIndex % PHILOSOPHICAL_NOTES.length];

  return (
    <button
      type="button"
      className={`ep-world-obj ep-world-obj--notes ep-hero-notes ${isActive ? "is-active" : ""}`}
      aria-label={`Handwritten notes — ${currentNote}`}
      aria-pressed={isPinned}
      onClick={onActivate}
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
      onFocus={() => onFocusChange(true)}
      onBlur={() => onFocusChange(false)}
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
          {/* Front tilted light-cream letter sheet */}
          <g className="ep-notes-front">
            <path
              d="M 24 44 L 106 18 L 116 34 L 128 66 L 139 98 L 144 114 L 64 148 L 48 126 L 37 92 L 24 58 Z"
              fill="#fffdf7"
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
  );
}

export interface HeroIllustratedWorldProps {
  isActive: boolean;
  onActivate: () => void;
  onHoverChange: (hovered: boolean) => void;
  onFocusChange: (focused: boolean) => void;
}

export function HeroIllustratedWorld({
  isActive,
  onActivate,
  onHoverChange,
  onFocusChange,
}: HeroIllustratedWorldProps) {
  return (
    <button
      type="button"
      className={`ep-world-obj ep-world-obj--document ep-hero-letgo ${isActive ? "is-active" : ""}`}
      aria-label="Let go"
      aria-pressed={isActive}
      onClick={onActivate}
      onMouseEnter={() => onHoverChange(true)}
      onMouseLeave={() => onHoverChange(false)}
      onFocus={() => onFocusChange(true)}
      onBlur={() => onFocusChange(false)}
    >
      <span className="ep-world-obj__inner">
        <svg viewBox="0 0 92 92" fill="none" focusable="false">
          <g className="ep-doc-sheet">
            <path
              d="M 12 20 L 66 8 L 80 70 L 26 84 Z"
              fill="#f7edd1"
              stroke="#111110"
              strokeWidth="1.35"
              strokeLinejoin="round"
            />
            <text
              x="46"
              y="46"
              textAnchor="middle"
              dominantBaseline="central"
              transform="rotate(-14 46 46)"
              fill="#111110"
              fontFamily="var(--font-sans)"
              fontWeight="500"
              fontSize="14.5"
              letterSpacing="-0.02em"
            >
              let go
            </text>
            <path
              className="ep-doc-underline"
              d="M 27 59 Q 47 54 66 50"
              stroke="#cf4a26"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </g>
        </svg>
      </span>
    </button>
  );
}
