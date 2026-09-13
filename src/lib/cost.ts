// Campaign cost estimation (PRD §9.2).
//
// Indonesian WhatsApp marketing templates run about USD 0.027 per delivered
// message and get NO volume discount at any tier — Meta prices them that way
// deliberately. Utility templates are roughly 7x cheaper, so anything genuinely
// transactional should be templated as utility.

export const WA_MARKETING_USD = 0.027;
export const WA_UTILITY_USD = WA_MARKETING_USD / 7;

/** Email is effectively free per message next to WhatsApp. */
export const EMAIL_USD = 0.0004;

export const USD_IDR = Number(process.env.USD_IDR_RATE ?? 16500);

export type CostInput = {
  recipients: number;
  channel: "wa" | "email";
  category?: "marketing" | "utility";
  rate?: number;
};

export function unitCostUsd({ channel, category = "marketing" }: Omit<CostInput, "recipients">) {
  if (channel === "email") return EMAIL_USD;
  return category === "utility" ? WA_UTILITY_USD : WA_MARKETING_USD;
}

export function estimateCost(input: CostInput) {
  const rate = input.rate ?? USD_IDR;
  const unitUsd = unitCostUsd(input);
  const usd = unitUsd * input.recipients;
  return {
    recipients: input.recipients,
    unitUsd,
    usd,
    idr: Math.round(usd * rate),
    unitIdr: Math.round(unitUsd * rate),
    rate,
  };
}

/** Above this, the composer demands a typed confirmation before sending. */
export const CONFIRM_THRESHOLD_IDR = Number(process.env.CAMPAIGN_CONFIRM_IDR ?? 250_000);

export function needsTypedConfirmation(idr: number) {
  return idr >= CONFIRM_THRESHOLD_IDR;
}
