import * as React from "react";
import { cn } from "@/lib/utils";
import { Label } from "./input";

interface FormFieldProps {
  id: string;
  label: string;
  error?: string | undefined;
  hint?: string;
  required?: boolean;
  className?: string;
  children: React.ReactElement<{ id?: string; "aria-invalid"?: boolean; "aria-describedby"?: string }>;
}

/** Label + control + hint/error, wired with aria-describedby / aria-invalid. */
export function FormField({ id, label, error, hint, required, className, children }: FormFieldProps) {
  const describedBy = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
  const control = React.cloneElement(children, {
    id,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy,
  });
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={id}>
        {label}
        {required ? <span className="ml-0.5 text-danger-strong" aria-hidden>*</span> : null}
      </Label>
      {control}
      {hint && !error ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground-subtle">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="animate-fade-down text-xs font-medium text-danger-strong">
          {error}
        </p>
      ) : null}
    </div>
  );
}
