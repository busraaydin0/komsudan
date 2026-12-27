"use client";

import { memo, useMemo, useState } from "react";
import { providerLoadDisplay } from "@/lib/capacity/display";
import { dryingListLabel } from "@/lib/drying";
import { formatKm } from "@/lib/geo";
import { listPriceTag } from "@/lib/laundry/customerUi";
import { comparisonPackage, NEARBY_SORTS, sortNearby, type NearbySort } from "@/lib/laundry/nearbySort";
import { PACKAGE_SHORT_LABELS } from "@/lib/laundry/packages";
import { trustLabel } from "@/lib/laundry/pilot";
import { Avatar } from "@/components/Avatar";
import type { Provider } from "@/lib/types";

export const CustomerNearbyList = memo(function CustomerNearbyList({
  ranked,
  ready,
  onPick,
  onTrack,
  onSortChange,
  onEditDiscovery,
  err,
  onRetry,
  emptyText,
  onClearFilters,
  activeFilters = [],
}: {
  ranked: { p: Provider; km: number }[];
  ready: boolean;
  onPick: (id: string) => void;
  onTrack?: () => void;
  onSortChange?: () => void;
  onEditDiscovery?: () => void;
  /** Katalog yüklenemediyse mesaj. */
  err?: string;
  onRetry?: () => void;
  /** Liste boşken gösterilecek metin. */
  emptyText?: string;
  /** Filtre açıkken boş liste → "Filtreleri kaldır". */
  onClearFilters?: () => void;
  /** Y2: açık filtreler liste başında görünür ve tek dokunuşla kaldırılır. */
  activeFilters?: string[];
}) {
  const [sort, setSort] = useState<NearbySort>("near");
  const sorted = useMemo(() => sortNearby(ranked, sort), [ranked, sort]);
  // O9: fiyat sıralamasında kartlar aynı paketin fiyatını ve teslim gününü gösterir.
  const pricePkg = useMemo(
    () => (sort === "priceLow" || sort === "priceHigh" ? comparisonPackage(ranked) : null),
    [ranked, sort],
  );

  function pickSort(id: NearbySort) {
    setSort(id);
    onSortChange?.();
  }

  return (
    <div className="p-4 pt-2">
      {onEditDiscovery && (
        <button type="button" onClick={onEditDiscovery} className="k-press -my-2 -ml-2 inline-flex min-h-11 items-center px-2 text-sm text-[var(--muted)]">
          ← Hizmet al / ver
        </button>
      )}
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className={`font-[family-name:var(--font-display)] text-xl ${onEditDiscovery ? "mt-1" : ""}`}>
          Yakındakiler
        </h2>
        {onTrack && (
          <button type="button" onClick={onTrack} className="k-press text-xs text-[var(--teal)]">
            Siparişimi gör
          </button>
        )}
      </div>
      <div
        className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-0.5"
        role="group"
        aria-label="Sıralama"
      >
        {NEARBY_SORTS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            aria-pressed={sort === opt.id}
            onClick={() => pickSort(opt.id)}
            className={`k-chip shrink-0 rounded-full px-2.5 py-1.5 text-xs ring-1 ${
              sort === opt.id
                ? "bg-[var(--ink)] text-[var(--paper)] ring-[var(--ink)]"
                : "ring-[var(--line)]"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
      {pricePkg ? (
        <p className="-mt-1 mb-3 text-[11px] text-[var(--muted)]">
          Fiyatlar aynı pakette karşılaştırılıyor: orta boy · {PACKAGE_SHORT_LABELS[pricePkg]}. Bu paketi sunmayanlar
          sonda.
        </p>
      ) : null}
      {activeFilters.length > 0 && onClearFilters ? (
        <div className="mb-3 flex flex-wrap items-center gap-1.5 text-xs" aria-label="Açık filtreler">
          <span className="text-[var(--muted)]">Filtre:</span>
          {activeFilters.map((f) => (
            <span key={f} className="rounded-full bg-[var(--sand)] px-2.5 py-1">
              {f}
            </span>
          ))}
          <button
            type="button"
            onClick={onClearFilters}
            className="k-press rounded-full px-2.5 py-1 text-[var(--teal)] ring-1 ring-[var(--line)]"
          >
            Temizle ×
          </button>
        </div>
      ) : null}
      {err ? (
        <div role="alert" className="mb-3 flex items-center gap-2 rounded-2xl bg-[var(--paper)] px-3 py-2 text-xs text-[var(--clay)] ring-1 ring-[var(--clay)]">
          <span className="flex-1">Hizmet verenler yüklenemedi. {err}</span>
          {onRetry ? (
            <button type="button" onClick={onRetry} className="k-press min-h-9 rounded-full px-3 py-1.5 ring-1 ring-[var(--line)]">
              Tekrar dene
            </button>
          ) : null}
        </div>
      ) : null}
      {ready && sorted.length === 0 && !err ? (
        <div className="rounded-2xl bg-[var(--paper)] px-4 py-4 text-sm text-[var(--muted)] ring-1 ring-[var(--line)]">
          <p>{emptyText ?? "Yakında sipariş alan hizmet veren yok."}</p>
          {onClearFilters ? (
            <button
              type="button"
              onClick={onClearFilters}
              className="k-press mt-3 min-h-10 rounded-full bg-[var(--ink)] px-4 py-2 text-xs text-[var(--paper)]"
            >
              Filtreleri kaldır
            </button>
          ) : null}
        </div>
      ) : null}
      {!ready ? (
        <ul className="space-y-2">
          {[0, 1, 2].map((i) => (
            <li key={i} className="k-skel h-[4.25rem] rounded-2xl" />
          ))}
        </ul>
      ) : (
        <ul className="space-y-2">
          {sorted.map(({ p, km }, i) => {
            const loadMeta = providerLoadDisplay(p, pricePkg ?? undefined);
            const tone = loadMeta.tone;
            const load = loadMeta.loadLabel;
            const tag =
              tone === "full"
                ? "text-[var(--load-full)]"
                : tone === "low"
                  ? "text-[var(--load-low)]"
                  : "";
            return (
              <li key={p.id} className="k-rise" style={{ animationDelay: `${i * 45}ms` }}>
                <button
                  type="button"
                  onClick={() => onPick(p.id)}
                  className="k-card flex w-full items-center gap-3 rounded-2xl bg-[var(--paper)] px-3 py-3 text-left ring-1 ring-[var(--line)]"
                >
                  <Avatar name={p.name} url={p.avatarUrl} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{p.name}</span>
                    <span className="mt-0.5 block text-xs text-[var(--muted)]">
                      {p.neighborhood} · {formatKm(km)} · {trustLabel(p.trust)}
                      {dryingListLabel(p) ? ` · ${dryingListLabel(p)}` : ""}
                      {load ? (
                        <span className={tag}>
                          {" · "}
                          {load}
                        </span>
                      ) : null}
                    </span>
                    {loadMeta.deliveryLine ? (
                      <span className="mt-1 block text-[11px] text-[var(--muted)]">{loadMeta.deliveryLine}</span>
                    ) : null}
                    <span className="mt-2 flex h-1 w-28 gap-px overflow-hidden rounded-full bg-[var(--line)]">
                      {loadMeta.weekBars.map((pct, j) => (
                        <span
                          key={j}
                          className={`h-full flex-1 ${pct >= 100 ? "bg-[var(--load-full)]" : pct >= 67 ? "bg-[var(--load-low)]" : "bg-[var(--teal)]"}`}
                          style={{ opacity: pct >= 100 ? 1 : 0.35 + (pct / 100) * 0.65 }}
                        />
                      ))}
                    </span>
                  </span>
                  <span className="max-w-[40%] shrink-0 text-right text-sm">
                    <span className="block tabular-nums">
                      {p.reviews > 0 ? (
                        <>
                          ⭐ {p.rating.toFixed(1)}
                          {/* Dar ekranda tek satıra sığmayınca isim sütununu ezmesin: sayı alt satırda. */}
                          <span className="block text-xs font-normal text-[var(--muted)]">
                            {p.reviews} değerlendirme
                          </span>
                        </>
                      ) : (
                        // Alt satırda güven etiketi zaten "Yeni komşu" der; burada tekrar etmesin.
                        <span className="text-xs text-[var(--muted)]">Henüz değerlendirme yok</span>
                      )}
                    </span>
                    <span className="block max-w-[9rem] text-xs text-[var(--muted)]">{listPriceTag(p, pricePkg ?? undefined)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
});
