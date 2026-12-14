require("dotenv").config();
const mongoose = require("mongoose");
const { seedEditorialContent } = require("../services/seedEditorialContent");

async function run() {
  const mongoUri = process.env.MONGO_URL || process.env.MONGODB_URI;

  if (!mongoUri) {
    console.error(
      "Cannot persist starter content: MONGO_URL (or MONGODB_URI) is not configured in the environment."
    );
    console.error(
      "Configure MONGO_URL in your environment and run `npm run seed` again to persist the editorial starter stories to MongoDB."
    );
    process.exit(1);
  }

  mongoose.set("bufferCommands", false);
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 8000 });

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
