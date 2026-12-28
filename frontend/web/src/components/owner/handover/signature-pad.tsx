"use client";

/**
 * Hand signature on the owner's phone / tablet: pointer events (finger, pen, mouse), exported as a PNG on white.
 * The pad is a white "paper" with fixed dark ink in both themes (see signature-ink.ts), so what is signed in dark
 * mode prints the same as what is signed in light mode.
 */
import * as React from "react";
import { Eraser } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { applyInk, flattenOnWhite } from "./signature-ink";

export interface SignaturePadHandle {
  toBlob: () => Promise<Blob | null>;
}

export const SignaturePad = React.forwardRef<
  SignaturePadHandle,
  { id: string; label: string; onSignedChange: (signed: boolean) => void; error?: string }
>(function SignaturePad({ id, label, onSignedChange, error }, ref) {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const drawing = React.useRef(false);
  const [signed, setSigned] = React.useState(false);

  const setup = React.useCallback(() => {
    const el = canvas.current;
    if (!el) return;
    const ratio = window.devicePixelRatio || 1;
    const { width, height } = el.getBoundingClientRect();
    el.width = Math.round(width * ratio);
    el.height = Math.round(height * ratio);
    const ctx = el.getContext("2d");
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    applyInk(ctx);
  }, []);

  React.useEffect(() => {
    setup();
  }, [setup]);

  React.useImperativeHandle(ref, () => ({
    toBlob: () =>
      new Promise((resolve) => {
        const src = canvas.current;
        if (!signed || !src) return resolve(null);
        const out = document.createElement("canvas");
        out.width = src.width;
        out.height = src.height;
        const ctx = out.getContext("2d");
        if (!ctx) return src.toBlob(resolve, "image/png");
        flattenOnWhite(ctx, src, out.width, out.height);
        out.toBlob(resolve, "image/png");
      }),
  }));

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = e.currentTarget.getContext("2d");
    if (!ctx) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    const p = point(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + 0.1, p.y + 0.1);
    ctx.stroke();
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const ctx = e.currentTarget.getContext("2d");
    if (!ctx) return;
    const p = point(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    if (!signed) {
      setSigned(true);
      onSignedChange(true);
    }
  };
  const clear = () => {
    const el = canvas.current;
    if (!el) return;
    el.getContext("2d")?.clearRect(0, 0, el.width, el.height);
    setup();
    setSigned(false);
    onSignedChange(false);
  };

  return (
    <div className="grid gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span id={`${id}-label`} className="text-[14px] font-semibold">
          {label}
        </span>
        <Button type="button" variant="ghost" size="sm" onClick={clear} disabled={!signed}>
          <Eraser aria-hidden /> Ký lại
        </Button>
      </div>
      <canvas
        ref={canvas}
        role="img"
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-hint`}
        className={cn(
          "h-36 w-full touch-none rounded-2xl border-2 border-dashed bg-white",
          error ? "border-danger-strong" : signed ? "border-secondary" : "border-border-strong",
        )}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
      />
      <p id={`${id}-hint`} className={cn("text-[13px]", error ? "text-danger-strong" : "text-muted-foreground-subtle")}>
        {error ?? (signed ? "Đã ký" : "Ký bằng ngón tay hoặc chuột trong khung")}
      </p>
    </div>
  );
});
