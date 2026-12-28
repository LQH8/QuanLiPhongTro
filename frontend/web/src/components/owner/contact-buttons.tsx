import { MessageCircle, Phone } from "lucide-react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";

/** Call / Zalo shortcuts for a tenant's phone number (plain links — no backend involved). */
export function ContactButtons({ phone, name, className }: { phone: string | null | undefined; name: string; className?: string }) {
  const digits = phone?.replace(/\D/g, "");
  if (!digits) return null;
  const cls = cn(buttonVariants({ variant: "outline", size: "sm" }), "h-10 gap-1.5");
  return (
    <div className={cn("flex gap-2", className)}>
      <a href={`tel:${digits}`} className={cls} aria-label={`Gọi ${name}`}>
        <Phone className="size-4 text-success-strong" aria-hidden /> Gọi
      </a>
      <a href={`https://zalo.me/${digits}`} target="_blank" rel="noopener noreferrer" className={cn(cls, "btn-tone-info")} aria-label={`Nhắn Zalo cho ${name}`}>
        <MessageCircle className="size-4 text-secondary" aria-hidden /> Zalo
      </a>
    </div>
  );
}
