/**
 * Common Vietnamese banks for the receiving-account picker: Napas BIN (VietQR "acquirer id", 6 digits) + short code.
 * Xác minh với danh sách ngân hàng của Napas / VietQR (api.vietqr.io/v2/banks) trước khi thêm mã mới.
 */
export interface VnBank {
  bin: string;
  code: string;
  name: string;
}

export const VN_BANKS: readonly VnBank[] = [
  { bin: "970436", code: "VCB", name: "Vietcombank" },
  { bin: "970415", code: "ICB", name: "VietinBank" },
  { bin: "970418", code: "BIDV", name: "BIDV" },
  { bin: "970405", code: "VBA", name: "Agribank" },
  { bin: "970407", code: "TCB", name: "Techcombank" },
  { bin: "970422", code: "MB", name: "MB Bank" },
  { bin: "970416", code: "ACB", name: "ACB" },
  { bin: "970432", code: "VPB", name: "VPBank" },
  { bin: "970423", code: "TPB", name: "TPBank" },
  { bin: "970403", code: "STB", name: "Sacombank" },
  { bin: "970441", code: "VIB", name: "VIB" },
  { bin: "970437", code: "HDB", name: "HDBank" },
  { bin: "970443", code: "SHB", name: "SHB" },
  { bin: "970448", code: "OCB", name: "OCB" },
  { bin: "970426", code: "MSB", name: "MSB" },
  { bin: "970440", code: "SEAB", name: "SeABank" },
  { bin: "970431", code: "EIB", name: "Eximbank" },
  { bin: "970449", code: "LPB", name: "LPBank" },
  { bin: "970428", code: "NAB", name: "Nam A Bank" },
  { bin: "970409", code: "BAB", name: "Bac A Bank" },
];

/** Account holder as banks print it: upper-case ASCII without diacritics ("Nguyễn Văn Đức" → "NGUYEN VAN DUC"). */
export function bankHolderName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "D")
    .toUpperCase()
    .replace(/[^A-Z0-9 ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Slug for a custom service code: lower-case ASCII + underscores, ≤ 30 chars ("Gửi xe máy" → "gui_xe_may"). */
export function serviceCodeOf(name: string): string {
  const slug = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 30)
    .replace(/_+$/g, "");
  return slug || "dich_vu";
}

const bankKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/bank$/, "");

/**
 * Does a SePay `gateway` ("Vietcombank", "MBBank", "TPBank", …) name this registered bank?
 * Compared on letters/digits only, without a trailing "bank", against both the short code and the display name.
 */
export function bankMatchesGateway(gateway: string | null | undefined, bank: { bank_code: string; bank_name: string }): boolean {
  if (!gateway) return false;
  const g = bankKey(gateway);
  return g.length > 0 && (g === bankKey(bank.bank_code) || g === bankKey(bank.bank_name));
}
