import { DoorOpen, Sparkles } from "lucide-react";
import { formatVND, ROOM_STATUS } from "@smarthost/shared";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { StatusBadge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/states";
import { Fact, PortalTitle } from "@/components/portal/portal-ui";
import { tenantContext } from "@/lib/page";

export const metadata = { title: "Phòng của tôi" };

export default async function PortalRoomPage() {
  const { user, ds } = await tenantContext();
  const home = await ds.getTenantHome(user.id);
  const room = home?.room;
  if (!room) return <EmptyState icon={DoorOpen} title="Bạn chưa thuê phòng nào" />;
  const place = [room.buildingName, room.floorName, room.propertyName].filter(Boolean).join(" · ");
  return (
    <>
      <PortalTitle title={`Phòng ${room.code}`} icon={DoorOpen} tone="blue" sub={place} actions={<StatusBadge status={room.status} map={ROOM_STATUS} />} />
      <Card>
        <CardContent className="py-5">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-5 sm:grid-cols-4">
            <Fact label="Giá thuê" value={formatVND(home.contract?.rent_amount ?? room.base_rent_amount)} />
            <Fact label="Tiền cọc" value={formatVND(home.contract?.deposit_amount ?? room.deposit_amount)} />
            <Fact label="Diện tích" value={room.area_m2 ? `${room.area_m2} m²` : "Chưa có"} />
            <Fact label="Số người ở" value={`${room.occupantCount}/${room.max_occupants}`} />
          </dl>
        </CardContent>
      </Card>
      {room.amenities.length ? (
        <Card className="mt-5">
          <CardHeader>
            <CardTitle>
              <IconTile icon={Sparkles} tone="blue" size="sm" /> Tiện nghi
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {room.amenities.map((a) => (
              <span key={a} className="rounded-full bg-secondary-soft px-3.5 py-1.5 text-[15px] font-medium text-secondary-hover">
                {a}
              </span>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}
