/**
 * Boy fiyat ızgarası (provider_prices) — tek kaynak.
 * Müşteri listesi, veren profili, onboarding ve sunucu doğrulaması bu yardımcıları kullanır.
 */

import {
  PLATFORM_SIZE_PRICE,
  SIZE_LABELS,
  type StoredLaundrySize,
} from "@/lib/laundryModel";
import { LAUNDRY_PACKAGE_IDS, LAUNDRY_PACKAGES, type LaundryPackageId } from "@/lib/laundry/packages";
import { tl } from "@/lib/pricing";
import type { Provider } from "@/lib/types";

export type SizePriceSet = Record<StoredLaundrySize, number>;

/** Eski "parça fiyatı" (1–80 ₺) değerlerinin üst sınırı; platform orta boy alt sınırı bunun üstünde. */
const LEGACY_PIECE_MAX = 80;

export function packageTitle(id: LaundryPackageId): string {
  return LAUNDRY_PACKAGES.find((p) => p.id === id)?.title ?? id;
}

export function sizePriceBounds(id: LaundryPackageId, size: StoredLaundrySize) {
  return PLATFORM_SIZE_PRICE[id][size];
}

/** Alanın altında gösterilecek aralık metni: "160–520 ₺". */
export function sizePriceRangeLabel(id: LaundryPackageId, size: StoredLaundrySize): string {
  const b = sizePriceBounds(id, size);
  return `${b.min}–${b.max} ₺`;
}

/** Platform aralığı dışındaysa Türkçe hata; geçerliyse null. */
export function sizePriceIssue(
  id: LaundryPackageId,
  size: StoredLaundrySize,
  value: number | null | undefined,
): string | null {
  const label = `${packageTitle(id)} · ${SIZE_LABELS[size].title.toLocaleLowerCase("tr-TR")} boy`;
  if (value == null || !Number.isFinite(value) || !Number.isInteger(value)) {
    return `${label} için fiyat yaz (tam sayı ₺).`;
  }
  const b = sizePriceBounds(id, size);
  if (value < b.min || value > b.max) {
    return `${label} fiyatı ${b.min}–${b.max} ₺ arasında olmalı.`;
  }
  return null;
}

/** Küçük ≤ orta ≤ büyük değilse Türkçe hata. */
export function sizeOrderIssue(id: LaundryPackageId, prices: Partial<SizePriceSet>): string | null {
  const { kucuk, orta, buyuk } = prices;
  if (kucuk != null && orta != null && kucuk > orta) {
    return `${packageTitle(id)}: küçük boy orta boydan pahalı olamaz.`;
  }
  if (orta != null && buyuk != null && orta > buyuk) {
    return `${packageTitle(id)}: orta boy büyük boydan pahalı olamaz.`;
  }
  return null;
}

/** Yalnız seçili paketlerin orta boy fiyatı zorunlu. Kapalı paket sorulmaz. */
export function selectedOfferPriceIssue(
  offered: LaundryPackageId[],
  prices: Partial<Record<LaundryPackageId, string>>,
): string | null {
  if (offered.length === 0) return "En az bir paket seç.";
  for (const id of offered) {
    const issue = sizePriceIssue(id, "orta", parsePriceText(prices[id] ?? ""));
    if (issue) return issue;
  }
  return null;
}

/** Ham input metnini sayıya çevir; boş/geçersizse null (alan boşalınca 1'e atlamaz). */
export function parsePriceText(raw: string): number | null {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return null;
  return Number(digits);
}

/**
 * Orta boy fiyattan küçük/büyük varsayılanları (platform aralığına kırpılmış).
 * Eski kayıtlarda değer "parça fiyatı" (≤80 ₺) ise ×12 ile orta boya çevrilir.
 */
export function defaultSizePricesFromOrta(id: LaundryPackageId, ortaOrLegacy: number): SizePriceSet {
  const base =
    ortaOrLegacy <= LEGACY_PIECE_MAX
      ? Math.round(Math.max(8, ortaOrLegacy) * 12)
      : Math.round(ortaOrLegacy);
  const clamp = (n: number, size: StoredLaundrySize) => {
    const b = sizePriceBounds(id, size);
    return Math.min(b.max, Math.max(b.min, n));
  };
  return {
    kucuk: clamp(Math.round(base * 0.72), "kucuk"),
    orta: clamp(base, "orta"),
    buyuk: clamp(Math.round(base * 1.55), "buyuk"),
  };
}

/** İstekteki paket fiyatını tam ızgaraya çevir (eksik boylar ortadan türetilir). */
export function resolvePackageSizePrices(pack: {
  id: LaundryPackageId;
  orta: number;
  kucuk?: number;
  buyuk?: number;
}): SizePriceSet {
  const defaults = defaultSizePricesFromOrta(pack.id, pack.orta);
  return {
    kucuk: pack.kucuk ?? defaults.kucuk,
    orta: pack.orta,
    buyuk: pack.buyuk ?? defaults.buyuk,
  };
}

/**
 * Paketler arası tutarlılık (engellemez): yikama ≤ katlama ≤ tam (orta boy).
 * Yalnız açık paketler karşılaştırılır.
 */
export function packageOrderWarning(ortaByPackage: Partial<Record<LaundryPackageId, number | null>>): string | null {
  const open = LAUNDRY_PACKAGE_IDS.filter((id) => ortaByPackage[id] != null) as LaundryPackageId[];
  for (let i = 1; i < open.length; i++) {
    const prev = open[i - 1]!;
    const cur = open[i]!;
    if ((ortaByPackage[prev] as number) > (ortaByPackage[cur] as number)) {
      return `Dikkat: ${packageTitle(prev)} (${tl(ortaByPackage[prev] as number)}) ${packageTitle(cur)} paketinden (${tl(ortaByPackage[cur] as number)}) pahalı. Müşteri genelde yıkama ≤ katlama ≤ tam bekler. Yine de kaydedebilirsin.`;
    }
  }
  return null;
}

/** Müşteri liste etiketi/sıralaması: tam paketin orta boyu, yoksa açık paketlerin en düşük orta boyu. */
export function listOrtaPrice(p: Pick<Provider, "packages" | "laundryPrices">): number | null {
  return listOrtaPriceInfo(p)?.price ?? null;
}

/** Liste fiyatı + hangi paketin fiyatı olduğu (O9: kartta paket adı yazar). */
export function listOrtaPriceInfo(
  p: Pick<Provider, "packages" | "laundryPrices">,
): { price: number; packageId: LaundryPackageId } | null {
  const sizes = p.laundryPrices?.sizes;
  if (!sizes) return null;
  const openIds = p.packages.map((x) => x.id) as LaundryPackageId[];
  if (openIds.includes("tam") && sizes.tam?.orta != null) return { price: sizes.tam.orta, packageId: "tam" };
  let best: { price: number; packageId: LaundryPackageId } | null = null;
  for (const id of openIds) {
    const orta = sizes[id]?.orta;
    if (typeof orta === "number" && (!best || orta < best.price)) best = { price: orta, packageId: id };
  }
  return best;
}

