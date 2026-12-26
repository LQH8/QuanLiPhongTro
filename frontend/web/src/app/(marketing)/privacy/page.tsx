import Link from "next/link";
import { LegalContact, LegalPage, type LegalSection } from "@/components/marketing/legal-page";

export const metadata = { title: "Chính sách dữ liệu cá nhân", description: "Homi lưu thông tin gì, để làm gì, ai xem được và quyền của bạn." };

/* Every statement here describes what the code does today; facts and sources: docs/LEGAL_COMPLIANCE.md §2. */
const sections: LegalSection[] = [
  {
    id: "du-lieu",
    title: "Homi lưu thông tin gì",
    body: (
      <ul>
        <li><strong>Tài khoản:</strong> họ tên, email, số điện thoại. Mật khẩu được lưu dưới dạng mã hóa một chiều, không ai đọc lại được.</li>
        <li><strong>Người thuê:</strong> họ tên, điện thoại, ngày sinh, địa chỉ, phòng, hợp đồng, tình trạng khai báo tạm trú do chủ nhà nhập.</li>
        <li><strong>CCCD:</strong> chỉ lưu 4 số cuối và một mã dùng để đối chiếu, khi có đồng ý. Hồ sơ người thuê không có số CCCD đầy đủ.</li>
        <li><strong>Giấy tờ tải lên:</strong> giấy tờ xác minh và mã số thuế của chủ nhà, bản chụp hợp đồng đã ký. Ảnh giấy tờ có thể chứa đủ số CCCD, nên chỉ người có quyền mới mở được.</li>
        <li><strong>Hóa đơn và thanh toán:</strong> số tiền, chỉ số điện nước, thông tin giao dịch chuyển khoản.</li>
        <li><strong>Ảnh và chữ ký:</strong> ảnh đồng hồ, ảnh sự cố, ảnh bàn giao phòng, chữ ký trên hợp đồng và biên bản.</li>
        <li><strong>Người hẹn xem phòng:</strong> tên, số điện thoại, giờ muốn xem.</li>
        <li><strong>Thiết bị nhận thông báo:</strong> địa chỉ nhận thông báo của trình duyệt, khi bạn bật. Tắt thông báo, đăng xuất hoặc đặt lại mật khẩu thì địa chỉ này bị xóa.</li>
        <li><strong>Nhật ký:</strong> ai đã làm gì, lúc nào, địa chỉ mạng và loại trình duyệt, để tra lại khi có tranh chấp hoặc sự cố.</li>
      </ul>
    ),
  },
  {
    id: "muc-dich",
    title: "Dùng để làm gì",
    body: (
      <>
        <p>Để lập và thực hiện hợp đồng thuê, tính tiền, thu tiền, sửa chữa, gửi thông báo và giữ an toàn cho tài khoản.</p>
        <p>Homi không bán thông tin của bạn, không dùng để quảng cáo và không gắn công cụ theo dõi hành vi.</p>
      </>
    ),
  },
  {
    id: "ai-xem",
    title: "Ai xem được",
    body: (
      <ul>
        <li>Chủ nhà và quản lý của khu trọ xem dữ liệu của khu mình. Chủ nhà khác không xem được.</li>
        <li>Nhân viên chỉ xem phần được giao.</li>
        <li>Người thuê chỉ xem phòng, hợp đồng, hóa đơn của mình và chỉ số trong thời gian mình ở.</li>
        <li>Quản trị Homi xem thông tin cần cho việc vận hành và hỗ trợ.</li>
      </ul>
    ),
  },
  {
    id: "ben-thu-ba",
    title: "Dịch vụ bên ngoài và chuyển dữ liệu ra nước ngoài",
    body: (
      <>
        <p>Homi dùng các dịch vụ sau, một số đặt máy chủ ngoài Việt Nam:</p>
        <ul>
          <li><strong>Supabase:</strong> lưu cơ sở dữ liệu, tài khoản và ảnh.</li>
          <li><strong>Vercel:</strong> chạy trang web.</li>
          <li><strong>Google Gemini hoặc Anthropic Claude:</strong> trả lời câu hỏi cho trợ lý AI và đọc số từ ảnh đồng hồ. Khi chủ nhà hỏi trợ lý, câu hỏi và dữ liệu cần để trả lời, có thể gồm tên người thuê, số phòng và số tiền nợ, được gửi tới dịch vụ này.</li>
          <li><strong>SePay:</strong> báo giao dịch chuyển khoản vào tài khoản của chủ nhà, khi chủ nhà bật.</li>
          <li><strong>Google, Apple, Mozilla hoặc Microsoft (tùy trình duyệt):</strong> chuyển thông báo tới thiết bị của bạn, chỉ khi bạn bấm bật. Nội dung được mã hóa, các dịch vụ này không đọc được.</li>
          <li><strong>Expo, cùng Google hoặc Apple (ứng dụng điện thoại Homi):</strong> chuyển thông báo tới ứng dụng, chỉ khi bạn bấm bật. Homi chỉ gửi tiêu đề chung, không kèm số tiền hay tên người; chi tiết chỉ hiện khi bạn mở ứng dụng.</li>
        </ul>
      </>
    ),
  },
  {
    id: "luu-bao-lau",
    title: "Lưu bao lâu",
    body: (
      <ul>
        <li>Hợp đồng, hóa đơn và thanh toán không bị xóa, vì cần để đối chiếu. Hóa đơn sai được hủy và vẫn giữ lại vết.</li>
        <li>Thông tin người hẹn xem phòng tự xóa sau 180 ngày.</li>
        <li>Khi bạn rút đồng ý về CCCD, mã đối chiếu và 4 số cuối bị xóa khỏi hồ sơ. Hợp đồng đã lập và nhật ký trước đó vẫn giữ 4 số cuối.</li>
      </ul>
    ),
  },
  {
    id: "bao-ve",
    title: "Bảo vệ thế nào",
    body: <p>Kết nối tới Homi được mã hóa. Quyền xem được kiểm tra ngay trong cơ sở dữ liệu cho từng dòng dữ liệu. Ảnh nằm ở kho riêng tư, chỉ mở được bằng liên kết tạm thời. Không có hệ thống nào an toàn tuyệt đối; khi xảy ra sự cố lộ dữ liệu, người bị ảnh hưởng sẽ được thông báo theo quy định.</p>,
  },
  {
    id: "quyen",
    title: "Quyền của bạn",
    body: (
      <>
        <p>Theo Luật Bảo vệ dữ liệu cá nhân, bạn có quyền biết, xem, sửa, yêu cầu xóa, hạn chế xử lý, rút lại đồng ý và khiếu nại.</p>
        <ul>
          <li>Người thuê tải toàn bộ dữ liệu của mình và rút đồng ý về CCCD ở mục <Link href="/portal/profile">Hồ sơ</Link> sau khi đăng nhập.</li>
          <li>Thông tin sai trong hồ sơ thuê: nhờ chủ nhà sửa, vì chủ nhà là người nhập.</li>
          <li>Yêu cầu xóa có thể không áp dụng cho hợp đồng, hóa đơn mà pháp luật buộc phải giữ.</li>
        </ul>
      </>
    ),
  },
  {
    id: "cookie",
    title: "Cookie",
    body: <p>Homi chỉ dùng cookie để giữ bạn đăng nhập và nhớ lựa chọn như nơi làm việc, giao diện sáng tối. Không có cookie quảng cáo.</p>,
  },
  {
    id: "lien-he",
    title: "Liên hệ",
    body: (
      <>
        <LegalContact />
        <p>
          Xem thêm <Link href="/terms">điều khoản sử dụng</Link>.
        </p>
      </>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Chính sách dữ liệu cá nhân"
      updated="26/12/2026"
      intro="Trang này nói rõ Homi lưu thông tin gì về bạn, để làm gì, ai xem được và bạn có quyền gì."
      sections={sections}
      other={{ href: "/terms", label: "Điều khoản sử dụng" }}
    />
  );
}
