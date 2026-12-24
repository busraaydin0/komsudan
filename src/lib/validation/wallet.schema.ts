import { z } from "zod";
import { ibanError } from "./iban";
import { personNameError } from "./personName";
import { PAYOUT_METHODS, TOPUP_METHODS, type PayoutMethodId, type TopupMethodId } from "@/lib/walletMethods";

const methodIds = TOPUP_METHODS.map((m) => m.id) as [TopupMethodId, ...TopupMethodId[]];
const payoutMethodIds = PAYOUT_METHODS.map((m) => m.id) as [PayoutMethodId, ...PayoutMethodId[]];

export const walletTopupSchema = z.object({
  method: z.enum(methodIds, { error: "Yükleme yöntemi seç." }),
  amount: z
    .number({ error: "Tutar gerekli." })
    .int("Tam lira yaz.")
    .min(50, "En az 50 ₺ yüklenebilir.")
    .max(10000, "Tek seferde en fazla 10.000 ₺."),
});

const payoutAmount = z
  .number({ error: "Tutar gerekli." })
  .int("Tam lira yaz.")
  .positive("Çekilecek tutar 0 ₺’den büyük olmalı.")
  .max(100000, "Tek seferde en fazla 100.000 ₺.");

/** Çekim (simülasyon): IBAN + hesap sahibi veya Papara numarası zorunlu. */
export const walletPayoutSchema = z
  .object({
    method: z.enum(payoutMethodIds, { error: "Çekim yöntemi seç." }),
    amount: payoutAmount,
    iban: z.string().max(40).optional(),
    holder: z.string().max(200).optional(),
    paparaNo: z.string().max(20).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.method === "iban") {
      const ibanMsg = ibanError(v.iban ?? "");
      if (ibanMsg) ctx.addIssue({ code: "custom", message: ibanMsg, path: ["iban"] });
      const holderMsg = personNameError(v.holder ?? "");
      if (holderMsg) {
        ctx.addIssue({ code: "custom", message: `Hesap sahibi: ${holderMsg}`, path: ["holder"] });
      }
    }
    if (v.method === "papara" && !/^\d{10}$/.test((v.paparaNo ?? "").replace(/\s+/g, ""))) {
      ctx.addIssue({ code: "custom", message: "Papara numarası 10 rakam olmalı.", path: ["paparaNo"] });
    }
  });
