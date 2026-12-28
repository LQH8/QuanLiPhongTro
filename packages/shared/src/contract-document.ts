/**
 * The rental contract as a document (Luật Nhà ở 2023 Đ.163: 11 required items, in writing). Pure and deterministic:
 * the server builds it from database rows, the database stores and hashes the JSON, the print page and the renter's
 * portal render it. Nothing here reads the clock — `issuedOn` is an input — so the same rows give the same hash.
 */
import type { ContractDocumentContent, LegalDocParty, RentPaymentMethod } from "@smarthost/types";
import { formatDate } from "./dates";
import { formatNumber } from "./money";
import { LEGAL_DISCLAIMER, LEGAL_RULES, OWNER_TERMINATION_GROUNDS, TENANT_TERMINATION_GROUNDS, vndInWords } from "./legal";

export const CONTRACT_TEMPLATE = "homi-contract-v1";

export interface ContractDocInput {
  issuedOn: string;
  contract: {
    contractNo: string;
    startDate: string;
    endDate: string;
    rentAmount: number;
    depositAmount: number;
    billingDay: number;
    paymentDueDays: number;
    depositRefundDays: number;
    noticeDays: number;
    paymentMethod: RentPaymentMethod;
    terms: string | null;
  };
  landlord: { fullName: string; address: string | null; phone: string | null };
  tenants: Array<{ fullName: string; address: string | null; phone: string | null; dateOfBirth: string | null; idLast4: string | null; isPrimary: boolean }>;
  premises: {
    propertyName: string;
    address: string;
    province: string | null;
    buildingName: string;
    floorName: string | null;
    roomCode: string;
    areaM2: number | null;
    maxOccupants: number;
    assets: Array<{ name: string; quantity: number; condition: string }>;
  };
  money: {
    bank: { bankName: string; accountNumber: string; accountName: string } | null;
    /** "3.500 đ/kWh" or "Bậc thang: …" — already formatted by the caller from the utility rate */
    electricity: string;
    water: string;
    services: Array<{ name: string; amount: number }>;
  };
}

const blank = (v: string | null | undefined) => !v || v.trim() === "";
const money = (n: number) => `${formatNumber(n)} đồng`;
const moneyWords = (n: number) => `${money(n)} (bằng chữ: ${vndInWords(n)})`;

/** What the law requires on the document but the records do not have yet. Empty = the document can be issued. */
export function contractDocumentGaps(input: ContractDocInput): string[] {
  const gaps: string[] = [];
  if (blank(input.landlord.address)) gaps.push("Địa chỉ của bên cho thuê");
  for (const t of input.tenants.filter((x) => x.isPrimary)) {
    if (blank(t.address)) gaps.push(`Địa chỉ thường trú của ${t.fullName}`);
  }
  if (!input.premises.areaM2) gaps.push("Diện tích phòng");
  return gaps;
}

function parties(input: ContractDocInput): LegalDocParty[] {
  const tenants = [...input.tenants].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
  return [
    { role: "Bên cho thuê", fullName: input.landlord.fullName, address: input.landlord.address, phone: input.landlord.phone },
    ...tenants.map((t) => ({
      role: t.isPrimary ? "Bên thuê" : "Người ở cùng",
      fullName: t.fullName,
      address: t.address,
      phone: t.phone,
      dateOfBirth: t.dateOfBirth,
      idLast4: t.idLast4,
    })),
  ];
}

function paymentLine(method: RentPaymentMethod, bank: ContractDocInput["money"]["bank"]): string {
  const transfer = bank
    ? `chuyển khoản vào tài khoản số ${bank.accountNumber} tại ${bank.bankName}, chủ tài khoản ${bank.accountName}, ghi đúng mã thanh toán trên phiếu báo`
    : "chuyển khoản vào tài khoản bên cho thuê thông báo trên phiếu báo";
  if (method === "cash") return "Phương thức thanh toán: tiền mặt; bên cho thuê ghi nhận trên hệ thống khi thu.";
  if (method === "both") return `Phương thức thanh toán: ${transfer}, hoặc tiền mặt (bên cho thuê ghi nhận trên hệ thống khi thu).`;
  return `Phương thức thanh toán: ${transfer}.`;
}

