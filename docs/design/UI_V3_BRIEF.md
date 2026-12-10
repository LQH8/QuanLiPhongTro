# UI v3 — Brief thiết kế lại giao diện web + app mobile (giao cho Antigravity)

> Task: **UX-004** · Người dựng UI: **Claude Code** (chủ dự án đổi từ Antigravity sang ngày 2026-12-08) · Duyệt cuối: **chủ dự án**
> Phạm vi: **website** (`frontend/web`) **và app mobile người thuê** (`frontend/mobile`, Expo). Cả hai dùng chung một hệ thiết kế.
> Quy tắc phối hợp: [AGENTS.md](../../AGENTS.md) §2.2, §3, §4, §7. Bối cảnh sản phẩm: [PRODUCT.md](../../PRODUCT.md).

## 1. Vì sao phải làm lại

Đây là lần thứ ba giao diện được làm lại, và chủ dự án vẫn thấy web và app **"quá AI"**. Họ chỉ ra cả 4 vấn đề dưới đây:

| Vấn đề chủ dự án thấy | Thứ gây ra trong code hiện tại |
|---|---|
| **Chữ in hoa giãn cách** lạnh, khó đọc | web: class `.label` (JetBrains Mono, 12px, uppercase, `letter-spacing: 0.12em`), khoảng 50 chỗ, cả menu trên cùng · mobile: `variant="label"` (22 chỗ), `fonts.mono`, `letterSpacing`/`uppercase` |
| **Chi tiết trang trí lạ** | con dấu tròn (web `components/ui/seal.tsx`: `<Seal>`, `MatchedMarker` · mobile `components/seal.tsx`: `<Seal>`, `SealSlot`), dấu cộng ở góc khung (`marks`, cả web lẫn mobile `<Plate marks>`), khung đường kẻ mảnh kiểu "trang tạp chí" |
| **Trống trải, xám, nhạt** | nền xám `#F5F7FA`, khung trắng viền mảnh, gần như không có icon hay màu, tiêu đề cỡ lớn chữ mảnh (`.display`) |
| **Bố cục như template**, câu chữ như máy viết | trang nào cũng là tiêu đề → khung → bảng; landing page kiểu SaaS mẫu |

Phiên bản trước (sidebar xanh navy, hàng thẻ KPI đổ bóng có icon và % tăng giảm, biểu đồ trang trí) **cũng bị chê "AI"**.
→ **Không quay lại kiểu đó.**

## 2. Hướng mới: "Quen như app Việt"

Chủ dự án chọn hướng: **giống các app quản lý người Việt đã quen dùng** (KiotViet, Sapo, MoMo, app ngân hàng):
- icon lớn có chữ đi kèm;
- màu ấm và tươi hơn;
- chữ to;
- nút rõ ràng.

Người dùng là chủ trọ nhỏ (thường lớn tuổi, dùng điện thoại) và người quản lý ngồi máy tính. Hai nhóm này quan trọng ngang nhau.

**Ít chữ** (yêu cầu của chủ dự án): mỗi màn chỉ có tiêu đề ngắn, con số, tên và nút. Không có đoạn mô tả dưới tiêu đề, không có câu giải thích dài; icon và màu thay cho chữ ở chỗ được.

**Cảm giác cần đạt:** mở ra là biết bấm vào đâu. Thấy ngay tên khách, số phòng, số tiền thật. Đọc như người nói chuyện, không như báo cáo.

### 2.1 Bốn việc chính (thứ tự ưu tiên trên trang chủ)
1. Ghi chỉ số điện nước → lập hóa đơn
2. Theo dõi ai chưa đóng tiền
3. Xem phòng trống, nhận khách mới
4. Xử lý sửa chữa

### 2.2 Nguyên tắc thị giác

