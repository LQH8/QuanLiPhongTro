# Hợp đồng thuê trọ đúng pháp luật Việt Nam — thiết kế

Ngày: 2026-12-25 · Tác giả: Claude Code · Duyệt: chủ dự án giao toàn quyền ("m tự suy tính rồi làm đủ hết cho t").
Nguồn pháp lý: báo cáo đối chiếu ngày 2026-12-25 (tóm tắt trong `docs/LEGAL_COMPLIANCE.md`). Đây là hỗ trợ nghiên cứu,
không phải tư vấn pháp lý; mọi giá trị pháp lý có thể đổi (Luật Nhà ở 56/2026 hiệu lực 01/7/2027) nằm trong
`packages/shared/src/legal.ts` có ngày hiệu lực, không viết cứng rải rác.

## Mục tiêu
Một chủ trọ dùng Homi lập được hợp đồng thuê đủ nội dung luật đòi hỏi, có bằng chứng ký thật, chấm dứt/gia hạn theo
đúng căn cứ, thu tiền điện không vượt giá quy định, và xin/rút đồng ý dữ liệu cá nhân hợp lệ.

## Không làm (non-goals)
- Không chữ ký số / CA. Chấp nhận điện tử trong cổng = chữ ký điện tử thường (LGDĐT Đ.23.1), ghi rõ trên văn bản.
- Không đăng ký tạm trú hộ (người thuê tự làm qua VNeID) — chỉ nhắc và in hợp đồng làm giấy tờ chỗ ở.
- Không hóa đơn điện tử; báo thuế chỉ là ước tính tham khảo.
- Không sửa dữ liệu đang có: hợp đồng cũ có `signed_at` giữ nguyên, hiển thị "Đã ghi nhận ký (chưa có bằng chứng)".

