import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { LogoMark } from "@/components/brand/logo-mark";
import { FadeIn } from "@/components/motion/stagger";

export default function NotFound() {
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
      <FadeIn className="flex flex-col items-center">
        <LogoMark className="size-12 text-primary" />
        <h1 className="mt-5 text-2xl font-semibold text-foreground sm:text-[28px]">Không tìm thấy trang</h1>
        <p className="mt-2 text-[15px] text-muted-foreground-subtle">Trang không tồn tại hoặc bạn không có quyền xem.</p>
        <Link href="/" className={`${buttonVariants({ size: "lg" })} mt-6`}>Về trang chủ</Link>
      </FadeIn>
    </main>
  );
}