| Hạng mục | Làm thế này | Không làm |
|---|---|---|
| **Màu** | Chỉ dùng token trong `packages/config/src/design-tokens.ts` (bảng màu đã duyệt, **không đổi**). Màu ấm đến từ các nền nhạt `*-50/100` của từng màu: `royal`, `green`, `amber`, `red`, `navy`. Mỗi loại việc có một màu cố định: điện nước = amber, tiền = green, phòng = royal, sửa chữa = red, khách = navy | thêm màu mới; viết mã hex trong code (`npm run brand:check` sẽ báo lỗi); gradient; nền tối cho cả trang |
| **Chữ** | Be Vietnam Pro cho **toàn bộ** giao diện. Nội dung 15–16px, tiêu đề trang 24–28px **semibold**, tiêu đề khối 17–18px semibold. Viết hoa kiểu câu ("Chưa đóng tiền"). Số tiền dùng `tabular-nums` | font mono; chữ IN HOA giãn cách; tiêu đề khổng lồ chữ mảnh |
| **Góc bo** | nút và ô nhập 8px, thẻ 12px, ô icon và thẻ lớn 16px, chip/avatar tròn hẳn | góc vuông 0–2px |
| **Chiều sâu** | thẻ nền trắng, viền `border` + bóng rất nhẹ (một mức duy nhất, kiểu `0 1px 2px` độ mờ thấp); dialog, menu dùng bóng rõ hơn | đường kẻ mảnh làm khung trang trí; dấu cộng ở góc |
| **Icon** | Lucide, đặt trong ô vuông bo góc nền nhạt theo màu loại việc (ví dụ ô 44px, icon 22px). Mỗi mục menu, mỗi nút tắt và mỗi tiêu đề khối có icon | emoji làm icon; icon trang trí không đi kèm chữ |
| **Mật độ** | mọi khối đều có dữ liệu thật (tên, phòng, tiền, ngày). Trống thì hiện trạng thái trống kèm nút hành động | khoảng trắng lớn không mang thông tin |
| **Câu chữ** | tiếng Việt đời thường, nói thẳng việc: "Còn 3 phòng chưa đóng tiền tháng 12", "Ghi điện nước", "Nhắn Zalo", "Gọi" | "Trợ lý thông minh", "Tối ưu hóa", "Giải pháp toàn diện", câu marketing, dấu "—" nối câu kiểu máy viết |

### 2.3 Danh sách cấm (reviewer sẽ kiểm theo danh sách này)
- [ ] `<Seal>`, `MatchedMarker`, `SealSlot`, crosshair/`marks` (web và mobile) → **xóa khỏi giao diện**. Thay bằng badge xanh lá `✓ Đã khớp ngân hàng` kèm giờ khớp. Badge này **chỉ** hiện khi `isBankMatched()` (`lib/payments.ts`) trả về true, tức là có `webhook_event_id`; quy tắc trung thực này giữ nguyên.
- [ ] web: class `.label`, `.display`, font JetBrains Mono → bỏ (xóa cả phần nạp font trong `app/layout.tsx` nếu không còn dùng). Mobile: `variant="label"` kiểu mono in hoa, `fonts.mono`, `JetBrainsMono_*` trong `theme/fonts.ts` → bỏ.
- [ ] Hàng 4 thẻ KPI giống nhau có icon và % tăng/giảm.
- [ ] Biểu đồ chỉ để trang trí. Biểu đồ chỉ được dùng ở trang Báo cáo.
- [ ] Gradient, glassmorphism, blob nền, ảnh minh họa 3D/AI.
- [ ] Emoji trong giao diện.
- [ ] Câu chữ tiếng Anh lẫn trong UI (trừ tên riêng như VietQR, Zalo).

## 3. Khung sườn và các màn hình chính

### 3.1 App shell (chủ nhà, `components/layout/app-shell.tsx`)
**Máy tính:** sidebar **trắng** rộng khoảng 240px; mỗi mục có icon và chữ, chia nhóm theo việc. Thanh trên cùng có ô tìm kiếm (phòng/khách) và tên người dùng.

```
┌────────────────┬──────────────────────────────────────────────┐
│ [■] SmartHost  │  🔍 Tìm phòng, khách thuê…        (KH) Khoa ▾ │
│                ├──────────────────────────────────────────────┤
│ ⌂ Tổng quan    │                                              │
│ HẰNG THÁNG*    │                 nội dung trang               │
│ ⚡ Điện nước    │                                              │
│ 🧾 Hóa đơn      │                                              │
│ 💰 Thu tiền     │                                              │
│ NHÀ & KHÁCH*   │                                              │
│ 🚪 Phòng        │                                              │
│ 👤 Khách thuê   │                                              │
│ 📄 Hợp đồng     │                                              │
│ 🔧 Sửa chữa     │                                              │
│ ⋯ Khác ▾       │                                              │
└────────────────┴──────────────────────────────────────────────┘
```
`*` Tên nhóm: chữ thường 13px màu `text-muted`, **không** in hoa giãn cách. Ký hiệu trong khung chỉ để minh họa vị trí; khi dựng dùng icon Lucide, không dùng emoji.

