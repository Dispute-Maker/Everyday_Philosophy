const app = require("./app");

app.startServer().catch((err) => {
  console.error("Failed to start server:", err && err.message ? err.message : err);
  process.exit(1);
});
