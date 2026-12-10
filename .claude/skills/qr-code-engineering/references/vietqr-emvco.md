# VietQR (EMVCo) Payload — SmartHost AI

> Cấu trúc dưới đây theo chuẩn EMVCo Merchant-Presented QR và đặc tả VietQR của Napas cho dịch vụ chuyển nhanh tới
> tài khoản. **Xác minh với tài liệu chính thức Napas/VietQR** và bằng cách quét thử với app ngân hàng trước khi
> phát hành. BIN ngân hàng lấy từ danh sách chính thức (ví dụ API danh sách ngân hàng của vietqr.io — xác minh).

## Cấu trúc TLV
Mỗi trường: `ID` (2 số) + `LENGTH` (2 số, số ký tự của value) + `VALUE`.

| ID | Tên | Giá trị SmartHost |
|---|---|---|
| `00` | Payload Format Indicator | `01` |
| `01` | Point of Initiation Method | `11` = static (không số tiền), `12` = dynamic (có số tiền) |
| `38` | Merchant Account Information (VietQR) | template con bên dưới |
| `38.00` | GUID | `A000000727` (Napas) |
| `38.01` | Beneficiary organization | template con: `00` = BIN ngân hàng (6 số), `01` = số tài khoản |
| `38.02` | Service code | `QRIBFTTA` (chuyển tới tài khoản); `QRIBFTTC` (tới số thẻ — không dùng) |
| `53` | Transaction Currency | `704` (VND) |
| `54` | Transaction Amount | số nguyên VND, không dấu phân cách, ví dụ `3500000` (bỏ trường khi static) |
| `58` | Country Code | `VN` |
| `62` | Additional Data Field | template con: `08` = Purpose of transaction (nội dung chuyển khoản) |
| `63` | CRC | 4 ký tự hex in hoa, CRC16-CCITT-FALSE trên toàn chuỗi trước đó + `"6304"` |

Thứ tự trường: tăng dần theo ID như bảng trên; `63` luôn cuối.

## Implementation (TypeScript, thuần — không I/O)
```ts
// frontend/web/src/lib/qr/crc16.ts
/** CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF, không reflect, xorout 0. Check value("123456789") = 29B1 */
export function crc16ccitt(input: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(input)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
```
```ts
// frontend/web/src/lib/qr/vietqr.ts
import { crc16ccitt } from './crc16';
import { toQrAscii } from './ascii';

export function tlv(id: string, value: string): string {
  if (!/^\d{2}$/.test(id)) throw new Error(`Invalid TLV id: ${id}`);
  if (value.length === 0 || value.length > 99) throw new Error(`Invalid TLV length for ${id}`);
  if (!/^[\x20-\x7E]*$/.test(value)) throw new Error(`Non-ASCII value for ${id}`);
  return id + String(value.length).padStart(2, '0') + value;
}

export type VietQrInput = {
  bankBin: string;      // 6 chữ số, ví dụ '970436'
  accountNo: string;    // chỉ chữ số
  amount?: number;      // VND nguyên dương; bỏ trống = QR tĩnh
  purpose?: string;     // sẽ được chuẩn hóa ASCII, ≤ 25 ký tự
};

export function buildVietQrPayload({ bankBin, accountNo, amount, purpose }: VietQrInput): string {
  if (!/^\d{6}$/.test(bankBin)) throw new Error('bankBin must be 6 digits');
  if (!/^\d{4,19}$/.test(accountNo)) throw new Error('accountNo must be 4–19 digits');
  if (amount !== undefined && !(Number.isSafeInteger(amount) && amount > 0)) {
    throw new Error('amount must be a positive integer (VND)');
  }

  const beneficiary = tlv('00', bankBin) + tlv('01', accountNo);
  const merchantInfo = tlv('00', 'A000000727') + tlv('01', beneficiary) + tlv('02', 'QRIBFTTA');
  const cleanPurpose = purpose ? toQrAscii(purpose) : '';

  let payload =
    tlv('00', '01') +
    tlv('01', amount ? '12' : '11') +
    tlv('38', merchantInfo) +
    tlv('53', '704') +
    (amount ? tlv('54', String(amount)) : '') +
    tlv('58', 'VN') +
    (cleanPurpose ? tlv('62', tlv('08', cleanPurpose)) : '');

  payload += '6304';
  return payload + crc16ccitt(payload);
}

/** Parser TLV đơn giản — dùng trong test và debug. */
export function parseTlv(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  let i = 0;
  while (i < s.length) {
    const id = s.slice(i, i + 2);
    const len = Number(s.slice(i + 2, i + 4));
    out[id] = s.slice(i + 4, i + 4 + len);
    i += 4 + len;
  }
  return out;
}
```
(`toQrAscii` ở `frontend/web/src/lib/qr/ascii.ts` — xem SKILL.md.)

## Test vector
Tính bằng chính implementation trên (Node), dùng để chống hồi quy — **không** thay thế việc quét thử bằng app ngân hàng.

- `crc16ccitt('123456789')` → `29B1` (check value chuẩn của CRC-16/CCITT-FALSE).
- Input: `{ bankBin: '970436', accountNo: '0011001234567', amount: 3500000, purpose: 'SH7K2Q9MXA' }`
- Output:
```
00020101021238570010A00000072701270006970436011300110012345670208QRIBFTTA5303704540735000005802VN62140810SH7K2Q9MXA630422BF
```
Phân tích: `000201` · `010212` · `3857…` (GUID + `0127` beneficiary {`0006970436`, `01130011001234567`} + `0208QRIBFTTA`) ·
`5303704` · `54073500000` · `5802VN` · `6214` (`0810SH7K2Q9MXA`) · `6304` + `22BF`.

```ts
// frontend/web/src/lib/qr/vietqr.test.ts
import { describe, expect, it } from 'vitest';
import { crc16ccitt } from './crc16';
import { buildVietQrPayload, parseTlv } from './vietqr';

describe('vietqr', () => {
  it('crc check value', () => expect(crc16ccitt('123456789')).toBe('29B1'));
  it('builds dynamic payload', () => {
    const p = buildVietQrPayload({ bankBin: '970436', accountNo: '0011001234567', amount: 3500000, purpose: 'SH7K2Q9MXA' });
    expect(p).toBe('00020101021238570010A00000072701270006970436011300110012345670208QRIBFTTA5303704540735000005802VN62140810SH7K2Q9MXA630422BF');
    const f = parseTlv(p);
    expect(f['54']).toBe('3500000');
    expect(crc16ccitt(p.slice(0, -4))).toBe(f['63']);
  });
  it('rejects decimal amount', () =>
    expect(() => buildVietQrPayload({ bankBin: '970436', accountNo: '123456', amount: 10.5 })).toThrow());
});
```

## Debug khi app ngân hàng không đọc được
1. `parseTlv` payload → kiểm tra từng trường và độ dài.
2. Tính lại CRC trên `payload.slice(0, -4)` → so với 4 ký tự cuối.
3. So với payload của QR sinh từ dịch vụ uy tín (ví dụ quick link img.vietqr.io) cùng tham số — decode ảnh đó bằng app
   đọc QR và diff chuỗi.
4. Kiểm tra BIN đúng ngân hàng của tài khoản; số tài khoản không có khoảng trắng.
5. Kiểm tra ảnh: quiet zone, độ phân giải, nền trắng.
