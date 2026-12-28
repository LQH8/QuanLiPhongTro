"use client";

import * as React from "react";
import { CircleCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Checkbox, Input, Select, Textarea } from "@/components/ui/input";
import { safeAction } from "@/lib/safe-action";
import { requestViewingAction } from "@/lib/server/vacancy-actions";

/** Anonymous "hẹn xem phòng" form. Errors come back per field from the server. */
export function ViewingForm({ slug, rooms }: { slug: string; rooms: Array<{ id: string; label: string }> }) {
  const [pending, start] = React.useTransition();
  const [errors, setErrors] = React.useState<Record<string, string[]>>({});
  const [message, setMessage] = React.useState<string | null>(null);
  const [sent, setSent] = React.useState(false);

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? "");
    start(async () => {
      const r = await safeAction(requestViewingAction({
        slug: slug === "demo" ? "0000000000000000" : slug,
        roomId: text("roomId"),
        name: text("name"),
        phone: text("phone"),
        preferredAt: text("preferredAt"),
        note: text("note"),
        consent: f.get("consent") === "on",
      }));
      setErrors(r.ok ? {} : (r.error.fieldErrors ?? {}));
      setMessage(r.ok ? null : r.error.message);
      setSent(r.ok);
    });
  };

  if (sent) {
    return (
      <p role="status" className="flex items-start gap-2 rounded-2xl bg-success-soft p-4 text-[16px] font-semibold text-success-strong">
        <CircleCheck className="mt-0.5 size-5 shrink-0" aria-hidden /> Đã gửi lịch hẹn. Chủ nhà sẽ gọi lại cho bạn để chốt giờ.
      </p>
    );
  }
  const err = (k: string) => errors[k]?.[0];
  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
      <FormField id="v-room" label="Phòng muốn xem" required error={err("roomId")} className="sm:col-span-2">
        <Select name="roomId">
          {rooms.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </Select>
      </FormField>
      <FormField id="v-name" label="Họ tên" required error={err("name")}>
        <Input name="name" autoComplete="name" maxLength={80} />
      </FormField>
      <FormField id="v-phone" label="Số điện thoại" required error={err("phone")}>
        <Input name="phone" type="tel" inputMode="tel" autoComplete="tel" />
      </FormField>
      <FormField id="v-at" label="Ngày giờ muốn xem" required error={err("preferredAt")} className="sm:col-span-2">
        <Input name="preferredAt" type="datetime-local" />
      </FormField>
      <FormField id="v-note" label="Lời nhắn" error={err("note")} className="sm:col-span-2">
        <Textarea name="note" rows={3} maxLength={300} />
      </FormField>
      <div className="sm:col-span-2">
        <label className="flex items-start gap-2 text-[15px]">
          <Checkbox name="consent" className="mt-0.5" aria-describedby={err("consent") ? "v-consent-error" : undefined} />
          Tôi đồng ý cho chủ nhà dùng tên và số điện thoại này để liên hệ về việc xem phòng. Thông tin được xóa sau 180 ngày.
        </label>
        {err("consent") ? (
          <p id="v-consent-error" role="alert" className="mt-1 text-xs font-medium text-danger-strong">
            {err("consent")}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <Button type="submit" size="lg" loading={pending} loadingText="Đang gửi…">
          Gửi lịch hẹn
        </Button>
        <p role="status" className="text-[15px] font-medium text-danger-strong">
          {message}
        </p>
      </div>
    </form>
  );
}
