const User = require("../models/user");
const Blog = require("../models/blog");
const { isDbConnected } = require("./memoryStore");
const {
  EDITORIAL_PUBLISHER,
  STARTER_STORIES,
} = require("../data/starterStories");

async function seedEditorialContent({ quiet = false } = {}) {
  const storageMode = isDbConnected() ? "mongodb" : "memory";
  const editorialAccount = await User.findOrCreateEditorialAccount(
    EDITORIAL_PUBLISHER
  );

  let inserted = 0;
  let skipped = 0;

  for (const story of STARTER_STORIES) {
    const existing = await Blog.findOneBySlugOrTitle(
      story.slug,
      story.title,
      editorialAccount._id
    );
    if (existing) {
      skipped += 1;
      continue;
    }

    const publishedAt = new Date(
      Date.now() - (Number(story.daysAgo) || 1) * 24 * 60 * 60 * 1000
    );

    await Blog.create({
      title: story.title,
      body: story.body,
      topic: story.topic,
      tags: story.tags,
      slug: story.slug,
      excerpt: story.excerpt,
      coverImageURL: story.coverImageURL,
      coverImageAlt: story.coverImageAlt,
      isEditorial: true,
      createdBy: editorialAccount._id,
      createdAt: publishedAt,
      updatedAt: publishedAt,
    });
    inserted += 1;
  }

  if (!quiet) {
    console.log(
      `[Everyday Philosophy Seed] Mode=${storageMode} | Publisher="${editorialAccount.fullName}" | Inserted=${inserted} | AlreadyPresent=${skipped}`
    );
  }

  return {
    storageMode,
    publisherId: String(editorialAccount._id),
    inserted,
    skipped,
    totalStarterStories: STARTER_STORIES.length,
  };
}

module.exports = {
  seedEditorialContent,
};
