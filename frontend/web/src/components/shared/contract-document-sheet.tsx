import { formatDate, formatDateTime } from "@smarthost/shared";
import type { ContractDocumentContent, ContractSignatureView } from "@smarthost/types";
import { cn } from "@/lib/utils";

/**
 * A contract document as printed (A4): national motto, title, parties, articles, signature block. The text comes only
 * from the stored snapshot (or an unsaved preview) — nothing here re-reads live records, so a reprint is identical.
 */
const METHOD: Record<ContractSignatureView["method"], string> = {
  in_app: "Đã ký bằng tài khoản Homi",
  portal: "Đã xác nhận trong cổng người thuê",
  paper: "Đã ký trên bản giấy",
};

function dateLine(place: string | null, iso: string) {
  const [y, m, d] = iso.split("-");
  return `${place ? `${place}, ` : ""}ngày ${d} tháng ${m} năm ${y}`;
}

function SignatureBox({ title, name, signature }: { title: string; name: string; signature: ContractSignatureView | undefined }) {
  return (
    <div className="grid content-start justify-items-center gap-1 text-center">
      <p className="font-bold uppercase">{title}</p>
      <p className="text-[12px] italic text-muted-foreground-subtle">(Ký, ghi rõ họ tên)</p>
      <div className="grid min-h-24 place-items-center">
        {signature ? (
          <p className="rounded-lg border border-success/40 bg-success-soft px-3 py-2 text-[12px] text-success-strong print:border-black print:bg-transparent print:text-black">
            {METHOD[signature.method]}
            <br />
            {formatDateTime(signature.signedAt)}
          </p>
        ) : null}
      </div>
      <p className="font-semibold">{signature?.signerName ?? name}</p>
    </div>
  );
}

export function ContractDocumentSheet({
  content,
  signatures = [],
  primaryTenantId,
  version,
  hash,
  preview = false,
}: {
  content: ContractDocumentContent;
  signatures?: ContractSignatureView[];
  primaryTenantId?: string | null;
  version?: number;
  hash?: string;
  preview?: boolean;
}) {
  const landlord = content.parties.find((p) => p.role === "Bên cho thuê");
  const tenant = content.parties.find((p) => p.role === "Bên thuê");
  const ownerSig = signatures.find((s) => s.party === "owner");
  const tenantSig = signatures.find((s) => s.party === "tenant" && (!primaryTenantId || s.tenantId === primaryTenantId));
  return (
    <article className={cn("relative grid gap-5 font-serif text-[15px] leading-relaxed print:text-[12.5px]", preview && "pt-8")}>
      {preview ? (
        <p role="note" className="absolute inset-x-0 top-0 rounded-lg bg-warning-soft px-3 py-1.5 text-center font-sans text-[13px] font-semibold text-warning-strong">
          Bản xem trước — chưa phát hành, chưa có giá trị để ký
        </p>
      ) : null}
      <header className="grid justify-items-center gap-0.5 text-center">
        <p className="font-bold">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</p>
        <p className="font-semibold underline underline-offset-4">Độc lập - Tự do - Hạnh phúc</p>
        <h1 className="mt-5 text-[20px] font-extrabold tracking-wide">{content.title}</h1>
        <p>Số: {content.contractNo}</p>
      </header>
      <div className="grid gap-0.5 text-[14px] italic">
        {content.legalBasis.map((b) => (
          <p key={b}>Căn cứ {b};</p>
        ))}
        <p>Căn cứ nhu cầu và khả năng của hai bên.</p>
      </div>
      <p className="text-right italic">{dateLine(content.place, content.issuedOn)}, chúng tôi gồm:</p>
      <section className="grid gap-3" aria-label="Các bên">
        {content.parties.map((p, i) => (
          <div key={`${p.role}-${i}`} className="grid gap-0.5">
            <p className="font-bold uppercase">{p.role}</p>
            <p>Họ và tên: <strong>{p.fullName}</strong>{p.dateOfBirth ? ` · Ngày sinh: ${formatDate(p.dateOfBirth)}` : ""}</p>
            {p.role !== "Bên cho thuê" ? (
              <p>
                Số thẻ căn cước: ……………………………{p.idLast4 ? ` (4 số cuối trên hệ thống: ${p.idLast4})` : ""}
              </p>
            ) : null}
            <p>Địa chỉ: {p.address?.trim() ? p.address : <span className="text-danger-strong">chưa ghi</span>}</p>
            {p.phone ? <p>Điện thoại: {p.phone}</p> : null}
          </div>
        ))}
      </section>
      <p>Hai bên thống nhất ký kết hợp đồng thuê nhà ở với các điều khoản sau:</p>
      {content.sections.map((s) => (
        <section key={s.heading} className="grid gap-1 break-inside-avoid-page">
          <h2 className="font-bold">{s.heading}</h2>
          {s.paragraphs.map((para, i) => (
            <p key={i} className="text-justify">
              {s.paragraphs.length > 1 ? `${i + 1}. ` : ""}
              {para}
            </p>
          ))}
        </section>
      ))}
      <section className="mt-4 grid grid-cols-2 gap-6 break-inside-avoid-page" aria-label="Chữ ký">
        <SignatureBox title="Bên cho thuê" name={landlord?.fullName ?? ""} signature={ownerSig} />
        <SignatureBox title="Bên thuê" name={tenant?.fullName ?? ""} signature={tenantSig} />
      </section>
      <footer className="mt-4 grid gap-1 border-t border-border pt-3 font-sans text-[11.5px] text-muted-foreground-subtle">
        {version ? <p>Phiên bản văn bản: {version}{hash ? ` · Mã băm SHA-256: ${hash}` : ""}</p> : null}
        <p>{content.disclaimer}</p>
      </footer>
    </article>
  );
}
