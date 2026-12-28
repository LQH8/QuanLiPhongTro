/**
 * Signatures are documents, not UI: they are drawn in a fixed dark ink and exported on white, so a signature made
 * in dark mode is still legible on the light print page, in "Lưu PDF" and on paper.
 */
import { brand } from "@smarthost/config";

/** brand.textPrimary — the same ink as body text in the light theme. */
export const SIGNATURE_INK = brand.textPrimary;

export function applyInk(ctx: CanvasRenderingContext2D) {
  ctx.lineWidth = 2.4;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = SIGNATURE_INK;
}

/** Paints `source` onto `ctx` (an export canvas of the same pixel size) over an opaque white background. */
export function flattenOnWhite(ctx: CanvasRenderingContext2D, source: HTMLCanvasElement, width: number, height: number) {
  ctx.fillStyle = brand.surface;
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0);
}
