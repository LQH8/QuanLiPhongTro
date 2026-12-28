import { z } from "zod";

/**
 * Vietnamese wording for every rule that does not bring its own message (Zod's built-in text is English and technical).
 * A message written in a schema still wins. `customError` rather than `localeError`: Zod sets its English locale when it
 * loads, so a second copy of the library in another bundle would overwrite the latter.
 */
const REQUIRED = "Vui lòng nhập thông tin này";
const INVALID = "Giá trị không hợp lệ";

const isBlank = (v: unknown) => v === undefined || v === null || v === "" || (typeof v === "number" && Number.isNaN(v));

function defaultMessage(issue: z.core.$ZodRawIssue): string {
  switch (issue.code) {
    case "invalid_type":
      if (isBlank(issue.input)) return REQUIRED;
      if (issue.expected === "int") return "Vui lòng nhập số nguyên";
      return issue.expected === "number" ? "Vui lòng nhập số" : INVALID;
    case "invalid_value":
      return "Vui lòng chọn một mục trong danh sách";
    case "too_small":
      if (issue.origin === "string") return Number(issue.minimum) <= 1 ? REQUIRED : `Cần ít nhất ${issue.minimum} ký tự`;
      if (issue.origin === "array" || issue.origin === "set") return `Chọn ít nhất ${issue.minimum} mục`;
      if (issue.origin === "number" || issue.origin === "int") return issue.inclusive === false ? `Phải lớn hơn ${issue.minimum}` : `Phải từ ${issue.minimum} trở lên`;
      return INVALID;
    case "too_big":
      if (issue.origin === "string") return `Tối đa ${issue.maximum} ký tự`;
      if (issue.origin === "array" || issue.origin === "set") return `Chọn tối đa ${issue.maximum} mục`;
      if (issue.origin === "number" || issue.origin === "int") return issue.inclusive === false ? `Phải nhỏ hơn ${issue.maximum}` : `Không được lớn hơn ${issue.maximum}`;
      return INVALID;
    case "invalid_format":
      return isBlank(issue.input) ? REQUIRED : "Chưa đúng định dạng";
    default:
      return INVALID;
  }
}

z.config({ customError: defaultMessage });
