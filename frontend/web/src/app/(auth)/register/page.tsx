import Link from "next/link";
import { Suspense } from "react";
import { AuthSwitchLink, SignUpForm } from "@/components/forms/auth-forms";
import { AuthConfigNotice } from "@/components/shared/config-notice";
import { AuthHeading } from "../auth-heading";

export const metadata = { title: "Đăng ký" };

export default function RegisterPage() {
  return (
    <div className="space-y-5 lg:space-y-4">
      <AuthHeading title="Tạo tài khoản" sub="Miễn phí tới 10 phòng, không cần thẻ. Mất khoảng 1 phút." />
      <AuthConfigNotice action="register" />
      <Suspense>
        <SignUpForm />
      </Suspense>
      <p className="text-center text-[15px] text-muted-foreground-subtle">
        Đã có tài khoản?{" "}
        <Suspense fallback={<Link href="/login" className="font-bold text-secondary hover:underline">Đăng nhập</Link>}>
          <AuthSwitchLink to="/login">Đăng nhập</AuthSwitchLink>
        </Suspense>
      </p>
    </div>
  );
}
