/**
 * Deterministic SAMPLE dataset for DATA_MODE=demo.
 * Not real people or businesses — every screen that renders it shows a "Dữ liệu mẫu" banner.
 * Periods are relative to the current month so dashboards always look current.
 */
import type {
  AuditLog,
  BankAccount,
  Building,
  ContractRequest,
  ContractTenant,
  CronRun,
  Employee,
  EmployeeAssignment,
  Floor,
  Invoice,
  InvoiceItem,
  MaintenanceRequest,
  Notification,
  OwnerVerification,
  Payment,
  PaymentWebhookEvent,
  Profile,
  Property,
  RentalContract,
  Room,
  RoomService,
  Service,
  Subscription,
  SubscriptionPlan,
  Tenant,
  TenantInvitation,
  UserRole,
  UtilityRate,
  UtilityReading,
} from "@smarthost/types";
import {
  addDays,
  addMonthsToPeriod,
  calcConsumption,
  calcUtilityCost,
  periodOf,
  summarizeInvoice,
  todayVN,
  CROCKFORD_ALPHABET,
} from "@smarthost/shared";

export const DEMO_IDS = {
  owner: "00000000-0000-4000-8000-000000000001",
  admin: "00000000-0000-4000-8000-000000000099",
  tenantUser: "00000000-0000-4000-8000-000000000201",
  managerUser: "00000000-0000-4000-8000-000000000301",
} as const;

/** mulberry32 — small deterministic PRNG */
function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const counters: Record<string, number> = {};
function id(kind: string): string {
  const prefix = (
    {
      prop: "1",
      bld: "2",
      flr: "3",
      room: "4",
      ten: "5",
      con: "6",
      inv: "7",
      item: "8",
      pay: "9",
      read: "a",
      mnt: "b",
      emp: "c",
      svc: "d",
      misc: "e",
    } as Record<string, string>
  )[kind] ?? "f";
  counters[kind] = (counters[kind] ?? 0) + 1;
  return `00000000-0000-4000-8${prefix}00-${String(counters[kind]).padStart(12, "0")}`;
}

function pick<T>(arr: readonly T[], r: () => number): T {
  const v = arr[Math.floor(r() * arr.length)];
  if (v === undefined) throw new Error("pick from empty array");
  return v;
}

const FAMILY = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Huỳnh", "Phan", "Vũ", "Võ", "Đặng", "Bùi", "Đỗ"];
const MIDDLE = ["Văn", "Thị", "Minh", "Ngọc", "Thanh", "Đức", "Thu", "Hoài", "Gia", "Bảo"];
const GIVEN = ["An", "Bình", "Châu", "Dũng", "Giang", "Hà", "Hải", "Hưng", "Khánh", "Lan", "Linh", "Long", "Mai", "Nam", "Nhung", "Phúc", "Quân", "Tâm", "Thảo", "Trang", "Tuấn", "Vy", "Yến"];
const JOBS = ["Sinh viên", "Nhân viên văn phòng", "Kỹ sư phần mềm", "Giáo viên", "Kinh doanh tự do", "Điều dưỡng", "Nhân viên bán hàng"];

export interface DemoDataset {
  now: Date;
  currentPeriod: string;
  profiles: Profile[];
  userRoles: UserRole[];
  properties: Property[];
  buildings: Building[];
  floors: Floor[];
  rooms: Room[];
  tenants: Tenant[];
  contracts: RentalContract[];
  contractTenants: ContractTenant[];
  utilityRates: UtilityRate[];
  readings: UtilityReading[];
  services: Service[];
  roomServices: RoomService[];
  bankAccounts: BankAccount[];
  invoices: Invoice[];
  invoiceItems: InvoiceItem[];
  payments: Payment[];
  maintenance: MaintenanceRequest[];
  employees: Employee[];
  employeeAssignments: EmployeeAssignment[];
  notifications: Notification[];
  plans: SubscriptionPlan[];
  subscriptions: Subscription[];
  verifications: OwnerVerification[];
  auditLogs: AuditLog[];
  tenantInvitations: TenantInvitation[];
  contractRequests: ContractRequest[];
  cronRuns: CronRun[];
  /** Incoming bank transfers the webhook could not apply (manual matching queue). */
  webhookEvents: PaymentWebhookEvent[];
}

