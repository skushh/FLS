import { createTransport } from "nodemailer";

import { env } from "../env";

/**
 * Sends system emails (sign-up confirmation, approval and rejection notices).
 *
 * - Real sending: set SMTP_* in server/.env (e.g. the FLS Gmail account with an
 *   app password; see server/README.md).
 * - Development without SMTP_HOST: the email is printed to the server console
 *   so links can be followed locally.
 * - Tests: messages are captured in `sentMail` instead of being sent.
 */

/** Content of a system email. The HTML and plain-text versions are built from it. */
export type MailContent = {
  to: string;
  subject: string;
  /** e.g. "Hello Juan," */
  greeting: string;
  paragraphs: string[];
  /** The main button, e.g. "Confirm my email" → link. */
  action?: { label: string; url: string };
  /** Small print under the button. */
  note?: string;
};

export type Mail = { to: string; subject: string; text: string; html: string };

export const sentMail: Mail[] = [];

const smtpUser = env.SMTP_USER?.trim() || undefined;
const from = env.SMTP_FROM?.trim() || (smtpUser ? `FRSD File Library <${smtpUser}>` : "FRSD File Library <no-reply@localhost>");

const transport = env.SMTP_HOST?.trim()
  ? createTransport({
      host: env.SMTP_HOST.trim(),
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      // Gmail app passwords are shown with spaces ("abcd efgh ..."); either form works.
      auth: smtpUser ? { user: smtpUser, pass: (env.SMTP_PASS ?? "").replace(/\s+/g, "") } : undefined,
    })
  : null;

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Plain-text version: what simple mail apps show, and what tests read. */
function toText(m: MailContent) {
  const parts = [m.greeting, ...m.paragraphs];
  if (m.action) parts.push(`${m.action.label}:\n${m.action.url}`);
  if (m.note) parts.push(m.note);
  parts.push("— FRSD File Library System, CAGELCO II");
  return parts.join("\n\n");
}

/**
 * HTML version. Email apps ignore stylesheets and web fonts, so everything is
 * inline and table-based. Colours follow the FLS logo (navy, amber, blue).
 */
function toHtml(m: MailContent) {
  const p = (t: string) => `<p style="margin:0 0 16px;font-size:15px;line-height:24px;color:#2B3245;">${escape(t)}</p>`;
  const button = m.action
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;"><tr><td style="border-radius:10px;background:#1D4ED8;">
         <a href="${escape(m.action.url)}" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:600;color:#FFFFFF;text-decoration:none;border-radius:10px;">${escape(m.action.label)}</a>
       </td></tr></table>
       <p style="margin:0 0 20px;font-size:12.5px;line-height:19px;color:#646C82;">If the button does not work, copy this link into your browser:<br>
         <a href="${escape(m.action.url)}" style="color:#1D4ED8;word-break:break-all;">${escape(m.action.url)}</a></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;padding:0;background:#F5F6FA;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F6FA;padding:32px 12px;font-family:Segoe UI,Roboto,Helvetica,Arial,sans-serif;">
<tr><td align="center">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border-radius:16px;overflow:hidden;border:1px solid #DDE2EC;">
    <tr><td style="background:#12243F;padding:22px 32px;">
      <span style="font-size:22px;font-weight:800;letter-spacing:1px;color:#FFFFFF;">F</span><span style="font-size:22px;font-weight:800;letter-spacing:1px;color:#F59E0B;">L</span><span style="font-size:22px;font-weight:800;letter-spacing:1px;color:#7FB0FF;">S</span>
      <span style="font-size:13px;color:#C9D3E6;padding-left:10px;">File Library System · CAGELCO II FRSD</span>
    </td></tr>
    <tr><td style="padding:32px 32px 12px;">
      <h1 style="margin:0 0 18px;font-size:20px;line-height:28px;color:#141A2E;">${escape(m.subject.split(" – ")[0] ?? m.subject)}</h1>
      ${p(m.greeting)}
      ${m.paragraphs.map(p).join("")}
      ${button}
      ${m.note ? `<p style="margin:0 0 20px;font-size:13px;line-height:20px;color:#646C82;">${escape(m.note)}</p>` : ""}
    </td></tr>
    <tr><td style="padding:16px 32px 24px;border-top:1px solid #ECEEF4;font-size:12px;line-height:18px;color:#8A91A5;">
      Finance and Related Services Department, CAGELCO II. This is an automatic message from the File Library System.
    </td></tr>
  </table>
</td></tr></table></body></html>`;
}

export function composeMail(m: MailContent): Mail {
  return { to: m.to, subject: m.subject, text: toText(m), html: toHtml(m) };
}

export async function sendMail(content: MailContent) {
  const mail = composeMail(content);
  if (env.NODE_ENV === "test") {
    sentMail.push(mail);
    return;
  }
  if (!transport) {
    console.log(`\n--- email (not sent: SMTP_HOST is not set) ---\nTo: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n---\n`);
    return;
  }
  await transport.sendMail({ from, to: mail.to, subject: mail.subject, text: mail.text, html: mail.html });
}

/** Sends without failing the request: a mail outage must not undo a saved change. */
export async function sendMailSafely(content: MailContent) {
  try {
    await sendMail(content);
    return true;
  } catch (err) {
    console.error("Email could not be sent:", err instanceof Error ? err.message : err);
    return false;
  }
}

/**
 * Checks the SMTP login once at startup and says so in the server window, so a
 * wrong app password shows up immediately instead of at the first sign-up.
 */
export async function checkMailer() {
  if (env.NODE_ENV === "test") return;
  if (!transport) {
    console.log("Email: not configured (SMTP_HOST is empty). Emails are printed here instead of being sent.");
    return;
  }
  try {
    await transport.verify();
    console.log(`Email: ready, sending as ${from}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`Email: could not sign in to ${env.SMTP_HOST} as ${smtpUser ?? "(no SMTP_USER)"}: ${message}`);
    if (/535|Username and Password not accepted|BadCredentials/i.test(message)) {
      console.error("  Gmail needs an app password (not the normal password). See server/README.md, \"Sending email\".");
    }
  }
}
