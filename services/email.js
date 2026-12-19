const RESEND_ENDPOINT = "https://api.resend.com/emails";
const EMAIL_TIMEOUT_MS = 10000;

function getEmailProviderConfig() {
  const resendApiKey =
    typeof process.env.RESEND_API_KEY === "string"
      ? process.env.RESEND_API_KEY.trim()
      : "";
  const fromEmail =
    typeof process.env.EMAIL_FROM === "string"
      ? process.env.EMAIL_FROM.trim()
      : "";
  if (resendApiKey && fromEmail) {
    return {
      provider: "resend",
      apiKey: resendApiKey,
      from: fromEmail,
    };
  }
  return null;
}

function isEmailProviderConfigured() {
  return Boolean(getEmailProviderConfig());
}

function resolveAppBaseUrl(req) {
  const configured =
    typeof process.env.APP_URL === "string" ? process.env.APP_URL.trim() : "";
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "https:" || parsed.protocol === "http:") {
        return parsed.origin;
      }
    } catch {
      // Fall through to request-derived host
    }
  }
  const forwardedProto =
    req && req.headers ? String(req.headers["x-forwarded-proto"] || "").split(",")[0].trim() : "";
  const protocol = forwardedProto === "https" || (req && req.secure) ? "https" : "http";
  const forwardedHost =
    req && req.headers ? String(req.headers["x-forwarded-host"] || req.headers.host || "").split(",")[0].trim() : "";
  if (forwardedHost) {
    return `${protocol}://${forwardedHost}`;
  }
  return "http://localhost:3000";
}

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function sendPasswordResetEmail({ to, fullName, resetUrl }) {
  const config = getEmailProviderConfig();
  if (!config) {
    return { sent: false, reason: "NOT_CONFIGURED" };
  }

  const safeName = escapeHtml(fullName || "Reader");
  const safeUrl = escapeHtml(resetUrl);
  const subject = "Reset your Everyday Philosophy password";
  const text = [
    `Hello ${fullName || "Reader"},`,
    "",
    "We received a request to reset the password for your Everyday Philosophy account.",
    "Use the link below within 30 minutes to choose a new password:",
    resetUrl,
    "",
    "If you did not request this, you can safely ignore this email.",
    "",
    "— Everyday Philosophy",
  ].join("\n");

  const html = [
    `<div style="font-family: Georgia, serif; color: #1c1e1a; line-height: 1.6; max-width: 560px; margin: 0 auto; padding: 24px;">`,
    `<h2 style="margin: 0 0 16px; color: #264234;">Reset your password</h2>`,
    `<p>Hello ${safeName},</p>`,
    `<p>We received a request to reset the password for your Everyday Philosophy account. This link will expire in 30 minutes and can only be used once.</p>`,
    `<p style="margin: 24px 0;"><a href="${safeUrl}" style="display: inline-block; padding: 12px 22px; background-color: #264234; color: #faf6ed; text-decoration: none; border-radius: 999px; font-family: system-ui, sans-serif; font-weight: 600;">Choose a new password</a></p>`,
    `<p style="font-size: 13px; color: #5b5d56;">If the button does not work, copy and paste this link into your browser:<br />${safeUrl}</p>`,
    `<p style="font-size: 13px; color: #5b5d56;">If you did not request a password reset, you can safely ignore this message.</p>`,
    `</div>`,
  ].join("");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), EMAIL_TIMEOUT_MS);
  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: config.from,
        to: [to],
        subject,
        text,
        html,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return { sent: false, reason: `PROVIDER_HTTP_${response.status}` };
    }
    return { sent: true };
  } catch {
    return { sent: false, reason: "PROVIDER_NETWORK_ERROR" };
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = {
  isEmailProviderConfigured,
  resolveAppBaseUrl,
  sendPasswordResetEmail,
};
