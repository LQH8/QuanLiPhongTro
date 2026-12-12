import Link from "next/link";
import { SignUpForm } from "@/components/forms/auth-forms";
import { AuthConfigNotice } from "@/components/shared/config-notice";
import { AuthHeading } from "../auth-heading";

export const metadata = { title: "Đăng ký" };

export default function RegisterPage() {
  return (
    <div className="space-y-6">
      <AuthHeading title="Tạo tài khoản" sub="Miễn phí tới 10 phòng, không cần thẻ. Mất khoảng 1 phút." />
      <AuthConfigNotice />
      <SignUpForm />
      <p className="text-center text-[15px] text-muted-foreground-subtle">
        Đã có tài khoản?{" "}
        <Link href="/login" className="font-bold text-secondary hover:underline">
          Đăng nhập
        </Link>
      </p>
    </div>
  );
}
