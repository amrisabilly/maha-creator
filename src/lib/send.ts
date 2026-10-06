// Outbound delivery. SERVER ONLY.
//
// WhatsApp goes through the official Cloud API and nothing else: unofficial
// blast tools get numbers banned, reliably, right before an event (PRD §9.1).
// Email goes through Resend — never our own SMTP.
import { Resend } from "resend";
export { mergeFields, waParams } from "./message.ts";

export type SendResult = {
  person_id: string;
  status: "sent" | "failed" | "dry_run";
  provider_id?: string;
  error?: string;
};

export const WA_TOKEN = process.env.WHATSAPP_TOKEN ?? "";
export const WA_PHONE_ID = process.env.WHATSAPP_PHONE_NUMBER_ID ?? "";
export const RESEND_KEY = process.env.RESEND_API_KEY ?? "";
export const EMAIL_FROM = process.env.EMAIL_FROM ?? "";

export const waConfigured = Boolean(WA_TOKEN && WA_PHONE_ID);
export const emailConfigured = Boolean(RESEND_KEY && EMAIL_FROM);

/** A provider rejection confirms that the message was not accepted. */
export class DeliveryRejected extends Error {}

export async function sendWhatsApp(
  to: string,
  templateName: string,
  language: string,
  params: string[],
): Promise<string | undefined> {
  if (!waConfigured) throw new DeliveryRejected("WhatsApp is not configured");
  const res = await fetch(`https://graph.facebook.com/v21.0/${WA_PHONE_ID}/messages`, {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
    headers: {
      Authorization: `Bearer ${WA_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: to.replace(/^\+/, ""),
      type: "template",
      template: {
        name: templateName,
        language: { code: language },
        components: params.length
          ? [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }]
          : [],
      },
    }),
  });

  const json = await res.json();
  if (!res.ok) {
    const message = json?.error?.message ?? `WhatsApp API returned ${res.status}`;
    if (res.status < 500) throw new DeliveryRejected(message);
    throw new Error(message);
  }
  return json?.messages?.[0]?.id;
}

// The reply-to mailbox doubles as the unsubscribe address.
const REPLY_TO = process.env.EMAIL_REPLY_TO || EMAIL_FROM.match(/<([^>]+)>/)?.[1] || EMAIL_FROM;

export type Email = { to: string; subject: string; body: string };

function toResend(e: Email) {
  return {
    from: EMAIL_FROM,
    to: e.to,
    replyTo: REPLY_TO,
    subject: e.subject,
    text: `${e.body}\n\n—\nTidak ingin menerima email ini lagi? Balas dengan "STOP".`,
    // ponytail: mailto unsubscribe, operator records it under Settings → Opt-outs.
    // A one-click HTTPS endpoint needs a service-role key; add it past Gmail's 5k/day bulk line.
    headers: { "List-Unsubscribe": `<mailto:${REPLY_TO}?subject=unsubscribe>` },
  };
}

export async function sendEmail(e: Email, idempotencyKey?: string) {
  if (!emailConfigured) throw new DeliveryRejected("Email is not configured");
  const options = { idempotencyKey, signal: AbortSignal.timeout(10_000) };
  const { data, error } = await new Resend(RESEND_KEY).emails.send(toResend(e), options);
  if (error) {
    if (error.statusCode && error.statusCode < 500) throw new DeliveryRejected(error.message);
    throw new Error(error.message);
  }
  return data?.id;
}

/** Up to 100 emails in one Resend call. All succeed or all fail. */
export async function sendEmailBatch(emails: Email[]) {
  const { data, error } = await new Resend(RESEND_KEY).batch.send(emails.map(toResend));
  if (error) throw new Error(error.message);
  return data?.data.map((d) => d.id) ?? [];
}
