import type { Metadata } from "next";
import { Logo } from "@/components/layout/logo";
import { MotionPlayground } from "@/components/design-playground/motion-playground";

export const metadata: Metadata = {
  title: "Motion",
  description: "Xem trước token và thành phần chuyển động của Homi.",
  robots: { index: false, follow: false },
};

/** Public design reference: every motion token and primitive with Replay buttons (packages/config motion-tokens). */
export default function MotionPlaygroundPage() {
  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-16 max-w-5xl items-center px-4 sm:px-6">
          <Logo />
        </div>
      </header>
      <main id="main" className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-10">
        <h1 className="text-[28px] font-semibold text-foreground sm:text-[32px]">Motion · Homi</h1>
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