## Quyết định thiết kế (my calls)
| # | Quyết định | Lý do | Giá nếu sai |
|---|---|---|---|
| D1 | Hợp đồng mới vẫn `status='active'` khi tạo (để phòng/hóa đơn chạy), nhưng `signed_at=null` cho tới khi đủ chữ ký chủ + người thuê chính trên **văn bản** đã phát hành | đổi sang `draft→active` phá billing/occupancy toàn hệ thống | UI phải luôn hiện trạng thái ký riêng |
| D2 | Văn bản hợp đồng = ảnh chụp JSON (`contract_documents.content`) dựng ở server bằng hàm thuần `buildContractDocument` (shared); DB tự băm `sha256(content::text)`; bất biến, có số phiên bản | người thuê ký đúng nội dung đã xem; in lại không đổi | — |
| D3 | Chữ ký: `contract_signatures` (bên, phương thức `in_app` / `portal` / `paper`, người ký, mã băm văn bản, thời điểm, ảnh bản giấy tùy chọn) | đủ bằng chứng theo LGDĐT Đ.8–10 | — |
| D4 | Phát hành văn bản bị chặn khi thiếu: địa chỉ chủ nhà, địa chỉ thường trú người thuê, diện tích phòng (Đ.163 k1, k2) | luật bắt buộc | chủ phải bổ sung trước |
| D5 | Chấm dứt bắt buộc chọn loại: hết hạn / thỏa thuận / bên thuê đơn phương / bên cho thuê đơn phương (căn cứ 172.2.a–e). Đơn phương: ngày chấm dứt ≥ ngày báo + `notice_days` (mặc định 30, Đ.172.4); 172.2.b kiểm tra nợ ≥ 3 kỳ | Đ.171–172, BLDS Đ.428 | chủ không chấm dứt "ngay" được nếu không có thỏa thuận |
| D6 | Gia hạn = **phụ lục** (`contract_amendments`) cần người thuê chấp nhận (cổng) hoặc chủ xác nhận phụ lục giấy đã ký; giá mới chỉ áp từ `rent_from` (mặc định ngày hết hạn cũ + 1) qua `next_rent_amount/next_rent_from`; hóa đơn chia tiền phòng theo ngày quanh mốc | Đ.170, BLDS Đ.421 | — |
| D7 | Trần giá điện: bảng tham chiếu `electricity_tariffs` (giá bán lẻ sinh hoạt theo QĐ 1279/QĐ-BCT, **cần đối chiếu**), cảnh báo + bắt xác nhận khi đơn giá vượt bậc 3 × (1+VAT); không chặn cứng vì nguồn còn lệch bậc 2/3 | NĐ 133/2026 Đ.13 k7, TT 60/2025 | cảnh báo có thể lệch khi biểu giá đổi — admin cập nhật bảng |
| D8 | Đồng ý dữ liệu: `consent_records` (mục đích, phiên bản nội dung, kênh `portal`/`paper`, người thu, rút lại). Chủ chỉ nhập CCCD khi xác nhận "người thuê đã ký đồng ý trên giấy"; người thuê đồng ý/rút trong cổng; rút = xóa mã băm + 4 số cuối. Mục đích sửa thành "đối chiếu danh tính và lập hợp đồng thuê" | Luật 91/2025 Đ.9 | — |
| D9 | Tạm trú: `tenants.residence_registered_on/expires_on`; việc ở Tổng quan cho hợp đồng > 30 ngày chưa đăng ký và tạm trú hết hạn ≤ 15 ngày | Luật Cư trú Đ.27–28 | — |
| D10 | Số người ở ≤ `rooms.max_occupants` khi tạo hợp đồng / thêm người ở cùng (`ROOM_FULL`) | định mức điện 4 người/hộ, an toàn | chặn trường hợp chủ tự đặt số nhỏ |
| D11 | PCCC: điều khoản PCCC trong văn bản + checklist theo khu (`properties.fire_safety_checklist`) | Luật PCCC&CNCH 2024 Đ.8 k8, Đ.20 | — |
| D12 | Thuế: thẻ ước tính ở Báo cáo (doanh thu tiền phòng năm so với ngưỡng 1 tỷ; >ngưỡng: GTGT 5% + TNCN 5%), ghi "tham khảo" | NĐ 68/2026 + 141/2026 (chưa đọc nguyên văn) | chỉ hiển thị |
| D13 | Nghĩa vụ nền tảng (DPIA, 72h, chuyển dữ liệu ra nước ngoài khi dùng AI): tài liệu `docs/LEGAL_COMPLIANCE.md`; không ẩn danh tên trong AI (chủ cần tên để làm việc) | thủ tục giấy tờ, không phải code | phải lập hồ sơ thật trước khi chạy dữ liệu thật |

## Các đợt
1. **C1 văn bản + chữ ký** — migration `20261228000100_contract_documents_signatures.sql`: `profiles.address`,
   `rental_contracts.{deposit_refund_days, notice_days, payment_method}`, `contract_documents`, `contract_signatures`,
   bucket private `contract-files`, `create_rental_contract` không tự đặt `signed_at`, `issue_contract_document`,
   `sign_contract_document`, `record_paper_signature`. Trang `/print/contract/[id]`, nút ở trang Hợp đồng, ký trong cổng.
2. **C2 chấm dứt + phụ lục** — migration `20261228000200_contract_termination_amendments.sql`.
3. **C3 điện / đồng ý / tạm trú / số người / PCCC** — migration `20261228000300_utility_cap_consent_residence.sql`.
4. **C4 tài liệu + thuế** — `docs/LEGAL_COMPLIANCE.md`, SRS (NĐ 13/2023 → Luật 91/2025 + NĐ 356/2025), thẻ thuế.

Mỗi đợt: test viết trước (db:validate check, unit api/shared/web), typecheck/lint/brand, e2e demo, cập nhật
`packages/types/src/database.ts` + `docs/DATABASE_DESIGN.md`. Migration chỉ chạy PGlite; **không push lên Supabase** khi
chưa được duyệt riêng.
