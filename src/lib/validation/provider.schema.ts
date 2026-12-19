import { z } from "zod";
import { sizeOrderIssue, sizePriceIssue } from "@/lib/laundry/priceGrid";
import { STORED_LAUNDRY_SIZES } from "@/lib/laundryModel";

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Saat SS:dd biçiminde olmalı.");

const sizePrice = z.number({ error: "Fiyatı sayı olarak yaz (₺)." }).int("Fiyat tam sayı olmalı (₺).");

/**
 * Paket fiyatı = boy ızgarası (provider_prices). Orta boy zorunlu; küçük/büyük
 * gelmezse sunucu ortadan türetir. Aralık PLATFORM_SIZE_PRICE (pakete göre).
 */
const packagePriceSchema = z
  .object({
    id: z.enum(["yikama", "katlama", "tam"]),
    orta: sizePrice,
    kucuk: sizePrice.optional(),
    buyuk: sizePrice.optional(),
  })
  .superRefine((pack, ctx) => {
    for (const size of STORED_LAUNDRY_SIZES) {
      const value = pack[size];
      if (value === undefined) continue;
      const issue = sizePriceIssue(pack.id, size, value);
      if (issue) ctx.addIssue({ code: "custom", message: issue, path: [size] });
    }
    const order = sizeOrderIssue(pack.id, pack);
    if (order) ctx.addIssue({ code: "custom", message: order, path: ["orta"] });
  });

export const nearbyQuerySchema = z.object({
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  radius: z.number().positive().max(50).optional(),
});

export const profilePatchSchema = z.object({
  bio: z.string().max(500).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  neighborhood: z.string().max(80, "Mahalle en fazla 80 karakter.").optional(),
  hasDryer: z.boolean().optional(),
  dryingType: z.enum(["makine", "ip", "ikisi"]).optional(),
  status: z.enum(["active", "paused"]).optional(),
  express: z.boolean().optional(),
  drops: z.array(z.literal("kapi")).min(1).max(1).optional(),
  packages: z
    .array(
      packagePriceSchema,
    )
    .min(1, "En az bir paket seç.")
    .max(3)
    .optional(),
});

export const laundryOfferSchema = z.object({
  dryingType: z.enum(["makine", "ip", "ikisi"]),
  packages: z
    .array(
      packagePriceSchema,
    )
    .min(1, "En az bir paket seç.")
    .max(3),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  neighborhood: z.string("Mahalle gerekli.").trim().min(1, "Mahalle gerekli.").max(80, "Mahalle en fazla 80 karakter."),
});

export const serviceOfferSchema = z
  .object({
    categoryId: z.literal("camasir").optional(),
    dryingType: z.enum(["makine", "ip", "ikisi"]).optional(),
    packages: laundryOfferSchema.shape.packages.optional(),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    neighborhood: z.string("Mahalle gerekli.").trim().min(1, "Mahalle gerekli.").max(80, "Mahalle en fazla 80 karakter."),
  })
  .superRefine((val, ctx) => {
    if (!val.dryingType) {
      ctx.addIssue({ code: "custom", message: "Kurutma tipini seç.", path: ["dryingType"] });
    }
    if (!val.packages?.length) {
      ctx.addIssue({ code: "custom", message: "En az bir paket seç.", path: ["packages"] });
    }
  });

export const slotCreateSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  startTime: hhmm,
  endTime: hhmm,
  deliveryMode: z.enum(["door", "point", "both"]),
});