export function buildDemoDataset(now: Date = new Date()): DemoDataset {
  for (const k of Object.keys(counters)) delete counters[k];
  const r = rng(20261207);
  const owner = DEMO_IDS.owner;
  const currentPeriod = periodOf(now);
  const today = todayVN(now);
  const ts = (date: string, hour = 9) => `${date}T${String(hour).padStart(2, "0")}:00:00+07:00`;
  const created = ts(addMonthsToPeriod(currentPeriod, -14));
  const base = { owner_id: owner, created_at: created, updated_at: created };

  const unlocked = { locked_at: null, locked_reason: null, locked_by: null, address: null } as const;
  const profiles: Profile[] = [
    { id: owner, full_name: "Nguyễn Minh Khoa", email: "chunha.demo@homi.example", phone: "0912000001", avatar_url: null, created_at: created, updated_at: created, ...unlocked },
    { id: DEMO_IDS.admin, full_name: "Quản trị Homi", email: "admin.demo@homi.example", phone: null, avatar_url: null, created_at: created, updated_at: created, ...unlocked },
    { id: DEMO_IDS.tenantUser, full_name: "Trần Thu Hà", email: "nguoithue.demo@homi.example", phone: "0987000201", avatar_url: null, created_at: created, updated_at: created, ...unlocked },
    { id: DEMO_IDS.managerUser, full_name: "Lê Quốc Hưng", email: "quanly.demo@homi.example", phone: "0903000301", avatar_url: null, created_at: created, updated_at: created, ...unlocked },
  ];
  const userRoles: UserRole[] = [
    { id: id("misc"), user_id: owner, role: "OWNER", created_at: created },
    { id: id("misc"), user_id: DEMO_IDS.admin, role: "SUPER_ADMIN", created_at: created },
    { id: id("misc"), user_id: DEMO_IDS.tenantUser, role: "TENANT", created_at: created },
    { id: id("misc"), user_id: DEMO_IDS.managerUser, role: "MANAGER", created_at: created },
  ];

  const properties: Property[] = [
    { ...base, id: id("prop"), name: "Nhà trọ Cầu Giấy", address: "18 ngõ 165 Xuân Thủy", ward: "Phường Dịch Vọng Hậu", district: "Quận Cầu Giấy", province: "Hà Nội", description: "Khu trọ gần ĐH Quốc gia, phù hợp sinh viên và người đi làm.", status: "active", fire_safety_checklist: {} },
    { ...base, id: id("prop"), name: "Nhà trọ Thủ Đức", address: "42 đường số 8, Linh Trung", ward: "Phường Linh Trung", district: "TP. Thủ Đức", province: "TP. Hồ Chí Minh", description: "Căn hộ dịch vụ khép kín cạnh Làng Đại học.", status: "active", fire_safety_checklist: {} },
  ];
  const [pCG, pTD] = properties as [Property, Property];

  const buildingDefs = [
    { property: pCG, name: "Tòa A", code: "CG-A", floors: 5, perFloor: 3, rent: 3_200_000 },
    { property: pCG, name: "Tòa B", code: "CG-B", floors: 4, perFloor: 2, rent: 2_600_000 },
    { property: pTD, name: "Tòa Linh Trung", code: "TD-A", floors: 4, perFloor: 3, rent: 3_800_000 },
  ];
  const buildings: Building[] = [];
  const floors: Floor[] = [];
  const rooms: Room[] = [];
  for (const def of buildingDefs) {
    const b: Building = { ...base, id: id("bld"), property_id: def.property.id, name: def.name, code: def.code, floors_count: def.floors, status: "active" };
    buildings.push(b);
    for (let level = 1; level <= def.floors; level++) {
      const f: Floor = { ...base, id: id("flr"), building_id: b.id, name: `Tầng ${level}`, level };
      floors.push(f);
      for (let n = 1; n <= def.perFloor; n++) {
        const area = 18 + Math.round(r() * 14);
        rooms.push({
          ...base,
          id: id("room"),
          property_id: def.property.id,
          building_id: b.id,
          floor_id: f.id,
          code: `${def.code.split("-")[1]}${level}0${n}`,
          area_m2: area,
          base_rent_amount: def.rent + (level - 1) * 100_000 + (area > 25 ? 300_000 : 0),
          deposit_amount: def.rent,
          max_occupants: area > 25 ? 3 : 2,
          status: "vacant",
          amenities: ["Điều hòa", "Nóng lạnh", "Wi-Fi", ...(area > 25 ? ["Ban công", "Bếp riêng"] : [])],
          description: null,
        });
      }
    }
  }

  // Room status mix: ~78% occupied
  rooms.forEach((room, i) => {
    const x = r();
    room.status = i % 11 === 4 ? "maintenance" : i % 13 === 7 ? "reserved" : x < 0.85 ? "occupied" : "vacant";
  });
  // demo tenant user's room must be occupied
  const demoRoom = rooms[3] as Room;
  demoRoom.status = "occupied";

  const services: Service[] = [
    { ...base, id: id("svc"), name: "Wi-Fi", code: "wifi", unit: "tháng", pricing_type: "fixed", unit_price_amount: 100_000, is_active: true },
    { ...base, id: id("svc"), name: "Vệ sinh, rác", code: "trash", unit: "người", pricing_type: "per_person", unit_price_amount: 30_000, is_active: true },
    { ...base, id: id("svc"), name: "Gửi xe máy", code: "parking", unit: "xe", pricing_type: "fixed", unit_price_amount: 120_000, is_active: true },
  ];
  const utilityRates: UtilityRate[] = [
    { ...base, id: id("misc"), property_id: null, utility_type: "electricity", pricing_model: "flat", unit_price_amount: 3_800, tiers: null, effective_from: "2025-01-01", effective_to: null },
    { ...base, id: id("misc"), property_id: null, utility_type: "water", pricing_model: "flat", unit_price_amount: 25_000, tiers: null, effective_from: "2025-01-01", effective_to: null },
  ];
  const elecRate = utilityRates[0] as UtilityRate;
  const waterRate = utilityRates[1] as UtilityRate;

  const bankAccounts: BankAccount[] = [
    { ...base, id: id("misc"), bank_bin: "970436", bank_code: "VCB", bank_name: "Vietcombank", account_number: "0011001234567", account_name: "NGUYEN MINH KHOA", is_default: true },
  ];

  const tenants: Tenant[] = [];
  const contracts: RentalContract[] = [];
  const contractTenants: ContractTenant[] = [];
  const roomServices: RoomService[] = [];
  const readings: UtilityReading[] = [];
  const invoices: Invoice[] = [];
  const invoiceItems: InvoiceItem[] = [];
  const payments: Payment[] = [];

  const makeName = () => `${pick(FAMILY, r)} ${pick(MIDDLE, r)} ${pick(GIVEN, r)}`;
  let codeSeq = 0;
  const paymentCode = () => {
    codeSeq++;
    let s = "SH";
    for (let i = 0; i < 8; i++) s += CROCKFORD_ALPHABET[(codeSeq * 7 + i * 13 + Math.floor(r() * 32)) % 32];
    return s;
  };
  let invoiceSeq = 0;

  for (const room of rooms.filter((x) => x.status === "occupied")) {
    const isDemoTenant = room.id === demoRoom.id;
    const occupants = Math.min(room.max_occupants, 1 + Math.floor(r() * room.max_occupants));
    const monthsAgo = isDemoTenant ? 10 : 2 + Math.floor(r() * 12);
    const startPeriod = addMonthsToPeriod(currentPeriod, -monthsAgo);
    const startDate = addDays(startPeriod, Math.floor(r() * 10));
    const endDate = addDays(addMonthsToPeriod(startPeriod, isDemoTenant ? 12 : r() < 0.2 ? monthsAgo + 1 : 12), -1);

    const roomTenants: Tenant[] = [];
    for (let k = 0; k < occupants; k++) {
      const name = isDemoTenant && k === 0 ? "Trần Thu Hà" : makeName();
      const t: Tenant = {
        ...base,
        id: id("ten"),
        user_id: isDemoTenant && k === 0 ? DEMO_IDS.tenantUser : null,
        full_name: name,
        phone: `09${String(Math.floor(r() * 1e8)).padStart(8, "0")}`,
        email: null,
        date_of_birth: `${1990 + Math.floor(r() * 12)}-0${1 + Math.floor(r() * 9)}-1${Math.floor(r() * 9)}`,
        gender: name.includes(" Thị ") || /Lan|Mai|Nhung|Thảo|Trang|Vy|Yến|Hà/.test(name) ? "female" : "male",
        id_number_hash: null,
        id_number_last4: String(1000 + Math.floor(r() * 8999)),
        id_consent_at: ts(startDate),
        permanent_address: pick(["Nam Định", "Thanh Hóa", "Nghệ An", "Hải Phòng", "Bình Định", "Đồng Nai", "Cần Thơ"], r),
        occupation: pick(JOBS, r),
        emergency_contact_name: makeName(),
        emergency_contact_phone: `09${String(Math.floor(r() * 1e8)).padStart(8, "0")}`,
        status: "active",
        notes: null,
        // column defaults of 20261228000300
        residence_registered_on: null,
        residence_expires_on: null,
        created_at: ts(startDate),
      };
      tenants.push(t);
      roomTenants.push(t);
    }
    const primary = roomTenants[0] as Tenant;
    const contract: RentalContract = {
      ...base,
      id: id("con"),
      room_id: room.id,
      primary_tenant_id: primary.id,
      contract_no: `HD-${startDate.slice(0, 4)}-${String(contracts.length + 1).padStart(4, "0")}`,
      start_date: startDate,
      end_date: endDate,
      rent_amount: room.base_rent_amount,
      deposit_amount: room.deposit_amount,
      billing_day: 5,
      payment_due_days: 5,
      status: "active",
      terms: "Thanh toán trước ngày 10 hằng tháng. Báo trước 30 ngày khi trả phòng.",
      // column defaults of 20261228000100 (the sample content itself is unchanged)
      deposit_refund_days: 30,
      notice_days: 30,
      payment_method: "bank_transfer",
      signed_at: ts(startDate),
      terminated_at: null,
      termination_reason: null,
      // column defaults of 20261228000200
      termination_type: null,
      termination_ground: null,
      termination_notice_on: null,
      next_rent_amount: null,
      next_rent_from: null,
      prev_rents: [],
      created_at: ts(startDate),
    };
    contracts.push(contract);
    roomTenants.forEach((t, i) =>
      contractTenants.push({ owner_id: owner, contract_id: contract.id, tenant_id: t.id, is_primary: i === 0, joined_at: startDate, left_at: null, created_at: ts(startDate) }),
    );
    for (const svc of services) {
      if (svc.code === "parking" && r() < 0.4) continue;
      roomServices.push({ ...base, id: id("misc"), room_id: room.id, service_id: svc.id, unit_price_amount: null, quantity: 1, is_active: true });
    }

    // readings + invoices for each month since start (max 6), current month included
    let elec = 1000 + Math.floor(r() * 4000);
    let water = 100 + Math.floor(r() * 400);
    const months = Math.min(monthsAgo, 6);
    for (let m = months; m >= 0; m--) {
      const period = addMonthsToPeriod(currentPeriod, -m);
      const isCurrent = m === 0;
      const elecUse = 70 + Math.floor(r() * 110);
      const waterUse = 3 + Math.floor(r() * 6);
      const eReading: UtilityReading = {
        ...base, id: id("read"), room_id: room.id, utility_type: "electricity", period,
        previous_value: elec, current_value: elec + elecUse, meter_reset: false, photo_path: null,
        source: r() < 0.3 ? "ocr" : "manual", ocr_confidence: null, recorded_by: owner, confirmed_by: owner,
        confirmed_at: ts(addDays(period, 2)), created_at: ts(addDays(period, 1)),
      };
      if (eReading.source === "ocr") eReading.ocr_confidence = 0.86 + r() * 0.12;
      const wReading: UtilityReading = {
        ...base, id: id("read"), room_id: room.id, utility_type: "water", period,
        previous_value: water, current_value: water + waterUse, meter_reset: false, photo_path: null,
        source: "manual", ocr_confidence: null, recorded_by: owner, confirmed_by: owner,
        confirmed_at: ts(addDays(period, 2)), created_at: ts(addDays(period, 1)),
      };
      elec += elecUse;
      water += waterUse;
      readings.push(eReading, wReading);

      invoiceSeq++;
      const invId = id("inv");
      const items: InvoiceItem[] = [];
      const addItem = (it: Omit<InvoiceItem, "id" | "owner_id" | "invoice_id" | "created_at" | "updated_at" | "sort_order">) =>
        items.push({ ...base, id: id("item"), invoice_id: invId, sort_order: items.length, ...it });
      addItem({ item_type: "rent", description: "Tiền phòng", quantity: 1, unit_price_amount: contract.rent_amount, amount: contract.rent_amount, service_id: null, utility_reading_id: null });
      const eUse = calcConsumption(eReading);
      addItem({ item_type: "electricity", description: `Tiền điện (${eReading.previous_value} → ${eReading.current_value})`, quantity: eUse, unit_price_amount: elecRate.unit_price_amount ?? 0, amount: calcUtilityCost(eUse, elecRate), service_id: null, utility_reading_id: eReading.id });
      const wUse = calcConsumption(wReading);
      addItem({ item_type: "water", description: `Tiền nước (${wReading.previous_value} → ${wReading.current_value})`, quantity: wUse, unit_price_amount: waterRate.unit_price_amount ?? 0, amount: calcUtilityCost(wUse, waterRate), service_id: null, utility_reading_id: wReading.id });
      for (const rs of roomServices.filter((x) => x.room_id === room.id)) {
        const svc = services.find((s) => s.id === rs.service_id) as Service;
        const qty = svc.pricing_type === "per_person" ? occupants : rs.quantity;
        addItem({ item_type: "service", description: svc.name, quantity: qty, unit_price_amount: svc.unit_price_amount, amount: svc.unit_price_amount * qty, service_id: svc.id, utility_reading_id: null });
      }
      const sum = summarizeInvoice(items);
      const issueDate = addDays(period, 4);
      const dueDate = addDays(issueDate, contract.payment_due_days);
      let status: Invoice["status"] = "paid";
      let paid = sum.total_amount;
      if (isCurrent) {
        const x = r();
        if (isDemoTenant) { status = "issued"; paid = 0; }
        else if (x < 0.45) { status = "paid"; }
        else if (x < 0.6) { status = "partially_paid"; paid = Math.round(sum.total_amount * 0.5 / 1000) * 1000; }
        else { status = dueDate < today ? "overdue" : "issued"; paid = 0; }
      } else if (m === 1 && (r() < 0.12 || isDemoTenant)) {
        // the demo renter left last month unpaid → always one "Quá hạn" invoice in the portal, whatever today's date is
        status = "overdue";
        paid = 0;
      }
      const invoice: Invoice = {
        ...base, id: invId, contract_id: contract.id, room_id: room.id, tenant_id: primary.id,
        invoice_no: `HD${period.slice(2, 4)}${period.slice(5, 7)}-${String(invoiceSeq).padStart(4, "0")}`,
        period, issue_date: issueDate, due_date: dueDate, status, ...sum, paid_amount: paid,
        payment_code: paymentCode(), notes: null, issued_at: ts(issueDate), voided_at: null, void_reason: null,
        created_at: ts(issueDate), updated_at: ts(issueDate),
      };
      invoices.push(invoice);
      invoiceItems.push(...items);
      // keep the PRNG sequence identical to a paid month (3 draws below), so every other room's sample data is unchanged
      if (paid === 0 && isDemoTenant && m === 1) { r(); r(); r(); }
      if (paid > 0) {
        const paidOn = addDays(issueDate, 1 + Math.floor(r() * 5));
        const method: Payment["method"] = r() < 0.8 ? "bank_transfer" : "cash";
        // Sample bank transfers arrive through the SePay webhook (matched automatically, recorded by the system);
        // cash is recorded by the owner. Separate id counter ("evt") keeps the rest of the dataset unchanged.
        const bankMatched = method === "bank_transfer";
        payments.push({
          ...base, id: id("pay"), invoice_id: invId, amount: paid,
          method, status: "confirmed",
          paid_at: ts(paidOn > today ? today : paidOn, 10 + Math.floor(r() * 8)),
          webhook_event_id: bankMatched ? id("evt") : null, reference: null, idempotency_key: null,
          recorded_by: bankMatched ? null : owner,
          notes: null, reversed_at: null, reverse_reason: null, created_at: ts(paidOn),
        });
      }
    }
  }

  // A renter who has registered but not signed a contract yet (waiting to move in) —
  // keeps "Tạo hợp đồng" usable in demo mode.
  tenants.push({
    ...base,
    id: id("ten"),
    user_id: null,
    full_name: "Đỗ Minh Tuấn",
    phone: "0938123456",
    email: null,
    date_of_birth: "1999-04-12",
    gender: "male",
    id_number_hash: null,
    id_number_last4: "5821",
    id_consent_at: ts(today),
    permanent_address: "Thái Bình",
    occupation: "Kỹ sư phần mềm",
    emergency_contact_name: null,
    emergency_contact_phone: null,
    status: "active",
    notes: "Hẹn chuyển vào đầu tháng sau.",
    residence_registered_on: null,
    residence_expires_on: null,
    created_at: ts(today),
    updated_at: ts(today),
  });

  const employees: Employee[] = [
    { ...base, id: id("emp"), user_id: DEMO_IDS.managerUser, full_name: "Lê Quốc Hưng", phone: "0903000301", email: "quanly.demo@homi.example", role: "MANAGER", status: "active", invited_at: created, joined_at: created, disabled_at: null, disabled_reason: null },
    { ...base, id: id("emp"), user_id: null, full_name: "Phạm Văn Tâm", phone: "0904000302", email: "kythuat.demo@homi.example", role: "STAFF", status: "active", invited_at: created, joined_at: created, disabled_at: null, disabled_reason: null },
    { ...base, id: id("emp"), user_id: null, full_name: "Võ Ngọc Mai", phone: "0905000303", email: "letan.demo@homi.example", role: "STAFF", status: "invited", invited_at: ts(today), joined_at: null, disabled_at: null, disabled_reason: null },
  ];
  const [eMgr, eTech, eRecep] = employees as [Employee, Employee, Employee];
  const employeeAssignments: EmployeeAssignment[] = [
    { id: id("misc"), owner_id: owner, employee_id: eMgr.id, property_id: pCG.id, building_id: null, created_at: created },
    { id: id("misc"), owner_id: owner, employee_id: eMgr.id, property_id: pTD.id, building_id: null, created_at: created },
    { id: id("misc"), owner_id: owner, employee_id: eTech.id, property_id: pCG.id, building_id: null, created_at: created },
    { id: id("misc"), owner_id: owner, employee_id: eRecep.id, property_id: pTD.id, building_id: null, created_at: created },
  ];

  const maintenanceDefs: Array<[string, string, MaintenanceRequest["category"], MaintenanceRequest["priority"], MaintenanceRequest["status"], number]> = [
    ["Điều hòa không mát", "Điều hòa chạy nhưng không mát, có tiếng kêu lạ.", "appliance", "high", "in_progress", 2],
    ["Vòi nước nhà tắm bị rỉ", "Vòi sen rỉ nước liên tục cả đêm.", "plumbing", "normal", "open", 0],
    ["Wi-Fi chập chờn", "Mạng mất kết nối nhiều lần vào buổi tối.", "internet", "normal", "assigned", 1],
    ["Bóng đèn hành lang hỏng", "Đèn hành lang tầng 3 không sáng.", "electric", "low", "resolved", 6],
    ["Ổ cắm bị cháy", "Ổ cắm cạnh bàn học có mùi khét.", "electric", "urgent", "open", 0],
    ["Cửa tủ quần áo bị lệch", "Bản lề cửa tủ bị lỏng.", "furniture", "low", "closed", 15],
    ["Máy nóng lạnh không nóng", "Bật máy nhưng nước không nóng.", "appliance", "high", "resolved", 9],
  ];
  const occupied = rooms.filter((x) => x.status === "occupied");
  const maintenance: MaintenanceRequest[] = maintenanceDefs.map(([title, description, category, priority, status, daysAgo], i) => {
    // the demo renter's own requests: 1 (open), 5 (closed, rated 4★), 6 (resolved, not rated yet → "Đánh giá")
    const room = i === 1 || i === 5 || i === 6 ? demoRoom : (occupied[(i * 5) % occupied.length] as Room);
    const contract = contracts.find((c) => c.room_id === room.id);
    const createdAt = ts(addDays(today, -daysAgo), 8 + i);
    return {
      ...base, id: id("mnt"), room_id: room.id, tenant_id: contract?.primary_tenant_id ?? null,
      reported_by: room.id === demoRoom.id ? DEMO_IDS.tenantUser : null, title, description, category, priority, status,
      assigned_employee_id: status === "open" ? null : eTech.id, photo_paths: [],
      cost_amount: status === "resolved" || status === "closed" ? 150_000 + i * 50_000 : null,
      resolved_at: status === "resolved" || status === "closed" ? ts(addDays(today, -Math.max(0, daysAgo - 2))) : null,
      rating: i === 5 ? 4 : null,
      rating_comment: i === 5 ? "Sửa nhanh, gọn gàng." : null,
      rated_at: i === 5 ? ts(addDays(today, -12), 20) : null,
      rated_by: i === 5 ? DEMO_IDS.tenantUser : null,
      created_at: createdAt, updated_at: createdAt,
    };
  });

  const plans: SubscriptionPlan[] = [
    { id: id("misc"), code: "free", name: "Miễn phí", description: "Cho chủ trọ mới bắt đầu.", price_monthly_amount: 0, price_yearly_amount: 0, max_properties: 1, max_rooms: 10, max_employees: 0, ai_monthly_quota: 20, features: ["Quản lý phòng & người thuê", "Hóa đơn điện nước", "QR thanh toán"], is_active: true, sort_order: 1, created_at: created, updated_at: created },
    { id: id("misc"), code: "pro", name: "Chuyên nghiệp", description: "Tự động hóa thu tiền cho nhiều khu trọ.", price_monthly_amount: 299_000, price_yearly_amount: 2_990_000, max_properties: 5, max_rooms: 100, max_employees: 5, ai_monthly_quota: 500, features: ["Mọi tính năng gói Miễn phí", "Đối soát tự động qua SePay", "OCR chỉ số điện nước", "Quản lý nhân viên"], is_active: true, sort_order: 2, created_at: created, updated_at: created },
    { id: id("misc"), code: "business", name: "Doanh nghiệp", description: "Cho chuỗi nhà trọ và căn hộ dịch vụ.", price_monthly_amount: 799_000, price_yearly_amount: 7_990_000, max_properties: null, max_rooms: null, max_employees: null, ai_monthly_quota: 3000, features: ["Mọi tính năng gói Chuyên nghiệp", "Không giới hạn phòng", "Trợ lý AI nâng cao", "Hỗ trợ ưu tiên"], is_active: true, sort_order: 3, created_at: created, updated_at: created },
  ];
  const subscriptions: Subscription[] = [
    { ...base, id: id("misc"), plan_id: (plans[1] as SubscriptionPlan).id, status: "active", current_period_start: ts(currentPeriod), current_period_end: ts(addMonthsToPeriod(currentPeriod, 1)), cancel_at: null },
  ];

  const verifications: OwnerVerification[] = [
    { ...base, id: id("misc"), status: "approved", business_name: "Hộ kinh doanh Nhà trọ Minh Khoa", tax_code: "0109876543", id_number_last4: "4821", document_paths: [`${owner}/verification/demo-cccd-front.jpg`], submitted_at: created, reviewed_by: DEMO_IDS.admin, reviewed_at: created, rejection_reason: null },
  ];

  const demoTenant = tenants.find((t) => t.user_id === DEMO_IDS.tenantUser) as Tenant;
  const demoInvoice = invoices.filter((i) => i.tenant_id === demoTenant.id).at(-1) as Invoice;
  const notifications: Notification[] = [
    { id: id("misc"), owner_id: owner, recipient_user_id: DEMO_IDS.tenantUser, type: "invoice_issued", title: "Có hóa đơn mới", body: `Hóa đơn ${demoInvoice.invoice_no} đã được phát hành. Hạn thanh toán ${demoInvoice.due_date}.`, data: { invoiceId: demoInvoice.id }, channel: "in_app", status: "sent", attempts: 1, sent_at: ts(demoInvoice.issue_date ?? today), read_at: null, created_at: ts(demoInvoice.issue_date ?? today) },
    { id: id("misc"), owner_id: owner, recipient_user_id: DEMO_IDS.tenantUser, type: "maintenance_update", title: "Yêu cầu sửa chữa đã được tiếp nhận", body: "Kỹ thuật viên sẽ liên hệ trong hôm nay.", data: {}, channel: "in_app", status: "read", attempts: 1, sent_at: ts(today, 8), read_at: ts(today, 9), created_at: ts(today, 8) },
    { id: id("misc"), owner_id: owner, recipient_user_id: DEMO_IDS.tenantUser, type: "announcement", title: "Lịch bảo trì thang máy", body: "Thang máy tạm dừng từ 9h–11h thứ Bảy tuần này.", data: {}, channel: "in_app", status: "sent", attempts: 1, sent_at: ts(addDays(today, -3)), read_at: null, created_at: ts(addDays(today, -3)) },
  ];

  const auditLogs: AuditLog[] = payments.slice(-8).map((p, i) => ({
    id: i + 1, owner_id: owner, actor_id: owner, action: "payment.confirmed", entity_type: "payments", entity_id: p.id,
    before: null, after: { amount: p.amount, method: p.method }, ip: null, user_agent: null, created_at: p.paid_at,
    event_id: `00000000-0000-4000-8a10-${String(i + 1).padStart(12, "0")}`, request_id: null, metadata: {},
  }));

  // Two renters without an app account have a pending invitation (the tenants list shows "Đã mời · email").
  const tenantInvitations: TenantInvitation[] = tenants
    .filter((t) => !t.user_id && t.status === "active")
    .slice(0, 2)
    .map((t, i) => ({
      id: id("misc"), owner_id: owner, tenant_id: t.id, email: `nguoithue${i + 1}.moi@homi.example`, status: "pending" as const,
      created_by: owner, created_at: ts(addDays(today, -1 - i)), expires_at: ts(addDays(today, 13 - i)), accepted_at: null,
    }));

  // The demo renter asked last week to extend the contract (still waiting for the owner).
  const demoContract = contracts.find((c) => c.room_id === demoRoom.id) as RentalContract;
  const contractRequests: ContractRequest[] = [
    {
      ...base, id: id("misc"), contract_id: demoContract.id, tenant_id: demoTenant.id, requested_by: DEMO_IDS.tenantUser,
      type: "renewal", desired_date: `${Number(demoContract.end_date.slice(0, 4)) + 1}${demoContract.end_date.slice(4)}`, // one more year
      note: "Mình muốn ở thêm 1 năm, giữ giá cũ nếu được.", status: "pending", response_note: null, responded_by: null,
      responded_at: null, created_at: ts(addDays(today, -5), 21), updated_at: ts(addDays(today, -5), 21),
    },
  ];

  // Cron run log (system): the daily overdue job, one failed night.
  const cronRuns: CronRun[] = [0, 1, 2, 3, 4, 5, 6].map((d) => {
    const day = addDays(today, -d);
    const failed = d === 2;
    return {
      id: 7 - d, job_name: "mark-overdue", status: failed ? "failed" : "succeeded", started_at: ts(day, 0),
      finished_at: `${day}T00:00:02+07:00`, rows_affected: failed ? null : (d * 3) % 5, error: failed ? "DB_TIMEOUT" : null, request_id: null,
    };
  });

  // Bank transfers that arrived without (or with a wrong) payment code — they wait in "Cần ghép tay" on Thu tiền.
  // Fixed ids (8e10 block) so they never collide with generated ids.
  const openInvoices = invoices.filter((i) => i.period === currentPeriod && ["issued", "overdue"].includes(i.status) && i.paid_amount === 0);
  const roomCodeOf = (roomId: string) => rooms.find((x) => x.id === roomId)?.code ?? "";
  const [openA, openB] = openInvoices;
  const event = (n: number, amount: number, content: string, status: PaymentWebhookEvent["match_status"], error: string, hoursAgo: number): PaymentWebhookEvent => {
    const at = new Date(now.getTime() - hoursAgo * 3_600_000).toISOString();
    return {
      id: `00000000-0000-4000-8e10-${String(n).padStart(12, "0")}`, owner_id: owner, provider: "sepay",
      provider_event_id: String(4_800_000 + n), account_number: "0011001234567", amount, content,
      reference_code: `FT${String(25_340_000 + n)}`, transfer_type: "in", transaction_at: at, payload: {},
      match_status: status, matched_invoice_id: null, processed_at: at, error, received_at: at,
    };
  };
  const webhookEvents: PaymentWebhookEvent[] = [
    ...(openA ? [event(1, openA.total_amount, `CHUYEN TIEN PHONG ${roomCodeOf(openA.room_id)} THANG NAY`, "unmatched", "NO_PAYMENT_CODE", 5)] : []),
    event(2, 1_500_000, "NGUYEN THI LAN CHUYEN KHOAN", "unmatched", "NO_PAYMENT_CODE", 30),
    ...(openB ? [event(3, openB.total_amount, "SH7K2Q9MXA TIEN NHA", "manual", "INVOICE_NOT_FOUND", 52)] : []),
  ];

  return {
    now, currentPeriod, profiles, userRoles, properties, buildings, floors, rooms, tenants, contracts, contractTenants,
    utilityRates, readings, services, roomServices, bankAccounts, invoices, invoiceItems, payments, maintenance,
    employees, employeeAssignments, notifications, plans, subscriptions, verifications, auditLogs, tenantInvitations,
    contractRequests, cronRuns, webhookEvents,
  };
}
