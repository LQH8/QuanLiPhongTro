import * as React from "react";
import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { Check, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export const buttonVariants = cva(
  "motion-press relative inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 aria-busy:cursor-progress [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-secondary text-secondary-foreground shadow-button hover:bg-secondary-hover hover:-translate-y-px active:bg-secondary-active",
        navy: "bg-primary text-primary-foreground hover:bg-primary-hover active:bg-primary-active",
        secondary: "border border-border bg-surface text-foreground shadow-card hover:-translate-y-px hover:border-border-strong hover:shadow-lift active:bg-surface-muted",
        outline: "border border-border-strong bg-surface text-foreground hover:bg-surface-muted active:bg-border",
        ghost: "text-foreground hover:bg-surface-muted active:bg-border",
        soft: "bg-secondary-soft text-secondary-hover hover:bg-brand-bright/25 active:bg-border",
        coral: "bg-coral-strong text-on-strong shadow-card hover:-translate-y-px hover:shadow-lift active:opacity-90",
        hero: "bg-surface text-secondary-hover shadow-card hover:-translate-y-px hover:shadow-lift active:bg-brand-soft",
        success: "bg-success-strong text-on-strong hover:opacity-90",
        destructive: "bg-danger text-danger-foreground hover:bg-danger-hover active:bg-danger-active",
        link: "h-auto px-0 text-secondary underline-offset-4 hover:underline active:text-secondary-active",
      },
      size: {
        sm: "h-9 px-3 text-sm",
        md: "h-11 px-4 sm:h-10",
        lg: "h-12 rounded-2xl px-6 text-base",
        xl: "h-14 rounded-2xl px-7 text-[17px]",
        icon: "size-11 sm:size-10",
        "icon-sm": "size-9",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  /** label morphs into a small spinner; the button keeps its width */
  loading?: boolean;
  /** shows a check in place of the label (caller resets after ~900 ms — see useSuccessFlash) */
  success?: boolean;
}

export function Button({ className, variant, size, asChild, loading, success, disabled, children, ...props }: ButtonProps) {
  const Comp = asChild ? Slot.Root : "button";
  const overlay = loading || success;
  return (
    <Comp
      className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {/* label stays in the layout (invisible) so the width never changes */}
          <span
            className={cn("inline-flex items-center gap-2 transition-opacity duration-[var(--dur-fast)]", overlay && "opacity-0")}
          >
            {children}
          </span>
          {loading ? (
            <span className="absolute inset-0 flex items-center justify-center animate-fade-in" aria-hidden>
              <Loader2 className="animate-spin" />
            </span>
          ) : success ? (
            <span className="absolute inset-0 flex items-center justify-center animate-fade-in" aria-hidden>
              <Check />
            </span>
          ) : null}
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
