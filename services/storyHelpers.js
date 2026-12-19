const MAX_TOPIC_LENGTH = 40;
const MAX_TAG_LENGTH = 30;
const MAX_TAGS_PER_STORY = 5;

const CANONICAL_THEMES = [
  {
    slug: "everyday-life",
    label: "Everyday Life",
    tone: "terracotta",
    description:
      "Ordinary routines, mornings, attention, and the quiet texture of daily hours.",
  },
  {
    slug: "relationships",
    label: "Relationships",
    tone: "indigo",
    description:
      "Friendship, listening, honest repair, solitude, and understanding one another.",
  },
  {
    slug: "human-behaviour",
    label: "Human Behaviour",
    tone: "plum",
    description:
      "Choices, habits, attention, social scoreboards, and why we act the way we do.",
  },
  {
    slug: "happiness-purpose",
    label: "Happiness & Purpose",
    tone: "amber",
    description:
      "Contentment, meaning, small rituals, craft, and what sustains a good life.",
  },
  {
    slug: "growth",
    label: "Growth",
    tone: "sage",
    description:
      "Patience, changing your mind, clumsy beginnings, and honoring the next mile.",
  },
  {
    slug: "reflections",
    label: "Reflections",
    tone: "teal",
    description:
      "Inner life, unhurried questions, slow reading, and sitting with uncertainty.",
  },
];

const CANONICAL_THEME_BY_SLUG = new Map(
  CANONICAL_THEMES.map((theme) => [theme.slug, theme])
);

const LEGACY_THEME_SLUG_MAP = {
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

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeSearchQuery(rawQuery) {
  if (typeof rawQuery !== "string") return "";
  return rawQuery.replace(/\s+/g, " ").trim().slice(0, 100);
}

function slugifyTopic(raw) {
  if (typeof raw !== "string") return "";
  return raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50);
}

function resolveCanonicalTheme(rawInput, { strict = false } = {}) {
  const cleaned = typeof rawInput === "string" ? rawInput.trim() : "";
  const candidateSlug = slugifyTopic(cleaned);
  if (!candidateSlug) {
    return strict ? null : CANONICAL_THEME_BY_SLUG.get("reflections");
  }
  const mappedSlug = LEGACY_THEME_SLUG_MAP[candidateSlug];
  if (mappedSlug && CANONICAL_THEME_BY_SLUG.has(mappedSlug)) {
    return CANONICAL_THEME_BY_SLUG.get(mappedSlug);
  }
  return strict ? null : CANONICAL_THEME_BY_SLUG.get("reflections");
}

function normalizeTopic(raw) {
  if (typeof raw !== "string") return "";
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TOPIC_LENGTH);
  if (!slugifyTopic(cleaned)) return "";
  const canonical = resolveCanonicalTheme(cleaned, { strict: true });
  return canonical ? canonical.label : cleaned;
}

function normalizeTags(raw) {
  let parts = [];
  if (Array.isArray(raw)) {
    parts = raw;
  } else if (typeof raw === "string") {
    parts = raw.split(",");
  } else {
    return [];
  }

  const seenSlugs = new Set();
  const result = [];
  for (const item of parts) {
    if (typeof item !== "string") continue;
    const cleaned = item
      .replace(/[\u0000-\u001F\u007F]/g, "")
      .replace(/^#+/, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, MAX_TAG_LENGTH);
    const slug = slugifyTopic(cleaned);
    if (!slug || seenSlugs.has(slug)) continue;
    seenSlugs.add(slug);
    result.push(cleaned);
    if (result.length >= MAX_TAGS_PER_STORY) break;
  }
  return result;
}

function getCanonicalSlugsMatchingTarget(targetSlug) {
  const normalizedTarget = slugifyTopic(targetSlug);
  if (!normalizedTarget) return null;
  const resolved = LEGACY_THEME_SLUG_MAP[normalizedTarget] || normalizedTarget;
  const matchingLegacy = Object.entries(LEGACY_THEME_SLUG_MAP)
    .filter(([, mapped]) => mapped === resolved)
    .map(([legacySlug]) => legacySlug);
  return {
    resolvedSlug: resolved,
    allowedSlugs: new Set([resolved, ...matchingLegacy]),
  };
}

function storyMatchesTopicSlug(story, targetSlug) {
  if (!story || !targetSlug) return false;
  const matchSet = getCanonicalSlugsMatchingTarget(targetSlug);
  if (!matchSet) return false;

  const storyResolved = resolveCanonicalTheme(story.topicSlug || story.topic, {
    strict: true,
  });
  if (storyResolved && storyResolved.slug === matchSet.resolvedSlug) {
    return true;
  }
  if (story.topic && matchSet.allowedSlugs.has(slugifyTopic(story.topic))) {
    return true;
  }
  if (Array.isArray(story.tags)) {
    return story.tags.some((tag) => {
      const label = typeof tag === "string" ? tag : tag && tag.label;
      return label && slugifyTopic(label) === matchSet.resolvedSlug;
    });
  }
  return false;
}

function slugToLooseMatchRegex(slug) {
  const cleanSlug = slugifyTopic(slug);
  if (!cleanSlug) return null;
  const tokens = cleanSlug.split("-").filter(Boolean).map(escapeRegExp);
  if (tokens.length === 0) return null;
  return new RegExp(`^[^a-z0-9]*${tokens.join("[^a-z0-9]+")}[^a-z0-9]*$`, "i");
}

function sanitizeMediaUrl(rawUrl, fallback = "") {
  if (typeof rawUrl !== "string") return fallback;
  const trimmed = rawUrl.trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !trimmed.startsWith("/\\")) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") {
      return trimmed;
    }
  } catch {
    return fallback;
  }
  return fallback;
}

