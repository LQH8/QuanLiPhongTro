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
    accountType: z.enum(["OWNER", "TENANT"]),
    acceptTerms: z.literal(true, { message: "Bạn cần đồng ý điều khoản sử dụng" }),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "Mật khẩu xác nhận không khớp",
  });
export type SignUpInput = z.infer<typeof signUpSchema>;

export const forgotPasswordSchema = z.object({ email: emailSchema });
