import { Suspense } from "react";
import { Logo } from "@/components/layout/logo";
import { HeroChip } from "@/components/ui/hero-card";
import { Skeleton } from "@/components/ui/skeleton";
import { SetupWizard, type SetupData } from "@/components/public/setup-wizard";
import { ownerContext } from "@/lib/page";
import { AppCanvas } from "@/components/layout/app-canvas";

export const metadata = { title: "Thiết lập khu trọ" };

/** First-run setup for owners: 4 steps (khu trọ → tòa/tầng/phòng → bảng giá → tài khoản nhận tiền). */
export default function SetupPage() {
  return (
    <div className="relative isolate min-h-dvh">
      <AppCanvas variant="vivid" />
      <header className="surface-hero rounded-b-[32px] px-4 pb-24 pt-5 sm:px-6">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
          <Logo inverted />
          <HeroChip>Thiết lập lần đầu</HeroChip>
        </div>
        <div className="mx-auto mt-8 max-w-3xl">
          <h1 className="font-display text-[32px] font-extrabold leading-tight tracking-tight text-hero-foreground sm:text-[40px]">Chuẩn bị khu trọ trong 4 bước</h1>
          <p className="mt-2 max-w-xl text-[17px] text-hero-muted">Làm lần lượt hoặc nhảy tới bước bất kỳ. Tiến độ được lưu theo dữ liệu thật, bạn có thể quay lại lúc khác.</p>
        </div>
      </header>
      <main id="main" className="relative z-10 -mt-16 flex justify-center px-4 pb-16 sm:px-6">
        <Suspense fallback={<Skeleton className="h-[32rem] w-full max-w-3xl rounded-3xl" />}>
          <SetupBody />
        </Suspense>
      </main>
    </div>
  );
}

async function SetupBody() {
  const { ds, ownerId } = await ownerContext("settings.manage");
  const [properties, buildings, rooms, services, accounts] = await Promise.all([
    ds.listProperties(ownerId),
    ds.listBuildings(ownerId),
    ds.listRooms(ownerId),
    ds.listServices(ownerId),
    ds.listBankAccounts(ownerId),
  ]);
  const data: SetupData = {
    properties: properties.map((p) => ({ id: p.id, name: p.name, address: p.address, buildingCount: p.buildingCount, roomCount: p.roomCount })),
    buildings: buildings.map((b) => ({ id: b.id, name: b.name, propertyName: b.propertyName, floors: b.floors.map((f) => ({ id: f.id, name: f.name })) })),
    roomCount: rooms.length,
    services: services.filter((s) => s.is_active).map((s) => ({ id: s.id, name: s.name, unit: s.unit, price: s.unit_price_amount })),
    // only what the screen shows: bank name, last 4 digits, holder name (never the full account number to the client)
    bankAccounts: accounts.map((a) => ({ id: a.id, bankName: a.bank_name, last4: a.account_number.slice(-4), accountName: a.account_name, isDefault: a.is_default })),
  };
  return <SetupWizard data={data} />;
}