function getRequestHost(req) {
  const raw = req && req.headers ? req.headers["x-forwarded-host"] || req.headers.host : "";
  if (typeof raw !== "string") return "";
  return raw
    .split(",")[0]
    .trim()
    .toLowerCase()
    .replace(/:(443|80)$/, "");
}

function isSameOriginMutation(req) {
  const host = getRequestHost(req);
  const origin = req.headers.origin;
  const referer = req.headers.referer;
  const fetchSite = req.headers["sec-fetch-site"];

  if (typeof origin === "string" && origin.trim()) {
    if (!host || origin === "null") return false;
    try {
      const parsedOrigin = new URL(origin);
      const originHost = parsedOrigin.host.toLowerCase().replace(/:(443|80)$/, "");
      return originHost === host;
    } catch {
      return false;
    }
  }

  if (typeof referer === "string" && referer.trim()) {
    if (!host) return false;
    try {
      const parsedReferer = new URL(referer);
      const refererHost = parsedReferer.host.toLowerCase().replace(/:(443|80)$/, "");
      return refererHost === host;
    } catch {
      return false;
    }
  }

  if (typeof fetchSite === "string" && fetchSite.toLowerCase() === "cross-site") {
    return false;
  }

  return true;
}

function expectsJsonResponse(req) {
  if (req && typeof req.path === "string" && req.path.startsWith("/api")) {
    return true;
  }
  if (req && typeof req.originalUrl === "string" && req.originalUrl.startsWith("/api")) {
    return true;
  }
  const accept = (req && req.headers && req.headers.accept) || "";
  return (
    Boolean(req && req.xhr) ||
    Boolean(req && req.headers && req.headers["x-requested-with"] === "XMLHttpRequest") ||
    (accept.includes("application/json") && !accept.includes("text/html"))
  );
}

function resolveAuthorDisplayName(createdBy, authorIdentity) {
  if (!createdBy || typeof createdBy !== "object") {
    return "Former Writer";
  }
  const cleanPenName =
    typeof createdBy.penName === "string" ? createdBy.penName.trim() : "";
  const fullName =
    typeof createdBy.fullName === "string" ? createdBy.fullName.trim() : "";
  const preferred =
    authorIdentity === "pen" || authorIdentity === "real"
      ? authorIdentity
      : createdBy.preferredAuthorIdentity === "pen"
        ? "pen"
        : "real";
  if (preferred === "pen" && cleanPenName) {
    return cleanPenName;
  }
  return fullName || cleanPenName || "Former Writer";
}

function deriveExcerptFromBody(body, maxLen = 260) {
  if (typeof body !== "string" || !body.trim()) return "";
  const normalized = body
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
  if (!normalized) return "";
  if (normalized.length <= maxLen) return normalized;
  const clipped = normalized.slice(0, maxLen);
  const lastSpace = clipped.lastIndexOf(" ");
  return `${(lastSpace > maxLen * 0.6 ? clipped.slice(0, lastSpace) : clipped).trim()}…`;
}

function estimateReadTimeLabel(body) {
  if (typeof body !== "string") return null;
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  if (words === 0) return null;
  return `${Math.max(1, Math.ceil(words / 200))} min read`;
}

