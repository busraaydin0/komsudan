import { z } from "zod";
import { REPORT_REASONS } from "@/lib/userControls";

export const providerIdSchema = z.object({
  providerId: z.string().trim().min(1, "Hizmet veren gerekli.").max(80),
});

export const providerReportSchema = providerIdSchema.extend({
  reason: z.enum(REPORT_REASONS, { message: "Bir neden seç." }),
  note: z.string().max(500, "Not en fazla 500 karakter.").optional(),
});

export const reportStatusSchema = z.object({
  id: z.string().trim().min(1).max(80),
  status: z.enum(["open", "reviewed", "dismissed"]),
});

export const notificationPrefsSchema = z
  .object({
    orderUpdates: z.boolean(),
    messages: z.boolean(),
    reminders: z.boolean(),
    marketing: z.boolean(),
  })
  .partial();

export const phoneChangeRequestSchema = z.object({
  phone: z.string().min(1, "Yeni numara gerekli."),
});

export const phoneChangeVerifySchema = z.object({
  phone: z.string().min(1, "Yeni numara gerekli."),
  code: z.string().min(4, "SMS kodu gerekli."),
});
