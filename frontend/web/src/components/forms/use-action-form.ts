"use client";

import { useTransition } from "react";
import { useForm, type DefaultValues, type FieldValues, type Path, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { toast } from "sonner";
import type { ActionResult } from "@smarthost/types";
import { safeAction } from "@/lib/safe-action";

/** Show an ActionResult to the user. Demo / not-configured results are warnings, not crashes. */
export function toastResult<T>(result: ActionResult<T>, successMessage: string): boolean {
  if (result.ok) {
    toast.success(successMessage);
    return true;
  }
  const { code, message } = result.error;
  if (code === "DEMO_READ_ONLY" || code === "NOT_CONFIGURED") toast.warning(message);
  else toast.error(message);
  return false;
}

/**
 * react-hook-form + Zod (client-side, raw values) + server action (re-validates server-side).
 * Server field errors are mapped back onto the form.
 */
export function useActionForm<TInput extends FieldValues, TData>(
  schema: z.ZodType<unknown, TInput>,
  action: (input: TInput) => Promise<ActionResult<TData>>,
  options: { defaultValues?: DefaultValues<TInput>; successMessage: string | ((data: TData) => string); onSuccess?: (data: TData) => void },
) {
  const form = useForm<TInput>({
    resolver: zodResolver(schema as never, undefined, { raw: true }) as unknown as Resolver<TInput>,
    defaultValues: options.defaultValues,
    // Validate on submit, then live on change. Blur validation inserted error lines mid-click and pushed
    // the submit button away from the pointer (the click was lost).
    mode: "onSubmit",
    reValidateMode: "onChange",
  });
  const [pending, startTransition] = useTransition();

  const onSubmit = form.handleSubmit(
    (values) =>
      new Promise<void>((resolve) => {
        startTransition(async () => {
          const result = await safeAction(action(values));
          if (!result.ok && result.error.fieldErrors) {
            for (const [field, messages] of Object.entries(result.error.fieldErrors)) {
              if (messages[0]) form.setError(field as Path<TInput>, { message: messages[0] });
            }
          }
          const { successMessage } = options;
          const message = typeof successMessage === "string" ? successMessage : result.ok ? successMessage(result.data) : "";
          if (toastResult(result, message) && result.ok) options.onSuccess?.(result.data);
          resolve();
        });
      }),
  );

  const errorOf = (name: string): string | undefined => {
    const parts = name.split(".");
    let node: unknown = form.formState.errors;
    for (const p of parts) node = (node as Record<string, unknown> | undefined)?.[p];
    return (node as { message?: string } | undefined)?.message;
  };

  return { form, onSubmit, pending, errorOf };
}

/**
 * Edit actions take `{ <id>, data }` and the server reports field errors as "data.<field>". Strip the prefix so the
 * errors land on the form's own fields (the form edits `data` only).
 */
export function unwrapDataErrors<T>(result: ActionResult<T>): ActionResult<T> {
  if (result.ok || !result.error.fieldErrors) return result;
  const fieldErrors: Record<string, string[]> = {};
  for (const [key, messages] of Object.entries(result.error.fieldErrors)) fieldErrors[key.startsWith("data.") ? key.slice(5) : key] = messages;
  return { ok: false, error: { ...result.error, fieldErrors } };
}

/** Optional-number register options: "" → null. */
export const numberOrNull = { setValueAs: (v: unknown) => (v === "" || v === null || v === undefined ? null : Number(v)) };
export const numberValue = { setValueAs: (v: unknown) => (v === "" || v === null || v === undefined ? undefined : Number(v)) };
