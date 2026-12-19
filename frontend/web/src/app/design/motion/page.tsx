import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Logo } from "@/components/layout/logo";
import { isDemoMode } from "@/lib/env";
import { MotionPlayground } from "@/components/design-playground/motion-playground";

export const metadata: Metadata = {
  // root layout template adds " · Homi"
  title: "Hiệu ứng chuyển động",
  description: "Xem trước token và thành phần chuyển động của Homi.",
  robots: { index: false, follow: false },
};

/**
 * Internal design reference: every motion token and primitive with Replay buttons (packages/config motion-tokens).
 * Development and the demo build only (the e2e motion suite runs against the demo build); a production deployment 404s.
 */
function playgroundEnabled(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.NEXT_PUBLIC_DATA_MODE === "demo" || isDemoMode();
}

export default function MotionPlaygroundPage() {
  if (!playgroundEnabled()) notFound();
  return (
    <div className="min-h-dvh">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-16 max-w-5xl items-center px-4 sm:px-6">
          <Logo />
        </div>
      </header>
      <main id="main" className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        <h1 className="text-[28px] font-semibold text-foreground sm:text-[32px]">Hiệu ứng chuyển động</h1>
        <p className="mt-1 max-w-2xl text-[15px] text-muted-foreground-subtle">
          Mọi chuyển động đều giải thích một thay đổi. Chọn “Giảm” để xem trạng thái tĩnh tương ứng.
        </p>
        <div className="mt-6">
          <MotionPlayground />
        </div>
      </main>
    </div>
  );
}