**Điện thoại:** thanh dưới cùng có 5 tab, mỗi tab icon + chữ: Tổng quan · Phòng · Hóa đơn · Sửa chữa · Thêm. Vùng bấm tối thiểu 44px.
Banner "Dữ liệu mẫu" của chế độ demo **phải giữ nguyên** (quy tắc dự án số 8).

### 3.2 Trang chủ chủ nhà (`app/dashboard/page.tsx`) — **làm trước, chụp ảnh, dừng chờ duyệt**
```
Chào anh Khoa · Tháng 12/2026                       [Tòa nhà: Tất cả ▾]

┌ Việc nhanh ───────────────────────────────────────────────────────┐
│  [⚡]          [🧾]          [💰]          [🚪]         [🔧]        │
│ Ghi điện nước  Lập hóa đơn  Ghi thu tiền  Thêm khách  Sửa chữa    │
│ còn 2 phòng    24 phòng     mặt           3 phòng     2 việc mở   │
└───────────────────────────────────────────────────────────────────┘
┌ Tiền tháng 12 ────────────────────┐ ┌ Chưa đóng tiền (3) ─── Xem hết ┐
│ Đã thu 45.200.000 ₫               │ │ A203 · Vũ Thu Mai   3.250.000 ₫│
│ ████████████░░░░  77%             │ │ quá hạn 2 ngày  [Gọi][Nhắn Zalo]│
│ Còn phải thu 13.400.000 ₫         │ │ B105 · Đỗ Tuấn      2.900.000 ₫│
└───────────────────────────────────┘ └────────────────────────────────┘
┌ Sơ đồ phòng ─────────────── ● Đang thuê ● Trống ● Nợ tiền ● Sửa chữa ┐
│ Tầng 1  [A101][A102][A103][A104]                                     │
│ Tầng 2  [A201][A202][A203][A204]   ← ô màu theo trạng thái, bấm vào  │
└──────────────────────────────────────────────────────────────────────┘   mở chi tiết phòng
┌ Sửa chữa đang mở (2) ──────────────┐ ┌ Vừa thu ──────────────────────┐
│ A104 · Vòi nước rò · hôm qua       │ │ A101 · 3.788.800 ₫ · 09:42     │
│ [Nhận việc]                        │ │ ✓ Đã khớp ngân hàng            │
└────────────────────────────────────┘ └────────────────────────────────┘
```
- **Sơ đồ phòng theo tầng** (ô phòng tô màu theo trạng thái) là thứ quen thuộc nhất với chủ trọ Việt. Nó là điểm nhận diện của giao diện mới; đặt lên trang chủ và trang Phòng.
- Số liệu lấy từ dữ liệu sẵn có, như trang hiện tại đang làm (`ownerContext()`, data source). **Không bịa số.**
- Nút **[Gọi]** = `tel:`. **[Nhắn Zalo]** = link `https://zalo.me/<số điện thoại>`. Đây chỉ là link, không cần backend.
- **Chưa có action "nhắc nợ tự động"**: không tự tạo action đó; ghi yêu cầu vào `docs/DEVELOPMENT_STATUS.md` để Claude Code làm.
- **Điện thoại:** các khối xếp thành một cột theo thứ tự Việc nhanh → Chưa đóng tiền → Tiền tháng → Sơ đồ phòng → Sửa chữa. Việc nhanh là lưới 3 cột, kéo ngang được.

### 3.3 Các trang còn lại (làm sau khi trang chủ được duyệt)

