require("dotenv").config();
const mongoose = require("mongoose");
const { seedEditorialContent } = require("../services/seedEditorialContent");

function resolveSeedMongoUri() {
  const candidates = [
    process.env.MONGO_URL,
    process.env.MONGODB_URI,
    process.env.MONGO_URI,
    process.env.ATLAS_URI,
    process.env.DATABASE_URL,
  ]
    .map((val) => (typeof val === "string" ? val.trim().replace(/^["']|["']$/g, "").trim() : ""))
    .filter((uri) => /^mongodb(\+srv)?:\/\//i.test(uri));

  const remote = candidates.find(
    (uri) =>
      /^mongodb\+srv:\/\//i.test(uri) ||
      !/^mongodb:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:\/|\?|$)/i.test(uri)
  );
  return remote || candidates[0] || "";
}

async function run() {
  const mongoUri = resolveSeedMongoUri();

  if (!mongoUri) {
    console.error(
      "Cannot persist starter content: MONGO_URL (or MONGODB_URI) is not configured in the environment."
    );
    console.error(
      "Configure MONGO_URL in your environment and run `npm run seed` again to persist the editorial starter stories to MongoDB Atlas."
    );
    process.exit(1);
  }

  mongoose.set("bufferCommands", false);
  const connectOptions = { serverSelectionTimeoutMS: 10000 };
  if (typeof process.env.MONGO_DB_NAME === "string" && process.env.MONGO_DB_NAME.trim()) {
    connectOptions.dbName = process.env.MONGO_DB_NAME.trim();
  }
  await mongoose.connect(mongoUri, connectOptions);

  try {
    const result = await seedEditorialContent({ quiet: false });
    console.log(
      `Editorial starter seed complete (${result.inserted} inserted, ${result.skipped} already present).`
    );
  } finally {
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error("Failed to seed editorial content:", err.message || err);
  process.exit(1);
});
