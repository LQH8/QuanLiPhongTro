"use client";

import {
  contractInputSchema,
  employeeInviteSchema,
  employeeUpdateSchema,
  tenantInputSchema,
  tenantInviteSchema,
  type ContractInput,
  type EmployeeInviteInput,
  type EmployeeUpdateInput,
  type TenantInput,
  type TenantInviteInput,
} from "@smarthost/schemas";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useWatch } from "react-hook-form";
import { MailX, Pencil, Send, ShieldCheck } from "lucide-react";
import { CopyValue } from "@/components/ui/copy-value";
import { Button, type ButtonProps } from "@/components/ui/button";
import { formatVND, todayVN, addDays } from "@smarthost/shared";
import { FormField } from "@/components/ui/form-field";
import { Checkbox, Input, Label, Select, Textarea } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  cancelEmployeeInviteAction,
  createContractAction,
  createTenantAction,
  inviteEmployeeAction,
  inviteTenantAccountAction,
  updateEmployeeAction,
  updateTenantAction,
} from "@/lib/server/owner-actions";
import { FormActions, FormDialog } from "./form-dialog";
import { numberValue, toastResult, unwrapDataErrors, useActionForm } from "./use-action-form";

export function CreateTenantDialog() {
  return (
    <FormDialog triggerLabel="Thêm người thuê" title="Thêm người thuê" description="Số CCCD chỉ được lưu dưới dạng mã hóa một chiều kèm 4 số cuối." size="lg">
      {(close) => <TenantForm onDone={close} />}
    </FormDialog>
  );
}

/** Values of an existing renter for the edit dialog. The raw CCCD is never sent back to the browser — only last4. */
export interface TenantEditValues {
  tenantId: string;
  fullName: string;
  phone: string;
  email: string | null;
  dateOfBirth: string | null;
  gender: "male" | "female" | "other" | null;
  permanentAddress: string | null;
  occupation: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  notes: string | null;
  idNumberLast4: string | null;
  residenceRegisteredOn?: string | null;
  residenceExpiresOn?: string | null;
}

/** `triggerVariant` / `triggerClassName`: lets a card render this trigger like its sibling action buttons. */
export function EditTenantDialog({ tenant, triggerVariant = "ghost", triggerClassName }: { tenant: TenantEditValues; triggerVariant?: ButtonProps["variant"]; triggerClassName?: string }) {
  return (
    <FormDialog
      triggerLabel="Sửa"
      triggerAriaLabel={`Sửa thông tin ${tenant.fullName}`}
      title={`Sửa thông tin ${tenant.fullName}`}
      description="Để trống ô CCCD nếu không đổi — số đã lưu được giữ nguyên."
      size="lg"
      variant={triggerVariant}
      triggerSize="sm"
      triggerClassName={triggerClassName}
      icon={<Pencil />}
    >
      {(close) => <TenantForm onDone={close} edit={tenant} />}
    </FormDialog>
  );
}

