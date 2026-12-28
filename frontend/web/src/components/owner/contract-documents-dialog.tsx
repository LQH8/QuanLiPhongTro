"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleCheck, CircleDashed, Eye, FileSignature, Printer, TriangleAlert, Upload } from "lucide-react";
import { formatDateTime } from "@smarthost/shared";
import type { ContractDocumentView, ContractSignatureView } from "@smarthost/types";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { FormDialog } from "@/components/forms/form-dialog";
import { toastResult } from "@/components/forms/use-action-form";
import { safeAction } from "@/lib/safe-action";
import {
  contractDocumentsAction,
  issueContractDocumentAction,
  recordPaperSignatureAction,
  signContractDocumentAction,
} from "@/lib/server/contract-doc-actions";
import { uploadContractScan } from "./contract-file-upload";

export interface DocumentContract {
  id: string;
  contractNo: string;
  roomCode: string;
  primaryTenantId: string;
  primaryTenantName: string;
  signedAt: string | null;
}

const METHOD: Record<ContractSignatureView["method"], string> = {
  in_app: "ký bằng tài khoản",
  portal: "xác nhận trong cổng người thuê",
  paper: "ký trên bản giấy",
};

/** Văn bản & chữ ký: issue the contract document, sign as landlord, record the renter's paper signature. */
export function ContractDocumentsDialog({ contract, ownerId }: { contract: DocumentContract; ownerId: string }) {
  return (
    <FormDialog
      triggerLabel="Văn bản & chữ ký"
      triggerAriaLabel={`Văn bản và chữ ký hợp đồng ${contract.contractNo} (phòng ${contract.roomCode})`}
      title={`Văn bản hợp đồng ${contract.contractNo}`}
      description={`Phòng ${contract.roomCode} · ${contract.primaryTenantName}`}
      variant="ghost"
      triggerSize="sm"
      icon={<FileSignature />}
      size="md"
    >
      {() => <Panel contract={contract} ownerId={ownerId} />}
    </FormDialog>
  );
}

function SignatureLine({ who, signature }: { who: string; signature: ContractSignatureView | undefined }) {
  return (
    <li className="flex items-start gap-2 text-[14px]">
      {signature ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden /> : <CircleDashed className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />}
      <span>
        <strong>{who}</strong>: {signature ? `${signature.signerName} đã ${METHOD[signature.method]} · ${formatDateTime(signature.signedAt)}` : "chưa ký"}
      </span>
    </li>
  );
}

