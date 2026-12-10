import Link from "next/link";
import { Suspense } from "react";
import { SignInForm } from "@/components/forms/auth-forms";
import { AuthConfigNotice } from "@/components/shared/config-notice";
import { isDemoMode } from "@/lib/env";
import { DemoLogin } from "../demo-login";

export const metadata = { title: "Đăng nhập" };

export default function LoginPage() {
  const demo = isDemoMode();
  return (
    <div className="space-y-6">
      <h1 className="text-[28px] font-semibold text-foreground">Đăng nhập</h1>
      {demo ? <DemoLogin /> : null}
      <AuthConfigNotice />
      <Suspense>
        <SignInForm />
      </Suspense>
      <p className="text-center text-[15px] text-muted-foreground-subtle">
        Chưa có tài khoản?{" "}
        <Link href="/register" className="font-semibold text-secondary hover:underline">
          Đăng ký
        </Link>
      </p>
    </div>
  );
}