function TenantForm({ onDone, edit }: { onDone: () => void; edit?: TenantEditValues }) {
  const action = edit
    ? async (values: TenantInput) => unwrapDataErrors(await updateTenantAction({ tenantId: edit.tenantId, data: values }))
    : createTenantAction;
  const { form, onSubmit, pending, errorOf } = useActionForm<TenantInput, { id: string }>(tenantInputSchema, action, {
    successMessage: edit ? "Đã lưu thông tin người thuê" : "Đã thêm người thuê",
    onSuccess: onDone,
    defaultValues: edit
      ? {
          fullName: edit.fullName,
          phone: edit.phone,
          email: edit.email ?? "",
          dateOfBirth: edit.dateOfBirth ?? undefined,
          gender: edit.gender ?? undefined,
          permanentAddress: edit.permanentAddress ?? "",
          occupation: edit.occupation ?? "",
          emergencyContactName: edit.emergencyContactName ?? "",
          emergencyContactPhone: edit.emergencyContactPhone ?? "",
          notes: edit.notes ?? "",
          residenceRegisteredOn: edit.residenceRegisteredOn ?? "",
          residenceExpiresOn: edit.residenceExpiresOn ?? "",
          idConsent: false,
        }
      : { idConsent: false },
  });
  const r = form.register;
  const opt = { setValueAs: (v: string) => (v === "" ? undefined : v) };
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      <FormField id="t-name" label="Họ và tên" required error={errorOf("fullName")}>
        <Input {...r("fullName")} autoComplete="off" />
      </FormField>
      <FormField id="t-phone" label="Số điện thoại" required error={errorOf("phone")}>
        <Input {...r("phone")} inputMode="tel" placeholder="0912345678" />
      </FormField>
      <FormField id="t-email" label="Email" error={errorOf("email")}>
        <Input type="email" {...r("email")} />
      </FormField>
      <FormField id="t-dob" label="Ngày sinh" error={errorOf("dateOfBirth")}>
        <Input type="date" {...r("dateOfBirth", opt)} />
      </FormField>
      <FormField id="t-gender" label="Giới tính" error={errorOf("gender")}>
        <Select {...r("gender", opt)}>
          <option value="">Không chọn</option>
          <option value="male">Nam</option>
          <option value="female">Nữ</option>
          <option value="other">Khác</option>
        </Select>
      </FormField>
      <FormField id="t-job" label="Nghề nghiệp" error={errorOf("occupation")}>
        <Input {...r("occupation")} />
      </FormField>
      <FormField id="t-address" label="Địa chỉ thường trú" hint="Cần có để lập văn bản hợp đồng (Luật Nhà ở 2023 Điều 163)" error={errorOf("permanentAddress")} className="sm:col-span-2">
        <Input {...r("permanentAddress")} />
      </FormField>
      <fieldset className="grid gap-4 rounded-2xl bg-info-soft/60 p-4 ring-1 ring-inset ring-info/20 sm:col-span-2 sm:grid-cols-2">
        <legend className="sr-only">Căn cước công dân</legend>
        <p className="flex items-start gap-2 text-[14px] font-semibold text-info-strong sm:col-span-2" aria-hidden>
          <ShieldCheck className="mt-0.5 size-[18px] shrink-0" />
          CCCD được mã hóa một chiều — Homi chỉ giữ 4 số cuối để đối chiếu.
        </p>
        <FormField
          id="t-cccd"
          label={edit ? "Số CCCD mới" : "Số CCCD"}
          hint={
            edit
              ? edit.idNumberLast4
                ? `Đang lưu: ••••${edit.idNumberLast4} — để trống để giữ nguyên`
                : "Chưa lưu CCCD — để trống nếu chưa có"
              : "12 chữ số — không lưu dạng rõ"
          }
          error={errorOf("idNumber")}
        >
          <Input {...r("idNumber", opt)} inputMode="numeric" autoComplete="off" />
        </FormField>
        <div className="flex flex-col justify-end gap-1.5">
          <div className="flex min-h-11 items-start gap-2 rounded-xl bg-surface p-3">
            <Checkbox id="t-consent" {...r("idConsent")} aria-invalid={errorOf("idConsent") ? true : undefined} />
            <Label htmlFor="t-consent" className="font-normal leading-snug">
              Người thuê đã ký đồng ý (trên giấy) cho lưu mã đối chiếu và 4 số cuối CCCD để đối chiếu danh tính và lập hợp đồng thuê{edit ? " (chỉ cần khi nhập số mới)" : ""}
            </Label>
          </div>
          {errorOf("idConsent") ? <p role="alert" className="text-xs font-medium text-danger-strong">{errorOf("idConsent")}</p> : null}
        </div>
      </fieldset>
      <FormField id="t-res-on" label="Ngày đăng ký tạm trú" hint="Luật Cư trú: ở từ 30 ngày phải đăng ký" error={errorOf("residenceRegisteredOn")}>
        <Input type="date" {...r("residenceRegisteredOn")} />
      </FormField>
      <FormField id="t-res-until" label="Tạm trú hết hạn" hint="Gia hạn trước khi hết hạn 15 ngày" error={errorOf("residenceExpiresOn")}>
        <Input type="date" {...r("residenceExpiresOn")} />
      </FormField>
      <FormField id="t-ec-name" label="Người liên hệ khẩn cấp" error={errorOf("emergencyContactName")}>
        <Input {...r("emergencyContactName")} />
      </FormField>
      <FormField id="t-ec-phone" label="SĐT liên hệ khẩn cấp" error={errorOf("emergencyContactPhone")}>
        <Input {...r("emergencyContactPhone")} inputMode="tel" />
      </FormField>
      <FormField id="t-notes" label="Ghi chú" error={errorOf("notes")} className="sm:col-span-2">
        <Textarea {...r("notes")} />
      </FormField>
      <div className="sm:col-span-2">
        <FormActions pending={pending} submitLabel={edit ? "Lưu thay đổi" : "Lưu người thuê"} onCancel={onDone} />
      </div>
    </form>
  );
}

