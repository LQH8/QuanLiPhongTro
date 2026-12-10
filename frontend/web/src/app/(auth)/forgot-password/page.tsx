import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { ForgotPasswordForm } from "@/components/forms/auth-forms";
import { AuthConfigNotice } from "@/components/shared/config-notice";

export const metadata = { title: "Quên mật khẩu" };

export default function ForgotPasswordPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-semibold text-foreground">Quên mật khẩu</h1>
        <p className="mt-1 text-[15px] text-muted-foreground-subtle">Nhập email, chúng tôi gửi link đặt lại.</p>
      </div>
      <AuthConfigNotice />
      <ForgotPasswordForm />
      <p className="text-center">
        <Link href="/login" className="inline-flex min-h-11 items-center gap-1 text-[15px] font-semibold text-secondary hover:underline">
          <ChevronLeft className="size-4" aria-hidden /> Quay lại đăng nhập
        </Link>
      </p>
    </div>
  );
}
