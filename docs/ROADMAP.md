# ROADMAP — SmartHost AI

> Phiên bản 1.0 · 2026-12-07. Trạng thái thực tế do Lead cập nhật sau khi kiểm chứng; chi tiết task ở
> [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md).

## Định nghĩa 5 mức trạng thái
| Mức | Ý nghĩa | Bằng chứng tối thiểu |
|---|---|---|
| **UI implemented** | Màn hình hiển thị được (dữ liệu demo hoặc thật) | Build pass, màn hình render |
| **Backend implemented** | Server action / mutation / DB function viết xong, validate + phân quyền | Unit test pass |
| **Database connected** | Chạy trên Supabase thật với RLS | Migration áp dụng, đọc/ghi thật thành công |
| **Integration tested** | Luồng end-to-end đã kiểm thử | E2E / pgTAP / test webhook pass |
| **Production ready** | Đã audit bảo mật, hiệu năng, có monitoring & backup | Checklist release đạt |

Giá trị ô: ✅ đạt · 🟡 một phần · ⬜ chưa · — không áp dụng. Cập nhật **2026-12-07** theo bằng chứng trong [QA_REPORT.md](QA_REPORT.md).

> **Giới hạn môi trường:** chưa có Supabase thật (không Docker, chưa có project cloud). Vì vậy cột *DB connected* đều ⬜;
> migration/RLS chỉ được kiểm bằng PGlite + shim (`npm run db:validate`), UI kiểm bằng `DATA_MODE=demo` (chỉ đọc).

## Phase 0 — Project Audit
Kiểm tra workspace, skills, dependencies, source code hiện có. | Trạng thái: ✅ (workspace trống → khởi tạo mới; 22 skills đã đọc/đồng bộ)

## Phase 1 — Foundation
| Hạng mục | UI | Backend | DB connected | Integration | Production |
|---|---|---|---|---|---|
| Monorepo + packages | — | ✅ 5 package typecheck strict, 44 unit test | — | ✅ web + mobile import chung | ⬜ |
| Design system | ✅ web + mobile, brand check + 45 test drift | — | — | ✅ kiểm thử trình duyệt 5 kích thước | ⬜ |
| Supabase setup | — | 🟡 11 migration, 34 assertion PGlite | ⬜ | ⬜ pgTAP chưa chạy | ⬜ |

## Phase 2 — UI/UX Design
| Khu vực | UI | Backend | DB connected | Integration | Production |
|---|---|---|---|---|---|
| Landing page | ✅ | — | — | ✅ e2e + responsive | ⬜ |
| Owner Dashboard | ✅ 15 mục | 🟡 | ⬜ | 🟡 e2e chế độ demo | ⬜ |
| Admin Dashboard | ✅ 9 mục | 🟡 | ⬜ | 🟡 e2e chế độ demo | ⬜ |
| Tenant Portal | ✅ 9 mục | 🟡 | ⬜ | 🟡 e2e chế độ demo | ⬜ |
| Mobile App | ✅ 14 màn hình | 🟡 | ⬜ | 🟡 bundle Android + QA web export | ⬜ |

## Phase 3 — Database & Authentication
| Hạng mục | UI | Backend | DB connected | Integration | Production |
|---|---|---|---|---|---|
| Schema + migrations | — | 🟡 29 bảng, RLS mọi bảng (PGlite) | ⬜ | ⬜ | ⬜ |
| Authentication | ✅ đăng nhập/đăng ký/quên MK | 🟡 code Supabase Auth, chưa chạy thật | ⬜ | ⬜ | ⬜ |
| RBAC + RLS + multi-tenant | ✅ chặn điều hướng theo vai trò | 🟡 cách ly owner/tenant/staff đã kiểm (PGlite) | ⬜ | 🟡 e2e phân quyền | ⬜ |

## Phase 4 — Core Features
| Module | UI | Backend | DB connected | Integration | Production |
|---|---|---|---|---|---|
| Khu nhà / tòa / phòng | ✅ | 🟡 | ⬜ | 🟡 validation + từ chối demo | ⬜ |
| Người thuê | ✅ | 🟡 CCCD chỉ lưu HMAC | ⬜ | 🟡 | ⬜ |
| Hợp đồng | ✅ | 🟡 chặn trùng thời gian (PGlite) | ⬜ | 🟡 | ⬜ |
| Điện nước & dịch vụ | ✅ | 🟡 công thức bậc thang có unit test | ⬜ | 🟡 | ⬜ |
| Hóa đơn | ✅ | 🟡 idempotent theo kỳ | ⬜ | 🟡 | ⬜ |
| Thanh toán (VietQR + SePay) | ✅ QR web + mobile | 🟡 apply_payment idempotent (PGlite) + unit test webhook | ⬜ | ⬜ chưa nối SePay thật | ⬜ |

## Phase 5 — Advanced Features
| Module | UI | Backend | DB connected | Integration | Production |
|---|---|---|---|---|---|
| QR phòng | 🟡 trang /r/[token] + quét QR mobile | 🟡 bảng room_qr_codes, chưa tra cứu token | ⬜ | ⬜ | ⬜ |
| Sửa chữa | ✅ | 🟡 | ⬜ | 🟡 | ⬜ |
| Nhân viên | ✅ | 🟡 | ⬜ | 🟡 MANAGER bị chặn đúng | ⬜ |
| Thông báo | ✅ danh sách in-app | 🟡 | ⬜ | ⬜ chưa có kênh gửi (email/push/Zalo) | ⬜ |
| Báo cáo | ✅ | 🟡 | ⬜ | 🟡 | ⬜ |
| Xác minh chủ nhà | ✅ admin duyệt/từ chối | 🟡 | ⬜ | 🟡 | ⬜ |
| Gói dịch vụ | ✅ | 🟡 giới hạn gói trong DB | ⬜ | ⬜ chưa có thanh toán gói | ⬜ |

## Phase 6 — AI Features
Chưa có API key → trang hiển thị trạng thái "chưa cấu hình" trung thực, không có câu trả lời giả.
| Module | UI | Backend | DB connected | Integration | Production |
|---|---|---|---|---|---|
| AI Assistant | 🟡 trạng thái chưa cấu hình | ⬜ | ⬜ | ⬜ | ⬜ |
| OCR chỉ số | ⬜ (schema có `source='ocr'`) | ⬜ | ⬜ | ⬜ | ⬜ |

## Phase 7 — Quality Assurance
✅ đã thiết lập và chạy: unit (Vitest) · E2E theo vai trò (Playwright) · bảo mật (IDOR, phân quyền, webhook, rò rỉ secret) ·
responsive 5 kích thước · brand check. ⬜ chưa: pgTAP trên Supabase, hiệu năng, kiểm thử thiết bị thật. Xem [QA_REPORT.md](QA_REPORT.md).

## Phase 8 — Deployment
⬜ Chưa triển khai. Cần: tạo Supabase project, áp migration (cần phê duyệt), cấu hình env Vercel, webhook SePay, backup.
