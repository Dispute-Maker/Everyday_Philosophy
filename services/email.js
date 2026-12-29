const RESEND_API_ENDPOINT = "https://api.resend.com/emails";
const EMAIL_TIMEOUT_MS = 10000;

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isStrictProduction() {
  return (
    process.env.NODE_ENV === "production" ||
    process.env.VERCEL === "1" ||
    process.env.VERCEL_ENV === "production" ||
    process.env.VERCEL_ENV === "preview"
  );
}

function getEmailConfig() {
  const apiKey =
    typeof process.env.RESEND_API_KEY === "string"
      ? process.env.RESEND_API_KEY.trim()
      : "";
  const from =
    typeof process.env.EMAIL_FROM === "string"
      ? process.env.EMAIL_FROM.trim()
      : "";

  return {
    configured: Boolean(apiKey && from),
    apiKey,
    from,
    provider: "resend",
  };
}

function normalizeHttpOrigin(candidate) {
  if (typeof candidate !== "string" || !candidate.trim()) return "";
  try {
    const parsed = new URL(candidate.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    return parsed.origin;
  } catch {
    return "";
  }
}

function resolvePublicAppUrl(req) {
  const explicitAppUrl = normalizeHttpOrigin(process.env.APP_URL || "");
  if (explicitAppUrl) return explicitAppUrl;

  const callbackOrigin = normalizeHttpOrigin(
    process.env.GOOGLE_CALLBACK_URL || ""
  );
  if (callbackOrigin) return callbackOrigin;

  const vercelProdHost =
    typeof process.env.VERCEL_PROJECT_PRODUCTION_URL === "string"
      ? process.env.VERCEL_PROJECT_PRODUCTION_URL.trim()
      : "";
  if (vercelProdHost) {
    const withProto = vercelProdHost.startsWith("http")
      ? vercelProdHost
      : `https://${vercelProdHost}`;
    const origin = normalizeHttpOrigin(withProto);
    if (origin) return origin;
  }

  if (!isStrictProduction() && req) {
    const proto =
      req.headers && req.headers["x-forwarded-proto"] === "https"
        ? "https"
        : req.protocol || "http";
    const host =
      (req.headers && (req.headers["x-forwarded-host"] || req.headers.host)) ||
      `localhost:${process.env.PORT || 3000}`;
    const firstHost = String(host).split(",")[0].trim();
    const origin = normalizeHttpOrigin(`${proto}://${firstHost}`);
    if (origin) return origin;
  }

  return "https://everydayphilosophy.vercel.app";
}

function buildPasswordResetEmailContent({ fullName, resetUrl, expiresMinutes }) {
  const safeName = escapeHtml(fullName || "Reader");
  const safeUrl = escapeHtml(resetUrl);
  const minutes = Number.isFinite(expiresMinutes) ? expiresMinutes : 30;

  const text = [
    `Hello ${fullName || "Reader"},`,
    "",
    "We received a request to reset the password for your Everyday Philosophy account.",
    "",
    `Reset your password using this single-use link (expires in ${minutes} minutes):`,
    resetUrl,
    "",
    "If you did not request a password reset, you can safely ignore this email and your password will remain unchanged.",
    "",
    "— Everyday Philosophy",
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background-color:#faf6ed;font-family:Georgia,'Times New Roman',serif;color:#192b21;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e0d8c8;border-radius:16px;overflow:hidden;">
      <tr>
        <td style="background:#1e3528;padding:18px 24px;color:#faf2d9;font-family:system-ui,-apple-system,sans-serif;font-size:16px;font-weight:700;">
          Everyday Philosophy
        </td>
      </tr>
      <tr>
        <td style="padding:26px 24px;">
          <h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;color:#192b21;">Reset your password</h1>
          <p style="margin:0 0 14px;font-family:system-ui,-apple-system,sans-serif;font-size:14px;line-height:1.6;color:#464239;">
            Hello ${safeName}, we received a request to reset your Everyday Philosophy password. This link can only be used once and expires in <strong>${minutes} minutes</strong>.
          </p>
          <p style="margin:22px 0;">
            <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#1e3528;color:#ffffff;font-family:system-ui,-apple-system,sans-serif;font-size:14px;font-weight:600;text-decoration:none;">
              Reset Password
            </a>
          </p>
          <p style="margin:16px 0 6px;font-family:system-ui,-apple-system,sans-serif;font-size:12px;line-height:1.5;color:#6f6a5f;">
            Or copy and paste this link into your browser:
          </p>
          <p style="margin:0 0 18px;font-family:system-ui,-apple-system,sans-serif;font-size:12px;line-height:1.5;word-break:break-all;color:#264234;">
            ${safeUrl}
          </p>
          <p style="margin:0;padding-top:14px;border-top:1px solid #ede6d6;font-family:system-ui,-apple-system,sans-serif;font-size:12px;line-height:1.5;color:#6f6a5f;">
            If you didn&rsquo;t request this email, you can safely ignore it. Your password will not change.
          </p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return {
    subject: "Reset your Everyday Philosophy password",
    text,
    html,
  };
}

async function sendPasswordResetEmail({
  to,
  fullName,
  resetUrl,
  expiresMinutes = 30,
}) {
  const config = getEmailConfig();
  if (!config.configured) {
    return {
      ok: false,
      code: "EMAIL_NOT_CONFIGURED",
      error:
        "Password reset emails are temporarily unavailable because email delivery is not configured on this server.",
    };
  }

  const cleanTo = typeof to === "string" ? to.trim().toLowerCase() : "";
  if (!cleanTo || !resetUrl) {
    return {
      ok: false,
      code: "INVALID_EMAIL_REQUEST",
      error: "Unable to send password reset email.",
    };
  }

  const content = buildPasswordResetEmailContent({
    fullName,
    resetUrl,
    expiresMinutes,
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), EMAIL_TIMEOUT_MS);

  try {
    const response = await fetch(RESEND_API_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        from: config.from,
        to: [cleanTo],
        subject: content.subject,
        text: content.text,
        html: content.html,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        ok: false,
        code: "EMAIL_DELIVERY_FAILED",
        status: response.status,
        error: "Unable to send the reset email right now. Please try again later.",
      };
    }

    return { ok: true };
  } catch {
    return {
      ok: false,
      code: "EMAIL_DELIVERY_FAILED",
      error: "Unable to send the reset email right now. Please try again later.",
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = {
  getEmailConfig,
  resolvePublicAppUrl,
  sendPasswordResetEmail,
};