function decorateStory(
  blog,
  currentUserId,
  bookmarkedIdSet,
  voteSummaryMap = null,
  commentCountMap = null
) {
  if (!blog) return null;
  const plain = typeof blog.toObject === "function" ? blog.toObject() : { ...blog };
  const blogId = String(plain._id);

  let upvotes = 0;
  let downvotes = 0;
  let score = 0;
  let userVote = 0;

  if (voteSummaryMap instanceof Map && voteSummaryMap.has(blogId)) {
    const summary = voteSummaryMap.get(blogId);
    upvotes = Number(summary.upvotes) || 0;
    downvotes = Number(summary.downvotes) || 0;
    score = Number(summary.score) || 0;
    userVote = Number(summary.userVote) || 0;
  }

  const commentCount =
    commentCountMap instanceof Map && commentCountMap.has(blogId)
      ? Number(commentCountMap.get(blogId)) || 0
      : 0;

  const isBookmarked =
    bookmarkedIdSet instanceof Set ? bookmarkedIdSet.has(blogId) : false;

  const canonicalTheme = resolveCanonicalTheme(plain.topicSlug || plain.topic, {
    strict: false,
  });
  const topic = canonicalTheme.label;
  const topicSlug = canonicalTheme.slug;

  const tags = normalizeTags(plain.tags).map((label) => ({
    label,
    slug: slugifyTopic(label),
  }));

  const isEditorial = Boolean(
    plain.isEditorial || (plain.createdBy && plain.createdBy.isEditorialAccount)
  );
  const rawExcerpt =
    typeof plain.excerpt === "string" ? plain.excerpt.trim() : "";
  const excerpt = rawExcerpt || deriveExcerptFromBody(plain.body, 260);
  const readTime =
    typeof plain.readTime === "string" && plain.readTime.trim()
      ? plain.readTime.trim()
      : estimateReadTimeLabel(plain.body);
  const coverImageAlt =
    typeof plain.coverImageAlt === "string" ? plain.coverImageAlt.trim() : "";
  const coverImageURL = sanitizeMediaUrl(plain.coverImageURL, "");

  const authorIdentity = plain.authorIdentity === "pen" ? "pen" : "real";
  let displayAuthorName = "Former Writer";

  if (
    plain.createdBy &&
    typeof plain.createdBy === "object" &&
    plain.createdBy._bsontype !== "ObjectId" &&
    (typeof plain.createdBy.fullName === "string" ||
      typeof plain.createdBy.penName === "string")
  ) {
    const cleanPenName =
      typeof plain.createdBy.penName === "string"
        ? plain.createdBy.penName.trim()
        : "";
    const preferredAuthorIdentity =
      plain.createdBy.preferredAuthorIdentity === "pen" ? "pen" : "real";
    displayAuthorName = resolveAuthorDisplayName(plain.createdBy, authorIdentity);
    plain.createdBy = {
      _id: plain.createdBy._id ? String(plain.createdBy._id) : null,
      fullName:
        typeof plain.createdBy.fullName === "string" && plain.createdBy.fullName.trim()
          ? plain.createdBy.fullName.trim()
          : cleanPenName || "Former Writer",
      penName: cleanPenName,
      preferredAuthorIdentity,
      displayAuthorName,
      bio: typeof plain.createdBy.bio === "string" ? plain.createdBy.bio : "",
      profileImageURL: sanitizeMediaUrl(
        plain.createdBy.profileImageURL,
        "/images/default.png"
      ),
      isEditorialAccount: Boolean(plain.createdBy.isEditorialAccount),
    };
  } else {
    plain.createdBy = {
      _id: null,
      fullName: "Former Writer",
      penName: "",
      preferredAuthorIdentity: "real",
      displayAuthorName: "Former Writer",
      bio: "",
      profileImageURL: "/images/default.png",
      isEditorialAccount: false,
    };
  }

  delete plain.likes;

  const status = plain.status === "draft" ? "draft" : "published";

  return {
    ...plain,
    _id: blogId,
    status,
    isDraft: status === "draft",
    coverImageURL,
    topic,
    topicSlug,
    tags,
    excerpt,
    readTime,
    coverImageAlt,
    authorIdentity,
    displayAuthorName,
    isEditorial,
    upvotes,
    downvotes,
    score,
    userVote,
    commentCount,
    likeCount: upvotes,
    isLiked: userVote === 1,
    isBookmarked,
  };
}

function decorateStories(
  blogs,
  currentUserId,
  bookmarkedIds,
  voteSummaryMap = null,
  commentCountMap = null
) {
  if (!Array.isArray(blogs)) return [];
  const bookmarkedIdSet = new Set(
    Array.isArray(bookmarkedIds) ? bookmarkedIds.map((id) => String(id)) : []
  );
  return blogs
    .map((blog) =>
      decorateStory(blog, currentUserId, bookmarkedIdSet, voteSummaryMap, commentCountMap)
    )
    .filter(Boolean);
}

