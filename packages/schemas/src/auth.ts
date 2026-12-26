import { z } from "zod";
import { emailSchema, nonEmpty, vnPhoneSchema } from "./common";

export const passwordSchema = z
  .string()
  .min(8, "Mật khẩu tối thiểu 8 ký tự")
  .max(72, "Mật khẩu tối đa 72 ký tự")
  .regex(/[A-Za-z]/, "Mật khẩu cần có chữ cái")
  .regex(/\d/, "Mật khẩu cần có chữ số");

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Nhập mật khẩu"),
});
export type SignInInput = z.infer<typeof signInSchema>;

export const signUpSchema = z
  .object({
    fullName: nonEmpty("Họ tên", 120),
    email: emailSchema,
    phone: vnPhoneSchema,
    password: passwordSchema,
    confirmPassword: z.string(),
    /**
     * A request only — the DB trigger (private.handle_new_user) grants OWNER or TENANT and nothing else.
     * "EMPLOYEE" = an invited manager/staff: the account starts with NO role; MANAGER/STAFF is granted only when the
     * person accepts the owner's invitation (accept_employee_invite), never from sign-up metadata.
     */
    accountType: z.enum(["OWNER", "TENANT", "EMPLOYEE"]),
    acceptTerms: z.literal(true, { message: "Bạn cần đồng ý điều khoản sử dụng" }),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "Mật khẩu xác nhận không khớp",
  });
export type SignUpInput = z.infer<typeof signUpSchema>;

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z
  .object({ password: passwordSchema, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, { path: ["confirmPassword"], message: "Mật khẩu xác nhận không khớp" });
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
