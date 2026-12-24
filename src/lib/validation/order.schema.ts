import { z } from "zod";
import { LAUNDRY_SIZES } from "@/lib/laundryModel";

const ymd = (field: string) =>
  z.string(`${field} gerekli.`).regex(/^\d{4}-\d{2}-\d{2}$/, `${field} YYYY-AA-GG biçiminde olmalı.`);
const hhmm = (field: string) =>
  z.string(`${field} gerekli.`).regex(/^\d{2}:\d{2}$/, `${field} SS:dd biçiminde olmalı.`);
const reasonText = (label: string) =>
  z
    .string(`${label} gerekli.`)
    .trim()
    .min(3, `${label} en az 3 karakter olmalı.`)
    .max(500, `${label} en fazla 500 karakter.`);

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
  handoff: z.enum(["provider_picks", "customer_drops"]).optional().default("provider_picks"),
  pickup: z.object(
    {
      date: ymd("Alım günü"),
      windowStart: hhmm("Alım saati"),
      windowEnd: hhmm("Alım saati"),
    },
    "Alım zamanını seç.",
  ),
  delivery: z.object(
    {
      date: ymd("Teslim günü"),
      windowStart: hhmm("Teslim saati"),
      windowEnd: hhmm("Teslim saati"),
    },
    "Teslim zamanını seç.",
  ),
  note: z.string().max(500, "Not en fazla 500 karakter.").optional().default(""),
  express: z.boolean().optional().default(false),
  address: z
    .string("Kapı adresini yaz.")
    .trim()
    .min(5, "Kapı adresini yaz (sokak, bina, daire).")
    .max(200, "Adres en fazla 200 karakter."),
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
  photoId: z.string("Teslim fotoğrafı gerekli.").min(1, "Teslim fotoğrafı gerekli."),
  lat: z.number().optional(),
  lng: z.number().optional(),
  note: reasonText("Açıklama"),
});

export const deliveryOverrideResolveSchema = z.object({
  approve: z.boolean(),
  reason: reasonText("Karar notu"),
});