export function buildContractDocument(input: ContractDocInput): ContractDocumentContent {
  const { contract: c, premises: p, money: m } = input;
  const place = [p.roomCode && `phòng ${p.roomCode}`, p.floorName, p.buildingName, p.propertyName].filter(Boolean).join(", ");
  const assets = p.assets.length
    ? `Trang thiết bị bàn giao kèm theo: ${p.assets.map((a) => `${a.name} (${a.quantity}, ${a.condition.toLowerCase()})`).join("; ")}. Tình trạng chi tiết ghi trong biên bản bàn giao khi nhận phòng.`
    : "Tình trạng phòng và trang thiết bị (nếu có) ghi trong biên bản bàn giao khi nhận phòng.";
  const notice =
    c.noticeDays >= LEGAL_RULES.noticeDaysDefault
      ? `trước ít nhất ${c.noticeDays} ngày`
      : `trước ít nhất ${c.noticeDays} ngày theo thỏa thuận của hai bên`;
  const extra = (c.terms ?? "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const sections: ContractDocumentContent["sections"] = [
    {
      heading: "Điều 1. Nhà ở cho thuê",
      paragraphs: [
        `Bên cho thuê đồng ý cho bên thuê thuê ${place}, địa chỉ ${p.address}${p.province ? `, ${p.province}` : ""}.`,
        `Diện tích sử dụng: ${p.areaM2 ? `${formatNumber(p.areaM2)} m²` : "chưa ghi"}. Số người ở tối đa: ${p.maxOccupants} người.`,
        assets,
        "Mục đích thuê: để ở.",
      ],
    },
    {
      heading: "Điều 2. Giá thuê, tiền đặt cọc và phương thức thanh toán",
      paragraphs: [
        `Giá thuê: ${moneyWords(c.rentAmount)} mỗi tháng. Giá thuê giữ nguyên trong thời hạn thuê; mọi điều chỉnh phải được hai bên thỏa thuận bằng phụ lục hợp đồng (Điều 170 ${LEGAL_RULES.housingLaw}).`,
        c.depositAmount > 0
          ? `Tiền đặt cọc: ${moneyWords(c.depositAmount)}. Khi hợp đồng chấm dứt, bên cho thuê hoàn trả tiền đặt cọc trong ${c.depositRefundDays} ngày kể từ ngày nhận lại phòng, sau khi trừ các khoản bên thuê còn nợ và chi phí khắc phục hư hỏng ngoài hao mòn tự nhiên đã ghi trong biên bản trả phòng (Điều 328, Điều 482 ${LEGAL_RULES.civilCode}).`
          : "Không đặt cọc.",
        `Kỳ thanh toán: hằng tháng. Bên cho thuê gửi phiếu báo tiền phòng vào ngày ${c.billingDay}; bên thuê thanh toán trong ${c.paymentDueDays} ngày kể từ ngày nhận phiếu báo.`,
        paymentLine(c.paymentMethod, c.paymentMethod === "cash" ? null : m.bank),
        `Tiền điện: ${m.electricity}. Tiền nước: ${m.water}. Điện nước tính theo chỉ số đồng hồ chốt hằng tháng. Giá điện thu của bên thuê không vượt giá bán lẻ điện sinh hoạt do Nhà nước quy định.`,
        m.services.length ? `Dịch vụ: ${m.services.map((s) => `${s.name} ${money(s.amount)}/tháng`).join("; ")}.` : "Không có phí dịch vụ khác.",
        "Hợp đồng không áp dụng tiền phạt chậm thanh toán, trừ khi hai bên thỏa thuận tại Điều 10.",
      ],
    },
    {
      heading: "Điều 3. Thời hạn thuê và thời điểm giao nhận nhà",
      paragraphs: [
        `Thời hạn thuê: từ ngày ${formatDate(c.startDate)} đến hết ngày ${formatDate(c.endDate)}.`,
        `Thời điểm giao nhận phòng: ngày ${formatDate(c.startDate)}; hai bên lập biên bản bàn giao có ảnh và chữ ký.`,
        "Khi hết hạn, hai bên có thể gia hạn bằng phụ lục hợp đồng.",
      ],
    },
    {
      heading: "Điều 4. Quyền và nghĩa vụ của bên cho thuê",
      paragraphs: [
        `Giao phòng và trang thiết bị đúng thỏa thuận; bảo đảm phòng đủ điều kiện an toàn, cấp điện, cấp nước, thoát nước và vệ sinh môi trường (khoản 3 Điều 160 ${LEGAL_RULES.housingLaw}).`,
        `Bảo đảm cho bên thuê sử dụng ổn định trong thời hạn thuê; sửa chữa hư hỏng không do lỗi của bên thuê (Điều 476, Điều 477 ${LEGAL_RULES.civilCode}).`,
        "Không tự ý vào phòng khi bên thuê vắng mặt, trừ trường hợp khẩn cấp (cháy, nổ, rò rỉ điện nước) và phải báo ngay cho bên thuê.",
        "Không giữ thẻ căn cước bản gốc của bên thuê.",
        "Được thu tiền thuê đúng thỏa thuận và được đơn phương chấm dứt hợp đồng trong các trường hợp tại Điều 6.",
      ],
    },
    {
      heading: "Điều 5. Quyền và nghĩa vụ của bên thuê",
      paragraphs: [
        "Trả tiền thuê, tiền điện, nước và dịch vụ đầy đủ, đúng hạn.",
        `Sử dụng phòng đúng mục đích để ở; giữ gìn tài sản; sửa chữa hư hỏng nhỏ do mình gây ra (Điều 479, Điều 480 ${LEGAL_RULES.civilCode}).`,
        `Không tự ý đục phá, cơi nới, cải tạo; không cho thuê lại, cho mượn phòng khi chưa được bên cho thuê đồng ý bằng văn bản (Điều 475 ${LEGAL_RULES.civilCode}).`,
        "Chấp hành nội quy khu trọ, quy định về an ninh trật tự và vệ sinh môi trường.",
        `Khi chấm dứt hợp đồng, trả lại phòng và trang thiết bị trong tình trạng như khi nhận, trừ hao mòn tự nhiên (Điều 482 ${LEGAL_RULES.civilCode}).`,
        `Được tiếp tục thuê đến hết hạn hợp đồng khi bên cho thuê chuyển nhượng nhà hoặc qua đời (Điều 173 ${LEGAL_RULES.housingLaw}).`,
      ],
    },
    {
      heading: "Điều 6. Chấm dứt hợp đồng",
      paragraphs: [
        `Hợp đồng chấm dứt khi hết thời hạn thuê mà không gia hạn, khi hai bên thỏa thuận chấm dứt, hoặc trong các trường hợp khác tại khoản 2 Điều 171 ${LEGAL_RULES.housingLaw}.`,
        `Bên cho thuê chỉ được đơn phương chấm dứt khi: ${OWNER_TERMINATION_GROUNDS.map((g) => g.label.charAt(0).toLowerCase() + g.label.slice(1)).join("; ")} (khoản 2 Điều 172 ${LEGAL_RULES.housingLaw}).`,
        `Bên thuê được đơn phương chấm dứt khi: ${TENANT_TERMINATION_GROUNDS.map((g) => g.label.charAt(0).toLowerCase() + g.label.slice(1)).join("; ")} (khoản 3 Điều 172 ${LEGAL_RULES.housingLaw}).`,
        `Bên đơn phương chấm dứt phải thông báo bằng văn bản cho bên kia ${notice}; nếu vi phạm mà gây thiệt hại thì phải bồi thường (khoản 4 Điều 172 ${LEGAL_RULES.housingLaw}).`,
        `Hai bên thỏa thuận: thông báo gửi qua tài khoản Homi của bên nhận có giá trị như thông báo bằng văn bản (${LEGAL_RULES.eTransactionLaw}).`,
      ],
    },
    {
      heading: "Điều 7. Phòng cháy, chữa cháy và an ninh trật tự",
      paragraphs: [
        `Bên cho thuê trang bị phương tiện chữa cháy phù hợp, bảo đảm lối thoát nạn và hệ thống điện an toàn; tuyên truyền, nhắc nhở bên thuê chấp hành quy định phòng cháy, chữa cháy (${LEGAL_RULES.fireLaw}).`,
        "Bên thuê không tích trữ chất dễ cháy, nổ; không câu, mắc điện tùy tiện; sạc xe điện ở khu vực bên cho thuê quy định.",
        `Bên thuê tự đăng ký tạm trú khi ở từ ${LEGAL_RULES.residenceAfterDays} ngày trở lên (Điều 27 ${LEGAL_RULES.residenceLaw}); hợp đồng này là giấy tờ chứng minh chỗ ở hợp pháp, không cần công chứng, chứng thực.`,
      ],
    },
    {
      heading: "Điều 8. Dữ liệu cá nhân",
      paragraphs: [
        "Bên cho thuê thu thập họ tên, số điện thoại, địa chỉ, ngày sinh và 4 số cuối thẻ căn cước của bên thuê để lập và thực hiện hợp đồng; số căn cước đầy đủ không được lưu trên hệ thống.",
        `Dữ liệu được xử lý trên nền tảng Homi theo ${LEGAL_RULES.dataLaw}; bên thuê có quyền xem, yêu cầu sửa, rút lại sự đồng ý và yêu cầu xóa dữ liệu không còn cần cho việc thực hiện hợp đồng.`,
      ],
    },
    {
      heading: "Điều 9. Cam kết của các bên",
      paragraphs: [
        "Hai bên cam kết thông tin ghi trong hợp đồng là đúng sự thật, tự nguyện giao kết và thực hiện đúng các thỏa thuận.",
        "Bên cho thuê cam kết có quyền cho thuê hợp pháp đối với phòng cho thuê và phòng không có tranh chấp.",
      ],
    },
    { heading: "Điều 10. Thỏa thuận khác", paragraphs: extra.length ? extra : ["Không có thỏa thuận khác."] },
    {
      heading: "Điều 11. Giải quyết tranh chấp",
      paragraphs: [
        "Tranh chấp phát sinh được giải quyết trước hết bằng thương lượng, hòa giải; không thành thì một bên có quyền yêu cầu Tòa án nhân dân có thẩm quyền nơi có nhà ở giải quyết.",
      ],
    },
    {
      heading: "Điều 12. Hiệu lực của hợp đồng",
      paragraphs: [
        `Hợp đồng có hiệu lực kể từ ngày hai bên ký (khoản 2 Điều 164 ${LEGAL_RULES.housingLaw}) và không bắt buộc công chứng, chứng thực.`,
        `Mỗi bên có thể ký bằng tài khoản Homi (chữ ký điện tử theo ${LEGAL_RULES.eTransactionLaw}) hoặc ký tay trên bản in. Văn bản có mã băm nội dung; bản in và bản trên hệ thống có giá trị như nhau.`,
        "Trường hợp ký trên bản giấy, hợp đồng lập thành 02 bản có giá trị như nhau, mỗi bên giữ 01 bản.",
      ],
    },
  ];

  return {
    template: CONTRACT_TEMPLATE,
    kind: "contract",
    title: "HỢP ĐỒNG THUÊ NHÀ Ở (PHÒNG TRỌ)",
    contractNo: c.contractNo,
    place: p.province,
    issuedOn: input.issuedOn,
    parties: parties(input),
    sections,
    legalBasis: [
      LEGAL_RULES.housingLaw,
      LEGAL_RULES.civilCode,
      LEGAL_RULES.residenceLaw,
      LEGAL_RULES.fireLaw,
      LEGAL_RULES.dataLaw,
      LEGAL_RULES.eTransactionLaw,
    ],
    disclaimer: LEGAL_DISCLAIMER,
  };
}