function sortByNewest(stories) {
  return [...stories].sort(
    (a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)
  );
}

function sortByPopularity(stories) {
  return [...stories].sort((a, b) => {
    const aEngagement =
      (Number(a.upvotes) || 0) * 1.2 +
      (Number(a.commentCount) || 0) * 1.6 +
      Math.max(0, Number(a.score) || 0) * 0.5;
    const bEngagement =
      (Number(b.upvotes) || 0) * 1.2 +
      (Number(b.commentCount) || 0) * 1.6 +
      Math.max(0, Number(b.score) || 0) * 0.5;
    if (bEngagement !== aEngagement) return bEngagement - aEngagement;
    return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
  });
}

function sortTopStories(stories) {
  return [...stories].sort((a, b) => {
    const scoreDiff = (Number(b.score) || 0) - (Number(a.score) || 0);
    if (scoreDiff !== 0) return scoreDiff;
    const upDiff = (Number(b.upvotes) || 0) - (Number(a.upvotes) || 0);
    if (upDiff !== 0) return upDiff;
    return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
  });
}

function sortRecommendedStories(stories) {
  const now = Date.now();
  const scored = stories.map((story) => {
    const createdMs = new Date(story.createdAt || now).getTime();
    const ageDays = Math.max(0, (now - createdMs) / (24 * 60 * 60 * 1000));
    const recencyBoost = 2.4 / (1 + ageDays / 12);
    const netScore = Number(story.score) || 0;
    const voteSignal =
      netScore >= 0
        ? Math.log1p(netScore) * 1.45
        : -Math.log1p(Math.abs(netScore)) * 1.3;
    const discussionSignal = Math.log1p(Number(story.commentCount) || 0) * 0.95;
    const communityLift = story.isEditorial ? 0 : 0.45;
    return {
      story,
      rank: recencyBoost + voteSignal + discussionSignal + communityLift,
    };
  });

  scored.sort((a, b) => {
    if (Math.abs(b.rank - a.rank) > 0.0001) return b.rank - a.rank;
    return new Date(b.story.createdAt || 0) - new Date(a.story.createdAt || 0);
  });

  const remaining = [...scored];
  const arranged = [];
  let lastTopicSlug = "";

  while (remaining.length > 0) {
    let pickIndex = remaining.findIndex(
      (entry) =>
        entry.story.topicSlug && entry.story.topicSlug !== lastTopicSlug
    );
    if (pickIndex === -1 || pickIndex > 3) {
      pickIndex = 0;
    }
    const [chosen] = remaining.splice(pickIndex, 1);
    arranged.push(chosen.story);
    lastTopicSlug = chosen.story.topicSlug || "";
  }

  return arranged;
}

function extractTopicDirectory(stories) {
  const entries = new Map();

  for (const canonical of CANONICAL_THEMES) {
    entries.set(canonical.slug, {
      slug: canonical.slug,
      label: canonical.label,
      description: canonical.description,
      storyIds: new Set(),
      primaryCount: 0,
      isCanonical: true,
    });
  }

  if (Array.isArray(stories)) {
    for (const story of stories) {
      if (!story) continue;
      const storyId = String(story._id || "");
      const canonical = resolveCanonicalTheme(story.topicSlug || story.topic, {
        strict: false,
      });
      const entry = entries.get(canonical.slug);
      if (entry) {
        entry.storyIds.add(storyId);
        entry.primaryCount += 1;
      }
    }
  }

  return CANONICAL_THEMES.map((canonical) => {
    const entry = entries.get(canonical.slug);
    return {
      slug: canonical.slug,
      label: canonical.label,
      description: canonical.description,
      count: entry ? entry.storyIds.size : 0,
      primaryCount: entry ? entry.primaryCount : 0,
      isCanonical: true,
    };
  });
}

function extractAuthorDirectory(stories, limit = 6) {
  if (!Array.isArray(stories)) return [];
  const authors = new Map();

  for (const story of stories) {
    const author = story && story.createdBy;
    if (!author || author._bsontype === "ObjectId" || !author._id) continue;
    const authorId = String(author._id);
    const storyDate = new Date(story.createdAt || 0).getTime();
    const score = Number(story.score) || 0;

    let entry = authors.get(authorId);
    if (!entry) {
      entry = {
        _id: author._id,
        fullName:
          story.displayAuthorName ||
          author.displayAuthorName ||
          author.fullName ||
          "Former Writer",
        profileImageURL: author.profileImageURL || "/images/default.png",
        isEditorialAccount: Boolean(author.isEditorialAccount),
        storyCount: 0,
        totalScore: 0,
        latestStoryAt: 0,
      };
      authors.set(authorId, entry);
    }
    entry.storyCount += 1;
    entry.totalScore += score;
    if (storyDate > entry.latestStoryAt) {
      entry.latestStoryAt = storyDate;
    }
  }

  return Array.from(authors.values())
    .sort((a, b) => {
      if (a.isEditorialAccount !== b.isEditorialAccount) {
        return a.isEditorialAccount ? 1 : -1;
      }
      if (b.storyCount !== a.storyCount) return b.storyCount - a.storyCount;
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      return b.latestStoryAt - a.latestStoryAt;
    })
    .slice(0, limit);
}

