import { loadLabel, weekTone, type LoadTone } from "./loadTone";
import { PACKAGE_SHORT_LABELS } from "@/lib/laundry/packages";
import { listOrtaPriceInfo } from "@/lib/laundry/priceGrid";
import type { PackageId, Provider } from "@/lib/types";

/**
 * O9/D4: "En erken teslim (paket): gün" — paket, kartta fiyatı gösterilen paket (ya da fiyat
 * sıralamasındaki ortak paket); etiket sabit "(yıkama + katlama)" değil.
 */
export function providerLoadDisplay(p: Provider, pkg?: PackageId): {
  tone: LoadTone;
  loadLabel: string | null;
  barFillPct: number;
  deliveryLine: string | null;
  weekBars: number[];
} {
  const cap = p.capacity;
  if (!cap?.configured) {
    return {
      tone: "full",
      loadLabel: "Kapasite yok",
      barFillPct: 100,
      deliveryLine: null,
      weekBars: [1, 1, 1, 1, 1, 1, 1],
    };
  }
  const freeRatios = cap.weekLoad.map((d) => d.freeRatio);
  const tone = weekTone(freeRatios);
  const avgUsed =
    cap.weekLoad.length > 0
      ? cap.weekLoad.reduce((s, d) => s + d.usedRatio, 0) / cap.weekLoad.length
      : 0;
  return {
    tone,
    loadLabel: loadLabel(tone),
    barFillPct: Math.max(tone === "full" ? 100 : 8, Math.round(avgUsed * 100)),
    deliveryLine: deliveryLineFor(p, pkg),
    weekBars: cap.weekLoad.map((d) => Math.round(d.usedRatio * 100)),
  };
}

function deliveryLineFor(p: Provider, pkg?: PackageId): string | null {
  const cap = p.capacity;
  if (!cap) return null;
  const offered = (id: PackageId) => p.packages.some((x) => x.id === id);
  const shown: PackageId =
    pkg && offered(pkg) ? pkg : (listOrtaPriceInfo(p)?.packageId ?? p.packages[0]?.id ?? "katlama");
  const byPkg = cap.earliestDeliveryByPackage;
  const label = byPkg ? byPkg[shown] : cap.earliestDeliveryLabel;
  return label ? `En erken teslim (${PACKAGE_SHORT_LABELS[shown]}): ${label}` : null;
}

export function sortKeyFreeSpace(p: Provider) {
  const cap = p.capacity;
  if (!cap?.configured || !cap.weekLoad.length) return -1;
  return Math.max(...cap.weekLoad.map((d) => d.freeRatio));
}
