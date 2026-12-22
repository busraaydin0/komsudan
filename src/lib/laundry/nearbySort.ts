import { sortKeyFreeSpace } from "@/lib/capacity/display";
import { listPrice } from "@/lib/laundry/customerUi";
import { bayesianRating } from "@/lib/rating";
import type { PackageId, Provider } from "@/lib/types";

export type NearbySort = "near" | "priceHigh" | "priceLow" | "rating" | "reviews" | "space";

export const NEARBY_SORTS: { id: NearbySort; label: string }[] = [
  { id: "space", label: "Bugün yer var" },
  { id: "near", label: "Yakından uzağa" },
  { id: "priceHigh", label: "Fiyat çoktan aza" },
  { id: "priceLow", label: "Fiyat azdan çoğa" },
  { id: "rating", label: "En güvenilir puan" },
  { id: "reviews", label: "En çok yorum" },
];

/**
 * O9: fiyat sıralamasında herkes aynı paketle karşılaştırılır — listede en çok verenin sunduğu paket
 * (eşitlikte yıkama + katlama, sonra sadece yıkama, sonra tam paket).
 */
export function comparisonPackage(rows: { p: Provider }[]): PackageId | null {
  const order: PackageId[] = ["katlama", "yikama", "tam"];
  let best: PackageId | null = null;
  let bestCount = 0;
  for (const id of order) {
    const n = rows.filter((r) => r.p.packages.some((x) => x.id === id) && r.p.laundryPrices?.sizes[id]?.orta != null).length;
    if (n > bestCount) {
      best = id;
      bestCount = n;
    }
  }
  return best;
}

function comparablePrice(p: Provider, pkg: PackageId | null): number | null {
  if (!pkg || !p.packages.some((x) => x.id === pkg)) return null;
  return p.laundryPrices?.sizes[pkg]?.orta ?? null;
}

export function sortNearby(rows: { p: Provider; km: number }[], sort: NearbySort) {
  const copy = [...rows];
  const cmp = comparisonPackage(rows);
  copy.sort((a, b) => {
    if (sort === "priceHigh" || sort === "priceLow") {
      // Ortak paketi sunmayanlar sona, kendi aralarında liste fiyatıyla.
      const ca = comparablePrice(a.p, cmp);
      const cb = comparablePrice(b.p, cmp);
      if ((ca == null) !== (cb == null)) return ca == null ? 1 : -1;
      const pa = ca ?? listPrice(a.p);
      const pb = cb ?? listPrice(b.p);
      if (pa == null && pb == null) return a.km - b.km;
      if (pa == null) return 1;
      if (pb == null) return -1;
      const dir = sort === "priceHigh" ? -1 : 1;
      return (pa - pb) * dir || a.km - b.km;
    }
    if (sort === "rating") {
      return (
        bayesianRating(b.p.rating, b.p.reviews) - bayesianRating(a.p.rating, a.p.reviews) ||
        b.p.reviews - a.p.reviews ||
        a.km - b.km
      );
    }
    if (sort === "reviews") return b.p.reviews - a.p.reviews || b.p.rating - a.p.rating || a.km - b.km;
    if (sort === "space") return sortKeyFreeSpace(b.p) - sortKeyFreeSpace(a.p) || a.km - b.km;
    return a.km - b.km || b.p.rating - a.p.rating;
  });
  return copy;
}
