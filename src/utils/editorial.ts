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
        line && !/^#{1,4}\s+/.test(line) && !/^(\*\s*\*\s*\*|---)$/.test(line)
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
  story: Pick<PostSummary, "displayAuthorName" | "authorIdentity" | "createdBy">
): string {
  if (story.displayAuthorName && story.displayAuthorName.trim()) {
    return story.displayAuthorName.trim();
  }
  if (
    story.authorIdentity === "pen" &&
    story.createdBy?.penName &&
    story.createdBy.penName.trim()
  ) {
    return story.createdBy.penName.trim();
  }
  return story.createdBy?.fullName || "Everyday Philosophy Writer";
}

export interface ProseBlock {
  type: "divider" | "heading" | "quote" | "paragraph";
  text?: string;
  lines?: string[];
  isLead?: boolean;
}

export function parseProseBlocks(body?: string): ProseBlock[] {
  if (typeof body !== "string") return [];
  const rawBlocks = body
    .replace(/\r\n/g, "\n")
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean);

  let seenFirstParagraph = false;
  return rawBlocks.map((block) => {
    if (/^(\*\s*\*\s*\*|---)$/.test(block)) {
      return { type: "divider" };
    }
    if (/^##\s+/.test(block)) {
      return { type: "heading", text: block.replace(/^##\s+/, "").trim() };
    }
    if (/^>\s+/.test(block)) {
      const quoteText = block
        .split("\n")
        .map((line) => line.replace(/^>\s*/, "").trim())
        .join(" ");
      return { type: "quote", text: quoteText };
    }
    const isLead = !seenFirstParagraph && block.length >= 90;
    if (!seenFirstParagraph) seenFirstParagraph = true;
    return { type: "paragraph", lines: block.split("\n"), isLead };
  });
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
      return "failed";
    }
  }

  return "failed";
}
