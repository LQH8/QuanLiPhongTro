import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { InvoiceDetailView } from "@/components/shared/invoice-detail";
import { tenantContext } from "@/lib/page";

export default async function PortalInvoiceDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, ds } = await tenantContext();
  const invoice = await ds.getTenantInvoice(user.id, id);
  if (!invoice) notFound();
  return (
    <>
      <Link href="/portal/invoices" className="mb-3 inline-flex min-h-11 items-center gap-1 text-[15px] font-semibold text-secondary hover:underline">
        <ChevronLeft className="size-5" aria-hidden /> Hóa đơn
      </Link>
      <InvoiceDetailView invoice={invoice} />
    </>
  );
}
