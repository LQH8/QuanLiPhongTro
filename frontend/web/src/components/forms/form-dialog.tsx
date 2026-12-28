"use client";

import * as React from "react";
import { Plus } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";

export function FormDialog({
  triggerLabel,
  title,
  description,
  size = "md",
  variant = "primary",
  triggerSize = "md",
  icon = true,
  triggerClassName,
  triggerAriaLabel,
  children,
}: {
  triggerLabel: string;
  title: string;
  description?: string;
  size?: "sm" | "md" | "lg" | "xl";
  variant?: ButtonProps["variant"];
  triggerSize?: ButtonProps["size"];
  /** true = "+" icon (create), false = none, or a custom icon element (e.g. a pencil for edit dialogs). */
  icon?: boolean | React.ReactNode;
  triggerClassName?: string;
  /** Needed when the visible label alone is ambiguous in a list ("Sửa" → "Sửa người thuê Mai"). */
  triggerAriaLabel?: string;
  children: (close: () => void) => React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={variant} size={triggerSize} className={triggerClassName} aria-label={triggerAriaLabel}>
          {icon === true ? <Plus /> : icon || null}
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent title={title} description={description} size={size}>
        {children(() => setOpen(false))}
      </DialogContent>
    </Dialog>
  );
}

export function FormActions({ pending, submitLabel, onCancel }: { pending: boolean; submitLabel: string; onCancel: () => void }) {
  return (
    <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button type="button" variant="outline" onClick={onCancel}>
        Hủy
      </Button>
      <Button type="submit" loading={pending} loadingText="Đang lưu…">
        {submitLabel}
      </Button>
    </div>
  );
}
