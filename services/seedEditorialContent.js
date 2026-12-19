const mongoose = require("mongoose");
const Theme = require("../models/theme");
const User = require("../models/user");
const Blog = require("../models/blog");
const Vote = require("../models/vote");
const { CANONICAL_THEMES } = require("./storyHelpers");
const {
  EDITORIAL_PUBLISHER,
  STARTER_STORIES,
} = require("../data/starterStories");

async function migrateExistingVotes({ quiet = false } = {}) {
  try {
    const allBlogs = await Blog.find({});
    const { migrated } = await Vote.migrateLegacyLikesToVotes(allBlogs);
    if (!quiet && migrated > 0) {
      console.log(
        `[Everyday Philosophy Migration] Migrated ${migrated} legacy appreciation likes into Vote records.`
      );
    }
    return { migrated };
  } catch (err) {
    if (!quiet) {
      console.warn(
        "[Everyday Philosophy Migration] Vote migration skipped:",
        err.message || err
      );
    }
    return { migrated: 0 };
  }
}

async function seedEditorialContent({ quiet = false } = {}) {
  const storageMode =
    mongoose.connection.readyState === 1 ? "mongodb" : "memory";
  await Theme.syncCanonicalThemes(CANONICAL_THEMES);

  const editorialAccount = await User.findOrCreateEditorialAccount(
    EDITORIAL_PUBLISHER
  );

  let inserted = 0;
  let updated = 0;
  let skipped = 0;

  for (const story of STARTER_STORIES) {
    const existing = await Blog.findOneBySlugOrTitle(
      story.slug,
      story.title,
      editorialAccount._id
    );
    if (existing) {
      const isOfficialStarter =
        String(existing.createdBy) === String(editorialAccount._id) &&
        existing.slug === story.slug &&
        existing.isEditorial !== false;

      if (
        isOfficialStarter &&
        (existing.title !== story.title ||
          existing.topic !== story.topic ||
          existing.topicSlug !== story.topicSlug ||
          existing.coverImageURL !== story.coverImageURL)
      ) {
        await Blog.updateById(existing._id, {
          title: story.title,
          topic: story.topic,
          topicSlug: story.topicSlug,
          coverImageURL: story.coverImageURL,
          coverImageAlt: story.coverImageAlt || "",
        });
        updated += 1;
      } else {
        skipped += 1;
      }
      continue;
    }

    const publishedAt = new Date(
      Date.now() - (Number(story.daysAgo) || 1) * 24 * 60 * 60 * 1000
    );

    try {
      await Blog.create({
        title: story.title,
        body: story.body,
        topic: story.topic,
        topicSlug: story.topicSlug,
        tags: story.tags,
        slug: story.slug,
        excerpt: story.excerpt,
        coverImageURL: story.coverImageURL,
        coverImageAlt: story.coverImageAlt,
        authorIdentity: "real",
        isEditorial: true,
        createdBy: editorialAccount._id,
        createdAt: publishedAt,
        updatedAt: publishedAt,
      });
      inserted += 1;
    } catch (err) {
      if (err && err.code === 11000) {
        skipped += 1;
      } else {
        throw err;
      }
    }
  }

  await migrateExistingVotes({ quiet });

  if (!quiet) {
    console.log(
      `[Everyday Philosophy Seed] Mode=${storageMode} | Publisher="${editorialAccount.fullName}" | Inserted=${inserted} | Updated=${updated} | Unchanged=${skipped}`
    );
  }

  return {
    storageMode,
    publisherId: String(editorialAccount._id),
    inserted,
    updated,
    skipped,
    totalStarterStories: STARTER_STORIES.length,
  };
}

module.exports = {
  seedEditorialContent,
  migrateExistingVotes,
};
