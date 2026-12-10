/**
 * VietQR (EMVCo / Napas) payload builder.
 * Spec summary: .claude/skills/qr-code-engineering/references/vietqr-emvco.md
 * The CRC check value is verified; the full payload must still be scanned once with a real bank app
 * before production (xác minh với tài liệu Napas).
 */

/** CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF. crc16ccitt("123456789") === "29B1" */
export function crc16ccitt(input: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(input)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Strip Vietnamese diacritics and keep printable ASCII (banks reject/alter other characters). */
export function toQrAscii(value: string, maxLength = 25): string {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

export function tlv(id: string, value: string): string {
  if (!/^\d{2}$/.test(id)) throw new Error(`Invalid TLV id: ${id}`);
  if (value.length === 0 || value.length > 99) throw new Error(`Invalid TLV length for ${id}`);
  if (!/^[\x20-\x7E]*$/.test(value)) throw new Error(`Non-ASCII value for ${id}`);
  return id + String(value.length).padStart(2, "0") + value;
}

export interface VietQrInput {
  /** 6-digit Napas BIN, e.g. "970436" (Vietcombank) */
  bankBin: string;
  /** digits only */
  accountNo: string;
  /** positive integer VND; omit for a static QR */
  amount?: number;
  /** transfer content — should contain the invoice payment_code */
  purpose?: string;
}

export function buildVietQrPayload({ bankBin, accountNo, amount, purpose }: VietQrInput): string {
  if (!/^\d{6}$/.test(bankBin)) throw new Error("bankBin must be 6 digits");
  if (!/^\d{4,19}$/.test(accountNo)) throw new Error("accountNo must be 4–19 digits");
  if (amount !== undefined && !(Number.isSafeInteger(amount) && amount > 0)) {
    throw new Error("amount must be a positive integer (VND)");
  }
  const beneficiary = tlv("00", bankBin) + tlv("01", accountNo);
  const merchantInfo = tlv("00", "A000000727") + tlv("01", beneficiary) + tlv("02", "QRIBFTTA");
  const cleanPurpose = purpose ? toQrAscii(purpose) : "";

  let payload =
    tlv("00", "01") +
    tlv("01", amount ? "12" : "11") +
    tlv("38", merchantInfo) +
    tlv("53", "704") +
    (amount ? tlv("54", String(amount)) : "") +
    tlv("58", "VN") +
    (cleanPurpose ? tlv("62", tlv("08", cleanPurpose)) : "");
  payload += "6304";
  return payload + crc16ccitt(payload);
}

/** Minimal TLV parser (tests / debugging). */
export function parseTlv(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  let i = 0;
  while (i < s.length) {
    const id = s.slice(i, i + 2);
    const len = Number(s.slice(i + 2, i + 4));
    out[id] = s.slice(i + 4, i + 4 + len);
    i += 4 + len;
  }
  return out;
}