| Trang | Cách trình bày |
|---|---|
| **Phòng** `dashboard/rooms` | Mặc định là sơ đồ theo tầng; có nút chuyển sang dạng danh sách. Lọc theo tòa, trạng thái. Chi tiết phòng: thẻ thông tin, khách đang ở (có nút Gọi/Zalo), hợp đồng (badge "Đã ký · hiệu lực đến 31/08/2027"), hóa đơn gần đây, chỉ số gần đây |
| **Điện nước** `dashboard/utilities` | Màn nhập nhanh: danh sách phòng, mỗi dòng có chỉ số cũ, ô nhập chỉ số mới (số to, bàn phím số trên điện thoại) và số tiêu thụ tự tính. Dùng `recordUtilityReadingAction`. Sau khi nhập xong hiện nút "Lập hóa đơn tháng này" (`generateInvoicesAction`) |
| **Hóa đơn** `dashboard/invoices` | Tab: Chưa thu · Đã thu · Tất cả. Mỗi dòng: phòng, khách, kỳ, số tiền, trạng thái (badge màu có chữ). Chi tiết hóa đơn: các khoản, QR VietQR, lịch sử thanh toán (badge khớp ngân hàng theo quy tắc ở §2.3), nút ghi thu tiền mặt (`recordCashPaymentAction`) |
| **Khách thuê, Hợp đồng, Sửa chữa, Thu tiền** | Danh sách dạng thẻ (điện thoại) hoặc bảng (máy tính); avatar chữ cái đầu; nút hành động rõ ràng |
| **Báo cáo** | Nơi duy nhất được dùng biểu đồ (`components/charts`) |
| **Cổng người thuê** `app/portal/**` | Trang chủ: khối "Hóa đơn tháng này" thật to (số tiền, hạn đóng, nút **[Thanh toán bằng QR]**), rồi Báo sửa chữa, Hợp đồng, Thông báo. Chữ to hơn trang chủ nhà |
| **Admin** `app/admin/**` | Cùng hệ thiết kế, ưu tiên bảng gọn |
| **Đăng nhập/đăng ký, landing** `(auth)`, `(marketing)` | Landing: ảnh chụp màn hình thật của app (chụp từ bản demo), 3–4 lợi ích viết như lời chủ trọ nói, bảng giá, câu hỏi thường gặp. **Không** dùng hình minh họa AI, gradient hay câu marketing sáo rỗng. Giữ phạm vi đúng của gói miễn phí như hiện tại |

### 3.4 App mobile người thuê (`frontend/mobile`)
Đây là app cho **người thuê**: xem và trả hóa đơn, báo sửa chữa, xem hợp đồng, điện nước, thông báo. Người thuê muốn biết
**tháng này phải trả bao nhiêu, trả thế nào**; mọi thứ khác là phụ.

**Tab dưới** (giữ đúng bộ tab hiện có trong `app/(tabs)`, mỗi tab icon + chữ, vùng bấm ≥ 44pt):
Trang chủ · Hóa đơn · Quét QR · Sửa chữa · Tài khoản.

**Trang chủ** (`app/(tabs)/home.tsx`):
```
Chào chị Hà                     ← ký hiệu trong khung chỉ minh họa vị trí; dựng bằng icon Lucide, không emoji
Phòng A201 · Tòa A · SmartHost Cầu Giấy

╭ Hóa đơn tháng 12 ───────────────╮
│ 3.788.800 ₫                      │   ← số to (32–36pt, semibold)
│ Hạn đóng 10/12 · còn 2 ngày      │   ← quá hạn: chữ đỏ, nói rõ "quá hạn 3 ngày"
│ [    Thanh toán bằng QR    ]     │   ← nút xanh, cao 52pt, rộng hết thẻ
│ Xem chi tiết hóa đơn ›           │
╰──────────────────────────────────╯
 [🧾]        [🔧]        [📄]       [⚡]
 Hóa đơn    Báo sửa    Hợp đồng   Điện nước      ← lưới icon có chữ, ô nền nhạt theo màu loại việc
 [🔔]        [💳]
 Thông báo  Lịch sử trả
╭ Sửa chữa của bạn ──────── Xem hết ╮
│ Vòi nước rò · Đang xử lý           │
╰────────────────────────────────────╯
```
- Đã trả hết tháng này: thẻ hóa đơn chuyển sang trạng thái xanh "Đã đóng tiền tháng 12 ✓ · Đã khớp ngân hàng 09:42",
  badge khớp ngân hàng chỉ khi có `webhook_event_id` (như web).
- **Thanh toán** (`app/pay/[id].tsx`): mã QR thật to trên nền trắng, dưới QR là số tiền, ngân hàng, số tài khoản và
  nội dung chuyển khoản, mỗi dòng có nút **[Sao chép]**. Câu hướng dẫn 1–2 dòng, nói rõ hệ thống tự xác nhận khi tiền về.
