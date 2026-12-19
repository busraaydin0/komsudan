import { fail, ok } from "@/lib/http/response";
import { parseBody } from "@/lib/validation/parse";
import { requireAuth } from "@/lib/auth/middleware";
import { getMyCapacitySettings, saveMyCapacitySettings } from "@/lib/services/providerCapacityService";
import { z } from "zod";
import { MAX_UNITS_PER_ORDER } from "@/lib/laundryModel";

export const dynamic = "force-dynamic";

const capacitySchema = z
  .object({
    halfUnitsPerDay: z
      .number("Günlük makine sayısını yaz.")
      .int("Makine sayısı yarımlık adımlarla olmalı.")
      .min(2, "Günlük kapasite en az 1 makine.")
      .max(24, "Günlük kapasite en fazla 12 makine."),
    workingDays: z
      .array(z.number().int().min(1, "Geçersiz gün.").max(7, "Geçersiz gün."), "Çalışma günlerini seç.")
      .min(1, "En az bir çalışma günü seç."),
    maxUnitsPerOrder: z
      .number("Tek sipariş üst sınırını seç.")
      .int("Tek sipariş üst sınırı yarımlık adımlarla olmalı.")
      .min(1, "Tek sipariş üst sınırı en az ½ makine.")
      .max(MAX_UNITS_PER_ORDER, "Tek sipariş üst sınırı en fazla 5 makine."),
    expressQuota: z
      .number("Acil kontenjanı yaz.")
      .int("Acil kontenjan yarımlık adımlarla olmalı.")
      .min(0, "Acil kontenjan negatif olamaz.")
      .optional(),
    express: z.boolean("Acil teslim açık/kapalı olmalı.").optional(),
  })
  .superRefine((val, ctx) => {
    if (val.expressQuota != null && val.expressQuota > val.halfUnitsPerDay) {
      ctx.addIssue({
        code: "custom",
        path: ["expressQuota"],
        message: "Acil kontenjan günlük makine kapasitesini aşamaz.",
      });
    }
  });

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req, "provider");
    return ok({ capacity: getMyCapacitySettings(user) });
  } catch (e) {
    return fail(e);
  }
}

export async function PUT(req: Request) {
  try {
    const user = await requireAuth(req, "provider");
    const body = await parseBody(req, capacitySchema);
    return ok({ capacity: saveMyCapacitySettings(user, body) });
  } catch (e) {
    return fail(e);
  }
}
