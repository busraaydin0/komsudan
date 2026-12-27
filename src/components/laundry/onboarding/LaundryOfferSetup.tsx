"use client";

import { useState } from "react";
import { LAUNDRY_PACKAGES } from "@/lib/laundry/packages";
import { DRYING_OPTIONS } from "@/lib/drying";
import { tl } from "@/lib/pricing";
import {
  packageOrderWarning,
  parsePriceText,
  sizePriceIssue,
  sizePriceRangeLabel,
} from "@/lib/laundry/priceGrid";
import type { DryingType, PackageId } from "@/lib/types";

export function LaundryOfferSetup({
  dryingType,
  offered,
  prices,
  onDrying,
  onTogglePack,
  onPrice,
}: {
  dryingType: DryingType | null;
  offered: PackageId[];
  /** Orta boy ₺, ham metin (boşaltınca 1'e atlamaz; doğrulama blur/ekle'de). */
  prices: Record<PackageId, string>;
  onDrying: (id: DryingType) => void;
  onTogglePack: (id: PackageId) => void;
  onPrice: (id: PackageId, raw: string) => void;
}) {
  const [fieldErr, setFieldErr] = useState<Partial<Record<PackageId, string>>>({});
  const orderWarning = packageOrderWarning(
    Object.fromEntries(offered.map((id) => [id, parsePriceText(prices[id])])),
  );
  return (
    <div className="mt-4 rounded-2xl bg-[var(--paper)] p-3 ring-1 ring-[var(--line)]">
      <p className="text-sm font-medium">Çamaşırı nasıl kurutuyorsun?</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {DRYING_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            aria-pressed={dryingType === opt.id}
            onClick={() => onDrying(opt.id)}
            className={`k-chip rounded-full px-3 py-1.5 text-sm ring-1 ${
              dryingType === opt.id ? "bg-[var(--teal)] text-white ring-[var(--teal)]" : "ring-[var(--line)]"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
      {dryingType && (
        <p className="mt-1.5 text-xs text-[var(--muted)]">
          {DRYING_OPTIONS.find((o) => o.id === dryingType)?.hint}
        </p>
      )}

      <p className="mt-4 text-sm font-medium">Hangi paketleri sunuyorsun?</p>
      <p className="mt-0.5 text-xs text-[var(--muted)]">
        Pakete dokunup aç; önerilen orta boy (1 makine) fiyatı gelir, istersen değiştir. Küçük ve büyük boy bundan
        hesaplanır.
      </p>
      <div className="mt-2 grid gap-2">
        {LAUNDRY_PACKAGES.map((pack) => {
          const on = offered.includes(pack.id);
          return (
            <div
              key={pack.id}
              className={`rounded-2xl px-3 py-3 ring-1 ${
                on ? "bg-[var(--sand)] ring-[var(--clay)]" : "bg-[var(--card)] ring-[var(--line)]"
              }`}
            >
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onTogglePack(pack.id)}
                className="flex min-h-11 w-full items-center justify-between gap-2 text-left font-medium"
              >
                {pack.title}
                <span className="tabular-nums text-sm font-normal text-[var(--muted)]">
                  {on
                    ? parsePriceText(prices[pack.id]) != null
                      ? `${tl(parsePriceText(prices[pack.id])!)} / orta boy`
                      : "Fiyat yaz"
                    : "Sunmuyorum"}
                </span>
              </button>
              <span className="mt-0.5 block text-xs text-[var(--muted)]">{pack.blurb}</span>
              {on && (
                <div className="mt-2">
                  <label className="flex items-center gap-2 text-xs text-[var(--muted)]">
                    Orta boy ₺
                    <input
                      inputMode="numeric"
                      enterKeyHint="done"
                      aria-label={`${pack.title} orta boy fiyatı (₺)`}
                      placeholder="₺"
                      aria-invalid={Boolean(fieldErr[pack.id])}
                      value={prices[pack.id]}
                      onChange={(e) => {
                        onPrice(pack.id, e.target.value.replace(/\D/g, "").slice(0, 4));
                        setFieldErr((prev) => ({ ...prev, [pack.id]: undefined }));
                      }}
                      onBlur={() => {
                        const issue = sizePriceIssue(pack.id, "orta", parsePriceText(prices[pack.id]));
                        setFieldErr((prev) => ({ ...prev, [pack.id]: issue ?? undefined }));
                      }}
                      className={`w-24 rounded-full bg-[var(--paper)] px-2 py-2 text-center text-base tabular-nums ring-1 outline-none focus:ring-[var(--teal)] ${
                        fieldErr[pack.id] ? "ring-[var(--clay)]" : "ring-[var(--line)]"
                      }`}
                    />
                  </label>
                  <span className="mt-1 block text-[10px] text-[var(--muted)]">
                    Yazılabilir aralık: {sizePriceRangeLabel(pack.id, "orta")}
                  </span>
                  {fieldErr[pack.id] && (
                    <p className="mt-1 text-xs text-[var(--clay)]">{fieldErr[pack.id]}</p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {orderWarning && <p className="mt-3 text-xs text-[var(--load-low)]">{orderWarning}</p>}
    </div>
  );
}
