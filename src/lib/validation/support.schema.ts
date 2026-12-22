import { z } from "zod";

export const SUPPORT_TOPICS = ["siparis", "odeme", "hizmet_veren", "hesap", "kvkk", "diger"] as const;
export type SupportTopic = (typeof SUPPORT_TOPICS)[number];

export const supportRequestSchema = z.object({
  topic: z.enum(SUPPORT_TOPICS, { error: "Konu seç." }),
  message: z
    .string({ error: "Mesaj gerekli." })
    .trim()
    .min(10, "Mesaj en az 10 karakter olsun.")
    .max(1000, "Mesaj en fazla 1000 karakter."),
  orderCode: z
    .string()
    .trim()
    .max(20, "Sipariş kodu en fazla 20 karakter.")
    .regex(/^[A-Za-z0-9-]*$/, "Sipariş kodu yalnız harf, rakam ve tire içerir.")
    .optional(),
});
