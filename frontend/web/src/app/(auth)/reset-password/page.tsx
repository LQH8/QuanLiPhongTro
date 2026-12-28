import { Suspense } from "react";
import Link from "next/link";
import { cookies } from "next/headers";
import { ResetPasswordForm } from "@/components/forms/auth-forms";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { RECOVERY_COOKIE } from "@/lib/auth/recovery";
import { AuthHeading } from "../auth-heading";

export const metadata = { title: "Đặt mật khẩu mới", referrer: "no-referrer" as const };

export default function ResetPasswordPage() {
  return (
    <div className="space-y-5">
      <AuthHeading title="Đặt mật khẩu mới" sub="Chọn mật khẩu bạn chưa dùng ở nơi khác. Các thiết bị khác sẽ bị đăng xuất." />
      <Suspense fallback={<Skeleton className="h-56 w-full rounded-2xl" />}>
        <ResetBody />
      </Suspense>
    </div>
  );
}

async function ResetBody() {
  if ((await cookies()).get(RECOVERY_COOKIE)?.value) return <ResetPasswordForm />;
  return (
    <div className="space-y-4">
      <p role="alert" className="rounded-xl bg-warning-soft px-3.5 py-3 text-[15px] text-warning-strong">
        Trang này chỉ mở được từ liên kết trong email đặt lại mật khẩu, trong vòng 15 phút sau khi bấm.
      </p>
      <Link href="/forgot-password" className={buttonVariants({ size: "xl", className: "w-full" })}>
        Gửi liên kết mới
      </Link>
    </div>
  );
}
