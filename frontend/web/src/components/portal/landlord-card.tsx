import { UserRound } from "lucide-react";
import { ContactButtons } from "@/components/owner/contact-buttons";
import { Card } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import type { LandlordContact } from "@/lib/server/handover-actions";

/** Who to call about this room. Nothing is shown when the landlord has not saved a phone number. */
export function LandlordCard({ contact }: { contact: LandlordContact | undefined }) {
  if (!contact?.phone) return null;
  return (
    <Card className="flex flex-wrap items-center gap-3 p-4">
      <IconTile icon={UserRound} tone="teal" />
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] text-muted-foreground-subtle">Chủ nhà</span>
        <span className="block text-[17px] font-semibold">{contact.ownerName}</span>
        <span className="block text-[15px] tabular-nums">{contact.phone}</span>
      </span>
      <ContactButtons phone={contact.phone} name={contact.ownerName} />
    </Card>
  );
}
