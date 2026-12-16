import * as React from "react";
import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { Check, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

/*
 * Button system. The physical model (lift, press, focus ring, icon stroke, tones, sheen) lives in globals.css
 * (.btn / .btn-*); this file only picks the classes. Variants:
 *   primary    teal gradient, inset highlight, tinted shadow — the one main action of a view
 *   accent     primary + a single hover sheen — hero CTAs ("Lập hóa đơn tháng")
 *   secondary  light glass / raised fill with a teal hairline — the companion action
 *   outline, ghost  quiet; hover tint follows `tone` (info = water/print, warning = reminders, coral = electricity,
 *              danger = delete/cancel/reverse)
 *   destructive solid ruby — ONLY the final confirm of void invoice / end contract / reverse payment
 *   hero       white on teal hero cards (with sheen); soft, coral, success, navy, link — special cases
 */
export const buttonVariants = cva(
  "btn relative inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl text-[15px] font-semibold disabled:pointer-events-none disabled:opacity-50 aria-busy:cursor-progress [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "btn-primary btn-lift",
        accent: "btn-primary btn-lift btn-sheen",
        secondary: "btn-secondary btn-lift",
        outline: "btn-outline",
        ghost: "btn-ghost",
        destructive: "btn-danger btn-lift",
        hero: "btn-lift btn-sheen bg-surface text-secondary-hover shadow-card [--sheen:color-mix(in_oklab,var(--brand)_22%,transparent)] hover:shadow-lift active:bg-brand-soft",
        soft: "bg-secondary-soft text-secondary-hover hover:bg-brand-bright/25 active:bg-border",
        coral: "btn-lift bg-coral-strong text-on-strong shadow-card hover:shadow-lift active:opacity-90",
        success: "bg-success-strong text-on-strong hover:opacity-90",
        navy: "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-active",
        link: "h-auto px-0 text-secondary underline-offset-4 hover:underline active:text-secondary-active",
      },
      tone: {
        neutral: "",
        info: "btn-tone-info",
        warning: "btn-tone-warning",
        coral: "btn-tone-coral",
        danger: "btn-tone-danger",
      },
      size: {
        sm: "h-9 px-3 text-sm",
        md: "h-11 px-4",
        lg: "h-12 rounded-2xl px-6 text-base",
        xl: "h-14 rounded-2xl px-7 text-[17px]",
        icon: "size-11",
        "icon-sm": "size-9",
      },
    },
    defaultVariants: { variant: "primary", size: "md", tone: "neutral" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** label swaps for a spinner (+ `loadingText`); the button keeps its width */
  loading?: boolean;
  /** short text beside the spinner while loading, e.g. "Đang lưu…" */
  loadingText?: string;
  /** shows a check in place of the label (caller resets after ~900 ms — see useSuccessFlash) */
  success?: boolean;
}

/** Stack cell: every state occupies the same grid cell, so the button is as wide as its widest state — no jump. */
const CELL = "col-start-1 row-start-1 inline-flex items-center justify-center gap-2 transition-opacity duration-(--dur-fast)";

export function Button({ className, variant, tone, size, asChild, loading, loadingText, success, disabled, children, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  const overlay = loading || success;
  return (
    <Comp
      className={cn(buttonVariants({ variant, tone, size }), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          <span className="grid">
            <span className={cn(CELL, overlay && "opacity-0")}>{children}</span>
            {loadingText ? (
              <span className={cn(CELL, !loading && "invisible opacity-0")} aria-hidden>
                <Loader2 className="animate-spin" />
                {loadingText}
              </span>
            ) : null}
          </span>
          {loading && !loadingText ? (
            <span className="absolute inset-0 flex items-center justify-center animate-fade-in" aria-hidden>
              <Loader2 className="animate-spin" />
            </span>
          ) : success ? (
            <span className="absolute inset-0 flex items-center justify-center animate-fade-in" aria-hidden>
              <Check />
            </span>
          ) : null}
          {loading ? <span className="sr-only" role="status">{loadingText ?? "Đang xử lý…"}</span> : null}
          {success ? <span className="sr-only" role="status">Đã xong</span> : null}
        </>
      )}
    </Comp>
  );
}

/** Success flash for a button: returns [success, flash()] — success stays true for 900 ms. */
export function useSuccessFlash(holdMs = 900): [boolean, () => void] {
  const [on, setOn] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  React.useEffect(() => () => clearTimeout(timer.current), []);
  const flash = React.useCallback(() => {
    clearTimeout(timer.current);
    setOn(true);
    timer.current = setTimeout(() => setOn(false), holdMs);
  }, [holdMs]);
  return [on, flash];
}
