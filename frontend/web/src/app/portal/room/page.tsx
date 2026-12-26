import { Check, DoorOpen, HandCoins, Home, Ruler, Users } from "lucide-react";
import { formatVND, ROOM_STATUS } from "@smarthost/shared";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { StatusIcon } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { HeroCard, HeroChip } from "@/components/ui/hero-card";
import { Stagger } from "@/components/motion/stagger";
import { FactTile } from "@/components/portal/portal-ui";
import { tenantContext } from "@/lib/page";

export const metadata = { title: "Phòng của tôi" };

export default async function PortalRoomPage() {
  const { user, ds } = await tenantContext();
  const home = await ds.getTenantHome(user.id);
  const room = home?.room;
  if (!room) return <EmptyState icon={DoorOpen} title="Bạn chưa thuê phòng nào" description="Khi chủ nhà thêm bạn vào hợp đồng, thông tin phòng sẽ hiện ở đây." />;
  const place = [room.buildingName, room.floorName].filter(Boolean).join(" · ");
  return (
    <div className="space-y-5">
      <HeroCard className="flex flex-wrap items-center gap-5 p-6 sm:p-7">
        <span className="grid h-20 min-w-24 place-items-center rounded-3xl bg-surface px-3 font-display text-[30px] font-extrabold text-secondary-hover shadow-card">{room.code}</span>
        <div className="min-w-0 flex-1 basis-56">
          <p className="text-[14px] text-hero-muted">Phòng của tôi</p>
          <h1 className="font-display text-[28px] font-extrabold leading-tight text-hero-foreground">{room.propertyName}</h1>
          {place ? <p className="text-[15px] text-hero-muted">{place}</p> : null}
        </div>
        <HeroChip>
          <StatusIcon tone={ROOM_STATUS[room.status].tone} className="size-4" />
          {ROOM_STATUS[room.status].label}
        </HeroChip>
      </HeroCard>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <FactTile icon={Home} tone="teal" label="Giá thuê" value={formatVND(home.contract?.rent_amount ?? room.base_rent_amount)} />
        <FactTile icon={HandCoins} tone="amber" label="Tiền cọc" value={formatVND(home.contract?.deposit_amount ?? room.deposit_amount)} />
        <FactTile icon={Ruler} tone="sky" label="Diện tích" value={room.area_m2 ? `${room.area_m2} m²` : "Chưa có"} />
        <FactTile icon={Users} tone="navy" label="Số người ở" value={`${room.occupantCount}/${room.max_occupants} người`} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            <IconTile icon={Check} tone="green" size="sm" /> Tiện nghi trong phòng
          </CardTitle>
        </CardHeader>
        <CardContent>
          {room.amenities.length ? (
            <Stagger as="ul" tight className="flex flex-wrap gap-2">
              {room.amenities.map((a) => (
                <li key={a} className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-3.5 py-2 text-[15px] font-semibold text-brand-strong ring-1 ring-inset ring-brand/15">
                  <Check className="size-4" aria-hidden /> {a}
                </li>
              ))}
            </Stagger>
          ) : (
            <p className="text-[15px] text-muted-foreground-subtle">Chủ nhà chưa liệt kê tiện nghi.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
