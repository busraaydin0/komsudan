/** Müşteri PWA metinleri ve teklif hesabı (çamaşır). */

import type { LaundrySize, OrderAddonLine } from "@/lib/laundryModel";
import {
  addonKey,
  DEFAULT_ADDON_PRICES,
  halfUnitsToMachines,
  resolveSizePrice,
  SIZE_LABELS,
} from "@/lib/laundryModel";
import { listOrtaPrice, listOrtaPriceInfo } from "@/lib/laundry/priceGrid";
import { PACKAGE_SHORT_LABELS } from "@/lib/laundry/packages";
import { quoteLaundry, tl } from "@/lib/pricing";
import type { CreateOrderInput, PackageId, Provider } from "@/lib/types";

export const ZERO_QUOTE = {
  total: 0,
  before: 0,
  commission: 0,
  providerNet: 0,
  subtotal: 0,
  machineUnits: 0,
  sizePrice: 0,
  addonTotal: 0,
};

export function helloBlurb(): string {
  // O6: "bırak" yasak davranışı (kapıya bırakma) çağrıştırıyordu; teslim hep yüz yüze.
  return "Eve kimse girmez. Çamaşırı hizmet veren kapından alır ya da sen onun kapısına götürürsün; temizi yine kapında, yüz yüze teslim edilir.";
}

/**
 * Takip ekranında el değiştirme satırı: alım yöntemine ve aşamaya göre.
 * Alımdan önce kimin kime gideceğini, alımdan sonra yalnız dönüşü söyler; hazır/kapalı siparişte yok
 * (teslim kodu kartı zaten anlatır).
 */
export function handoffTrackLine(handoff: string | null | undefined, status: string): string | null {
  if (status === "pending" || status === "accepted") {
    return handoff === "customer_drops"
      ? "Alım penceresinde çamaşırı hizmet verenin kapısına sen götürürsün; bina ve zil için Mesajlar’dan yaz. Temiz çamaşırı hizmet veren kapına getirir. Yüz yüze ve kodla el değiştirir."
      : "Hizmet veren kapına gelir; çamaşır yüz yüze ve kodla el değiştirir, kapıya veya komşuya bırakılmaz.";
  }
  if (status === "dropped_off" || status === "washing" || status === "ironing") {
    return "Temiz çamaşırı hizmet veren kapına getirir; yüz yüze ve teslim koduyla verilir.";
  }
  return null;
}

export function notePlaceholder(): string {
  return "Not: nevresim, leke, hassas kumaş…";
}

/** Liste etiketi ve fiyat sıralaması: sunucu teklifiyle aynı ızgaradan (orta boy). */
export function listPrice(p: Provider): number | null {
  return listOrtaPrice(p);
}

/** Paket satırı: o paketin orta boy fiyatı (ızgaradan), "₺216 / orta boy". */
export function packagePriceLabel(p: Provider, pkg: PackageId): string {
  const orta = p.laundryPrices?.sizes[pkg]?.orta;
  return orta == null ? "fiyat yok" : listPricedTag(orta);
}

export function emptyCatalogCopy(): string | null {
  return null;
}

export function listEmptyPriceLabel(): string {
  return "paket yok";
}

export function listPricedTag(price: number): string {
  return `${tl(price)} / orta boy`;
}

/**
 * O9: liste fiyatı hangi paketin? "₺108 / orta boy · sadece yıkama".
 * `pkg` verilirse (fiyat sıralamasında ortak paket) o paketin fiyatı; veren o paketi sunmuyorsa kendi liste fiyatı.
 */
export function listPriceTag(p: Provider, pkg?: PackageId): string {
  const fixed = pkg ? p.laundryPrices?.sizes[pkg]?.orta : undefined;
  if (pkg && fixed != null && p.packages.some((x) => x.id === pkg)) {
    return `${listPricedTag(fixed)} · ${PACKAGE_SHORT_LABELS[pkg]}`;
  }
  const info = listOrtaPriceInfo(p);
  if (!info) return listEmptyPriceLabel();
  return `${listPricedTag(info.price)} · ${PACKAGE_SHORT_LABELS[info.packageId]}`;
}

