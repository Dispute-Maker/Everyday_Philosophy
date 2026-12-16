const MAX_TOPIC_LENGTH = 40;
const MAX_TAG_LENGTH = 30;
const MAX_TAGS_PER_STORY = 5;

const CANONICAL_THEMES = [
  {
    slug: "everyday-life",
    label: "Everyday Life",
    description: "Ordinary routines, attention, and the texture of daily hours.",
  },
  {
    slug: "choices-freedom",
    label: "Choices & Freedom",
    description: "Decisions, hesitation, responsibility, and crossroads.",
  },
  {
    slug: "relationships-people",
    label: "Relationships & People",
    description: "Friendship, listening, solitude, and understanding one another.",
  },
  {
    slug: "happiness-emotions",
    label: "Happiness & Emotions",
    description: "Contentment, sorrow, patience, stillness, and inner weather.",
  },
  {
    slug: "identity-self",
    label: "Identity & Self",
    description: "Who we are in solitude, memory, change, and integrity.",
  },
  {
    slug: "purpose-growth",
    label: "Purpose & Growth",
    description: "Meaning, craft, commitment, and honoring the next mile.",
  },
  {
    slug: "observations",
    label: "Observations",
    description: "Quiet social notes, shared spaces, and modern habits.",
  },
  {
    slug: "open-questions",
    label: "Open Questions",
    description: "Unfinished inquiries meant to be lived with patiently.",
  },
];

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

function normalizeTopic(raw) {
  if (typeof raw !== "string") return "";
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TOPIC_LENGTH);
  return slugifyTopic(cleaned) ? cleaned : "";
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

