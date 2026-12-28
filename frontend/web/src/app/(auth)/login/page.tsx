import Link from "next/link";
import { Suspense } from "react";
import { AuthSwitchLink, EmailLinkNotice, SignInForm } from "@/components/forms/auth-forms";
import { AuthConfigNotice } from "@/components/shared/config-notice";
import { isDemoMode } from "@/lib/env";
import { AuthHeading, OrDivider } from "../auth-heading";
import { DemoLogin } from "../demo-login";

export const metadata = { title: "Đăng nhập" };

export default function LoginPage() {
  const demo = isDemoMode();
  return (
    <div className="space-y-5 lg:space-y-4">
      <AuthHeading title="Chào mừng trở lại" sub="Đăng nhập để quản lý khu trọ hoặc xem hóa đơn của bạn." />
      {demo ? (
        <>
          <DemoLogin />
          <OrDivider>hoặc đăng nhập bằng email</OrDivider>
        </>
      ) : null}
      <AuthConfigNotice />
      <Suspense>
        <EmailLinkNotice />
      </Suspense>
      <Suspense>
        <SignInForm />
      </Suspense>
      <p className="text-center text-[15px] text-muted-foreground-subtle">
        Chưa có tài khoản?{" "}
        <Suspense fallback={<Link href="/register" className="font-bold text-secondary hover:underline">Đăng ký miễn phí</Link>}>
          <AuthSwitchLink to="/register">Đăng ký miễn phí</AuthSwitchLink>
        </Suspense>
      </p>
    </div>
  );
}
