"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useWatch } from "react-hook-form";
import { Check, ClipboardList, Copy, MailX, Pencil, Send, Share2, Wrench } from "lucide-react";
import {
  employeeInviteSchema,
  employeeUpdateSchema,
  invitedEmailSchema,
  type EmployeeInviteInput,
  type EmployeeUpdateInput,
  type InvitedEmailInput,
} from "@smarthost/schemas";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FormField } from "@/components/ui/form-field";
import { Checkbox, Input } from "@/components/ui/input";
import { safeAction } from "@/lib/safe-action";
import { cancelEmployeeInviteAction, inviteEmployeeAction, updateEmployeeAction, updateInvitedEmailAction } from "@/lib/server/owner-actions";
import { FormActions, FormDialog } from "./form-dialog";
import { toastResult, useActionForm } from "./use-action-form";

type Property = { id: string; name: string };
type Role = "STAFF" | "MANAGER";

const ROLES: Array<{ value: Role; label: string; text: string; icon: typeof Wrench }> = [
  { value: "STAFF", label: "Nhân viên", text: "Ghi điện nước, xử lý sửa chữa. Chỉ thấy khu bạn giao. Xem được hóa đơn của khu đó, không thu tiền hay sửa hóa đơn.", icon: Wrench },
  { value: "MANAGER", label: "Quản lý", text: "Làm thay bạn ở mọi khu: khách thuê, hợp đồng, hóa đơn, thu tiền.", icon: ClipboardList },
];
const roleName = (role: Role) => (role === "MANAGER" ? "quản lý" : "nhân viên");

// ── invite ─────────────────────────────────────────────────────────────────────────────────────
export function InviteEmployeeDialog({ properties }: { properties: Property[] }) {
  return (
    <FormDialog triggerLabel="Mời nhân viên" title="Mời nhân viên" description="Điền thông tin, rồi gửi link mời cho người đó qua Zalo hoặc tin nhắn.">
      {(close) => <EmployeeForm properties={properties} onDone={close} />}
    </FormDialog>
  );
}

