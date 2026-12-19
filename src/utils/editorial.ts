import type { PostSummary } from "../types";
import everydayLifeImg from "../assets/images/emotion_everyday_life_1797483584162.jpg";
import relationshipsImg from "../assets/images/emotion_relationships_1797483582501.jpg";
import humanBehaviourImg from "../assets/images/emotion_human_behaviour_1797483582997.jpg";
import happinessPurposeImg from "../assets/images/emotion_happiness_purpose_1797483584892.jpg";
import growthImg from "../assets/images/emotion_growth_1797483583934.jpg";
import reflectionsImg from "../assets/images/emotion_reflections_1797483586120.jpg";

export interface CanonicalThemeDefinition {
  slug: string;
  label: string;
  description: string;
  tone: string;
  image: string;
  alt: string;
  objectPosition?: string;
}

export const CANONICAL_THEMES: CanonicalThemeDefinition[] = [
  {
    slug: "everyday-life",
    label: "Everyday Life",
    description:
      "Ordinary routines, mornings, attention, and the quiet texture of daily hours.",
    tone: "terracotta",
    image: everydayLifeImg,
    alt: "Thoughtful person resting their chin on one hand beside a plain mug at a worn kitchen table on an overcast morning.",
    objectPosition: "center 22%",
  },
  {
    slug: "relationships",
    label: "Relationships",
    description:
      "Friendship, listening, honest repair, solitude, and understanding one another.",
    tone: "indigo",
    image: relationshipsImg,
    alt: "Two people in an earnest, vulnerable conversation across a dimly lit diner booth table.",
    objectPosition: "center 24%",
  },
  {
    slug: "human-behaviour",
    label: "Human Behaviour",
    description:
      "Choices, habits, attention, social scoreboards, and why we act the way we do.",
    tone: "plum",
    image: humanBehaviourImg,
    alt: "Calm introspective person standing still at a city crosswalk while blurred commuters rush past on both sides.",
    objectPosition: "center 28%",
  },
  {
    slug: "happiness-purpose",
    label: "Happiness & Purpose",
    description:
      "Contentment, meaning, small rituals, craft, and what sustains a good life.",
    tone: "amber",
    image: happinessPurposeImg,
    alt: "Potter in a clay-dusted apron pausing in a sunlit workshop with quiet pride over a handmade ceramic bowl.",
    objectPosition: "center 20%",
  },
  {
    slug: "growth",
    label: "Growth",
    description:
      "Patience, changing your mind, clumsy beginnings, and honoring the next mile.",
    tone: "sage",
    image: growthImg,
    alt: "Exhausted trail runner resting briefly on cold stone hillside steps in mist with quiet determination.",
    objectPosition: "center 22%",
  },
  {
    slug: "reflections",
    label: "Reflections",
    description:
      "Inner life, unhurried questions, slow reading, and sitting with uncertainty.",
    tone: "teal",
    image: reflectionsImg,
    alt: "Person resting their temple near a rain-streaked window at twilight glow in deep quiet reflection.",
    objectPosition: "center 24%",
  },
];

const LEGACY_THEME_SLUG_MAP: Record<string, string> = {
  "everyday-life": "everyday-life",
  "relationships": "relationships",
  "relationships-people": "relationships",
  "human-behaviour": "human-behaviour",
  "human-behavior": "human-behaviour",
  "choices-freedom": "human-behaviour",
  observations: "human-behaviour",
  "happiness-purpose": "happiness-purpose",
  "happiness-emotions": "happiness-purpose",
  growth: "growth",
  "purpose-growth": "growth",
  reflections: "reflections",
  "identity-self": "reflections",
  "open-questions": "reflections",
};

export function resolveCanonicalThemeSlug(slug?: string | null): string {
  const normalized = (slug || "").trim().toLowerCase();
  if (!normalized) return "reflections";
  return LEGACY_THEME_SLUG_MAP[normalized] || "reflections";
}