- **Báo sửa chữa** (`app/maintenance-request.tsx`): chọn loại sự cố bằng lưới icon có chữ (Điện, Nước, Điều hòa, Khóa cửa, Khác),
  mô tả, thêm ảnh, nút gửi to ở cuối.
- **Hóa đơn, chi tiết hóa đơn, hợp đồng, điện nước, thông báo, lịch sử giao dịch, tài khoản, đăng nhập, onboarding:**
  cùng hệ thẻ bo góc, tiêu đề chữ thường semibold, số tiền `tabular-nums`, badge trạng thái có chữ.
  Hợp đồng đã ký: badge "Đã ký · hiệu lực đến 31/01/2027" thay cho con dấu.

**Kỹ thuật riêng của mobile:**
- Màu và font lấy qua `useTheme()` (`src/theme/index.ts`), tức là từ `packages/config`. `Plate` hiện tại → thẻ bo góc 12–16pt
  nền trắng, có viền nhạt và bóng/elevation rất nhẹ; bỏ prop `marks`.
- Chữ nội dung ≥ 16pt, giữ co giãn theo cỡ chữ hệ thống (không tắt `allowFontScaling`); tôn trọng safe area (tai thỏ, thanh home).
- Không thêm thư viện mới nếu chưa cần. Nếu bắt buộc, chạy `npx expo install <pkg>` trong `frontend/mobile`, ghi lý do trong báo cáo.
- Kiểm tra cả màn tối (dark mode) vì theme có `semanticColors.dark`.

## 4. Ranh giới file (theo AGENTS.md §2.2)

**Antigravity được sửa:**
- `frontend/web/src/app/**/page.tsx | layout.tsx | loading.tsx | error.tsx | not-found.tsx` (trừ `app/api/**`)
- `frontend/web/src/components/**`, `frontend/web/src/hooks/**`, `frontend/web/src/app/globals.css`, `frontend/web/public/**`
- `frontend/web/tests/e2e/**` (sửa selector theo UI mới, **không** nới lỏng các test bảo mật hay phân quyền)
- Mobile: `frontend/mobile/src/app/**`, `frontend/mobile/src/components/**`, `frontend/mobile/src/modules/**`, `frontend/mobile/src/hooks/**`, `frontend/mobile/src/theme/**`, `frontend/mobile/assets/**`, `frontend/mobile/app.json`
- `packages/config/src/design-tokens.ts`: được đổi thang `radius` (gợi ý `sm 8 · md 12 · lg 16 · xl 20`) và `typography` cho hệ mới, **báo Claude Code** khi đổi. Web và mobile cùng đọc file này. **Không đổi giá trị màu.**

**Không được sửa** (cần thì ghi yêu cầu vào `docs/DEVELOPMENT_STATUS.md` cho Claude Code):
- `frontend/web/src/lib/server/**` (server actions), `lib/data.ts`, `lib/page.ts`, `lib/supabase/**`, `lib/observability/**`, `lib/payments.ts`
- `frontend/web/src/proxy.ts`, `frontend/web/src/app/api/**`, `packages/{types,schemas,shared}`, `backend/api/**`, `backend/supabase/**`, `.env*`
- Mobile: `frontend/mobile/src/services/**`, `frontend/mobile/src/providers/**`, `frontend/mobile/src/lib/**` (phiên đăng nhập, data source, storage)

**Dữ liệu:**
- Đọc qua `ownerContext()`, `tenantContext()`, `adminContext()` (`lib/page.ts`) và data source như các trang hiện tại.
- Ghi chỉ qua các action có sẵn:
  - `owner-actions.ts`: `createPropertyAction`, `createBuildingAction`, `createRoomAction`, `updateRoomStatusAction`, `createTenantAction`, `createContractAction`, `recordUtilityReadingAction`, `generateInvoicesAction`, `issueInvoiceAction`, `voidInvoiceAction`, `recordCashPaymentAction`, `updateMaintenanceAction`, `inviteEmployeeAction`, `archivePropertyAction`
  - `portal-actions.ts`: `createMaintenanceRequestAction`, `markNotificationReadAction`
  - `admin-actions.ts`: `reviewVerificationAction`
