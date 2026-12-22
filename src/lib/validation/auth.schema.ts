import { z } from "zod";

export { parseBody } from "./parse";

export const phoneSchema = z.object({
  phone: z.string().min(1, "Cep telefonu gerekli."),
});

export const otpVerifySchema = z.object({
  phone: z.string().min(1, "Cep telefonu gerekli."),
  code: z.string().min(4, "SMS kodu gerekli."),
  acceptTerms: z.boolean().optional(),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(16).optional(),
});

export const mePatchSchema = z.object({
  fullName: z.string().max(200, "Ad soyad çok uzun.").optional(),
  name: z.string().max(200, "Ad soyad çok uzun.").optional(),
});

/** Hesap silme: kullanılabilir bakiyeden açıkça vazgeçme onayı. */
export const meDeleteSchema = z.object({
  forfeitBalance: z.boolean().optional(),
});

/** Hesap/kimlik: rol kabul edilmez, strip. */
export const accountPatchSchema = z.object({
  name: z.string().max(200, "Ad soyad çok uzun.").optional(),
  identity: z.boolean().optional(),
});

export const passkeyBodySchema = z.object({
  credentialId: z.string().min(1).max(512).optional(),
  assert: z.boolean().optional(),
});

/** Cihaz kilidi yedeği: SMS kodu iste ({}) veya kodu doğrula ({ code }). */
export const deviceSmsSchema = z.object({
  code: z.string().max(12).optional(),
});
