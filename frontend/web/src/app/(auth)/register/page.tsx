import Link from "next/link";
import { SignUpForm } from "@/components/forms/auth-forms";
import { AuthConfigNotice } from "@/components/shared/config-notice";

export const metadata = { title: "Đăng ký" };

export default function RegisterPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-[28px] font-semibold text-foreground">Tạo tài khoản</h1>
      <AuthConfigNotice />
      <SignUpForm />
      <p className="text-center text-[15px] text-muted-foreground-subtle">
        Đã có tài khoản?{" "}
        <Link href="/login" className="font-semibold text-secondary hover:underline">
          Đăng nhập
        </Link>
      </p>
    </div>
  );
}
