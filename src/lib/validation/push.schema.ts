import { z } from "zod";

export const pushSubscribeSchema = z.object({
  endpoint: z.string().url("Bildirim adresi geçersiz.").max(2000),
  keys: z.object({
    p256dh: z.string().min(8, "Bildirim anahtarı eksik.").max(200),
    auth: z.string().min(8, "Bildirim anahtarı eksik.").max(200),
  }),
});
