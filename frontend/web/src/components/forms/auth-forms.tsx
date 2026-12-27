"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { useState } from "react";
import { forgotPasswordSchema, resetPasswordSchema, signInSchema, signUpSchema, type ResetPasswordInput, type SignInInput } from "@smarthost/schemas";
import type { z } from "zod";
import { Building2, Check, Eye, EyeOff, MailCheck, UserRound } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { SentIllustration } from "@/components/ui/illustrations";
import { FormField } from "@/components/ui/form-field";
import { Checkbox, Input, Label } from "@/components/ui/input";
import { forgotPasswordAction, resetPasswordAction, signInAction, signUpAction } from "@/lib/server/auth-actions";
import { useActionForm } from "./use-action-form";

/** Bigger fields on the sign-in pages (older landlords, phones). */
const BIG = "h-12 rounded-xl text-base sm:h-12";

/** Password field with a 44px show/hide toggle. FormField injects id + aria-* onto it; they go to the <input>. */
function PasswordInput({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { ref?: React.Ref<HTMLInputElement> }) {
  const [show, setShow] = useState(false);
  return (
    <span className="relative block">
      <Input {...props} type={show ? "text" : "password"} className={`${BIG} pr-12 ${className ?? ""}`} />
      <button
        type="button"
        onClick={() => setShow((v) => !v)}
        aria-label={show ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
        aria-pressed={show}
        className="absolute right-0.5 top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
      >
        {show ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
      </button>
    </span>
  );
}

/** Success panel with the paper-plane illustration (email sent / account ready). */
function SentPanel({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div role="status" className="flex animate-fade-up flex-col items-center text-center">
      <SentIllustration className="h-32 w-auto" />
      <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-success-soft px-3 py-1 text-[13px] font-bold text-success-strong">
        <MailCheck className="size-4" aria-hidden /> {title}
      </p>
      <p className="mt-3 max-w-sm text-[15px] text-muted-foreground-subtle">{children}</p>
      {action ? <div className="mt-6 w-full">{action}</div> : null}
    </div>
  );
}

import { safeRedirectPath } from "@/lib/safe-redirect";

/** SEC-003: only same-origin paths inside the app's areas (see lib/safe-redirect.ts). */
function safeNext(next: string | null): string | null {
  return safeRedirectPath(next, window.location.origin);
}

/**
 * Same check usable during render (no `window` on the server): the base origin is a placeholder — only relative,
 * same-origin paths inside the allow-list survive, so the result is the same for any real origin.
 */
function safeNextPath(next: string | null): string | null {
  return safeRedirectPath(next, "https://homi.invalid");
}

type InvitedAs = "TENANT" | "EMPLOYEE";

/** `?as=` from the invitation page: which kind of invitee is signing up (preselects, never grants a role). */
function invitedAs(params: URLSearchParams): InvitedAs | null {
  const v = params.get("as");
  return v === "TENANT" || v === "EMPLOYEE" ? v : null;
}

/** Link between /login and /register that keeps a validated `next` (and the invitee kind) — e.g. back to /invitations. */
export function AuthSwitchLink({ to, children }: { to: "/login" | "/register"; children: React.ReactNode }) {
  const params = useSearchParams();
  const q = new URLSearchParams();
  const next = safeNextPath(params.get("next"));
  if (next) q.set("next", next);
  const as = invitedAs(params);
  if (as && to === "/register") q.set("as", as);
  const href = q.size ? `${to}?${q.toString()}` : to;
  return (
    <Link href={href} className="font-bold text-secondary hover:underline">
      {children}
    </Link>
  );
}

/** Result of an email link (/auth/confirm redirects here with ?link=failed | confirmed). */
export function EmailLinkNotice() {
  const link = useSearchParams().get("link");
  if (link === "confirmed") {
    return (
      <p role="status" className="rounded-xl bg-success-soft px-3.5 py-3 text-[15px] text-success-strong">
        Đã xác nhận email. Bạn đăng nhập được rồi.
      </p>
    );
  }
  if (link !== "failed") return null;
  return (
    <p role="alert" className="rounded-xl bg-warning-soft px-3.5 py-3 text-[15px] text-warning-strong">
      Liên kết trong email đã hết hạn, đã dùng rồi, hoặc được mở trên trình duyệt khác với nơi bạn gửi yêu cầu. Nếu vừa xác nhận tài khoản mới, hãy thử đăng nhập.
      Nếu muốn đặt lại mật khẩu,{" "}
      <Link href="/forgot-password" className="font-bold underline">
        gửi liên kết mới
      </Link>{" "}
      rồi mở email trên chính thiết bị này.
    </p>
  );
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
        <PasswordInput autoComplete="current-password" {...form.register("password")} />
      </FormField>
      <div className="-mt-2 flex justify-end">
        <Link href="/forgot-password" className="inline-flex min-h-11 items-center text-[15px] font-semibold text-secondary hover:underline">Quên mật khẩu?</Link>
      </div>
      <Button type="submit" size="xl" className="w-full" loading={pending}>Đăng nhập</Button>
    </form>
  );
}

type SignUpInput = z.input<typeof signUpSchema>;

/**
 * Sign-up. From the invitation page (`?as=TENANT|EMPLOYEE&next=/invitations`) the account type is preselected and the
 * final "Đăng nhập" step returns to the invitations so the person can accept. An invited employee signs up WITHOUT a
 * role (account type EMPLOYEE): MANAGER/STAFF is granted only by accepting the owner's invitation.
 */
export function SignUpForm({ prefill }: { prefill?: { fullName: string; email: string } }) {
  const params = useSearchParams();
  const invited = invitedAs(params);
  const next = safeNextPath(params.get("next"));
  const loginHref = next ? `/login?next=${encodeURIComponent(next)}` : "/login";
  const [done, setDone] = useState<null | { needsConfirmation: boolean }>(null);
  const { form, onSubmit, pending, errorOf } = useActionForm<SignUpInput, { needsConfirmation: boolean }>(signUpSchema, signUpAction, {
    successMessage: "Đã tạo tài khoản",
    onSuccess: setDone,
    defaultValues: { accountType: invited ?? "OWNER", ...prefill },
  });
  if (done) {
    const after = invited ? "rồi quay lại đăng nhập để nhận lời mời." : "rồi quay lại đăng nhập.";
    return (
      <SentPanel
        title={done.needsConfirmation ? "Đã gửi email xác nhận" : "Tài khoản đã sẵn sàng"}
        action={<Link href={loginHref} className={buttonVariants({ size: "xl", className: "w-full" })}>Đăng nhập</Link>}
      >
        {done.needsConfirmation
          ? `Mở hộp thư và bấm vào liên kết để kích hoạt tài khoản, ${after}`
          : invited
            ? "Đăng nhập để xem và nhận lời mời của chủ nhà."
            : "Đăng nhập để bắt đầu thiết lập khu trọ đầu tiên."}
      </SentPanel>
    );
  }
  const r = form.register;
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4 lg:space-y-3.5">
      {invited ? (
        <p role="note" className="rounded-xl bg-info-soft px-3 py-2.5 text-[14px] text-info-strong">
          Bạn đang tạo tài khoản để nhận lời mời. Dùng <span className="font-semibold">đúng email chủ nhà đã mời</span> và xác nhận email đó trước khi nhận lời mời.
        </p>
      ) : null}
      {invited === "EMPLOYEE" ? (
        <>
          <input type="hidden" value="EMPLOYEE" {...r("accountType")} />
          <p className="rounded-xl bg-surface-muted px-3 py-2.5 text-[14px] text-muted-foreground-subtle">
            Tài khoản <span className="font-semibold text-foreground">quản lý / nhân viên</span>: quyền trong khu trọ chỉ có sau khi bạn nhận lời mời của chủ nhà.
          </p>
        </>
      ) : (
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Bạn là</legend>
          <div className="grid grid-cols-2 gap-2.5">
            {([
              ["OWNER", "Chủ nhà trọ", "Quản lý phòng, hóa đơn", Building2, "has-[:checked]:border-brand has-[:checked]:bg-brand-soft", "bg-brand text-brand-foreground"],
              ["TENANT", "Người thuê", "Xem hóa đơn, báo hỏng", UserRound, "has-[:checked]:border-success has-[:checked]:bg-success-soft", "bg-success-strong text-on-strong"],
            ] as const).map(([v, label, sub, Icon, checked, tile]) => (
              <label
                key={v}
                className={`motion-press group relative flex min-h-28 cursor-pointer flex-col justify-between gap-3 rounded-2xl border-2 border-border bg-surface p-3.5 text-left transition-colors hover:border-border-strong has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring ${checked}`}
              >
                <input type="radio" value={v} {...r("accountType")} className="peer sr-only" />
                <span className={`grid size-10 place-items-center rounded-xl ${tile}`} aria-hidden>
                  <Icon className="size-5" />
                </span>
                <span>
                  <span className="block text-[15px] font-bold leading-tight">{label}</span>
                  <span className="mt-0.5 block text-[13px] leading-tight text-muted-foreground">{sub}</span>
                </span>
                <span className="absolute right-3 top-3 grid size-6 scale-50 place-items-center rounded-full bg-primary text-primary-foreground opacity-0 transition-[opacity,scale] duration-[var(--dur-fast)] ease-[var(--ease-emphasized)] peer-checked:scale-100 peer-checked:opacity-100" aria-hidden>
                  <Check className="size-4" />
                </span>
              </label>
            ))}
          </div>
          {invited ? null : (
            <p className="mt-2 text-[14px] text-muted-foreground-subtle">
              Được chủ nhà mời làm nhân viên hoặc quản lý?{" "}
              <Link href="/register?as=EMPLOYEE&next=/invitations" className="inline-flex min-h-11 items-center font-bold text-secondary hover:underline">
                Đăng ký tại đây
              </Link>
            </p>
          )}
        </fieldset>
      )}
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
        <PasswordInput autoComplete="new-password" {...r("password")} />
      </FormField>
      <FormField id="su-confirm" label="Nhập lại mật khẩu" required error={errorOf("confirmPassword")}>
        <PasswordInput autoComplete="new-password" {...r("confirmPassword")} />
      </FormField>
      <div>
        <div className="flex items-start gap-2">
          <Checkbox id="su-terms" {...r("acceptTerms")} />
          <Label htmlFor="su-terms" className="text-[15px] font-normal leading-snug">
            Tôi đồng ý với{" "}
            <a href="/terms" target="_blank" rel="noopener" className="font-semibold text-secondary underline underline-offset-2">điều khoản sử dụng</a> và{" "}
            <a href="/privacy" target="_blank" rel="noopener" className="font-semibold text-secondary underline underline-offset-2">chính sách bảo vệ dữ liệu cá nhân</a>
          </Label>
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
  if (sent)
    return (
      <SentPanel title="Đã gửi hướng dẫn" action={<Button type="button" variant="secondary" size="lg" className="w-full" onClick={() => setSent(false)}>Gửi lại tới email khác</Button>}>
        Nếu email tồn tại trong hệ thống, bạn sẽ nhận được liên kết đặt lại mật khẩu trong vài phút. Nhớ xem cả mục Thư rác, và mở liên kết trên chính trình duyệt này.
      </SentPanel>
    );
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormField id="fp-email" label="Email" required error={errorOf("email")}>
        <Input type="email" autoComplete="email" className={BIG} {...form.register("email")} />
      </FormField>
      <Button type="submit" size="xl" className="w-full" loading={pending}>Gửi liên kết đặt lại</Button>
    </form>
  );
}

export function ResetPasswordForm() {
  const router = useRouter();
  const { form, onSubmit, pending, errorOf } = useActionForm<ResetPasswordInput, { redirectTo: string }>(resetPasswordSchema, resetPasswordAction, {
    successMessage: "Đã đổi mật khẩu",
    onSuccess: (d) => router.replace(d.redirectTo),
  });
  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      <FormField id="rp-password" label="Mật khẩu mới" required hint="Tối thiểu 8 ký tự, gồm chữ và số" error={errorOf("password")}>
        <PasswordInput autoComplete="new-password" {...form.register("password")} />
      </FormField>
      <FormField id="rp-confirm" label="Nhập lại mật khẩu mới" required error={errorOf("confirmPassword")}>
        <PasswordInput autoComplete="new-password" {...form.register("confirmPassword")} />
      </FormField>
      <Button type="submit" size="xl" className="w-full" loading={pending}>Đổi mật khẩu</Button>
    </form>
  );
}
