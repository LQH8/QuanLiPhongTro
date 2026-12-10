"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { forgotPasswordSchema, signInSchema, signUpSchema, type SignInInput } from "@smarthost/schemas";
import type { z } from "zod";
import { Building2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconTile } from "@/components/ui/icon-tile";
import { FormField } from "@/components/ui/form-field";
import { Checkbox, Input, Label } from "@/components/ui/input";
import { forgotPasswordAction, signInAction, signUpAction } from "@/lib/server/auth-actions";
import { useActionForm } from "./use-action-form";

/** Bigger fields on the sign-in pages (older landlords, phones). */
const BIG = "h-12 text-base sm:h-12";

import { safeRedirectPath } from "@/lib/safe-redirect";

/** SEC-003: only same-origin paths inside the app's areas (see lib/safe-redirect.ts). */
function safeNext(next: string | null): string | null {
  return safeRedirectPath(next, window.location.origin);
}

export function SignInForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { form, onSubmit, pending, errorOf } = useActionForm<SignInInput, { redirectTo: string }>(signInSchema, signInAction, {
    successMessage: "Đăng nhập thành công",
    onSuccess: (d) => router.push(safeNext(params.get("next")) ?? d.redirectTo),
  });
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormField id="si-email" label="Email" required error={errorOf("email")}>
        <Input type="email" autoComplete="email" className={BIG} {...form.register("email")} />
      </FormField>
      <FormField id="si-password" label="Mật khẩu" required error={errorOf("password")}>
        <Input type="password" autoComplete="current-password" className={BIG} {...form.register("password")} />
      </FormField>
      <div className="-my-2 flex justify-end">
        <Link href="/forgot-password" className="inline-flex min-h-11 items-center text-[15px] font-semibold text-secondary hover:underline">Quên mật khẩu?</Link>
      </div>
      <Button type="submit" size="xl" className="w-full" loading={pending}>Đăng nhập</Button>
    </form>
  );
}

type SignUpInput = z.input<typeof signUpSchema>;

export function SignUpForm() {
  const [done, setDone] = useState<null | { needsConfirmation: boolean }>(null);
  const { form, onSubmit, pending, errorOf } = useActionForm<SignUpInput, { needsConfirmation: boolean }>(signUpSchema, signUpAction, {
    successMessage: "Đã tạo tài khoản",
    onSuccess: setDone,
    defaultValues: { accountType: "OWNER" },
  });
  if (done) {
    return (
      <div role="status" className="rounded-xl border border-success/35 bg-success-soft p-5 text-[15px] text-success-strong">
        {done.needsConfirmation ? "Đã gửi email xác nhận. Vui lòng kiểm tra hộp thư để kích hoạt tài khoản." : "Tài khoản đã sẵn sàng."}{" "}
        <Link href="/login" className="font-medium underline">Đăng nhập</Link>
      </div>
    );
  }
  const r = form.register;
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <fieldset>
        <legend className="mb-2 text-[15px] font-medium">Bạn là</legend>
        <div className="grid grid-cols-2 gap-2.5">
          {([["OWNER", "Chủ nhà trọ", Building2], ["TENANT", "Người thuê", UserRound]] as const).map(([v, label, Icon]) => (
            <label
              key={v}
              className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-3 py-3 text-center text-[15px] font-semibold transition-colors has-[:checked]:border-secondary has-[:checked]:bg-secondary-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring"
            >
              <input type="radio" value={v} {...r("accountType")} className="sr-only" />
              <IconTile icon={Icon} tone={v === "OWNER" ? "blue" : "green"} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <FormField id="su-name" label="Họ và tên" required error={errorOf("fullName")}>
        <Input autoComplete="name" className={BIG} {...r("fullName")} />
      </FormField>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="su-email" label="Email" required error={errorOf("email")}>
          <Input type="email" autoComplete="email" className={BIG} {...r("email")} />
        </FormField>
        <FormField id="su-phone" label="Số điện thoại" required error={errorOf("phone")}>
          <Input inputMode="tel" autoComplete="tel" className={BIG} {...r("phone")} />
        </FormField>
      </div>
      <FormField id="su-password" label="Mật khẩu" required hint="Tối thiểu 8 ký tự, gồm chữ và số" error={errorOf("password")}>
        <Input type="password" autoComplete="new-password" className={BIG} {...r("password")} />
      </FormField>
      <FormField id="su-confirm" label="Nhập lại mật khẩu" required error={errorOf("confirmPassword")}>
        <Input type="password" autoComplete="new-password" className={BIG} {...r("confirmPassword")} />
      </FormField>
      <div>
        <div className="flex items-start gap-2">
          <Checkbox id="su-terms" {...r("acceptTerms")} />
          <Label htmlFor="su-terms" className="text-[15px] font-normal leading-snug">Tôi đồng ý với điều khoản sử dụng và chính sách bảo vệ dữ liệu cá nhân</Label>
        </div>
        {errorOf("acceptTerms") ? <p role="alert" className="mt-1 text-[13px] font-medium text-danger-strong">{errorOf("acceptTerms")}</p> : null}
      </div>
      <Button type="submit" size="xl" className="w-full" loading={pending}>Tạo tài khoản</Button>
    </form>
  );
}

type ForgotInput = z.input<typeof forgotPasswordSchema>;

export function ForgotPasswordForm() {
  const [sent, setSent] = useState(false);
  const { form, onSubmit, pending, errorOf } = useActionForm<ForgotInput, null>(forgotPasswordSchema, forgotPasswordAction, {
    successMessage: "Đã gửi hướng dẫn",
    onSuccess: () => setSent(true),
  });
  if (sent) return <p role="status" className="rounded-xl border border-success/35 bg-success-soft p-4 text-[15px] text-success-strong">Nếu email tồn tại trong hệ thống, bạn sẽ nhận được liên kết đặt lại mật khẩu trong vài phút.</p>;
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormField id="fp-email" label="Email" required error={errorOf("email")}>
        <Input type="email" autoComplete="email" className={BIG} {...form.register("email")} />
      </FormField>
      <Button type="submit" size="xl" className="w-full" loading={pending}>Gửi liên kết đặt lại</Button>
    </form>
  );
}
