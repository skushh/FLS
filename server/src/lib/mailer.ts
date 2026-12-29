import { createTransport } from "nodemailer";

import { env } from "../env";

export type Mail = { to: string; subject: string; text: string };

/**
 * Sends system emails (sign-up verification, approval/rejection notices).
 *
 * - Production: SMTP_* settings point at the cloud mail provider.
 * - Development (no SMTP_HOST): the email is printed to the server console so
 *   links can be followed locally.
 * - Tests: messages are captured in `sentMail` instead of being sent.
 */
export const sentMail: Mail[] = [];

const transport = env.SMTP_HOST
  ? createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS ?? "" } : undefined,
    })
  : null;

export async function sendMail(mail: Mail) {
  if (env.NODE_ENV === "test") {
    sentMail.push(mail);
    return;
  }
  if (!transport) {
    console.log(`\n--- email (not sent: SMTP_HOST is not set) ---\nTo: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n---\n`);
    return;
  }
  await transport.sendMail({ from: env.SMTP_FROM, to: mail.to, subject: mail.subject, text: mail.text });
}

/** Sends without failing the request: a mail outage must not undo a saved change. */
export async function sendMailSafely(mail: Mail) {
  try {
    await sendMail(mail);
    return true;
  } catch (err) {
    console.error("Email could not be sent:", err);
    return false;
  }
}