function EmployeeForm({ properties, onDone }: { properties: Property[]; onDone: () => void }) {
  const [invited, setInvited] = useState<string | null>(null);
  const { form, onSubmit, pending, errorOf } = useActionForm<EmployeeInviteInput, { id: string }>(employeeInviteSchema, inviteEmployeeAction, {
    successMessage: "Đã tạo lời mời",
    onSuccess: (d) => setInvited(d.id),
    // one property: nothing to choose
    defaultValues: { role: "STAFF", propertyIds: properties.length === 1 ? [properties[0]!.id] : [] },
  });
  const r = form.register;
  const role = useWatch({ control: form.control, name: "role" });
  if (invited) {
    const v = form.getValues();
    return (
      <div className="grid gap-4" role="status" aria-live="polite">
        <ShareInvite employeeId={invited} fullName={v.fullName} email={v.email.trim().toLowerCase()} role={v.role} />
        <div className="flex justify-end">
          <Button type="button" variant="secondary" onClick={onDone}>
            Xong
          </Button>
        </div>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      <RoleChoice register={r} />
      <PropertyChoice role={role} properties={properties} register={r} error={errorOf("propertyIds")} />
      <FormField id="e-name" label="Họ và tên" required error={errorOf("fullName")}>
        <Input {...r("fullName")} />
      </FormField>
      <FormField id="e-phone" label="Số điện thoại" error={errorOf("phone")}>
        <Input {...r("phone", { setValueAs: (v: string) => (v === "" ? undefined : v) })} inputMode="tel" />
      </FormField>
      <FormField id="e-email" label="Email" required hint="Người này sẽ đăng nhập bằng email này. Gõ nhầm vẫn sửa được sau khi mời." error={errorOf("email")} className="sm:col-span-2">
        <Input type="email" autoComplete="off" {...r("email")} />
      </FormField>
      <div className="sm:col-span-2">
        <FormActions pending={pending} submitLabel="Tạo lời mời" onCancel={onDone} />
      </div>
    </form>
  );
}

function RoleChoice({ register }: { register: (name: "role") => object }) {
  return (
    <fieldset className="sm:col-span-2">
      <legend className="mb-2 text-sm font-medium">Người này làm gì?</legend>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {ROLES.map(({ value, label, text, icon: Icon }) => (
          <label
            key={value}
            className="flex cursor-pointer items-start gap-3 rounded-2xl border-2 border-border bg-surface p-3.5 transition-colors hover:border-border-strong has-[:checked]:border-brand has-[:checked]:bg-brand-soft has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring"
          >
            <input type="radio" value={value} aria-label={label} {...register("role")} className="mt-1 size-4 shrink-0 accent-[var(--accent)]" />
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 text-[15px] font-bold">
                <Icon className="size-4" aria-hidden /> {label}
              </span>
              <span className="mt-0.5 block text-[14px] leading-snug text-muted-foreground-subtle">{text}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** STAFF: at least one property. MANAGER: works on every property (database rule), so there is nothing to choose. */
function PropertyChoice({
  role,
  properties,
  register,
  error,
}: {
  role: string;
  properties: Property[];
  register: (name: "propertyIds") => object;
  error?: string;
}) {
  if (role === "MANAGER") return null;
  return (
    <fieldset className="sm:col-span-2">
      <legend className="mb-2 text-sm font-medium">
        Giao khu trọ nào? <span className="text-danger-strong">*</span>
      </legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {properties.map((p) => (
          <label key={p.id} className="flex min-h-11 items-center gap-2 rounded-xl border border-border px-3 py-2 text-[15px]">
            <Checkbox value={p.id} {...register("propertyIds")} /> {p.name}
          </label>
        ))}
      </div>
      {error ? <p role="alert" className="mt-1 text-xs font-medium text-danger-strong">{error}</p> : null}
    </fieldset>
  );
}

// ── the personal link ─────────────────────────────────────────────────────────────────────────
interface InviteTarget {
  employeeId: string;
  fullName: string;
  email: string;
  role: Role;
}

/** The message a landlord sends: who is invited, for which email, and one link that explains the rest. */
function ShareInvite({ employeeId, fullName, email, role }: InviteTarget) {
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}/invitations?invite=${employeeId}`;
  const text = `Chào ${fullName}, mình mời bạn làm ${roleName(role)} trên Homi. Bấm link này để nhận lời mời, nhớ dùng đúng email ${email}:\n${link}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {}
  };
  const share = async () => {
    try {
      await navigator.share({ text });
    } catch {
      // closed the share sheet: nothing to do
    }
  };
  const canShare = typeof navigator.share === "function";
  return (
    <div className="grid gap-3">
      <p className="text-[15px]">
        Homi không tự gửi email. Gửi tin nhắn này cho <span className="font-semibold">{fullName}</span> qua Zalo hoặc SMS:
      </p>
      <p className="whitespace-pre-line break-words rounded-2xl bg-surface-muted p-4 text-[15px] [overflow-wrap:anywhere]">{text}</p>
      <div className="grid gap-2 sm:grid-flow-col sm:auto-cols-fr">
        {canShare ? (
          <Button type="button" onClick={share}>
            <Share2 aria-hidden /> Gửi qua Zalo, SMS…
          </Button>
        ) : null}
        <Button type="button" variant={canShare ? "secondary" : "primary"} onClick={copy}>
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />} {copied ? "Đã chép" : "Chép tin nhắn"}
        </Button>
      </div>
      <p className="text-[14px] text-muted-foreground-subtle">
        Người đó mở link, tạo tài khoản rồi bấm Nhận lời mời. Lúc đó tên họ ở đây chuyển sang đang làm việc. Cần gửi lại thì bấm “Gửi link mời” trên thẻ của họ.
      </p>
    </div>
  );
}

/** Pending invitation: get the link again, or correct the email without cancelling. */
export function InviteLinkDialog({ target }: { target: InviteTarget }) {
  return (
    <FormDialog
      triggerLabel="Gửi link mời"
      triggerAriaLabel={`Gửi link mời ${target.fullName}`}
      title={`Link mời ${target.fullName}`}
      variant="soft"
      triggerSize="sm"
      icon={<Send aria-hidden />}
    >
      {(close) => <InviteLinkPanel target={target} onDone={close} />}
    </FormDialog>
  );
}

function InviteLinkPanel({ target, onDone }: { target: InviteTarget; onDone: () => void }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState(target.email);
  const { form, onSubmit, pending, errorOf } = useActionForm<InvitedEmailInput, { id: string }>(invitedEmailSchema, updateInvitedEmailAction, {
    successMessage: "Đã sửa email",
    onSuccess: () => {
      setEmail(form.getValues("email").trim().toLowerCase());
      setEditing(false);
      router.refresh();
    },
    defaultValues: { employeeId: target.employeeId, email: target.email },
  });
  return (
    <div className="grid gap-4">
      {editing ? (
        <form onSubmit={onSubmit} noValidate>
          <FormField id="ie-email" label="Email đúng của người này" required hint="Link mời giữ nguyên." error={errorOf("email")}>
            <Input type="email" autoComplete="off" {...form.register("email")} />
          </FormField>
          <FormActions pending={pending} submitLabel="Lưu email" onCancel={() => setEditing(false)} />
        </form>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[15px]">
            <span className="min-w-0 [overflow-wrap:anywhere]">
              Email được mời: <span className="font-semibold">{email}</span>
            </span>
            <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(true)}>
              <Pencil aria-hidden /> Sửa email
            </Button>
          </div>
          <ShareInvite {...target} email={email} />
          <div className="flex justify-end">
            <Button type="button" variant="secondary" onClick={onDone}>
              Xong
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

/** Withdraw an invitation nobody accepted; the same email can then be invited again. */
export function CancelInviteButton({ employeeId, name }: { employeeId: string; name: string }) {
  const router = useRouter();
  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" tone="danger" size="sm" className="text-danger-strong" aria-label={`Hủy lời mời ${name}`}>
          <MailX aria-hidden /> Hủy lời mời
        </Button>
      }
      title={`Hủy lời mời ${name}?`}
      description="Người này chưa nhận lời mời nên không mất dữ liệu nào. Sau khi hủy, link đã gửi không dùng được nữa."
      confirmLabel="Hủy lời mời"
      onConfirm={async () => {
        const ok = toastResult(await safeAction(cancelEmployeeInviteAction({ employeeId })), `Đã hủy lời mời ${name}`);
        if (ok) router.refresh();
        return ok;
      }}
    />
  );
}

// ── edit ──────────────────────────────────────────────────────────────────────────────────────
export interface EmployeeEditValues {
  employeeId: string;
  fullName: string;
  phone: string | null;
  role: Role;
  propertyIds: string[];
  /** set once the person has their own account: name, phone and email then come from that account */
  joinedEmail?: string;
}

export function EditEmployeeDialog({ employee, properties }: { employee: EmployeeEditValues; properties: Property[] }) {
  return (
    <FormDialog
      triggerLabel="Sửa"
      triggerAriaLabel={`Sửa ${employee.fullName}`}
      title={`Sửa ${employee.fullName}`}
      description="Vai trò và khu trọ mới có hiệu lực ngay."
      variant="ghost"
      triggerSize="sm"
      icon={<Pencil aria-hidden />}
    >
      {(close) => <EmployeeEditForm employee={employee} properties={properties} onDone={close} />}
    </FormDialog>
  );
}

function EmployeeEditForm({ employee, properties, onDone }: { employee: EmployeeEditValues; properties: Property[]; onDone: () => void }) {
  const { joinedEmail, ...values } = employee;
  const { form, onSubmit, pending, errorOf } = useActionForm<EmployeeUpdateInput, { id: string }>(employeeUpdateSchema, updateEmployeeAction, {
    successMessage: "Đã lưu nhân viên",
    onSuccess: onDone,
    // a joined person's phone is not sent: the database keeps the one from their account
    defaultValues: { ...values, phone: joinedEmail ? undefined : (employee.phone ?? undefined) },
  });
  const r = form.register;
  const role = useWatch({ control: form.control, name: "role" });
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      {joinedEmail ? (
        <div className="rounded-2xl bg-surface-muted p-4 text-[15px] sm:col-span-2">
          <p className="font-semibold">{employee.fullName}</p>
          <p className="[overflow-wrap:anywhere]">
            {employee.phone ?? "Chưa có số điện thoại"}, {joinedEmail}
          </p>
          <p className="mt-1.5 text-[14px] text-muted-foreground-subtle">
            Người này tự sửa tên và số điện thoại ở mục Tài khoản của tôi. Sửa xong, thông tin ở đây tự đổi theo.
          </p>
        </div>
      ) : (
        <>
          <FormField id="ee-name" label="Họ và tên" required error={errorOf("fullName")}>
            <Input {...r("fullName")} />
          </FormField>
          <FormField id="ee-phone" label="Số điện thoại" error={errorOf("phone")}>
            <Input {...r("phone", { setValueAs: (v: string | undefined) => (v ? v : undefined) })} inputMode="tel" />
          </FormField>
        </>
      )}
      <RoleChoice register={r} />
      <PropertyChoice role={role} properties={properties} register={r} error={errorOf("propertyIds")} />
      <div className="sm:col-span-2">
        <FormActions pending={pending} submitLabel="Lưu" onCancel={onDone} />
      </div>
    </form>
  );
}
