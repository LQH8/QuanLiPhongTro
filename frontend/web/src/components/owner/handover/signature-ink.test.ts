import { describe, expect, it, vi } from "vitest";
import { applyInk, flattenOnWhite, SIGNATURE_INK } from "./signature-ink";

describe("signature ink", () => {
  it("draws with a fixed dark ink whatever the theme, so a dark-mode signature still prints", () => {
    const ctx = { strokeStyle: "#e6f1ef", lineWidth: 0, lineCap: "butt", lineJoin: "miter" } as unknown as CanvasRenderingContext2D;
    applyInk(ctx);
    expect(ctx.strokeStyle).toBe(SIGNATURE_INK);
    expect(SIGNATURE_INK.toLowerCase()).toBe("#10201e");
    expect(ctx.lineCap).toBe("round");
  });

  it("exports onto a white background (no transparent PNG that vanishes on dark or paper previews)", () => {
    const calls: string[] = [];
    const ctx = {
      set fillStyle(v: string) {
        calls.push(`fill:${v}`);
      },
      fillRect: vi.fn(() => calls.push("rect")),
      drawImage: vi.fn(() => calls.push("draw")),
    } as unknown as CanvasRenderingContext2D;
    const source = {} as HTMLCanvasElement;
    flattenOnWhite(ctx, source, 300, 120);
    expect(calls.map((c) => c.toLowerCase())).toEqual(["fill:#ffffff", "rect", "draw"]);
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 300, 120);
    expect(ctx.drawImage).toHaveBeenCalledWith(source, 0, 0);
  });
});
