export interface MailTemplateContent {
  subject: string;
  text: string;
  html: string;
}

export interface PasswordResetTemplateInput {
  recipientName?: string | null;
  resetUrl: string;
  expiresInMinutes: number;
}

export interface PasswordResetNotificationTemplateInput {
  recipientName?: string | null;
  resetAt: Date;
}

export interface StudentActivationTemplateInput {
  recipientName?: string | null;
  activationUrl: string;
  expiresInMinutes: number;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function greeting(name: string | null | undefined): string {
  const cleaned = typeof name === "string" ? name.trim() : "";
  return cleaned ? `Hi ${cleaned},` : "Hello,";
}

function wrapHtmlEmail(title: string, bodyHtml: string): string {
  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8" />',
    `<title>${escapeHtml(title)}</title>`,
    "</head>",
    '<body style="margin:0;padding:24px;background-color:#f8fafc;color:#0f172a;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.5;">',
    '<div style="max-width:560px;margin:0 auto;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:10px;padding:24px;">',
    '<p style="margin:0 0 12px;font-size:12px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:#4f46e5;">Campus MSOT</p>',
    bodyHtml,
    '<hr style="margin:24px 0 16px;border:none;border-top:1px solid #e2e8f0;" />',
    '<p style="margin:0;font-size:12px;color:#64748b;">Campus MSOT · Mirai School of Technology</p>',
    "</div>",
    "</body>",
    "</html>",
  ].join("\n");
}

function formatIst(date: Date): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
    hour12: true,
  }).format(date);
}

/** Plain-text and HTML email for a password-reset request (plan.md §10.1 item 7). */
export function passwordResetTemplate(input: PasswordResetTemplateInput): MailTemplateContent {
  const subject = "Reset your Campus MSOT password";
  const hello = greeting(input.recipientName);
  const mins = input.expiresInMinutes;

  const text = [
    hello,
    "",
    "We received a request to reset your Campus MSOT password.",
    "Use the single-use link below to choose a new password:",
    "",
    input.resetUrl,
    "",
    `This link expires in ${mins} minutes and can be used once.`,
    "If you did not request a password reset, you can ignore this email; your password has not changed.",
    "",
    "Campus MSOT · Mirai School of Technology",
  ].join("\n");

  const safeHref = escapeHtml(input.resetUrl);
  const bodyHtml = [
    `<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#0f172a;">Reset your password</h1>`,
    `<p style="margin:0 0 12px;font-size:14px;">${escapeHtml(hello)}</p>`,
    `<p style="margin:0 0 16px;font-size:14px;">We received a request to reset your Campus MSOT password. This link expires in <strong>${mins} minutes</strong> and can be used once.</p>`,
    `<p style="margin:0 0 20px;"><a href="${safeHref}" style="display:inline-block;background-color:#4f46e5;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:10px 18px;border-radius:6px;">Reset password</a></p>`,
    `<p style="margin:0 0 8px;font-size:13px;color:#475569;">If the button does not work, copy and paste this link into your browser:</p>`,
    `<p style="margin:0 0 16px;font-size:12px;word-break:break-all;color:#334155;">${safeHref}</p>`,
    `<p style="margin:0;font-size:13px;color:#64748b;">If you did not request a password reset, you can ignore this email. Your password has not changed.</p>`,
  ].join("\n");

  return {
    subject,
    text,
    html: wrapHtmlEmail(subject, bodyHtml),
  };
}

/** Plain-text and HTML confirmation sent after a password reset completes. */
export function passwordResetNotificationTemplate(
  input: PasswordResetNotificationTemplateInput,
): MailTemplateContent {
  const subject = "Your Campus MSOT password was changed";
  const hello = greeting(input.recipientName);
  const when = `${formatIst(input.resetAt)} IST`;

  const text = [
    hello,
    "",
    `Your Campus MSOT password was changed on ${when}.`,
    "All active sessions have been signed out for your security.",
    "",
    "If you did not make this change, contact your campus administrator immediately.",
    "",
    "Campus MSOT · Mirai School of Technology",
  ].join("\n");

  const bodyHtml = [
    `<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#0f172a;">Password changed</h1>`,
    `<p style="margin:0 0 12px;font-size:14px;">${escapeHtml(hello)}</p>`,
    `<p style="margin:0 0 12px;font-size:14px;">Your Campus MSOT password was changed on <strong>${escapeHtml(when)}</strong>.</p>`,
    `<p style="margin:0 0 16px;font-size:14px;">All active sessions have been signed out for your security.</p>`,
    `<p style="margin:0;font-size:13px;color:#64748b;">If you did not make this change, contact your campus administrator immediately.</p>`,
  ].join("\n");

  return {
    subject,
    text,
    html: wrapHtmlEmail(subject, bodyHtml),
  };
}

/** Plain-text and HTML email for student roster activation (plan.md §6.2). */
export function studentActivationTemplate(
  input: StudentActivationTemplateInput,
): MailTemplateContent {
  const subject = "Activate your Campus MSOT student account";
  const hello = greeting(input.recipientName);
  const mins = input.expiresInMinutes;

  const text = [
    hello,
    "",
    "Use the single-use link below to verify your roll number and set your Campus MSOT password:",
    "",
    input.activationUrl,
    "",
    `This link expires in ${mins} minutes and can be used once.`,
    "If you did not request account activation, you can ignore this email.",
    "",
    "Campus MSOT · Mirai School of Technology",
  ].join("\n");

  const safeHref = escapeHtml(input.activationUrl);
  const bodyHtml = [
    `<h1 style="margin:0 0 16px;font-size:20px;line-height:1.3;color:#0f172a;">Activate your student account</h1>`,
    `<p style="margin:0 0 12px;font-size:14px;">${escapeHtml(hello)}</p>`,
    `<p style="margin:0 0 16px;font-size:14px;">Use the link below to verify your roll number and set your password for Campus MSOT. This link expires in <strong>${mins} minutes</strong> and can be used once.</p>`,
    `<p style="margin:0 0 20px;"><a href="${safeHref}" style="display:inline-block;background-color:#4f46e5;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:10px 18px;border-radius:6px;">Activate account</a></p>`,
    `<p style="margin:0 0 8px;font-size:13px;color:#475569;">If the button does not work, copy and paste this link into your browser:</p>`,
    `<p style="margin:0 0 16px;font-size:12px;word-break:break-all;color:#334155;">${safeHref}</p>`,
    `<p style="margin:0;font-size:13px;color:#64748b;">If you did not request account activation, you can ignore this email.</p>`,
  ].join("\n");

  return {
    subject,
    text,
    html: wrapHtmlEmail(subject, bodyHtml),
  };
}