function findRelatedStories(currentStory, candidateStories, limit = 3) {
  if (!currentStory || !Array.isArray(candidateStories)) return [];
  const currentId = String(currentStory._id || "");
  const currentTopicSlug =
    currentStory.topicSlug ||
    resolveCanonicalTheme(currentStory.topic, { strict: false }).slug;
  const currentTagSlugs = new Set(
    (Array.isArray(currentStory.tags) ? currentStory.tags : [])
      .map((t) => (typeof t === "string" ? slugifyTopic(t) : t && t.slug))
      .filter(Boolean)
  );
  const currentAuthorId =
    currentStory.createdBy && currentStory.createdBy._id
      ? String(currentStory.createdBy._id)
      : "";

  const scored = [];
  for (const candidate of candidateStories) {
    if (!candidate || String(candidate._id || "") === currentId) continue;
    let rankScore = 0;
    const candTopicSlug =
      candidate.topicSlug ||
      resolveCanonicalTheme(candidate.topic, { strict: false }).slug;
    const candTagSlugs = (Array.isArray(candidate.tags) ? candidate.tags : [])
      .map((t) => (typeof t === "string" ? slugifyTopic(t) : t && t.slug))
      .filter(Boolean);

    if (currentTopicSlug && candTopicSlug && currentTopicSlug === candTopicSlug) {
      rankScore += 5;
    }
    for (const tagSlug of candTagSlugs) {
      if (currentTagSlugs.has(tagSlug)) {
        rankScore += 2;
      }
    }
    const candAuthorId =
      candidate.createdBy && candidate.createdBy._id
        ? String(candidate.createdBy._id)
        : "";
    if (currentAuthorId && candAuthorId && currentAuthorId === candAuthorId) {
      rankScore += 1.5;
    }
    if ((candidate.score || 0) > 0) {
      rankScore += 0.5;
    }

    scored.push({ story: candidate, rankScore });
  }

  return scored
    .sort((a, b) => {
      if (b.rankScore !== a.rankScore) return b.rankScore - a.rankScore;
      const scoreDiff = (b.story.score || 0) - (a.story.score || 0);
      if (scoreDiff !== 0) return scoreDiff;
      return new Date(b.story.createdAt || 0) - new Date(a.story.createdAt || 0);
    })
    .slice(0, limit)
    .map((item) => item.story);
}

function getSafeReturnUrl(req, fallback = "/") {
  const candidate =
    (req.body && typeof req.body.redirectTo === "string" && req.body.redirectTo) ||
    req.headers.referer ||
    "";
  if (candidate.startsWith("/") && !candidate.startsWith("//")) {
    return candidate;
  }
  if (candidate) {
    try {
      const parsed = new URL(candidate);
      const host = getRequestHost(req);
      if (host && parsed.host === host) {
        return `${parsed.pathname}${parsed.search}`;
      }
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function sanitizeRelativeNextUrl(raw, fallback = "/explore") {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (
    !trimmed ||
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    /[\u0000-\u001F\u007F]/.test(trimmed)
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

module.exports = {
  MAX_TOPIC_LENGTH,
  MAX_TAG_LENGTH,
  MAX_TAGS_PER_STORY,
  CANONICAL_THEMES,
  escapeRegExp,
  normalizeSearchQuery,
  slugifyTopic,
  resolveCanonicalTheme,
  getCanonicalSlugsMatchingTarget,
  normalizeTopic,
  normalizeTags,
  storyMatchesTopicSlug,
  slugToLooseMatchRegex,
  sanitizeMediaUrl,
  isSameOriginMutation,
  expectsJsonResponse,
  resolveAuthorDisplayName,
  deriveExcerptFromBody,
  estimateReadTimeLabel,
  decorateStory,
  decorateStories,
  sortByNewest,
  sortByPopularity,
  sortTopStories,
  sortRecommendedStories,
  extractTopicDirectory,
  extractAuthorDirectory,
  findRelatedStories,
  getSafeReturnUrl,
  sanitizeRelativeNextUrl,
};