/**
 * "Mời dùng app": stores a pending invitation for this email (14 days). Nothing is emailed automatically — the owner
 * shares the link; the renter signs up / signs in with THIS email and accepts it under "Lời mời".
 */
export function InviteTenantDialog({
  tenantId,
  tenantName,
  email,
  reinvite = false,
  triggerVariant = "soft",
  triggerClassName,
}: {
  tenantId: string;
  tenantName: string;
  email: string | null;
  reinvite?: boolean;
  triggerVariant?: ButtonProps["variant"];
  triggerClassName?: string;
}) {
  return (
    <FormDialog
      triggerLabel={reinvite ? "Mời lại" : "Mời dùng app"}
      triggerAriaLabel={`${reinvite ? "Mời lại" : "Mời dùng app"}: ${tenantName}`}
      title={`Mời ${tenantName} dùng Homi`}
      description="Người thuê xem hóa đơn, trả tiền bằng QR và báo sửa chữa trên app hoặc web."
      variant={triggerVariant}
      triggerSize="sm"
      triggerClassName={triggerClassName}
      icon={<Send />}
    >
      {(close) => <InviteTenantForm tenantId={tenantId} email={email} onDone={close} />}
    </FormDialog>
  );
}

function InviteTenantForm({ tenantId, email, onDone }: { tenantId: string; email: string | null; onDone: () => void }) {
  const [joinUrl, setJoinUrl] = useState<string | null>(null);
  const { form, onSubmit, pending, errorOf } = useActionForm<TenantInviteInput, { id: string; joinUrl: string }>(tenantInviteSchema, inviteTenantAccountAction, {
    successMessage: "Đã tạo lời mời",
    onSuccess: (data) => setJoinUrl(data.joinUrl),
    defaultValues: { tenantId, email: email ?? "" },
  });
  if (joinUrl) {
    return (
      <div className="space-y-4" role="status" aria-live="polite">
        <p className="text-[15px]">
          Đã tạo lời mời cho <span className="font-semibold">{form.getValues("email")}</span>, hiệu lực 14 ngày. Gửi liên kết này cho người thuê qua Zalo hoặc tin nhắn:
        </p>
        <CopyValue value={joinUrl} label="liên kết nhận lời mời" className="w-full justify-between rounded-xl bg-surface-muted px-3 py-2" valueClassName="truncate text-[15px]" />
        <p className="text-[14px] text-muted-foreground-subtle">Người thuê đăng ký hoặc đăng nhập bằng đúng email này, mở liên kết rồi bấm “Nhận lời mời”.</p>
        <div className="flex justify-end">
          <Button type="button" onClick={onDone}>
            Xong
          </Button>
        </div>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <input type="hidden" {...form.register("tenantId")} />
      <FormField id="ti-email" label="Email của người thuê" required hint="Người thuê phải đăng ký/đăng nhập bằng đúng email này" error={errorOf("email")}>
        <Input type="email" autoComplete="off" {...form.register("email")} />
      </FormField>
      <p className="rounded-xl bg-info-soft px-3 py-2.5 text-[14px] text-info-strong">
        Homi không tự gửi email. Sau khi tạo lời mời, bạn sẽ có liên kết để gửi cho người thuê. Người thuê đăng ký/đăng nhập bằng email này rồi vào mục “Lời mời” để nhận.
      </p>
      <FormActions pending={pending} submitLabel="Tạo lời mời" onCancel={onDone} />
    </form>
  );
}

export interface RoomOption {
  id: string;
  label: string;
  rent: number;
  deposit: number;
}

export function CreateContractDialog({ rooms, tenants }: { rooms: RoomOption[]; tenants: Array<{ id: string; name: string; phone: string }> }) {
  return (
    <FormDialog triggerLabel="Tạo hợp đồng" title="Tạo hợp đồng thuê" description="Phòng sẽ chuyển sang “Đang thuê” khi hợp đồng có hiệu lực." size="lg">
      {(close) => <ContractForm rooms={rooms} tenants={tenants} onDone={close} />}
    </FormDialog>
  );
}

function ContractForm({ rooms, tenants, onDone }: { rooms: RoomOption[]; tenants: Array<{ id: string; name: string; phone: string }>; onDone: () => void }) {
  const today = todayVN();
  const first = rooms[0];
  const { form, onSubmit, pending, errorOf } = useActionForm<ContractInput, { id: string }>(contractInputSchema, createContractAction, {
    successMessage: "Đã tạo hợp đồng",
    onSuccess: onDone,
    defaultValues: {
      roomId: first?.id ?? "",
      primaryTenantId: tenants[0]?.id ?? "",
      coTenantIds: [],
      startDate: today,
      endDate: addDays(today, 364),
      rentAmount: first?.rent ?? 0,
      depositAmount: first?.deposit ?? 0,
      billingDay: 5,
      paymentDueDays: 5,
      noticeDays: 30,
      depositRefundDays: 30,
      paymentMethod: "bank_transfer",
    },
  });
  const r = form.register;
  const primaryId = form.watch("primaryTenantId");
  const coTenantIds = (form.watch("coTenantIds") ?? []).filter((id) => id !== primaryId);
  const onRoomChange = (id: string) => {
    const room = rooms.find((x) => x.id === id);
    if (room) {
      form.setValue("rentAmount", room.rent);
      form.setValue("depositAmount", room.deposit);
    }
  };
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      <FormField id="c-room" label="Phòng" required error={errorOf("roomId")}>
        <Select {...r("roomId", { onChange: (e: React.ChangeEvent<HTMLSelectElement>) => onRoomChange(e.target.value) })}>
          {rooms.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label} · {formatVND(x.rent)}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField id="c-tenant" label="Người thuê chính" required error={errorOf("primaryTenantId")}>
        <Select {...r("primaryTenantId")}>
          {tenants.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name} · {t.phone}
            </option>
          ))}
        </Select>
      </FormField>
      {tenants.length > 1 ? (
        <fieldset className="sm:col-span-2">
          <legend className="mb-1.5 text-sm font-semibold">Người ở cùng (không bắt buộc)</legend>
          <div className="grid max-h-40 gap-1.5 overflow-y-auto rounded-xl border border-border p-2 sm:grid-cols-2">
            {tenants
              .filter((t) => t.id !== primaryId)
              .map((t) => (
                <label key={t.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[15px] hover:bg-surface-muted">
                  <Checkbox
                    checked={coTenantIds.includes(t.id)}
                    onChange={(e) =>
                      form.setValue(
                        "coTenantIds",
                        e.target.checked ? [...coTenantIds, t.id] : coTenantIds.filter((x) => x !== t.id),
                        { shouldDirty: true },
                      )
                    }
                  />
                  <span className="truncate">
                    {t.name} · {t.phone}
                  </span>
                </label>
              ))}
          </div>
          <p className="mt-1 text-xs text-muted-foreground-subtle">Dịch vụ tính theo người sẽ đếm cả những người này.</p>
        </fieldset>
      ) : null}
      <FormField id="c-start" label="Ngày bắt đầu" required error={errorOf("startDate")}>
        <Input type="date" {...r("startDate")} />
      </FormField>
      <FormField id="c-end" label="Ngày kết thúc" required error={errorOf("endDate")}>
        <Input type="date" {...r("endDate")} />
      </FormField>
      <FormField id="c-rent" label="Tiền thuê (đồng/tháng)" required error={errorOf("rentAmount")}>
        <Input type="number" step={50000} inputMode="numeric" {...r("rentAmount", numberValue)} />
      </FormField>
      <FormField id="c-deposit" label="Tiền cọc (đồng)" required error={errorOf("depositAmount")}>
        <Input type="number" step={50000} inputMode="numeric" {...r("depositAmount", numberValue)} />
      </FormField>
      <FormField id="c-billing" label="Ngày lập hóa đơn hằng tháng" required hint="Từ 1 đến 28" error={errorOf("billingDay")}>
        <Input type="number" min={1} max={28} inputMode="numeric" {...r("billingDay", numberValue)} />
      </FormField>
      <FormField id="c-due" label="Hạn thanh toán (ngày sau khi phát hành)" error={errorOf("paymentDueDays")}>
        <Input type="number" min={0} max={30} inputMode="numeric" {...r("paymentDueDays", numberValue)} />
      </FormField>
      <FormField id="c-pay" label="Hình thức trả tiền" error={errorOf("paymentMethod")}>
        <Select {...r("paymentMethod")}>
          <option value="bank_transfer">Chuyển khoản</option>
          <option value="cash">Tiền mặt</option>
          <option value="both">Chuyển khoản hoặc tiền mặt</option>
        </Select>
      </FormField>
      <FormField id="c-notice" label="Báo trước khi chấm dứt (ngày)" hint="Luật Nhà ở 2023: 30 ngày nếu hai bên không thỏa thuận khác" error={errorOf("noticeDays")}>
        <Input type="number" min={0} max={180} inputMode="numeric" {...r("noticeDays", numberValue)} />
      </FormField>
      <FormField id="c-refund" label="Hoàn cọc trong (ngày sau khi trả phòng)" error={errorOf("depositRefundDays")}>
        <Input type="number" min={0} max={90} inputMode="numeric" {...r("depositRefundDays", numberValue)} />
      </FormField>
      <FormField id="c-terms" label="Điều khoản thêm" hint="Các điều khoản bắt buộc đã có sẵn trong văn bản hợp đồng" error={errorOf("terms")} className="sm:col-span-2">
        <Textarea {...r("terms")} placeholder="Nội quy riêng: giờ giấc, vật nuôi, xe…" />
      </FormField>
      <div className="sm:col-span-2">
        <FormActions pending={pending} submitLabel="Tạo hợp đồng" onCancel={onDone} />
      </div>
    </form>
  );
}