export function continueCta(): string {
  return "Devam · boy ve teslimat";
}

export function checkoutBackLabel(): string {
  return "← Paket";
}

export function quoteForProvider(
  selected: Provider | undefined,
  args: {
    size: LaundrySize;
    addons: OrderAddonLine[];
    pkg: PackageId;
    pickupDate: string;
    express?: boolean;
  },
) {
  if (!selected) return ZERO_QUOTE;
  const grid = selected.laundryPrices;
  if (!selected.packages.some((x) => x.id === args.pkg)) return ZERO_QUOTE;
  const sizePrice = resolveSizePrice(args.size, grid?.sizes[args.pkg]);
  if (sizePrice == null) return ZERO_QUOTE;
  void args.pickupDate;
  const express = Boolean(args.express && selected.express);
  try {
    const addonUnitPrices: Record<string, number> = {};
    for (const a of args.addons) {
      if (a.qty < 1) continue;
      const key = addonKey(a.addon, a.variant);
      const unit = grid?.addons[key] ?? DEFAULT_ADDON_PRICES[key];
      if (unit == null) return ZERO_QUOTE;
      addonUnitPrices[key] = unit;
    }
    return quoteLaundry({
      packageId: args.pkg,
      size: args.size,
      addons: args.addons,
      express,
      sizePrice,
      addonUnitPrices,
    });
  } catch {
    return ZERO_QUOTE;
  }
}

/** Acil gerekçesi: null = acil seçilebilir; değilse müşteriye gösterilecek neden. */
export function expressBlockReason(p: Provider, machineUnits: number): string | null {
  if (!p.express) return "Bu hizmet veren acil teslim sunmuyor.";
  if (!p.capacity?.configured) return "Bu hizmet veren kapasite ayarını tamamlamadı.";
  if ((p.capacity.todayExpressFreeUnits ?? 0) <= 0) return "Bu hizmet verenin bugün acil kontenjanı yok.";
  if (p.capacity.todayExpressFreeUnits < machineUnits) return "Bugünün acil kontenjanı bu boy için yetmiyor.";
  if (!p.capacity.expressPickupOpenToday) return "Bugün acil alım için uygun pencere kalmadı.";
  return null;
}

/** Acil listesi: kontenjan + bugün ön süreye uyan açık alım penceresi şart. */
export function canListForExpress(p: Provider, machineUnits: number): boolean {
  return expressBlockReason(p, machineUnits) == null;
}

export function expressEmptyCopy(): string {
  return "Şu an acil alım yapabilen hizmet veren yok. Acil teslim yarın sabah yeniden seçilebilir; normal teslimle sipariş verebilirsin.";
}

function machinesText(halfUnits: number): string {
  const m = halfUnitsToMachines(halfUnits);
  return Number.isInteger(m) ? String(m) : m.toLocaleString("tr-TR", { maximumFractionDigits: 1 });
}

/** O16: iç kural kodu yok; limit ve ne yapılacağı açık. */
export function orderLimitCopy(maxUnitsPerOrder: number, machineUnits: number): string {
  return `Bu hizmet veren tek siparişte en fazla ≈${machinesText(maxUnitsPerOrder)} makine alıyor; seçimin ≈${machinesText(machineUnits)} makine. Daha küçük boy seç, eki azalt ya da başka hizmet veren dene.`;
}

/** Boy kartı: tek başına bile limiti aşıyorsa seçilemez. */
export function sizeExceedsLimit(p: Provider, units: number): boolean {
  return Boolean(p.capacity?.configured) && units > (p.capacity?.maxUnitsPerOrder ?? Infinity);
}

