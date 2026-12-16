const MAX_TOPIC_LENGTH = 40;
const MAX_TAG_LENGTH = 30;
const MAX_TAGS_PER_STORY = 5;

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
  const accept = req.headers.accept || "";
  return (
    req.xhr ||
    req.headers["x-requested-with"] === "XMLHttpRequest" ||
    (accept.includes("application/json") && !accept.includes("text/html"))
  );
}

function decorateStory(blog, currentUserId, bookmarkedIdSet) {
  if (!blog) return null;
  const plain = typeof blog.toObject === "function" ? blog.toObject() : { ...blog };
  const rawLikes = Array.isArray(plain.likes) ? plain.likes : [];
  const uniqueLikerIds = new Set(rawLikes.map((id) => String(id)));
  const likeCount = uniqueLikerIds.size;
  const isLiked = currentUserId ? uniqueLikerIds.has(String(currentUserId)) : false;
  const isBookmarked =
    bookmarkedIdSet instanceof Set
      ? bookmarkedIdSet.has(String(plain._id))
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

  // Omit raw liker user IDs from template data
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
    likeCount,
    isLiked,
    isBookmarked,
  };
}

function decorateStories(blogs, currentUserId, bookmarkedIds) {
  if (!Array.isArray(blogs)) return [];
  const bookmarkedIdSet = new Set(
    Array.isArray(bookmarkedIds) ? bookmarkedIds.map((id) => String(id)) : []
  );
  return blogs
    .map((blog) => decorateStory(blog, currentUserId, bookmarkedIdSet))
    .filter(Boolean);
}

function sortByPopularity(stories) {
  return [...stories].sort((a, b) => {
    const diff = (b.likeCount || 0) - (a.likeCount || 0);
    if (diff !== 0) return diff;
    return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
  });
}

function extractTopicDirectory(stories) {
  if (!Array.isArray(stories)) return [];
  const entries = new Map();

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
          storyIds: new Set(),
          primaryCount: 0,
        };
        entries.set(topicSlug, entry);
      } else if (entry.primaryCount === 0) {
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
          storyIds: new Set(),
          primaryCount: 0,
        };
        entries.set(slug, entry);
      }
      entry.storyIds.add(storyId);
    }
  }

  return Array.from(entries.values())
    .map((entry) => ({
      slug: entry.slug,
      label: entry.label,
      count: entry.storyIds.size,
      primaryCount: entry.primaryCount,
    }))
    .sort((a, b) => {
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
    const likes = Number(story.likeCount) || 0;

    let entry = authors.get(authorId);
    if (!entry) {
      entry = {
        _id: author._id,
        fullName: author.fullName || "Everyday Philosophy Writer",
        profileImageURL: author.profileImageURL || "/images/default.png",
        isEditorialAccount: Boolean(author.isEditorialAccount),
        storyCount: 0,
        totalLikes: 0,
        latestStoryAt: 0,
      };
      authors.set(authorId, entry);
    }
    entry.storyCount += 1;
    entry.totalLikes += likes;
    if (storyDate > entry.latestStoryAt) {
      entry.latestStoryAt = storyDate;
    }
  }

  return Array.from(authors.values())
    .sort((a, b) => {
      // Surface independent community authors ahead of the editorial desk
      if (a.isEditorialAccount !== b.isEditorialAccount) {
        return a.isEditorialAccount ? 1 : -1;
      }
      if (b.storyCount !== a.storyCount) return b.storyCount - a.storyCount;
      if (b.totalLikes !== a.totalLikes) return b.totalLikes - a.totalLikes;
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
    let score = 0;
    const candTopicSlug = candidate.topicSlug || slugifyTopic(candidate.topic || "");
    const candTagSlugs = (Array.isArray(candidate.tags) ? candidate.tags : [])
      .map((t) => (typeof t === "string" ? slugifyTopic(t) : t && t.slug))
      .filter(Boolean);

    if (currentTopicSlug && candTopicSlug && currentTopicSlug === candTopicSlug) {
      score += 5;
    }
    if (currentTopicSlug && candTagSlugs.includes(currentTopicSlug)) {
      score += 3;
    }
    if (candTopicSlug && currentTagSlugs.has(candTopicSlug)) {
      score += 3;
    }
    for (const tagSlug of candTagSlugs) {
      if (currentTagSlugs.has(tagSlug)) {
        score += 3;
      }
    }
    const candAuthorId =
      candidate.createdBy && candidate.createdBy._id
        ? String(candidate.createdBy._id)
        : "";
    if (currentAuthorId && candAuthorId && currentAuthorId === candAuthorId) {
      score += 2;
    }
    if ((candidate.likeCount || 0) > 0) {
      score += 0.5;
    }

    scored.push({ story: candidate, score });
  }

  return scored
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const likeDiff = (b.story.likeCount || 0) - (a.story.likeCount || 0);
      if (likeDiff !== 0) return likeDiff;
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
  sortByPopularity,
  extractTopicDirectory,
  extractAuthorDirectory,
  findRelatedStories,
  getSafeReturnUrl,
  sanitizeRelativeNextUrl,
};
