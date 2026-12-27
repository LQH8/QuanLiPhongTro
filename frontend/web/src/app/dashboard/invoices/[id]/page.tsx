import { notFound } from "next/navigation";
import { can } from "@smarthost/shared";
import { InvoiceActions } from "@/components/forms/billing-forms";
import { InvoiceDetailView } from "@/components/shared/invoice-detail";
import { BackLink } from "@/components/owner/back-link";
import { ownerContext } from "@/lib/page";
import { ownerAutoMatch } from "@/lib/auto-match";

export default async function OwnerInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user, ds, ownerId } = await ownerContext("invoice.view");
  const invoice = await ds.getInvoice(ownerId, id);
  if (!invoice) notFound();
  const discountLine = invoice.items.find((it) => it.item_type === "discount");
  const extras = invoice.items.filter((it) => it.item_type === "other").map((it) => ({ description: it.description, amount: it.amount }));
  const draft =
    invoice.status === "draft" && can(user.roles, "invoice.manage")
      ? {
          baseAmount: invoice.subtotal_amount - extras.reduce((s, x) => s + x.amount, 0),
          extras,
          discountAmount: invoice.discount_amount,
          discountReason: discountLine?.description ?? "",
        }
      : undefined;
  const supplement =
    can(user.roles, "invoice.manage") && invoice.kind !== "supplementary" && !["draft", "void"].includes(invoice.status)
      ? { contractId: invoice.contract_id, period: invoice.period }
      : undefined;
  const canManage = can(user.roles, "invoice.manage") || can(user.roles, "payment.record");
  return (
    <>
      <BackLink href="/dashboard/invoices">Hóa đơn</BackLink>
      <InvoiceDetailView invoice={invoice} viewer="owner" autoMatch={await ownerAutoMatch(ownerId)} moneyHidden={!can(user.roles, "payment.view")} actions={canManage ? <InvoiceActions invoiceId={invoice.id} status={invoice.status} outstanding={invoice.outstandingAmount} paid={invoice.paid_amount} dueDays={invoice.paymentDueDays ?? undefined} draft={draft} supplement={supplement} /> : null} />
    </>
  );
}
