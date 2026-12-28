"use client";

import { useId, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { FileUp, Lock, X } from "lucide-react";
import { UPLOAD_LIMITS } from "@smarthost/schemas";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form-field";
import { Input } from "@/components/ui/input";
import { toastResult } from "@/components/forms/use-action-form";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { safeAction } from "@/lib/safe-action";
import { submitOwnerVerificationAction } from "@/lib/server/owner-actions";

const BUCKET = "verification-documents";
const MAX_FILES = 6;
const DEMO_MESSAGE = "Bản demo chỉ để xem — dữ liệu không được lưu. Kết nối Supabase để sử dụng thật.";
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf" };
const ACCEPTED = UPLOAD_LIMITS.documentMimeTypes as readonly string[];

/** Client-side check (the bucket enforces the same limits). Returns a Vietnamese message or null. */
function checkFiles(files: File[]): string | null {
  if (files.length === 0) return "Chọn ít nhất một giấy tờ.";
  if (files.length > MAX_FILES) return `Tối đa ${MAX_FILES} tệp.`;
  if (files.some((f) => !ACCEPTED.includes(f.type))) return "Chỉ nhận ảnh JPG, PNG hoặc tệp PDF.";
  if (files.some((f) => f.size > UPLOAD_LIMITS.maxBytes)) return "Mỗi tệp tối đa 5 MB.";
  return null;
}

/**
 * Owner verification request. Files go from the browser straight into the PRIVATE bucket under
 * `{ownerId}/verification/<uuid>.<ext>` (storage RLS: only this owner may write there, only the owner and platform
 * admins may read); then the server action records the request with those paths. Nothing about the files is logged.
 * Demo mode: no upload, just the standard read-only notice.
 */
export function OwnerVerificationForm({ ownerId, resubmit = false }: { ownerId: string; resubmit?: boolean }) {
  const ids = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [businessName, setBusinessName] = useState("");
  const [taxCode, setTaxCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [taxError, setTaxError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [pending, start] = useTransition();

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const next = [...files, ...Array.from(list)].slice(0, MAX_FILES + 1);
    setFiles(next);
    setError(checkFiles(next));
    if (fileInput.current) fileInput.current.value = "";
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const fileError = checkFiles(files);
    const tax = taxCode.trim();
    const badTax = tax && !/^\d{10}(\d{3})?$/.test(tax) ? "Mã số thuế gồm 10 hoặc 13 chữ số" : null;
    setError(fileError);
    setTaxError(badTax);
    if (fileError || badTax) return;

    const supabase = createSupabaseBrowserClient();
    if (process.env.NEXT_PUBLIC_DATA_MODE === "demo" || !supabase) {
      toast.warning(DEMO_MESSAGE);
      return;
    }
    start(async () => {
      const paths: string[] = [];
      for (const [i, f] of files.entries()) {
        setStatus(`Đang tải lên ${i + 1}/${files.length}…`);
        const path = `${ownerId}/verification/${crypto.randomUUID()}.${EXT[f.type] ?? "bin"}`;
        const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, f, { upsert: false, contentType: f.type });
        if (upErr) {
          setStatus("");
          toast.error("Không tải lên được giấy tờ. Vui lòng thử lại.");
          return;
        }
        paths.push(path);
      }
      setStatus("Đang gửi hồ sơ…");
      const r = await safeAction(submitOwnerVerificationAction({ businessName: businessName.trim() || undefined, taxCode: tax || undefined, documentPaths: paths }));
      setStatus("");
      if (toastResult(r, "Đã gửi hồ sơ xác minh — Homi sẽ duyệt sớm") && r.ok) setFiles([]);
    });
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2" aria-describedby={`${ids}-privacy`}>
      <FormField id={`${ids}-biz`} label="Tên hộ kinh doanh / khu trọ" hint="Không bắt buộc">
        <Input value={businessName} onChange={(e) => setBusinessName(e.target.value)} maxLength={200} />
      </FormField>
      <FormField id={`${ids}-tax`} label="Mã số thuế" hint="10 hoặc 13 chữ số, không bắt buộc" error={taxError ?? undefined}>
        <Input value={taxCode} onChange={(e) => setTaxCode(e.target.value)} inputMode="numeric" autoComplete="off" />
      </FormField>
      <div className="sm:col-span-2">
        <p className="mb-1.5 text-sm font-medium">
          Giấy tờ <span className="text-danger-strong">*</span>
        </p>
        <label
          htmlFor={`${ids}-files`}
          className="flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-border-strong bg-surface-muted/60 px-4 py-5 text-center hover:border-secondary has-[:focus-visible]:border-ring has-[:focus-visible]:bg-surface"
        >
          <FileUp className="size-6 text-secondary" aria-hidden />
          <span className="text-[15px] font-semibold">Chọn CCCD 2 mặt, giấy phép kinh doanh…</span>
          <span className="text-[13px] text-muted-foreground-subtle">JPG, PNG hoặc PDF · tối đa 5 MB mỗi tệp · tối đa {MAX_FILES} tệp</span>
          <input
            ref={fileInput}
            id={`${ids}-files`}
            type="file"
            multiple
            accept={ACCEPTED.join(",")}
            className="sr-only"
            onChange={(e) => addFiles(e.target.files)}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${ids}-file-err` : undefined}
          />
        </label>
        {files.length ? (
          <ul className="mt-2 space-y-1.5" aria-label="Tệp đã chọn">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-2 rounded-xl bg-surface-muted px-3 py-1.5 text-[14px]">
                <span className="min-w-0 truncate">{f.name}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground-subtle">{(f.size / 1024 / 1024).toFixed(1)} MB</span>
                <button
                  type="button"
                  onClick={() => {
                    const next = files.filter((_, j) => j !== i);
                    setFiles(next);
                    setError(next.length ? checkFiles(next) : null);
                  }}
                  className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg hover:bg-border"
                  aria-label={`Bỏ tệp ${f.name}`}
                >
                  <X className="size-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {error ? (
          <p id={`${ids}-file-err`} role="alert" className="mt-1.5 text-xs font-medium text-danger-strong">
            {error}
          </p>
        ) : null}
      </div>
      <p id={`${ids}-privacy`} className="flex items-start gap-2 rounded-xl bg-info-soft px-3 py-2.5 text-[14px] text-info-strong sm:col-span-2">
        <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
        Giấy tờ được lưu kín, chỉ quản trị Homi xem để duyệt.
      </p>
      <div className="flex flex-col-reverse items-stretch gap-2 sm:col-span-2 sm:flex-row sm:items-center sm:justify-end">
        <span className="text-[14px] text-muted-foreground-subtle" role="status" aria-live="polite">
          {status}
        </span>
        <Button type="submit" loading={pending}>
          {resubmit ? "Gửi lại hồ sơ" : "Gửi hồ sơ xác minh"}
        </Button>
      </div>
    </form>
  );
}

