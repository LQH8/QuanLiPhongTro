/**
 * Invoice payment code: "SH" + 8 Crockford base32 chars (no I, L, O, U), e.g. "SH7K2Q9MXA".
 * No spaces/dashes: banks often strip or rewrite special characters in transfer content.
 */
export const CROCKFORD_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
export const PAYMENT_CODE_PREFIX = "SH";
export const PAYMENT_CODE_REGEX = /SH[0-9A-HJKMNP-TV-Z]{8}/i;

export function generatePaymentCode(randomBytes: (n: number) => Uint8Array): string {
  const bytes = randomBytes(8);
  let code = PAYMENT_CODE_PREFIX;
  for (const b of bytes) code += CROCKFORD_ALPHABET[b % 32];
  return code;
}

const CODE_BODY = "SH[0-9A-HJKMNP-TV-Z]{8}";
const WHOLE_TOKEN = new RegExp(`(?<![0-9A-Z])${CODE_BODY}(?![0-9A-Z])`, "g");
const EXACT = new RegExp(`^${CODE_BODY}$`);

/** True when the whole string is one payment code (e.g. SePay's parsed `code` field). */
export function isPaymentCode(value: string | null | undefined): boolean {
  return !!value && EXACT.test(value.trim().toUpperCase());
}

/**
 * Extract the payment code from bank transfer content (case-insensitive, tolerant of noise).
 * 1. a code that stands as its own token ("CK SH7K2Q9MXA phong A101") wins — joining tokens can fake a code
 *    ("CASH 12345678" → "CASH12345678" contains "SH12345678");
 * 2. otherwise the bank split the code ("SH 7K2Q-9MXA"): strip spaces/dots/dashes/underscores and search again.
 */
export function extractPaymentCode(content: string): string | null {
  const upper = content.toUpperCase();
  const token = upper.match(WHOLE_TOKEN);
  if (token?.[0]) return token[0];
  const normalized = upper.replace(/[\s.\-_]/g, "");
  const match = PAYMENT_CODE_REGEX.exec(normalized);
  return match ? match[0].toUpperCase() : null;
}
