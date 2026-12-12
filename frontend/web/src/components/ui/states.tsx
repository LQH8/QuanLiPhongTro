import * as React from "react";
import { RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { IconTile } from "./icon-tile";
import { EmptyIllustration, ErrorIllustration, ForbiddenIllustration } from "./illustrations";

/**
 * The four standard states every screen supports: loading (PageSkeleton in ./skeleton), empty (illustration + one
 * action), error (message + "Thử lại"), forbidden. All fade/rise in; reduced motion = instant.
 */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
  compact,
}: {
  /** optional small icon instead of the illustration (inside cards / tables) */
  icon?: React.ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div className={cn("flex animate-fade-up flex-col items-center justify-center px-6 text-center", compact ? "py-8" : "py-12", className)}>
      {icon || compact ? <IconTile icon={icon ?? EmptyGlyph} tone="teal" size="lg" /> : <EmptyIllustration />}
      <h3 className="mt-4 font-display text-lg font-bold text-primary">{title}</h3>
      {description ? <p className="mt-1 max-w-sm text-[15px] text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

function EmptyGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 11 12 4l8 7v9H4z" />
      <path d="M10 20v-5h4v5" />
    </svg>
  );
}

export function ErrorState({
  title = "Không tải được dữ liệu",
  description = "Có thể mạng đang chập chờn. Bạn thử lại nhé.",
  action,
  onRetry,
  className,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  /** renders a "Thử lại" button (client components) */
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div role="alert" className={cn("flex animate-fade-up flex-col items-center justify-center rounded-2xl border border-danger/25 bg-danger-soft/60 px-6 py-10 text-center", className)}>
      <ErrorIllustration />
      <h3 className="mt-4 font-display text-lg font-bold text-primary">{title}</h3>
      {description ? <p className="mt-1 max-w-md text-[15px] text-muted-foreground-subtle">{description}</p> : null}
      {action || onRetry ? (
        <div className="mt-5">
          {action ?? (
            <button
              type="button"
              onClick={onRetry}
              className="motion-press inline-flex h-11 items-center gap-2 rounded-xl bg-secondary px-5 text-[15px] font-semibold text-secondary-foreground shadow-button hover:bg-secondary-hover"
            >
              <RotateCcw className="size-4" aria-hidden /> Thử lại
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}

export function ForbiddenState({
  title = "Bạn chưa có quyền xem mục này",
  description = "Hãy nhờ chủ nhà cấp quyền nếu bạn cần dùng.",
  action,
  className,
}: {
  title?: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div role="status" className={cn("flex animate-fade-up flex-col items-center justify-center rounded-2xl border border-warning/30 bg-warning-soft/60 px-6 py-10 text-center", className)}>
      <ForbiddenIllustration />
      <h3 className="mt-4 font-display text-lg font-bold text-primary">{title}</h3>
      {description ? <p className="mt-1 max-w-md text-[15px] text-muted-foreground-subtle">{description}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
