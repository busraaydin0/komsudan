import { z } from "zod";
import { LAUNDRY_SIZES } from "@/lib/laundryModel";

const addonSchema = z.object({
  addon: z.enum(["yorgan", "battaniye"]),
  variant: z.enum(["tek", "cift"]),
  qty: z.number().int().min(0).max(8),
});

/** Aynı (ek, varyant) iki satır gönderilemez: fiyat toplar ama onay kontrolü ilk satıra bakıyordu. */
const addonListSchema = z.array(addonSchema).superRefine((lines, ctx) => {
  const seen = new Set<string>();
  for (const [i, a] of lines.entries()) {
    const key = `${a.addon}:${a.variant}`;
    if (seen.has(key)) {
      ctx.addIssue({
        code: "custom",
        path: [i],
        message: "Aynı ek birden fazla satırda olamaz; adedi tek satırda yaz.",
      });
    }
    seen.add(key);
  }
});

export const createOrderSchema = z.object({
  providerId: z.string().min(1, "Hizmet veren gerekli."),
  packageId: z.enum(["yikama", "katlama", "tam"]).optional(),
  size: z.enum(LAUNDRY_SIZES),
  addons: addonListSchema.optional().default([]),
  drop: z.literal("kapi").optional().default("kapi"),
  pickup: z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    windowStart: z.string().regex(/^\d{2}:\d{2}$/),
    windowEnd: z.string().regex(/^\d{2}:\d{2}$/),
  }),
  delivery: z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    windowStart: z.string().regex(/^\d{2}:\d{2}$/),
    windowEnd: z.string().regex(/^\d{2}:\d{2}$/),
  }),
  note: z.string().max(500).optional().default(""),
  express: z.boolean().optional().default(false),
});

export const patchOrderSchema = z.object({
  action: z.enum(["accept", "reject", "advance", "deliver", "cancel"]),
  code: z.string().optional(),
  /** Veren reddi: kabul edilmiş siparişte zorunlu (en az 3 karakter). */
  reason: z.string().trim().max(300, "Gerekçe en fazla 300 karakter.").optional(),
});

export const pickupConfirmSchema = z.object({
  confirmedSize: z.enum(LAUNDRY_SIZES),
  addons: addonListSchema.default([]),
  colorGroups: z.number().int().min(1).max(3),
});

export const priceChangeSchema = z.object({
  action: z.enum(["approve", "reject"]),
});

export const deliveryOverrideSchema = z.object({
  photoId: z.string().min(1),
  lat: z.number().optional(),
  lng: z.number().optional(),
  note: z.string().min(3).max(500),
});

export const deliveryOverrideResolveSchema = z.object({
  approve: z.boolean(),
  reason: z.string().min(3).max(500),
});