export function InviteEmployeeDialog({ properties }: { properties: Array<{ id: string; name: string }> }) {
  return (
    <FormDialog triggerLabel="Mời nhân viên" title="Mời nhân viên" description="Nhân viên chỉ thấy các khu trọ được phân công. Quản lý vận hành mọi khu trọ của bạn (không quản lý nhân viên, gói dịch vụ, cài đặt).">
      {(close) => <EmployeeForm properties={properties} onDone={close} />}
    </FormDialog>
  );
}

function EmployeeForm({ properties, onDone }: { properties: Array<{ id: string; name: string }>; onDone: () => void }) {
  const [invited, setInvited] = useState(false);
  const { form, onSubmit, pending, errorOf } = useActionForm<EmployeeInviteInput, { id: string }>(employeeInviteSchema, inviteEmployeeAction, {
    successMessage: "Đã tạo lời mời",
    onSuccess: () => setInvited(true),
    defaultValues: { role: "STAFF", propertyIds: [] },
  });
  const r = form.register;
  const role = useWatch({ control: form.control, name: "role" });
  if (invited) {
    return (
      <div className="space-y-4" role="status" aria-live="polite">
        <p className="text-[15px]">
          Đã mời <span className="font-semibold">{form.getValues("fullName")}</span> ({form.getValues("email")}). Gửi liên kết này cho nhân viên:
        </p>
        <CopyValue
          value={`${window.location.origin}/invitations`}
          label="liên kết nhận lời mời"
          className="w-full justify-between rounded-xl bg-surface-muted px-3 py-2"
          valueClassName="truncate text-[15px]"
        />
        <p className="text-[14px] text-muted-foreground-subtle">Nhân viên đăng nhập bằng email được mời rồi vào “Lời mời” để nhận vai trò.</p>
        <div className="flex justify-end">
          <Button type="button" onClick={onDone}>
            Xong
          </Button>
        </div>
      </div>
    );
  }
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      <FormField id="e-name" label="Họ và tên" required error={errorOf("fullName")}>
        <Input {...r("fullName")} />
      </FormField>
      <FormField id="e-email" label="Email" required error={errorOf("email")}>
        <Input type="email" {...r("email")} />
      </FormField>
      <FormField id="e-phone" label="Số điện thoại" error={errorOf("phone")}>
        <Input {...r("phone", { setValueAs: (v: string) => (v === "" ? undefined : v) })} inputMode="tel" />
      </FormField>
      <FormField id="e-role" label="Vai trò" required error={errorOf("role")}>
        <Select {...r("role")}>
          <option value="STAFF">Nhân viên</option>
          <option value="MANAGER">Quản lý</option>
        </Select>
      </FormField>
      <PropertyChoice role={role} properties={properties} register={r} error={errorOf("propertyIds")} />
      <div className="sm:col-span-2">
        <FormActions pending={pending} submitLabel="Tạo lời mời" onCancel={onDone} />
      </div>
    </form>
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
  properties: Array<{ id: string; name: string }>;
  register: (name: "propertyIds") => object;
  error?: string;
}) {
  if (role === "MANAGER") {
    return <p className="rounded-xl bg-info-soft px-3 py-2.5 text-[14px] text-info-strong sm:col-span-2">Quản lý làm việc trên mọi khu trọ của bạn, không cần chọn khu.</p>;
  }
  return (
    <fieldset className="sm:col-span-2">
      <legend className="mb-2 text-sm font-medium">
        Khu trọ được phân công <span className="text-danger-strong">*</span>
      </legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {properties.map((p) => (
          <label key={p.id} className="flex items-center gap-2 rounded-md border border-border px-3 py-2 text-sm">
            <Checkbox value={p.id} {...register("propertyIds")} /> {p.name}
          </label>
        ))}
      </div>
      {error ? <p role="alert" className="mt-1 text-xs font-medium text-danger-strong">{error}</p> : null}
    </fieldset>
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
      description="Người này chưa nhận lời mời nên không mất dữ liệu nào. Sau khi hủy, bạn mời lại được bằng cùng email hoặc email khác."
      confirmLabel="Hủy lời mời"
      onConfirm={async () => {
        const ok = toastResult(await cancelEmployeeInviteAction({ employeeId }), `Đã hủy lời mời ${name}`);
        if (ok) router.refresh();
        return ok;
      }}
    />
  );
}