- Mobile đọc và ghi qua các hook/query hiện có trong màn hình (TanStack Query + data source của `@smarthost/api-client`). Không gọi Supabase trực tiếp từ component.
- Form dùng sẵn `components/forms/*` và `use-action-form.ts`.
- Frontend **không bao giờ** tự đánh dấu "đã thanh toán".

## 5. Quy trình và kiểm thử

1. Ghi lock vào bảng *Lock table* trong `docs/DEVELOPMENT_STATUS.md`: các file giao diện web và mobile của giai đoạn đang làm · Antigravity · UX-004.
2. Chạy thử:
   - Web: `npm run dev:web` (chế độ demo, đăng nhập bằng các nút "Chủ nhà" / "Người thuê" / "Quản trị nền tảng").
   - Mobile: `npx expo start` trong `frontend/mobile` (quét QR bằng Expo Go trên điện thoại thật), hoặc `npx expo start --web` để chụp ảnh;
     đăng nhập bằng nút "Dùng bản demo".
3. **Giai đoạn 1 — chốt hướng cho cả hai:**
   - Web: nền tảng (globals.css, `components/ui/*`, app shell) + **trang chủ chủ nhà**.
   - Mobile: theme + `components/*` + **trang chủ người thuê** + màn **Thanh toán**.
   - Chụp ảnh web ở 1440×900 và 390×844 (không hiện thanh dev của Next.js) vào `frontend/web/.impeccable/review/v3/`;
     chụp ảnh mobile ở 390×844 vào `frontend/mobile/.impeccable/review/v3/`.
   - **Dừng, chờ chủ dự án duyệt.**
4. **Giai đoạn 2 — web chủ nhà:** Phòng, Điện nước, Hóa đơn, chi tiết hóa đơn và các trang chủ nhà còn lại.
5. **Giai đoạn 3 — web còn lại:** cổng người thuê, admin, đăng nhập/đăng ký, landing.
6. **Giai đoạn 4 — mobile còn lại:** mọi màn còn lại ở §3.4. Thử trên điện thoại thật qua Expo Go: safe area, cỡ chữ hệ thống lớn, dark mode.
7. Sau mỗi giai đoạn chạy ở root, tất cả phải pass:
   - `npm run typecheck`
   - `npm run lint -w frontend/web` (không chạy `npm run lint` ở root: lint mobile tự cài thêm package)
   - `npm test` (Windows: chạy từ PowerShell)
   - `npm run brand:check`
   - `npm run build:web`
   - Playwright `frontend/web/tests/e2e`
   - Mobile (khi có đổi mobile): `npx expo export -p android --output-dir <thư mục tạm>` trong `frontend/mobile` (bundle phải build được). Không chạy `expo lint` (nó tự cài thêm package).
8. Kiểm tra khả năng tiếp cận:
   - tương phản ≥ 4.5:1 cho chữ;
   - có focus ring khi dùng bàn phím;
   - mọi input có label;
   - badge trạng thái luôn có chữ, không chỉ dựa vào màu;
   - không tràn ngang ở 390px;
   - mobile: vùng bấm ≥ 44pt, mọi nút có `accessibilityLabel` khi chỉ có icon.
9. Báo cáo theo mẫu AGENTS.md §7 và gỡ lock. Claude Code review theo checklist §2.3 và bảng §3.
10. Cuối task: cập nhật `DESIGN.md`, `docs/BRAND_GUIDELINE.md` (font, radius) và `docs/DESIGN_SYSTEM.md` theo hệ mới. `docs/DESIGN_SYSTEM.md` vẫn còn mô tả sidebar 256px cũ.

## 6. Tiêu chí hoàn thành
- Chủ dự án xem ảnh chụp và **không còn thấy "AI"**. Đây là tiêu chí chính.
- Danh sách cấm ở §2.3 = 0 vi phạm, cả web lẫn mobile (reviewer grep `<Seal`, `SealSlot`, `marks`, `className="label`, `variant="label"`, `font-mono`, `fonts.mono`, `uppercase`).
- Chủ trọ dùng điện thoại làm được 4 việc chính từ trang chủ web, mỗi việc tối đa 2 lần bấm.
- Người thuê mở app thấy ngay số tiền tháng này và trả được bằng QR trong tối đa 2 lần bấm.
- Mọi lệnh kiểm thử ở §5 pass. Không còn thay đổi nào ngoài ranh giới file ở §4.
