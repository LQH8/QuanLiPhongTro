import "server-only";
import QRCode from "qrcode";
import { brand } from "@smarthost/config";
import { buildVietQrPayload } from "@smarthost/shared";
import type { BankAccount } from "@smarthost/types";

/** VietQR for the OUTSTANDING amount with the invoice payment code as transfer content. */
export async function invoiceQrDataUrl(bank: BankAccount, amount: number, paymentCode: string): Promise<string | null> {
  if (amount <= 0) return null;
  try {
    const payload = buildVietQrPayload({ bankBin: bank.bank_bin, accountNo: bank.account_number, amount, purpose: paymentCode });
    return await QRCode.toDataURL(payload, { errorCorrectionLevel: "M", margin: 2, width: 320, color: { dark: brand.qrInk, light: brand.surface } });
  } catch {
    return null;
  }
}

/** Plain URL QR (printed room cards). High error correction: cards get scuffed on doors. */
export async function urlQrDataUrl(url: string): Promise<string | null> {
  try {
    return await QRCode.toDataURL(url, { errorCorrectionLevel: "Q", margin: 2, width: 480, color: { dark: brand.qrInk, light: brand.surface } });
  } catch {
    return null;
  }
}