function Panel({ contract, ownerId }: { contract: DocumentContract; ownerId: string }) {
  const router = useRouter();
  const [docs, setDocs] = React.useState<ContractDocumentView[] | null>(null);
  const [gaps, setGaps] = React.useState<string[]>([]);
  const [agreed, setAgreed] = React.useState(false);
  const [scan, setScan] = React.useState<File | null>(null);
  const [pending, start] = React.useTransition();

  const load = React.useCallback(async () => {
    const r = await safeAction(contractDocumentsAction({ contractId: contract.id }));
    setDocs(r.ok ? r.data : []);
    if (!r.ok) toastResult(r, "");
  }, [contract.id]);
  React.useEffect(() => {
    let live = true;
    void safeAction(contractDocumentsAction({ contractId: contract.id })).then((r) => {
      if (!live) return;
      setDocs(r.ok ? r.data : []);
      if (!r.ok) toastResult(r, "");
    });
    return () => {
      live = false;
    };
  }, [contract.id]);

  const latest = docs?.find((d) => d.kind === "contract");
  const ownerSig = latest?.signatures.find((s) => s.party === "owner");
  const tenantSig = latest?.signatures.find((s) => s.party === "tenant" && s.tenantId === contract.primaryTenantId);
  const after = async (ok: boolean) => {
    if (!ok) return;
    await load();
    router.refresh();
  };

  const issue = () =>
    start(async () => {
      const r = await safeAction(issueContractDocumentAction({ contractId: contract.id }));
      setGaps(!r.ok ? (r.error.fieldErrors?._form ?? []) : []);
      await after(toastResult(r, latest ? "Đã lập lại văn bản từ dữ liệu mới" : "Đã lập văn bản hợp đồng"));
    });
  const signOwner = () =>
    start(async () => {
      if (!latest) return;
      await after(toastResult(await safeAction(signContractDocumentAction({ documentId: latest.id, agreed: true })), "Đã ký với tư cách bên cho thuê"));
      setAgreed(false);
    });
  const paper = () =>
    start(async () => {
      if (!latest) return;
      let evidencePath: string | undefined;
      if (scan) {
        const up = await uploadContractScan(ownerId, contract.id, scan);
        if (!up.ok) {
          toastResult({ ok: false, error: { code: "EXTERNAL_SERVICE_ERROR", message: up.message } }, "");
          return;
        }
        evidencePath = up.path;
      }
      await after(
        toastResult(
          await safeAction(recordPaperSignatureAction({ documentId: latest.id, party: "tenant", tenantId: contract.primaryTenantId, evidencePath })),
          "Đã ghi nhận người thuê ký bản giấy",
        ),
      );
      setScan(null);
    });

  if (docs === null) return <Skeleton className="h-40 w-full rounded-2xl" />;
  return (
    <div className="grid gap-4">
      {latest ? (
        <div className="grid gap-2 rounded-2xl border border-border bg-surface-muted p-4">
          <p className="text-[14px]">
            Phiên bản <strong>{latest.version}</strong> · lập {formatDateTime(latest.createdAt)}
            {latest.fullySigned ? <span className="ml-1 font-semibold text-success-strong">· đã đủ chữ ký</span> : null}
          </p>
          <ul className="grid gap-1.5" aria-label="Chữ ký">
            <SignatureLine who="Bên cho thuê" signature={ownerSig} />
            <SignatureLine who="Bên thuê" signature={tenantSig} />
          </ul>
        </div>
      ) : (
        <p className="rounded-2xl border border-border bg-surface-muted p-4 text-[14px]">
          Chưa lập văn bản hợp đồng. Văn bản gồm đủ 11 nội dung theo Điều 163 Luật Nhà ở 2023, lấy từ dữ liệu phòng, người thuê và hợp đồng.
          {contract.signedAt ? " Hợp đồng này được ghi nhận ký trước khi có văn bản trên Homi (chưa có bằng chứng ký)." : ""}
        </p>
      )}

      {gaps.length ? (
        <div role="alert" className="grid gap-1 rounded-xl bg-warning-soft p-3 text-[14px]">
          <p className="flex items-center gap-2 font-semibold">
            <TriangleAlert className="size-4 text-warning-strong" aria-hidden /> Còn thiếu thông tin luật yêu cầu:
          </p>
          <ul className="list-disc pl-6">
            {gaps.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
          <p className="text-muted-foreground-subtle">
            Địa chỉ chủ nhà: <Link className="font-semibold underline" href="/dashboard/settings">Cài đặt</Link> · địa chỉ người thuê:{" "}
            <Link className="font-semibold underline" href="/dashboard/tenants">Người thuê</Link> · diện tích: <Link className="font-semibold underline" href="/dashboard/rooms">Phòng</Link>.
          </p>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Link href={`/print/contract/${contract.id}?preview=1`} target="_blank" className={buttonVariants({ variant: "secondary", size: "sm" })}>
          <Eye aria-hidden /> Xem trước
        </Link>
        {latest ? (
          <Link href={`/print/contract/${contract.id}`} target="_blank" className={buttonVariants({ variant: "secondary", size: "sm" })}>
            <Printer aria-hidden /> Xem / in bản đã lập
          </Link>
        ) : null}
        {!latest?.fullySigned ? (
          <Button type="button" size="sm" onClick={issue} disabled={pending}>
            <FileSignature aria-hidden /> {latest ? "Lập lại từ dữ liệu mới" : "Lập văn bản"}
          </Button>
        ) : null}
      </div>

      {latest && !ownerSig ? (
        <div className="grid gap-2 border-t border-border pt-4">
          <label className="flex items-start gap-2 text-[14px]">
            <Checkbox checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5" />
            Tôi đã đọc toàn bộ văn bản phiên bản {latest.version} và đồng ý ký với tư cách bên cho thuê.
          </label>
          <Button type="button" size="sm" onClick={signOwner} disabled={!agreed || pending} className="justify-self-start">
            Ký bên cho thuê
          </Button>
        </div>
      ) : null}

      {latest && !tenantSig ? (
        <div className="grid gap-2 border-t border-border pt-4 text-[14px]">
          <p>
            Người thuê có tài khoản Homi sẽ thấy văn bản trong cổng và tự xác nhận. Nếu đã ký trên bản in phiên bản {latest.version}, ghi nhận ở đây (đính kèm ảnh hoặc PDF bản ký nếu có).
          </p>
          <label className="flex items-center gap-2">
            <Upload className="size-4" aria-hidden />
            <span className="sr-only">Ảnh hoặc PDF bản ký</span>
            <input type="file" accept="image/jpeg,image/png,application/pdf" onChange={(e) => setScan(e.target.files?.[0] ?? null)} className="text-[13px]" />
          </label>
          <Button type="button" size="sm" variant="secondary" onClick={paper} disabled={pending} className="justify-self-start">
            Ghi nhận người thuê đã ký bản giấy
          </Button>
        </div>
      ) : null}
    </div>
  );
}
