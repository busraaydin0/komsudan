import type { ServicePackage } from "@/lib/types";

export const LAUNDRY_PACKAGE_IDS = ["yikama", "katlama", "tam"] as const;
export type LaundryPackageId = (typeof LAUNDRY_PACKAGE_IDS)[number];
export type OrderPackageId = LaundryPackageId;

/** Varsayılan orta boy fiyatları (₺); gerçek fiyat provider_prices ızgarasında. */
export const LAUNDRY_PACKAGES: ServicePackage[] = [
  { id: "yikama", title: "Sadece yıkama", blurb: "Yıka, kurut, poşetle", pricePerPiece: 108 },
  { id: "katlama", title: "Yıkama + katlama", blurb: "Düzenli katlanmış teslim", pricePerPiece: 156 },
  { id: "tam", title: "Yıkama + ütü + katlama", blurb: "Tam paket", pricePerPiece: 216 },
];

/** Kartta / etikette kısa paket adı ("₺108 / orta boy · sadece yıkama"). */
export const PACKAGE_SHORT_LABELS: Record<LaundryPackageId, string> = {
  yikama: "sadece yıkama",
  katlama: "yıkama + katlama",
  tam: "tam paket",
};
