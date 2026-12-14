function createRateLimiter({ windowMs, maxRequests, message }) {
  const hits = new Map();

  function pruneExpired(now) {
    if (hits.size < 200) return;
    for (const [key, entry] of hits.entries()) {
      if (entry.resetAt <= now) {
        hits.delete(key);
      }
    }
  }

  return function rateLimitMiddleware(req, res, next) {
    const now = Date.now();
    pruneExpired(now);

    const key = req.ip || req.socket.remoteAddress || "unknown";
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    entry.count += 1;
    if (entry.count > maxRequests) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((entry.resetAt - now) / 1000)
      );
      res.setHeader("Retry-After", String(retryAfterSeconds));
      req.rateLimitExceeded = {
        retryAfterSeconds,
        message:
          message ||
          "Too many attempts. Please wait a few minutes before trying again.",
      };
    }

    return next();
  };
}

module.exports = {
  createRateLimiter,
};