export function placeBlockReason(p: Provider, machineUnits?: number): string | null {
  if (!p.capacity?.configured) return "Bu komşu kapasite ayarını tamamlamadı.";
  if (machineUnits != null && machineUnits > p.capacity.maxUnitsPerOrder) {
    return orderLimitCopy(p.capacity.maxUnitsPerOrder, machineUnits);
  }
  return null;
}

/** Y10: kapı adresi alanı kuralı (sunucu şeması ile aynı alt sınır). */
export const ADDRESS_MIN = 5;
export const ADDRESS_MAX = 200;

export function placeOrderInput(
  p: Provider,
  args: {
    note: string;
    pkg: PackageId;
    size: LaundrySize;
    addons: OrderAddonLine[];
    pickup: import("@/lib/types").AppointmentWindow;
    delivery: import("@/lib/types").AppointmentWindow;
    express?: boolean;
    address: string;
    handoff?: import("@/lib/types").HandoffMode;
  },
): CreateOrderInput {
  return {
    providerId: p.id,
    drop: "kapi",
    handoff: args.handoff === "customer_drops" ? "customer_drops" : "provider_picks",
    note: args.note,
    packageId: args.pkg,
    size: args.size,
    addons: args.addons,
    pickup: args.pickup,
    delivery: args.delivery,
    express: Boolean(args.express),
    address: args.address.trim(),
  };
}

export const ADDON_KIND_LABELS = { yorgan: "Yorgan", battaniye: "Battaniye" } as const;
export const ADDON_VARIANT_LABELS = { tek: "Tek kişilik", cift: "Çift kişilik" } as const;

/** Boy kartı birim fiyatı (seçili paketin ızgarasından). */
export function sizeUnitPrice(p: Provider, pkg: PackageId, size: LaundrySize): number | null {
  return resolveSizePrice(size, p.laundryPrices?.sizes[pkg]);
}

/** Ek birim fiyatı (ızgara, yoksa platform varsayılanı). */
export function addonUnitPrice(p: Provider, addon: OrderAddonLine["addon"], variant: OrderAddonLine["variant"]): number | null {
  const key = addonKey(addon, variant);
  return p.laundryPrices?.addons[key] ?? DEFAULT_ADDON_PRICES[key] ?? null;
}

export type PriceLine = { label: string; amount: number };

/** "Orta boy ₺216 · Yorgan (tek kişilik) ₺95 · Acil +₺86 = ₺397" dökümü. */
export function priceBreakdown(
  p: Provider,
  args: { pkg: PackageId; size: LaundrySize; addons: OrderAddonLine[]; express: boolean },
  quote: { total: number; sizePrice: number; subtotal: number },
): PriceLine[] {
  if (quote.total <= 0) return [];
  const lines: PriceLine[] = [{ label: `${SIZE_LABELS[args.size].title} boy`, amount: quote.sizePrice }];
  for (const a of args.addons) {
    if (a.qty < 1) continue;
    const unit = addonUnitPrice(p, a.addon, a.variant) ?? 0;
    const qty = a.qty > 1 ? ` × ${a.qty}` : "";
    lines.push({
      label: `${ADDON_KIND_LABELS[a.addon]} (${ADDON_VARIANT_LABELS[a.variant].toLocaleLowerCase("tr-TR")})${qty}`,
      amount: unit * a.qty,
    });
  }
  if (args.express && quote.total > quote.subtotal) {
    lines.push({ label: "Acil", amount: quote.total - quote.subtotal });
  }
  return lines;
}

export function priceBreakdownText(lines: PriceLine[], total: number): string {
  if (!lines.length) return "";
  const parts = lines.map((l) => (l.label === "Acil" ? `Acil +${tl(l.amount)}` : `${l.label} ${tl(l.amount)}`));
  return `${parts.join(" · ")} = ${tl(total)}`;
}

