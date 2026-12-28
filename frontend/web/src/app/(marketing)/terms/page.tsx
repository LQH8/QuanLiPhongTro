import Link from "next/link";
import { LegalContact, LegalPage, type LegalSection } from "@/components/marketing/legal-page";

export const metadata = { title: "Điều khoản sử dụng", description: "Điều khoản khi dùng Homi để quản lý nhà trọ hoặc xem phòng đang thuê." };

const sections: LegalSection[] = [
  {
    id: "dich-vu",
    title: "Homi là gì",
    body: (
      <>
        <p>Homi là phần mềm giúp chủ nhà quản lý phòng, hợp đồng, điện nước, hóa đơn và sửa chữa, đồng thời cho người thuê xem phòng và hóa đơn của mình.</p>
        <p>Homi không phải là một bên trong hợp đồng thuê. Chủ nhà và người thuê tự chịu trách nhiệm về thỏa thuận với nhau.</p>
      </>
    ),
  },
  {
    id: "tai-khoan",
    title: "Tài khoản",
    body: (
      <ul>
        <li>Bạn cung cấp thông tin đúng khi đăng ký và giữ kín mật khẩu.</li>
        <li>Chủ nhà quyết định ai được làm quản lý, nhân viên và người đó xem được phần nào. Khi một người nghỉ việc, chủ nhà cần khóa quyền của họ.</li>
        <li>Báo ngay cho chủ nhà hoặc Homi khi nghi ngờ người khác dùng tài khoản của bạn.</li>
      </ul>
    ),
  },
  {
    id: "chu-nha",
    title: "Trách nhiệm của chủ nhà",
    body: (
      <ul>
        <li>Nhập đúng giá thuê, đơn giá điện nước, chỉ số và kiểm tra hóa đơn trước khi phát hành.</li>
        <li>Chỉ nhập thông tin người thuê khi có lý do phù hợp với việc cho thuê, và có sự đồng ý của họ khi pháp luật yêu cầu.</li>
        <li>Tự thực hiện nghĩa vụ về đăng ký kinh doanh, thuế, tạm trú, phòng cháy chữa cháy. Phần nhắc việc và ước tính trong Homi chỉ để tham khảo.</li>
      </ul>
    ),
  },
  {
    id: "nguoi-thue",
    title: "Trách nhiệm của người thuê",
    body: (
      <ul>
        <li>Kiểm tra hóa đơn, hợp đồng trước khi thanh toán hoặc ký, và báo chủ nhà khi thấy sai.</li>
        <li>Gửi yêu cầu sửa chữa đúng sự thật; ảnh gửi kèm không chứa nội dung vi phạm pháp luật.</li>
      </ul>
    ),
  },
  {
    id: "thanh-toan",
    title: "Tiền thuê và thanh toán",
    body: (
      <>
        <p>Tiền chuyển khoản đi thẳng vào tài khoản ngân hàng của chủ nhà. Homi không giữ tiền của bạn. Mã QR chỉ điền sẵn số tài khoản, số tiền và nội dung.</p>
        <p>Khi chủ nhà bật đối soát tự động, Homi ghi nhận khoản chuyển theo thông báo giao dịch từ dịch vụ SePay. Khoản chưa khớp sẽ do chủ nhà xử lý. Việc hoàn tiền do chủ nhà và người thuê thỏa thuận.</p>
      </>
    ),
  },
  {
    id: "ky-hop-dong",
    title: "Hợp đồng và chữ ký trên Homi",
    body: (
      <p>
        Chữ ký vẽ trên Homi là chữ ký điện tử thông thường, có lưu người ký, thời điểm và mã kiểm tra của văn bản. Đây không phải chữ ký số. Nếu hai
        bên cần giá trị chứng cứ cao hơn, hãy in và ký tay thêm một bản. Mẫu hợp đồng là bản soạn sẵn, không thay cho tư vấn pháp lý.
      </p>
    ),
  },
  {
    id: "tro-ly-ai",
    title: "Trợ lý AI và đọc đồng hồ tự động",
    body: <p>Câu trả lời của trợ lý và số đọc từ ảnh có thể sai. Bạn cần kiểm tra lại trước khi dùng để tính tiền hoặc ra quyết định. Trợ lý không tự sửa dữ liệu.</p>,
  },
  {
    id: "khong-duoc-lam",
    title: "Những việc không được làm",
    body: (
      <ul>
        <li>Truy cập dữ liệu của người khác, dò mật khẩu hoặc làm gián đoạn hệ thống.</li>
        <li>Dùng Homi để lừa đảo, đăng phòng không có thật hoặc thu tiền trái pháp luật.</li>
      </ul>
    ),
  },
  {
    id: "goi-va-khoa",
    title: "Gói dịch vụ, tạm khóa và ngừng dùng",
    body: (
      <>
        <p>Mỗi gói có giới hạn riêng về số phòng, khu trọ, nhân viên và số câu hỏi trợ lý AI, ghi ở trang chủ và trong mục Gói dịch vụ.</p>
        <p>Homi có thể tạm khóa tài khoản chủ nhà khi có dấu hiệu vi phạm. Khi đó người thuê vẫn xem được hóa đơn của mình, và chủ nhà xem được lý do.</p>
      </>
    ),
  },
  {
    id: "gioi-han",
    title: "Giới hạn trách nhiệm",
    body: <p>Homi cố gắng giữ dịch vụ hoạt động ổn định nhưng không cam kết không bao giờ gián đoạn. Bạn nên tự lưu bản sao hợp đồng và hóa đơn quan trọng. Điều này không loại trừ những trách nhiệm mà pháp luật không cho phép loại trừ.</p>,
  },
  {
    id: "thay-doi",
    title: "Thay đổi điều khoản và liên hệ",
    body: (
      <>
        <p>Khi điều khoản thay đổi, ngày cập nhật ở đầu trang sẽ thay đổi theo.</p>
        <p>
          Cách Homi xử lý thông tin cá nhân nằm ở <Link href="/privacy">chính sách dữ liệu cá nhân</Link>.
        </p>
        <LegalContact />
      </>
    ),
  },
];

export default function TermsPage() {
  return (
    <LegalPage
      title="Điều khoản sử dụng"
      updated="26/12/2026"
      intro="Khi tạo tài khoản Homi, bạn đồng ý với các điều dưới đây. Trang này viết ngắn và dùng từ thường ngày để ai cũng đọc được."
      sections={sections}
      other={{ href: "/privacy", label: "Chính sách dữ liệu" }}
    />
  );
}
