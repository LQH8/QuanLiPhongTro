import { notFound } from "next/navigation";
import { can } from "@smarthost/shared";
import { InvoiceActions } from "@/components/forms/billing-forms";
import { InvoiceDetailView } from "@/components/shared/invoice-detail";
import { BackLink } from "@/components/owner/back-link";
import { ownerContext } from "@/lib/page";

export default async function OwnerInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, ds, ownerId } = await ownerContext("invoice.view");
  const invoice = await ds.getInvoice(ownerId, id);
  if (!invoice) notFound();
  const canManage = can(user.roles, "invoice.manage") || can(user.roles, "payment.record");
  return (
    <>
      <BackLink href="/dashboard/invoices">Hóa đơn</BackLink>
      <InvoiceDetailView invoice={invoice} moneyHidden={!can(user.roles, "payment.view")} actions={canManage ? <InvoiceActions invoiceId={invoice.id} status={invoice.status} outstanding={invoice.outstandingAmount} paid={invoice.paid_amount} dueDays={invoice.paymentDueDays ?? undefined} /> : null} />
    </>
  );
}
