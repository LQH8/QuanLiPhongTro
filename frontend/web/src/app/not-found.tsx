import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Logo } from "@/components/layout/logo";
import { EmptyIllustration } from "@/components/ui/illustrations";
import { FadeIn } from "@/components/motion/stagger";

export default function NotFound() {
  return (
    <main id="main" className="flex min-h-dvh flex-col items-center justify-center bg-background px-6 py-12 text-center">
      <Logo />
      <FadeIn className="mt-8 flex w-full max-w-md flex-col items-center rounded-3xl border border-border bg-surface px-6 py-9 shadow-lift">
        <p className="font-display text-[56px] font-extrabold leading-none tracking-tight text-brand">404</p>
        <EmptyIllustration className="mt-3 h-24 w-auto" />
        <h1 className="mt-3 font-display text-[26px] font-extrabold tracking-tight text-primary">Không tìm thấy trang</h1>
        <p className="mt-2 text-[15px] text-muted-foreground-subtle">Trang không tồn tại hoặc bạn không có quyền xem.</p>
        <div className="mt-7 grid w-full gap-2.5 sm:grid-cols-2">
          <Link href="/" className={buttonVariants({ size: "lg" })}>Về trang chủ</Link>
          <Link href="/login" className={buttonVariants({ variant: "secondary", size: "lg" })}>Đăng nhập</Link>
        </div>
      </FadeIn>
    </main>
  );
}
