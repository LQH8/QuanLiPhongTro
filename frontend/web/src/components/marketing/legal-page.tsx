import Link from "next/link";
import { Logo } from "@/components/layout/logo";

export interface LegalSection {
  id: string;
  title: string;
  body: React.ReactNode;
}

/** Shared frame of /terms and /privacy: plain reading page, readable without an account and printable. */
export function LegalPage({ title, updated, intro, sections, other }: { title: string; updated: string; intro: string; sections: LegalSection[]; other: { href: string; label: string } }) {
  return (
    <>
      <header className="border-b border-border bg-surface print:hidden">
        <div className="mx-auto flex max-w-[760px] items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Logo />
          <Link href={other.href} className="inline-flex min-h-11 items-center text-[15px] font-semibold text-secondary hover:underline">
            {other.label}
          </Link>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-[760px] px-4 py-10 sm:px-6 sm:py-14">
        <h1 className="font-display text-[32px] font-extrabold leading-tight tracking-tight text-primary sm:text-[40px]">{title}</h1>
        <p className="mt-2 text-[15px] text-muted-foreground-subtle">Cập nhật ngày {updated}</p>
        <p className="mt-5 text-[17px] leading-relaxed">{intro}</p>
        <nav aria-label="Mục lục" className="mt-6 rounded-2xl border border-border bg-surface p-4 print:hidden">
          <ol className="list-decimal pl-5 text-[15px] marker:text-muted-foreground-subtle">
            {sections.map((s) => (
              <li key={s.id}>
                <a href={`#${s.id}`} className="inline-flex min-h-9 items-center font-medium text-secondary hover:underline">
                  {s.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        {sections.map((s, i) => (
          <section key={s.id} id={s.id} className="mt-10 scroll-mt-6">
            <h2 className="font-display text-[22px] font-bold text-primary">
              {i + 1}. {s.title}
            </h2>
            <div className="mt-3 space-y-3 text-[16px] leading-relaxed [&_a]:font-semibold [&_a]:text-secondary [&_a]:underline [&_a]:underline-offset-2 [&_li]:mt-1.5 [&_ul]:list-disc [&_ul]:pl-5">
              {s.body}
            </div>
          </section>
        ))}
      </main>
    </>
  );
}

/** Contact line from the deployment's public settings; without them it says who to ask instead of inventing an address. */
export function LegalContact() {
  const email = process.env.NEXT_PUBLIC_CONTACT_EMAIL;
  const phone = process.env.NEXT_PUBLIC_CONTACT_PHONE;
  if (!email && !phone) {
    return (
      <p>
        Người thuê liên hệ trực tiếp chủ nhà của mình. Chủ nhà, quản lý và nhân viên liên hệ người đang vận hành bản Homi này. Kênh liên hệ chung
        sẽ được ghi ở đây khi có.
      </p>
    );
  }
  return (
    <p>
      Liên hệ Homi qua {email ? <a href={`mailto:${email}`}>{email}</a> : null}
      {email && phone ? " hoặc " : null}
      {phone ? <a href={`tel:${phone}`}>{phone}</a> : null}. Người thuê cũng có thể liên hệ trực tiếp chủ nhà của mình.
    </p>
  );
}
