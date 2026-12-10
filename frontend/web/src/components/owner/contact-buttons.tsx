import { MessageCircle, Phone } from "lucide-react";
import { cn } from "@/lib/utils";

/** Call / Zalo shortcuts for a tenant's phone number (plain links — no backend involved). */
export function ContactButtons({ phone, name, className }: { phone: string | null | undefined; name: string; className?: string }) {
  const digits = phone?.replace(/\D/g, "");
  if (!digits) return null;
  const cls = "motion-press inline-flex h-10 items-center gap-1.5 rounded-lg border border-border-strong bg-surface px-3 text-sm font-semibold text-foreground hover:bg-surface-muted active:bg-border";
  return (
    <div className={cn("flex gap-2", className)}>
      <a href={`tel:${digits}`} className={cls} aria-label={`Gọi ${name}`}>
        <Phone className="size-4 text-success-strong" aria-hidden /> Gọi
      </a>
      <a href={`https://zalo.me/${digits}`} target="_blank" rel="noopener noreferrer" className={cls} aria-label={`Nhắn Zalo cho ${name}`}>
        <MessageCircle className="size-4 text-secondary" aria-hidden /> Zalo
      </a>
    </div>
  );
}
