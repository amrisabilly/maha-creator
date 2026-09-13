// Outbound delivery. SERVER ONLY.
//
// WhatsApp goes through the official Cloud API and nothing else: unofficial
// blast tools get numbers banned, reliably, right before an event (PRD §9.1).
// Email goes through Resend — never our own SMTP.
import { Resend } from "resend";

export type Recipient = {
  person_id: string;
  name: string;
  phone_e164: string;
  email: string | null;
};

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

export function mergeFields(body: string, vars: Record<string, string>) {
  return body.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? `{{${k}}}`);
}

/** Positional {{1}},{{2}}… parameters, in the order Meta approved the template. */
export async function sendWhatsApp(
  to: string,
  templateName: string,
  language: string,
  params: string[],
): Promise<SendResult["provider_id"]> {
  const res = await fetch(`https://graph.facebook.com/v21.0/${WA_PHONE_ID}/messages`, {
    method: "POST",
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
  if (!res.ok) throw new Error(json?.error?.message ?? `WhatsApp API returned ${res.status}`);
  return json?.messages?.[0]?.id;
}

export async function sendEmail(to: string, subject: string, body: string) {
  const resend = new Resend(RESEND_KEY);
  const { data, error } = await resend.emails.send({
    from: EMAIL_FROM,
    to,
    subject,
    text: body,
  });
  if (error) throw new Error(error.message);
  return data?.id;
}
