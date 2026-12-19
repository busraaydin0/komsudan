import {
  addonKey,
  exceedsOrderedSize,
  type LaundrySize,
  type OrderAddonLine,
} from "@/lib/laundryModel";
import type { OrderRow } from "@/lib/db/orders";
import { ApiError } from "@/lib/errors";

/** Aynı (ek, varyant) satırlarını tek satırda toplar; adedi 0 olanları atar. */
export function normalizeAddonLines(raw: OrderAddonLine[] | undefined): OrderAddonLine[] {
  const merged = new Map<string, OrderAddonLine>();
  for (const a of raw ?? []) {
    if (!(a.qty > 0)) continue;
    const key = addonKey(a.addon, a.variant);
    const hit = merged.get(key);
    if (hit) hit.qty += a.qty;
    else merged.set(key, { addon: a.addon, variant: a.variant, qty: a.qty });
  }
  return [...merged.values()];
}

function addonQty(lines: OrderAddonLine[], key: string) {
  return lines
    .filter((a) => addonKey(a.addon, a.variant) === key)
    .reduce((sum, a) => sum + a.qty, 0);
}

export function addonQtyExceeds(
  ordered: OrderAddonLine[],
  confirmed: OrderAddonLine[],
  addon: OrderAddonLine["addon"],
  variant: OrderAddonLine["variant"],
) {
  const key = addonKey(addon, variant);
  // Tüm satırlar toplanır: aynı ek iki satır yazılınca onay atlanmasın (K1).
  return addonQty(confirmed, key) > addonQty(ordered, key);
}

/**
 * Kapıda müşteri onayı gerekir mi? Boy/ek artışı VEYA tutar, müşterinin onayladığı tutarı aşıyorsa.
 * Tutar kontrolü güvenlik ağıdır: hangi yoldan olursa olsun onaysız zam geçmez.
 */
export function requiresPriceApproval(
  orderedSize: LaundrySize,
  orderedAddons: OrderAddonLine[],
  confirmedSize: LaundrySize,
  confirmedAddons: OrderAddonLine[],
  totals?: { approved: number; next: number },
) {
  if (totals && totals.next > totals.approved) return true;
  if (exceedsOrderedSize(orderedSize, confirmedSize)) return true;
  for (const a of confirmedAddons) {
    if (addonQtyExceeds(orderedAddons, confirmedAddons, a.addon, a.variant)) return true;
  }
  return false;
}

export function assertReadyForDroppedOff(row: OrderRow) {
  if (!row.pickup_confirmed_at) {
    throw new ApiError(409, "Kapıda boy ve fotoğraf onayı gerekli.", "PICKUP_REQUIRED");
  }
  if (row.price_change === "pending") {
    throw new ApiError(409, "Müşteri fiyat onayı bekleniyor.", "PRICE_PENDING");
  }
  if (row.price_change === "rejected") {
    throw new ApiError(409, "Müşteri fiyat değişikliğini reddetti.", "PRICE_REJECTED");
  }
  if (!row.pickup_summary_approved_at) {
    throw new ApiError(
      409,
      "Müşteri alım özetini onaylamadan çamaşır alınamaz.",
      "PICKUP_SUMMARY_REQUIRED",
    );
  }
}
