import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { ForgotPasswordForm } from "@/components/forms/auth-forms";
import { AuthConfigNotice } from "@/components/shared/config-notice";
import { AuthHeading } from "../auth-heading";

export const metadata = { title: "Quên mật khẩu" };

export default function ForgotPasswordPage() {
  return (
    <div className="space-y-5">
      <AuthHeading title="Quên mật khẩu" sub="Nhập email đã đăng ký, Homi gửi liên kết để bạn đặt mật khẩu mới." />
      <AuthConfigNotice action="reset" />
      <ForgotPasswordForm />
      <p className="text-center">
        <Link href="/login" className="inline-flex min-h-11 items-center gap-1 text-[15px] font-bold text-secondary hover:underline">
          <ChevronLeft className="size-4" aria-hidden /> Quay lại đăng nhập
        </Link>
      </p>
    </div>
  );
}
