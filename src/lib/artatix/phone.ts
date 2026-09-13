// Artatix exports E.164 without the "+" — but not always Indonesian. The sample
// contains a UK number (447…), so we must not blindly prepend 62.

/**
 * Normalizes a phone number to E.164. Returns null when there are too few
 * digits to be a real number.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;

  const hadPlus = raw.trim().startsWith("+");
  let digits = raw.replace(/\D/g, "");
  if (!digits) return null;

  // Local Indonesian form: 08xx… -> +628xx…
  if (!hadPlus && digits.startsWith("0")) {
    digits = "62" + digits.replace(/^0+/, "");
  }

  // Anything else is already country-coded (62…, 44…, 65…) — keep it as-is.
  if (digits.length < 8 || digits.length > 15) return null;
  return "+" + digits;
}
