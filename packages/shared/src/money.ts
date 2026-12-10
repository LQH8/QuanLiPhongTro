/** VND helpers. Money is always an integer number of đồng — never a float with decimals. */

const vndFormatter = new Intl.NumberFormat("vi-VN", {
  style: "currency",
  currency: "VND",
  maximumFractionDigits: 0,
});
const compactFormatter = new Intl.NumberFormat("vi-VN", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const numberFormatter = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });

/** 1500000 → "1.500.000 ₫" */
export function formatVND(amount: number): string {
  return vndFormatter.format(Math.round(amount));
}

/** 1500000 → "1,5 Tr" style compact label for charts / KPI tiles. */
export function formatVNDCompact(amount: number): string {
  return `${compactFormatter.format(Math.round(amount))} ₫`;
}

export function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

/** Round to whole đồng (half away from zero). */
export function roundVND(value: number): number {
  return value < 0 ? -Math.round(-value) : Math.round(value);
}

export function assertValidAmount(amount: number): void {
  if (!Number.isSafeInteger(amount)) {
    throw new RangeError(`Số tiền không hợp lệ: ${amount} (phải là số nguyên đồng)`);
  }
}

export function sumAmounts(values: readonly number[]): number {
  return values.reduce((acc, v) => acc + v, 0);
}
