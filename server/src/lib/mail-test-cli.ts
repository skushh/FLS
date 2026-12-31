/**
 * Sends one test email with the SMTP settings in server/.env:
 *   npm run mail:test -- you@example.com
 */
import { env } from "../env";
import { checkMailer, sendMail } from "./mailer";

const to = process.argv[2];
if (!to || !to.includes("@")) {
  console.error("Usage: npm run mail:test -- you@example.com");
  process.exit(1);
}
if (!env.SMTP_HOST) {
  console.error("SMTP_HOST is empty in server/.env, so nothing would be sent. See server/README.md, \"Sending email\".");
  process.exit(1);
}

await checkMailer();
try {
  await sendMail({
    to,
    subject: "Test email – FRSD File Library System",
    greeting: "Hello,",
    paragraphs: ["This is a test from the FRSD File Library System. If you can read this, email sending works."],
    action: { label: "Open FLS", url: `${env.APP_URL.replace(/\/$/, "")}/sign-in` },
  });
  console.log(`Sent to ${to}. Check the inbox (and the Spam folder the first time).`);
} catch (err) {
  console.error("Sending failed:", err instanceof Error ? err.message : err);
  process.exit(1);
}