export interface EmployeeEditValues {
  employeeId: string;
  fullName: string;
  phone: string | null;
  role: "MANAGER" | "STAFF";
  propertyIds: string[];
}

export function EditEmployeeDialog({ employee, properties }: { employee: EmployeeEditValues; properties: Array<{ id: string; name: string }> }) {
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

function EmployeeEditForm({ employee, properties, onDone }: { employee: EmployeeEditValues; properties: Array<{ id: string; name: string }>; onDone: () => void }) {
  const { form, onSubmit, pending, errorOf } = useActionForm<EmployeeUpdateInput, { id: string }>(employeeUpdateSchema, updateEmployeeAction, {
    successMessage: "Đã lưu nhân viên",
    onSuccess: onDone,
    defaultValues: { ...employee, phone: employee.phone ?? undefined },
  });
  const r = form.register;
  const role = useWatch({ control: form.control, name: "role" });
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      <FormField id="ee-name" label="Họ và tên" required error={errorOf("fullName")}>
        <Input {...r("fullName")} />
      </FormField>
      <FormField id="ee-phone" label="Số điện thoại" error={errorOf("phone")}>
        <Input {...r("phone", { setValueAs: (v: string | undefined) => (v ? v : undefined) })} inputMode="tel" />
      </FormField>
      <FormField id="ee-role" label="Vai trò" required error={errorOf("role")} className="sm:col-span-2">
        <Select {...r("role")}>
          <option value="STAFF">Nhân viên</option>
          <option value="MANAGER">Quản lý</option>
        </Select>
      </FormField>
      <PropertyChoice role={role} properties={properties} register={r} error={errorOf("propertyIds")} />
      <div className="sm:col-span-2">
        <FormActions pending={pending} submitLabel="Lưu" onCancel={onDone} />
      </div>
    </form>
  );
}
