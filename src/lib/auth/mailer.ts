import nodemailer from "nodemailer";

export interface EmailDeliveryResult {
  sent: boolean;
  provider: "smtp" | "resend" | "none";
  reason?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export async function sendRegistrationCredentialsEmail(params: {
  toEmail: string;
  name: string;
  username: string;
  password: string;
  loginUrl: string;
}): Promise<EmailDeliveryResult> {
  const subject = "Welcome to Awaaz Saathi – Your Login Credentials";
  const textBody = [
    `Namaste ${params.name},`,
    "",
    "Your Awaaz Saathi account has been created successfully.",
    "Use the username and password below to sign in:",
    "",
    `Username: ${params.username}`,
    `Password: ${params.password}`,
    `Registered Email: ${params.toEmail}`,
    "",
    `Sign in here: ${params.loginUrl}`,
    "",
    "Please keep your login details safe and do not share them with anyone.",
    "- Awaaz Saathi Team",
  ].join("\n");

  const htmlBody = `
    <div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#0D081C;color:#F8FAFC;border-radius:16px;border:1px solid #3B2870;">
      <h2 style="margin:0 0 8px;color:#A855F7;">Awaaz Saathi</h2>
      <p style="margin:0 0 16px;color:#CBD5E1;font-size:14px;">Namaste <strong>${escapeHtml(params.name)}</strong>,</p>
      <p style="margin:0 0 16px;color:#E2E8F0;font-size:14px;">
        Your Awaaz Saathi account is ready. Please use your username and password below to sign in:
      </p>
      <div style="background:#16102B;border:1px solid #4C3394;border-radius:12px;padding:16px;margin:16px 0;">
        <div style="margin-bottom:8px;font-size:13px;color:#94A3B8;">Username</div>
        <div style="font-size:16px;font-weight:700;color:#22D3EE;margin-bottom:14px;">${escapeHtml(params.username)}</div>
        <div style="margin-bottom:8px;font-size:13px;color:#94A3B8;">Password</div>
        <div style="font-size:16px;font-weight:700;color:#FFFFFF;">${escapeHtml(params.password)}</div>
      </div>
      <p style="margin:16px 0;font-size:13px;color:#CBD5E1;">
        Sign in here: <a href="${escapeHtml(params.loginUrl)}" style="color:#22D3EE;">${escapeHtml(params.loginUrl)}</a>
      </p>
      <p style="margin:16px 0 0;font-size:12px;color:#94A3B8;">
        Keep your credentials private. After signing in once, Awaaz Saathi keeps you logged in automatically.
      </p>
    </div>
  `;

  // Option A: SMTP via Nodemailer (e.g. Gmail App Password or custom SMTP)
  const smtpUser = process.env.SMTP_USER?.trim();
  const smtpPass = process.env.SMTP_PASS?.trim();
  if (smtpUser && smtpPass) {
    const smtpHost = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
    const smtpPort = Number(process.env.SMTP_PORT || "465");
    const smtpFrom = process.env.SMTP_FROM?.trim() || `Awaaz Saathi <${smtpUser}>`;

    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: Number.isFinite(smtpPort) ? smtpPort : 465,
        secure: smtpPort === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      await transporter.sendMail({
        from: smtpFrom,
        to: params.toEmail,
        subject,
        text: textBody,
        html: htmlBody,
      });

      return { sent: true, provider: "smtp" };
    } catch (err) {
      console.error("[Mailer SMTP Error]:", err instanceof Error ? err.message : err);
      return {
        sent: false,
        provider: "smtp",
        reason: "Could not send email via configured SMTP server. Check SMTP credentials.",
      };
    }
  }

  // Option B: Resend HTTP API
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    const fromAddr = process.env.EMAIL_FROM?.trim() || "Awaaz Saathi <onboarding@resend.dev>";
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromAddr,
          to: [params.toEmail],
          subject,
          text: textBody,
          html: htmlBody,
        }),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => "");
        console.error("[Mailer Resend Error]:", res.status, errText);
        return {
          sent: false,
          provider: "resend",
          reason: `Email delivery failed (${res.status}). Verify RESEND_API_KEY and EMAIL_FROM.`,
        };
      }
      return { sent: true, provider: "resend" };
    } catch (err) {
      console.error("[Mailer Resend Error]:", err instanceof Error ? err.message : err);
      return {
        sent: false,
        provider: "resend",
        reason: "Network error while sending email via Resend.",
      };
    }
  }

  return {
    sent: false,
    provider: "none",
    reason:
      "Email provider is not configured on the server (set SMTP_USER + SMTP_PASS or RESEND_API_KEY).",
  };
}
