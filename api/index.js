let cachedApp = null;
let loadError = null;

function getApp() {
  if (cachedApp) return cachedApp;
  if (loadError) throw loadError;
  try {
    cachedApp = require("../app");
    return cachedApp;
  } catch (err) {
    loadError = err;
    throw err;
  }
}

module.exports = function handler(req, res) {
  try {
    const expressApp = getApp();
    return expressApp(req, res);
  } catch (err) {
    const message =
      err && typeof err.message === "string" && err.message.startsWith("FATAL:")
        ? err.message.replace(/^FATAL:\s*/, "")
        : "Server initialization failed. Check production environment variables.";
    console.error("[Vercel Handler] Initialization error:", message);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: message }));
  }
};
