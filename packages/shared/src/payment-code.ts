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

/** Extract the first payment code from bank transfer content (case-insensitive, tolerant of noise). */
export function extractPaymentCode(content: string): string | null {
  const normalized = content.toUpperCase().replace(/[\s.\-_]/g, "");
  const match = PAYMENT_CODE_REGEX.exec(normalized);
  return match ? match[0].toUpperCase() : null;
}
