import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, TriangleAlert } from "lucide-react";
import { mutations } from "@smarthost/api-client";
import { buildContractDocument, can, contractDocumentGaps, homePathFor } from "@smarthost/shared";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Logo } from "@/components/layout/logo";
import { PrintButton } from "@/components/owner/print-button";
import { ContractDocumentSheet } from "@/components/shared/contract-document-sheet";
import { getSessionUser } from "@/lib/auth/session";
import { contractPreviewInput } from "@/lib/contract-preview";
import { getDataSource } from "@/lib/data";
import { isDemoMode } from "@/lib/env";
import { sp } from "@/lib/page";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const metadata = { title: "Bản in hợp đồng thuê", robots: { index: false } };

type Params = Promise<{ id: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

/**
 * Print-friendly contract (A4). `?doc=<id>` prints that stored version (annex / notice included); no parameter = the
 * latest contract document; `?preview=1` (landlord side) renders an UNSAVED preview from the current records.
 * The landlord side (contract.manage) or a renter of that contract — RLS decides what loads.
 */
export default function PrintContractPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  return (
    <main id="main" className="relative z-10 mx-auto min-h-dvh max-w-4xl bg-surface px-6 py-8 text-foreground print:max-w-none print:px-0 print:py-0">
      <Suspense fallback={<Skeleton className="h-[40rem] w-full rounded-2xl" />}>
        <Body params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

function Problem({ message, back, children }: { message: string; back: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-danger-soft p-5 text-danger-strong">
      <p className="flex items-center gap-2 font-semibold">
        <TriangleAlert className="size-5" aria-hidden /> {message}
      </p>
      {children}
      <Link href={back} className={cn(buttonVariants({ variant: "secondary" }), "mt-4")}>
        <ArrowLeft aria-hidden /> Quay lại
      </Link>
    </div>
  );
}

async function Body({ params, searchParams }: { params: Params; searchParams: Search }) {
  const { id } = await params;
  const q = await searchParams;
  const user = await getSessionUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/print/contract/${id}`)}`);
  const ownerSide = can(user.roles, "contract.manage") && !!user.ownerId;
  const back = ownerSide ? "/dashboard/contracts" : user.roles.includes("TENANT") ? "/portal/contract" : homePathFor(user.roles);
  if (!/^[0-9a-f-]{36}$/i.test(id)) return <Problem message="Đường dẫn không hợp lệ." back={back} />;
  if (!ownerSide && !user.roles.includes("TENANT")) return <Problem message="Bạn không có quyền xem hợp đồng này." back={back} />;
  const demo = isDemoMode();
  const wantPreview = sp(q, "preview") === "1";
  const docId = sp(q, "doc");

  const header = (subtitle: string) => (
    <header className="mb-6 flex items-start justify-between gap-4 border-b-2 border-primary pb-4 print:hidden">
      <div>
        <Logo />
        <p className="mt-2 text-[14px] text-muted-foreground-subtle">{subtitle}</p>
      </div>
      <div className="flex shrink-0 gap-2">
        <Link href={back} className={buttonVariants({ variant: "secondary" })}>
          <ArrowLeft aria-hidden /> Quay lại
        </Link>
        <PrintButton />
      </div>
    </header>
  );

  if ((wantPreview || demo) && ownerSide) {
    const input = demo
      ? await contractPreviewInput({ user, contractId: id, demo: true, ds: await getDataSource() })
      : await contractPreviewInput({ user, contractId: id, demo: false, supabase: (await createSupabaseServerClient())! });
    if (!input) return <Problem message="Không tìm thấy hợp đồng hoặc bạn không có quyền xem." back={back} />;
    const gaps = contractDocumentGaps(input);
    return (
      <>
        {header(demo ? "Bản demo: chỉ xem trước, không phát hành được." : "Bản xem trước từ dữ liệu hiện tại.")}
        {gaps.length ? (
          <p role="alert" className="mb-5 rounded-xl bg-warning-soft p-3 text-[14px] print:hidden">
            Còn thiếu thông tin bắt buộc trước khi phát hành: {gaps.join(", ")}.
          </p>
        ) : null}
        <ContractDocumentSheet content={buildContractDocument(input)} preview />
      </>
    );
  }
  if (demo) return <Problem message="Bản demo không có văn bản hợp đồng đã phát hành." back={back} />;

  const supabase = await createSupabaseServerClient();
  if (!supabase) return <Problem message="Hệ thống chưa kết nối cơ sở dữ liệu." back={back} />;
  const docs = await mutations.getContractDocuments(supabase, id);
  if (!docs.ok) return <Problem message={docs.error.message} back={back} />;
  const doc = docId ? docs.data.find((d) => d.id === docId) : docs.data.find((d) => d.kind === "contract");
  if (!doc) {
    return (
      <Problem message="Hợp đồng này chưa được lập văn bản." back={back}>
        {ownerSide ? (
          <p className="mt-2 text-[14px] text-foreground">
            Mở Hợp đồng → Văn bản & chữ ký để lập văn bản, hoặc{" "}
            <Link className="font-semibold underline" href={`/print/contract/${id}?preview=1`}>
              xem trước
            </Link>
            .
          </p>
        ) : null}
      </Problem>
    );
  }
  const k = await supabase.from("rental_contracts").select("primary_tenant_id").eq("id", id).maybeSingle();
  return (
    <>
      {header(`Phiên bản ${doc.version}${doc.fullySigned ? " · đã đủ chữ ký" : " · chưa đủ chữ ký"}`)}
      <ContractDocumentSheet
        content={doc.content}
        signatures={doc.signatures}
        primaryTenantId={(k.data?.primary_tenant_id as string | undefined) ?? null}
        version={doc.version}
        hash={doc.contentHash}
      />
    </>
  );
}