/** "Siparişi bırak" neden kapalı; null = verilebilir. `shortfall` > 0 ise bakiye eksik. */
export function checkoutPlaceState(args: {
  blockReason: string | null;
  pickup: unknown;
  delivery: unknown;
  total: number;
  walletBalance: number | null;
  /** Kapı adresi; verilmezse kontrol edilmez (eski çağrılar). */
  address?: string;
}): { reason: string | null; shortfall: number } {
  const shortfall =
    args.walletBalance != null && args.total > 0 ? Math.max(0, args.total - args.walletBalance) : 0;
  if (args.blockReason) return { reason: args.blockReason, shortfall };
  if (args.total <= 0) return { reason: "Bu boy için fiyat yok", shortfall };
  if (!args.pickup) return { reason: "Alım penceresi seç", shortfall };
  if (!args.delivery) return { reason: "Teslim penceresi seç", shortfall };
  if (args.address != null && args.address.trim().length < ADDRESS_MIN) {
    return { reason: "Kapı adresini yaz", shortfall };
  }
  if (shortfall > 0) return { reason: "Bakiye yetersiz", shortfall };
  return { reason: null, shortfall };
}

/** Takip ekranı/çip tarihi: "19 Ara Cmt". */
export function shortDayTr(iso: string): string {
  return new Date(`${iso}T12:00:00+03:00`).toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "short",
    weekday: "short",
  });
}

export function windowLineTr(w: { date: string; windowStart: string; windowEnd: string }): string {
  return `${shortDayTr(w.date)} ${w.windowStart}–${w.windowEnd}`;
}

/** Reddedilen / düşen sipariş açıklaması (cancelReason küçük harfli). */
export function closedOrderExplanation(status: string, cancelReason: string | null | undefined): string | null {
  switch (cancelReason) {
    case "expired":
      return "Hizmet veren süresinde yanıt vermedi. Tutar bakiyene döndü.";
    case "pickup_timeout":
      return "Kapı kontrolünden sonra alım kodu girilmedi; sipariş ücretsiz iptal edildi. Tutar bakiyene döndü.";
    case "provider_declined":
      return "Hizmet veren bu siparişi reddetti. Tutar bakiyene döndü.";
    case "provider_rejected":
      return "Hizmet veren kabul ettiği siparişi iptal etti. Tutar bakiyene döndü.";
    case "provider_no_show":
      return "Hizmet veren alım saatinde gelmedi; sipariş iptal edildi. Tutar bakiyene döndü.";
    case "customer_no_show":
      return "Çamaşır alım penceresinde hizmet verene götürülmedi; sipariş ücretsiz iptal edildi. Tutar bakiyene döndü.";
    case "size_rejected":
      return "Kapıda yeni boyu reddettin; sipariş ücretsiz iptal edildi.";
    case "delay_free_cancel":
      return "Teslim tarihi değiştiği için ücretsiz iptal ettin.";
    case "customer_cancelled":
      return "Siparişi iptal ettin. Tutar bakiyene döndü.";
    default:
      if (status === "rejected") return "Hizmet veren reddetti. Tutar bakiyene döndü.";
      if (status === "cancelled") return "Sipariş iptal edildi.";
      return null;
  }
}

/** Başka hizmet veren seçmeyi önermek mantıklı mı (veren kaynaklı kapanış). */
export function suggestsOtherProvider(status: string, cancelReason: string | null | undefined): boolean {
  if (status !== "rejected" && status !== "cancelled") return false;
  return (
    status === "rejected" ||
    cancelReason === "expired" ||
    cancelReason === "pickup_timeout" ||
    cancelReason === "provider_no_show" ||
    cancelReason === "provider_rejected" ||
    cancelReason === "provider_declined"
  );
}

export function welcomeHeadline(available: number): string {
  return available > 0
    ? `Çevrende ${available} hizmet veren bu hafta sipariş alıyor.`
    : "Çevrende bu hafta sipariş alan hizmet veren yok.";
}

export function catalogOfferCount(p: Provider): number {
  return p.packages.length;
}
