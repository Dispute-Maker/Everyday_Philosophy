import type { PostSummary } from "../types";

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

const CANONICAL_TOPIC_TONES: Record<string, string> = {
  "everyday-life": "terracotta",
  "choices-freedom": "indigo",
  "relationships-people": "plum",
  "happiness-emotions": "amber",
  "identity-self": "sage",
  "purpose-growth": "moss",
  observations: "teal",
  "open-questions": "bronze",
};

const TOPIC_TONE_POOL = [
  "terracotta",
  "indigo",
  "plum",
  "amber",
  "sage",
  "moss",
  "teal",
  "bronze",
] as const;

export function getTopicToneKey(slug?: string | null): string {
  const normalized = (slug || "").trim().toLowerCase();
  if (!normalized) return "terracotta";
  if (CANONICAL_TOPIC_TONES[normalized]) {
    return CANONICAL_TOPIC_TONES[normalized];
  }
  let hash = 0;
  for (let i = 0; i < normalized.length; i += 1) {
    hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
  }
  return TOPIC_TONE_POOL[hash % TOPIC_TONE_POOL.length];
}