export function cleanProseText(body: string | undefined): string {
  if (typeof body !== "string") return "";
  return body
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(
      (line) =>
        line && !/^#{1,4}\s+/.test(line) && !/^(\*\s*\*\s*\*|-{3,})$/.test(line)
    )
    .map((line) => line.replace(/^>\s*/, ""))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

export function getStoryExcerpt(
  story: Pick<PostSummary, "excerpt" | "body">,
  maxLen: number
): string {
  if (typeof story.excerpt === "string" && story.excerpt.trim()) {
    const explicit = story.excerpt.trim();
    if (explicit.length <= maxLen) return explicit;
    const clipped = explicit.slice(0, maxLen);
    const lastSpace = clipped.lastIndexOf(" ");
    return (
      (lastSpace > maxLen * 0.6 ? clipped.slice(0, lastSpace) : clipped).trim() +
      "…"
    );
  }
  const normalized = cleanProseText(story.body);
  if (!normalized) return "";
  if (normalized.length <= maxLen) return normalized;
  const clipped = normalized.slice(0, maxLen);
  const lastSpace = clipped.lastIndexOf(" ");
  return (
    (lastSpace > maxLen * 0.6 ? clipped.slice(0, lastSpace) : clipped).trim() +
    "…"
  );
}

export function formatShortDate(dateValue?: string | null): string | null {
  if (!dateValue) return null;
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatLongDate(dateValue?: string | null): string | null {
  if (!dateValue) return null;
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

export function formatMemberSince(dateValue?: string | null): string | null {
  if (!dateValue) return null;
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
}

export function estimateReadingTime(body?: string): string | null {
  if (typeof body !== "string") return null;
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  if (words === 0) return null;
  return `${Math.max(1, Math.ceil(words / 200))} min read`;
}

export function getWordAndParagraphMetrics(body: string) {
  const trimmed = body.trim();
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  const paragraphs = trimmed
    ? trimmed
        .replace(/\r\n/g, "\n")
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean).length
    : 0;
  const minutes = words > 0 ? Math.max(1, Math.ceil(words / 200)) : 0;
  return { words, paragraphs, minutes };
}

export function getMonogram(title?: string): string {
  if (typeof title === "string") {
    const match = title.trim().match(/[A-Za-z0-9]/);
    if (match) return match[0].toUpperCase();
  }
  return "E";
}

export function getPostAuthorDisplayName(
  story: Pick<PostSummary, "displayAuthorName" | "createdBy">
): string {
  if (story.displayAuthorName && story.displayAuthorName.trim()) {
    return story.displayAuthorName.trim();
  }
  if (story.createdBy?.displayAuthorName && story.createdBy.displayAuthorName.trim()) {
    return story.createdBy.displayAuthorName.trim();
  }
  if (story.createdBy?.fullName && story.createdBy.fullName.trim()) {
    return story.createdBy.fullName.trim();
  }
  return "Former Writer";
}

export interface ProseBlock {
  type: "divider" | "heading" | "quote" | "paragraph";
  text?: string;
  lines?: string[];
  isLead?: boolean;
}

const DIVIDER_LINE_RE = /^(\*\s*\*\s*\*|-{3,})$/;
const HEADING_LINE_RE = /^(#{1,4})\s+(.+)$/;
const QUOTE_LINE_RE = /^>\s*(.*)$/;

export function parseProseBlocks(body?: string): ProseBlock[] {
  if (typeof body !== "string") return [];
  const lines = body.replace(/\r\n/g, "\n").split("\n");

  const blocks: ProseBlock[] = [];
  let paragraphLines: string[] = [];
  let quoteLines: string[] = [];
  let seenFirstParagraph = false;

  function flushParagraph() {
    if (paragraphLines.length === 0) return;
    const text = paragraphLines.join(" ").trim();
    if (text) {
      const isLead = !seenFirstParagraph && text.length >= 90;
      if (!seenFirstParagraph) seenFirstParagraph = true;
      blocks.push({ type: "paragraph", lines: [...paragraphLines], isLead });
    }
    paragraphLines = [];
  }

  function flushQuote() {
    if (quoteLines.length === 0) return;
    const quoteText = quoteLines.filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
    if (quoteText) {
      blocks.push({ type: "quote", text: quoteText });
    }
    quoteLines = [];
  }

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (!trimmed) {
      flushParagraph();
      flushQuote();
      continue;
    }

    if (DIVIDER_LINE_RE.test(trimmed)) {
      flushParagraph();
      flushQuote();
      blocks.push({ type: "divider" });
      continue;
    }

    const headingMatch = trimmed.match(HEADING_LINE_RE);
    if (headingMatch) {
      flushParagraph();
      flushQuote();
      blocks.push({ type: "heading", text: headingMatch[2].trim() });
      continue;
    }

    const quoteMatch = trimmed.match(QUOTE_LINE_RE);
    if (quoteMatch) {
      flushParagraph();
      quoteLines.push(quoteMatch[1].trim());
      continue;
    }

    flushQuote();
    paragraphLines.push(trimmed);
  }

  flushParagraph();
  flushQuote();
  return blocks;
}

export type EditorFormatType = "heading" | "quote" | "divider";

export interface EditorActiveFormats {
  heading: boolean;
  quote: boolean;
  divider: boolean;
}

export interface EditorFormatResult {
  nextBody: string;
  selectionStart: number;
  selectionEnd: number;
}

function getLineSpan(body: string, selectionStart: number, selectionEnd: number) {
  const safeStart = Math.max(0, Math.min(selectionStart, body.length));
  const safeEnd = Math.max(safeStart, Math.min(selectionEnd, body.length));
  const lineStart =
    safeStart === 0 ? 0 : body.lastIndexOf("\n", safeStart - 1) + 1;
  const endProbe =
    safeEnd > safeStart && body[safeEnd - 1] === "\n" ? safeEnd - 1 : safeEnd;
  const rawLineEnd = body.indexOf("\n", endProbe);
  const lineEnd = rawLineEnd === -1 ? body.length : rawLineEnd;
  return { safeStart, safeEnd, lineStart, lineEnd };
}

export function getActiveFormatsAtSelection(
  body: string,
  selectionStart: number,
  selectionEnd: number
): EditorActiveFormats {
  const { lineStart, lineEnd } = getLineSpan(body, selectionStart, selectionEnd);
  const lines = body.slice(lineStart, lineEnd).split("\n");
  const nonEmpty = lines.filter((line) => line.trim().length > 0);
  if (nonEmpty.length === 0) {
    return { heading: false, quote: false, divider: false };
  }

  const heading =
    nonEmpty.length === 1 && /^#{1,4}(?:\s|$)/.test(nonEmpty[0].trimStart());
  const quote = nonEmpty.every((line) => line.trimStart().startsWith(">"));
  const divider =
    nonEmpty.length === 1 && DIVIDER_LINE_RE.test(nonEmpty[0].trim());

  return { heading, quote, divider };
}

export function applyEditorFormatting(
  body: string,
  selectionStart: number,
  selectionEnd: number,
  type: EditorFormatType
): EditorFormatResult {
  const { safeStart, safeEnd, lineStart, lineEnd } = getLineSpan(
    body,
    selectionStart,
    selectionEnd
  );
  const beforeLines = body.slice(0, lineStart);
  const touchedBlock = body.slice(lineStart, lineEnd);
  const afterLines = body.slice(lineEnd);
  const lines = touchedBlock.split("\n");

  if (type === "heading") {
    const hasContent = lines.some((line) => line.trim().length > 0);
    if (!hasContent && safeStart === safeEnd) {
      const placeholder = "Subheading";
      const inserted = `## ${placeholder}`;
      const nextBody = `${beforeLines}${inserted}${afterLines}`;
      const selStart = lineStart + 3;
      return {
        nextBody,
        selectionStart: selStart,
        selectionEnd: selStart + placeholder.length,
      };
    }

    const nonEmpty = lines.filter((line) => line.trim().length > 0);
    const allHeadings =
      nonEmpty.length > 0 &&
      nonEmpty.every((line) => /^#{1,4}(?:\s|$)/.test(line.trimStart()));

    let firstDelta = 0;
    const transformed = lines
      .map((line, index) => {
        const trimmedStart = line.trimStart();
        if (!trimmedStart) return line;
        let nextLine: string;
        if (allHeadings) {
          nextLine = trimmedStart.replace(/^#{1,4}\s*/, "");
        } else {
          const stripped = trimmedStart
            .replace(/^#{1,4}\s*/, "")
            .replace(/^>\s*/, "");
          nextLine = `## ${stripped}`;
        }
        if (index === 0) {
          firstDelta = nextLine.length - line.length;
        }
        return nextLine;
      })
      .join("\n");

    const nextBody = `${beforeLines}${transformed}${afterLines}`;
    if (safeStart === safeEnd && lines.length === 1) {
      const caret = Math.max(
        lineStart,
        Math.min(lineStart + transformed.length, safeStart + firstDelta)
      );
      return { nextBody, selectionStart: caret, selectionEnd: caret };
    }
    return {
      nextBody,
      selectionStart: lineStart,
      selectionEnd: lineStart + transformed.length,
    };
  }

  if (type === "quote") {
    const hasContent = lines.some((line) => line.trim().length > 0);
    if (!hasContent && safeStart === safeEnd) {
      const placeholder = "A thought worth lingering on";
      const inserted = `> ${placeholder}`;
      const nextBody = `${beforeLines}${inserted}${afterLines}`;
      const selStart = lineStart + 2;
      return {
        nextBody,
        selectionStart: selStart,
        selectionEnd: selStart + placeholder.length,
      };
    }

    const nonEmpty = lines.filter((line) => line.trim().length > 0);
    const allQuoted =
      nonEmpty.length > 0 &&
      nonEmpty.every((line) => line.trimStart().startsWith(">"));

    let firstDelta = 0;
    const transformed = lines
      .map((line, index) => {
        const trimmedStart = line.trimStart();
        if (!trimmedStart) return line;
        let nextLine: string;
        if (allQuoted) {
          nextLine = trimmedStart.replace(/^>\s?/, "");
        } else {
          const stripped = trimmedStart.replace(/^#{1,4}\s*/, "");
          nextLine = `> ${stripped}`;
        }
        if (index === 0) {
          firstDelta = nextLine.length - line.length;
        }
        return nextLine;
      })
      .join("\n");

    const nextBody = `${beforeLines}${transformed}${afterLines}`;
    if (safeStart === safeEnd && lines.length === 1) {
      const caret = Math.max(
        lineStart,
        Math.min(lineStart + transformed.length, safeStart + firstDelta)
      );
      return { nextBody, selectionStart: caret, selectionEnd: caret };
    }
    return {
      nextBody,
      selectionStart: lineStart,
      selectionEnd: lineStart + transformed.length,
    };
  }

  // Divider ("---")
  if (lines.length === 1 && DIVIDER_LINE_RE.test(touchedBlock.trim())) {
    const cleanBefore = beforeLines.replace(/\n+$/, "");
    const cleanAfter = afterLines.replace(/^\n+/, "");
    const joiner = cleanBefore && cleanAfter ? "\n\n" : "";
    const nextBody = `${cleanBefore}${joiner}${cleanAfter}`;
    const caret = cleanBefore.length + joiner.length;
    return { nextBody, selectionStart: caret, selectionEnd: caret };
  }

  const isCurrentLineEmpty = lines.length === 1 && touchedBlock.trim() === "";
  if (isCurrentLineEmpty) {
    const trimmedBefore = beforeLines.replace(/[ \t]+$/, "");
    const hasContentBefore = trimmedBefore.trim().length > 0;
    const leadingPrefix = !hasContentBefore
      ? ""
      : trimmedBefore.endsWith("\n\n")
      ? trimmedBefore
      : trimmedBefore.endsWith("\n")
      ? `${trimmedBefore}\n`
      : `${trimmedBefore}\n\n`;

    const trimmedAfter = afterLines.replace(/^[ \t]+/, "");
    let afterRest = trimmedAfter;
    if (trimmedAfter.trim().length > 0) {
      afterRest = trimmedAfter.startsWith("\n\n")
        ? trimmedAfter
        : trimmedAfter.startsWith("\n")
        ? `\n${trimmedAfter}`
        : `\n\n${trimmedAfter}`;
    } else {
      afterRest = "\n\n";
    }

    const nextBody = `${leadingPrefix}---${afterRest}`;
    const caret = leadingPrefix.length + 3 + (trimmedAfter.trim().length > 0 ? 2 : 2);
    return {
      nextBody,
      selectionStart: Math.min(caret, nextBody.length),
      selectionEnd: Math.min(caret, nextBody.length),
    };
  }

  const beforeCursor = body.slice(0, safeStart).replace(/[ \t]+$/, "");
  const afterCursor = body.slice(safeEnd).replace(/^[ \t]+/, "");
  const prefix =
    beforeCursor.trim().length === 0
      ? ""
      : beforeCursor.endsWith("\n\n")
      ? ""
      : beforeCursor.endsWith("\n")
      ? "\n"
      : "\n\n";
  const suffix =
    afterCursor.trim().length === 0
      ? "\n\n"
      : afterCursor.startsWith("\n\n")
      ? ""
      : afterCursor.startsWith("\n")
      ? "\n"
      : "\n\n";

  const nextBefore = beforeCursor.trim().length === 0 ? "" : `${beforeCursor}${prefix}`;
  const nextBody = `${nextBefore}---${suffix}${afterCursor}`;
  const caret = nextBefore.length + 3 + 2;
  return {
    nextBody,
    selectionStart: Math.min(caret, nextBody.length),
    selectionEnd: Math.min(caret, nextBody.length),
  };
}

export function sanitizeNextPath(raw: string | null, fallback = "/explore"): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\")
  ) {
    return fallback;
  }
  if (
    trimmed.startsWith("/user/signin") ||
    trimmed.startsWith("/user/signup") ||
    trimmed.startsWith("/user/logout")
  ) {
    return fallback;
  }
  return trimmed;
}

export function getTopicToneKey(slug?: string | null): string {
  const canonicalSlug = resolveCanonicalThemeSlug(slug);
  const found = CANONICAL_THEMES.find((t) => t.slug === canonicalSlug);
  return found ? found.tone : "terracotta";
}

export interface ThemeArtwork {
  src: string;
  alt: string;
  objectPosition?: string;
}

export function getThemeArtwork(
  slug?: string | null,
  label?: string
): ThemeArtwork {
  const canonicalSlug = resolveCanonicalThemeSlug(slug);
  const found =
    CANONICAL_THEMES.find((t) => t.slug === canonicalSlug) ||
    CANONICAL_THEMES[0];
  return {
    src: found.image,
    alt: label ? `${label} — ${found.alt}` : found.alt,
    objectPosition: found.objectPosition || "center 25%",
  };
}

export async function copyOrSharePost(
  path: string,
  title: string
): Promise<"shared" | "copied" | "failed"> {
  const shareUrl =
    typeof window !== "undefined"
      ? new URL(path, window.location.origin).toString()
      : path;

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({ title, url: shareUrl });
      return "shared";
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return "failed";
      }
    }
  }

  if (
    typeof navigator !== "undefined" &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(shareUrl);
      return "copied";
    } catch {
      // Fallback below
    }
  }

  if (typeof document !== "undefined") {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = shareUrl;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const copied = document.execCommand("copy");
      document.body.removeChild(textarea);
      if (copied) return "copied";
    } catch {
      return "failed";
    }
  }

  return "failed";
}
