/** Outbound mail through Resend. Server only. */
import "server-only";
import { HubError } from "./errors";

export function emailConfigured(): boolean {
  return Boolean(process.env.HUB_RESEND_API_KEY?.trim() && process.env.HUB_EMAIL_FROM?.trim());
}

export async function sendEmail(input: { to: string; subject: string; text: string; html: string }): Promise<void> {
  const key = process.env.HUB_RESEND_API_KEY?.trim();
  const from = process.env.HUB_EMAIL_FROM?.trim();
  if (!key || !from) {
    throw new HubError("Email isn't set up yet. Add HUB_RESEND_API_KEY and HUB_EMAIL_FROM on the server.", 503);
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to: [input.to], subject: input.subject, text: input.text, html: input.html }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const detail = body.slice(0, 180).replace(/\s+/g, " ");
    throw new HubError(`The email service refused the message (${res.status}). ${detail}`.trim(), 502);
  }
}
