"use client";

import { Star } from "lucide-react";
import { maintenanceRatingSchema, type MaintenanceRatingInput } from "@smarthost/schemas";
import { RATING_LABEL } from "@smarthost/shared";
import { FormField } from "@/components/ui/form-field";
import { Textarea } from "@/components/ui/input";
import { FormActions, FormDialog } from "@/components/forms/form-dialog";
import { useActionForm } from "@/components/forms/use-action-form";
import { rateMaintenanceAction } from "@/lib/server/portal-actions";
import { cn } from "@/lib/utils";

const STARS = [1, 2, 3, 4, 5] as const;

/** Read-only stars next to a rated repair. Text label too, so it does not depend on the icons. */
export function RatingStars({ rating, className }: { rating: number; className?: string }) {
  const label = RATING_LABEL[rating as 1 | 2 | 3 | 4 | 5] ?? "";
  return (
    <span role="img" className={cn("inline-flex items-center gap-1 text-[14px] font-semibold text-warning-strong", className)} aria-label={`Bạn đã đánh giá ${rating}/5 sao · ${label}`}>
      <span className="inline-flex" aria-hidden>
        {STARS.map((s) => (
          <Star key={s} className={cn("size-4", s <= rating ? "fill-current" : "text-muted-foreground-subtle")} />
        ))}
      </span>
      <span aria-hidden>{label}</span>
    </span>
  );
}

/** Once per finished repair, by the renter who asked for it (the DB function enforces both). */
export function MaintenanceRatingDialog({ requestId, title }: { requestId: string; title: string }) {
  return (
    <FormDialog
      triggerLabel="Đánh giá"
      triggerAriaLabel={`Đánh giá sửa chữa: ${title}`}
      title="Đánh giá sửa chữa"
      description={title}
      variant="outline"
      triggerSize="sm"
      icon={<Star />}
      size="sm"
    >
      {(close) => <RatingForm requestId={requestId} onDone={close} />}
    </FormDialog>
  );
}

function RatingForm({ requestId, onDone }: { requestId: string; onDone: () => void }) {
  const { form, onSubmit, pending, errorOf } = useActionForm<MaintenanceRatingInput, { id: string }>(maintenanceRatingSchema, rateMaintenanceAction, {
    successMessage: "Cảm ơn bạn đã đánh giá",
    onSuccess: onDone,
    defaultValues: { requestId, comment: "" },
  });
  const r = form.register;
  const current = Number(form.watch("rating")) || 0;
  const err = errorOf("rating");
  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4">
      <input type="hidden" {...r("requestId")} />
      <fieldset aria-describedby={err ? "rating-error" : undefined}>
        <legend className="mb-2 text-sm font-semibold text-foreground">
          Mức độ hài lòng <span className="text-danger-strong" aria-hidden>*</span>
        </legend>
        <div className="flex items-center gap-1">
          {STARS.map((s) => (
            <label
              key={s}
              className="motion-press inline-flex size-12 cursor-pointer items-center justify-center rounded-2xl text-warning-strong has-focus-visible:outline-2 has-focus-visible:outline-ring"
            >
              <input
                type="radio"
                name="rating"
                value={s}
                checked={current === s}
                // RHF ignores setValueAs on radios (value would stay a string) — set the number ourselves
                onChange={() => form.setValue("rating", s, { shouldValidate: form.formState.isSubmitted })}
                className="sr-only"
                aria-label={`${s} sao · ${RATING_LABEL[s]}`}
              />
              <Star aria-hidden className={cn("size-8 transition-colors", s <= current ? "fill-current" : "text-muted-foreground-subtle")} />
            </label>
          ))}
          <span className="ml-2 text-[15px] font-semibold text-primary" aria-live="polite">
            {current ? RATING_LABEL[current as 1 | 2 | 3 | 4 | 5] : "Chọn số sao"}
          </span>
        </div>
        {err ? (
          <p id="rating-error" role="alert" className="mt-1 text-xs font-medium text-danger-strong">
            {err}
          </p>
        ) : null}
      </fieldset>
      <FormField id="rating-comment" label="Nhận xét (không bắt buộc)" error={errorOf("comment")}>
        <Textarea rows={3} maxLength={500} placeholder="VD: Thợ đến đúng giờ, sửa gọn gàng." {...r("comment")} />
      </FormField>
      <FormActions pending={pending} submitLabel="Gửi đánh giá" onCancel={onDone} />
    </form>
  );
}