function storyMatchesTopicSlug(story, targetSlug) {
  if (!story || !targetSlug) return false;
  const normalizedTarget = slugifyTopic(targetSlug);
  if (!normalizedTarget) return false;
  if (story.topic && slugifyTopic(story.topic) === normalizedTarget) {
    return true;
  }
  if (Array.isArray(story.tags)) {
    return story.tags.some((tag) => {
      const label = typeof tag === "string" ? tag : tag && tag.label;
      return label && slugifyTopic(label) === normalizedTarget;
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

function isSameOriginMutation(req) {
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  const origin = req.headers.origin;
  const referer = req.headers.referer;
  const fetchSite = req.headers["sec-fetch-site"];

  if (typeof origin === "string" && origin.trim()) {
    if (!host || origin === "null") return false;
    try {
      const parsedOrigin = new URL(origin);
      return parsedOrigin.host === host;
    } catch {
      return false;
    }
  }

  if (typeof referer === "string" && referer.trim()) {
    if (!host) return false;
    try {
      const parsedReferer = new URL(referer);
      return parsedReferer.host === host;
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

  // Vote summary prefers normalized Vote collection, falling back to legacy likes only if no map passed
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
  } else {
    const rawLikes = Array.isArray(plain.likes) ? plain.likes : [];
    const uniqueLikerIds = new Set(rawLikes.map((id) => String(id)));
    upvotes = uniqueLikerIds.size;
    score = upvotes;
    userVote = currentUserId && uniqueLikerIds.has(String(currentUserId)) ? 1 : 0;
  }

  const commentCount =
    commentCountMap instanceof Map && commentCountMap.has(blogId)
      ? Number(commentCountMap.get(blogId)) || 0
      : 0;

  const isBookmarked =
    bookmarkedIdSet instanceof Set
      ? bookmarkedIdSet.has(blogId)
      : false;

  const topic = normalizeTopic(plain.topic);
  const topicSlug = topic ? slugifyTopic(topic) : "";
  const tags = normalizeTags(plain.tags).map((label) => ({
    label,
    slug: slugifyTopic(label),
  }));

  const isEditorial = Boolean(
    plain.isEditorial || (plain.createdBy && plain.createdBy.isEditorialAccount)
  );
  const excerpt =
    typeof plain.excerpt === "string" ? plain.excerpt.trim() : "";
  const coverImageAlt =
    typeof plain.coverImageAlt === "string" ? plain.coverImageAlt.trim() : "";

  const coverImageURL = sanitizeMediaUrl(plain.coverImageURL, "");
  if (
    plain.createdBy &&
    typeof plain.createdBy === "object" &&
    plain.createdBy._bsontype !== "ObjectId" &&
    typeof plain.createdBy.fullName === "string"
  ) {
    plain.createdBy = {
      ...plain.createdBy,
      profileImageURL: sanitizeMediaUrl(
        plain.createdBy.profileImageURL,
        "/images/default.png"
      ),
    };
  }

  delete plain.likes;

  const status = plain.status === "draft" ? "draft" : "published";

  return {
    ...plain,
    status,
    isDraft: status === "draft",
    coverImageURL,
    topic,
    topicSlug,
    tags,
    excerpt,
    coverImageAlt,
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
      netScore >= 0 ? Math.log1p(netScore) * 1.45 : -Math.log1p(Math.abs(netScore)) * 1.3;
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

  // Gentle theme diversity pass so consecutive recommended stories span distinct reflections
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
  if (!Array.isArray(stories)) return [];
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

  for (const story of stories) {
    if (!story) continue;
    const storyId = String(story._id || "");
    const topicLabel = normalizeTopic(story.topic);
    const topicSlug = topicLabel ? slugifyTopic(topicLabel) : "";

    if (topicSlug) {
      let entry = entries.get(topicSlug);
      if (!entry) {
        entry = {
          slug: topicSlug,
          label: topicLabel,
          description: "",
          storyIds: new Set(),
          primaryCount: 0,
          isCanonical: false,
        };
        entries.set(topicSlug, entry);
      } else if (entry.primaryCount === 0 && !entry.isCanonical) {
        entry.label = topicLabel;
      }
      entry.storyIds.add(storyId);
      entry.primaryCount += 1;
    }

    const rawTags = Array.isArray(story.tags) ? story.tags : [];
    for (const tag of rawTags) {
      const label =
        typeof tag === "string"
          ? normalizeTopic(tag)
          : tag && typeof tag.label === "string"
            ? tag.label
            : "";
      const slug = label ? slugifyTopic(label) : "";
      if (!slug) continue;
      let entry = entries.get(slug);
      if (!entry) {
        entry = {
          slug,
          label,
          description: "",
          storyIds: new Set(),
          primaryCount: 0,
          isCanonical: false,
        };
        entries.set(slug, entry);
      }
      entry.storyIds.add(storyId);
    }
  }

  return Array.from(entries.values())
    .filter((entry) => entry.storyIds.size > 0 || entry.isCanonical)
    .map((entry) => ({
      slug: entry.slug,
      label: entry.label,
      description: entry.description,
      count: entry.storyIds.size,
      primaryCount: entry.primaryCount,
      isCanonical: entry.isCanonical,
    }))
    .sort((a, b) => {
      if (a.isCanonical !== b.isCanonical) return a.isCanonical ? -1 : 1;
      if (b.count !== a.count) return b.count - a.count;
      if (b.primaryCount !== a.primaryCount) return b.primaryCount - a.primaryCount;
      return a.label.localeCompare(b.label);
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
        fullName: author.fullName || "Everyday Philosophy Writer",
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
  const currentTopicSlug = currentStory.topicSlug || slugifyTopic(currentStory.topic || "");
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
    const candTopicSlug = candidate.topicSlug || slugifyTopic(candidate.topic || "");
    const candTagSlugs = (Array.isArray(candidate.tags) ? candidate.tags : [])
      .map((t) => (typeof t === "string" ? slugifyTopic(t) : t && t.slug))
      .filter(Boolean);

    if (currentTopicSlug && candTopicSlug && currentTopicSlug === candTopicSlug) {
      rankScore += 5;
    }
    if (currentTopicSlug && candTagSlugs.includes(currentTopicSlug)) {
      rankScore += 3;
    }
    if (candTopicSlug && currentTagSlugs.has(candTopicSlug)) {
      rankScore += 3;
    }
    for (const tagSlug of candTagSlugs) {
      if (currentTagSlugs.has(tagSlug)) {
        rankScore += 3;
      }
    }
    const candAuthorId =
      candidate.createdBy && candidate.createdBy._id
        ? String(candidate.createdBy._id)
        : "";
    if (currentAuthorId && candAuthorId && currentAuthorId === candAuthorId) {
      rankScore += 2;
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
      const host = req.headers["x-forwarded-host"] || req.headers.host;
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
  normalizeTopic,
  normalizeTags,
  storyMatchesTopicSlug,
  slugToLooseMatchRegex,
  sanitizeMediaUrl,
  isSameOriginMutation,
  expectsJsonResponse,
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
