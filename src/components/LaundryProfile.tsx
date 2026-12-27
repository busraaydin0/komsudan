"use client";

import { useEffect, useRef, useState } from "react";
import { LAUNDRY_PACKAGES } from "@/lib/laundry/packages";
import { trustLabel } from "@/lib/laundry/pilot";
import { DRYING_OPTIONS, dryingFromProvider } from "@/lib/drying";
import { patchMyProviderProfile } from "@/lib/api";
import { tl } from "@/lib/pricing";
import { SIZE_LABELS, STORED_LAUNDRY_SIZES, type StoredLaundrySize } from "@/lib/laundryModel";
import {
  defaultSizePricesFromOrta,
  packageOrderWarning,
  parsePriceText,
  sizeOrderIssue,
  sizePriceIssue,
  sizePriceRangeLabel,
} from "@/lib/laundry/priceGrid";
import { providerLoadDisplay } from "@/lib/capacity/display";
import { Avatar } from "@/components/Avatar";
import { PhotoStrip, ReviewList } from "@/components/Photos";
import type { DryingType, PackageId, Provider } from "@/lib/types";

type PriceText = Record<PackageId, Record<StoredLaundrySize, string>>;
type FieldKey = `${PackageId}:${StoredLaundrySize}`;

/** Ham metin state'i: ızgara (provider_prices) → yoksa eski orta fiyat → paket varsayılanı. */
function initialPriceText(me: Provider | undefined): PriceText {
  const out = {} as PriceText;
  for (const pack of LAUNDRY_PACKAGES) {
    const grid = me?.laundryPrices?.sizes[pack.id];
    const fallbackOrta = me?.packages.find((p) => p.id === pack.id)?.pricePerPiece ?? pack.pricePerPiece;
    const defaults = defaultSizePricesFromOrta(pack.id, fallbackOrta);
    out[pack.id] = {
      kucuk: String(grid?.kucuk ?? defaults.kucuk),
      orta: String(grid?.orta ?? defaults.orta),
      buyuk: String(grid?.buyuk ?? defaults.buyuk),
    };
  }
  return out;
}

function fieldIssue(id: PackageId, size: StoredLaundrySize, raw: string): string | null {
  return sizePriceIssue(id, size, parsePriceText(raw));
}

export function LaundryProfile({
  me,
  onChanged,
}: {
  me: Provider | undefined;
  onChanged: () => void;
}) {
  const [bio, setBio] = useState("");
  const [dryingType, setDryingType] = useState<DryingType>("makine");
  const [offered, setOffered] = useState<PackageId[]>(["yikama", "katlama", "tam"]);
  const [prices, setPrices] = useState<PriceText>(() => initialPriceText(undefined));
  const [fieldErr, setFieldErr] = useState<Partial<Record<FieldKey, string>>>({});
  /** Kaydedilmemiş fiyat düzenlemesi varken katalog yenilemesi alanları ezmesin. */
  const priceDirty = useRef(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");

  useEffect(() => {
    if (!me || (me.categoryId && me.categoryId !== "camasir")) return;
    setBio(me.bio);
    setDryingType(dryingFromProvider(me));
    const ids = me.packages.map((p) => p.id);
    setOffered(ids.length ? ids : ["katlama"]);
    if (!priceDirty.current) {
      setPrices(initialPriceText(me));
      setFieldErr({});
    }
  }, [me]);

  if (!me || (me.categoryId && me.categoryId !== "camasir")) return null;

  const orderWarning = packageOrderWarning(
    Object.fromEntries(offered.map((id) => [id, parsePriceText(prices[id].orta)])),
  );

  function setPrice(id: PackageId, size: StoredLaundrySize, raw: string) {
    priceDirty.current = true;
    setPrices((prev) => ({ ...prev, [id]: { ...prev[id], [size]: raw.replace(/\D/g, "").slice(0, 4) } }));
    setFieldErr((prev) => ({ ...prev, [`${id}:${size}`]: undefined }));
    setOk("");
  }

  function validateField(id: PackageId, size: StoredLaundrySize) {
    const issue = fieldIssue(id, size, prices[id][size]);
    setFieldErr((prev) => ({ ...prev, [`${id}:${size}`]: issue ?? undefined }));
  }

  /** Kaydet öncesi: açık paketlerin her boyu aralıkta ve küçük ≤ orta ≤ büyük olmalı. */
  function validateAll(): string | null {
    const next: Partial<Record<FieldKey, string>> = {};
    let first: string | null = null;
    for (const id of offered) {
      for (const size of STORED_LAUNDRY_SIZES) {
        const issue = fieldIssue(id, size, prices[id][size]);
        if (issue) {
          next[`${id}:${size}`] = issue;
          first ??= issue;
        }
      }
      if (!first) {
        first = sizeOrderIssue(id, {
          kucuk: parsePriceText(prices[id].kucuk) ?? undefined,
          orta: parsePriceText(prices[id].orta) ?? undefined,
          buyuk: parsePriceText(prices[id].buyuk) ?? undefined,
        });
      }
    }
    setFieldErr(next);
    return first;
  }

  const loadMeta = providerLoadDisplay(me);
  const tone = loadMeta.tone;

  function togglePack(id: PackageId) {
    // Tek açık paket kapatılamaz: sessizce yok sayılmasın, nedeni yazsın.
    if (offered.length === 1 && offered[0] === id) {
      setErr("En az bir paket açık kalmalı.");
      return;
    }
    setErr("");
    setOffered((prev) => {
      if (prev.includes(id)) return prev.length === 1 ? prev : prev.filter((x) => x !== id);
      return [...LAUNDRY_PACKAGES.map((p) => p.id).filter((x) => x === id || prev.includes(x))];
    });
    setOk("");
  }

  async function save() {
    if (offered.length === 0) {
      setErr("En az bir paket açık olsun.");
      return;
    }
    const invalid = validateAll();
    if (invalid) {
      setErr(invalid);
      return;
    }
    setBusy(true);
    setErr("");
    setOk("");
    try {
      await patchMyProviderProfile({
        bio: bio.trim(),
        dryingType,
        hasDryer: dryingType !== "ip",
        drops: ["kapi"],
        packages: offered.map((id) => ({
          id,
          kucuk: parsePriceText(prices[id].kucuk)!,
          orta: parsePriceText(prices[id].orta)!,
          buyuk: parsePriceText(prices[id].buyuk)!,
        })),
      });
      priceDirty.current = false;
      setOk("Müşterinin göreceği profil kaydedildi.");
      onChanged();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Profil kaydedilemedi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="k-rise mt-8 rounded-3xl bg-[var(--card)] p-4 ring-1 ring-[var(--line)]">
      <p className="text-[11px] font-medium tracking-[0.14em] text-[var(--teal)] uppercase">
        Müşterinin gördüğü profil
      </p>
      <div className="mt-2 flex items-start gap-3">
        <Avatar name={me.name} url={me.avatarUrl} size="lg" />
        <div className="min-w-0">
          <h2 className="font-[family-name:var(--font-display)] text-2xl">{me.name}</h2>
          <p className="text-sm text-[var(--muted)]">
            {me.neighborhood} · {trustLabel(me.trust)} ·{" "}
            {me.reviews > 0 ? `⭐ ${me.rating.toFixed(1)} · ${me.reviews} değerlendirme` : "Henüz değerlendirme yok"} ·{" "}
            <span
              className={
                tone === "full"
                  ? "text-[var(--load-full)]"
                  : tone === "low"
                    ? "text-[var(--load-low)]"
                    : ""
              }
            >
              {me.capacity?.configured
                ? (loadMeta.deliveryLine ?? loadMeta.loadLabel ?? "Kapasite")
                : "Kapasite kaydedilmedi; haritada görünmüyorsun"}
            </span>
          </p>
        </div>
      </div>

      <label htmlFor="laundry-bio" className="mt-4 block text-sm font-medium">
        Kendini tanıt
      </label>
      <textarea
        id="laundry-bio"
        value={bio}
        onChange={(e) => {
          setBio(e.target.value);
          setOk("");
        }}
        rows={3}
        maxLength={500}
        placeholder="Kurutucu, ütü, kapı teslim — müşteri bunu okur."
        className="mt-1.5 w-full resize-none rounded-2xl bg-[var(--paper)] px-3 py-2 text-sm leading-relaxed ring-1 ring-[var(--line)] outline-none focus:ring-[var(--teal)]"
      />

      {(me.workPhotos.length > 0 || me.recentReviews.length > 0) && (
        <>
          <h3 className="mt-4 text-sm font-medium">Yorumlar</h3>
          {me.workPhotos.length > 0 && <PhotoStrip photos={me.workPhotos} />}
          <ReviewList reviews={me.recentReviews} />
        </>
      )}

      <h3 className="mt-4 text-sm font-medium">Paketler ve fiyatlar</h3>
      <p className="mt-0.5 text-xs text-[var(--muted)]">
        Boy: küçük ≈ ½, orta ≈ 1, büyük ≈ 2 makine. 3–5 makinelik siparişte fiyat orta boy × makine sayısıdır.
      </p>
      <div className="mt-2 grid gap-2">
        {LAUNDRY_PACKAGES.map((pack) => {
          const on = offered.includes(pack.id);
          return (
            <div
              key={pack.id}
              className={`rounded-2xl px-3 py-3 ring-1 ${
                on
                  ? "bg-[var(--sand)] ring-[var(--clay)] shadow-[0_0_0_1px_rgba(196,92,38,0.12)]"
                  : "bg-[var(--paper)] ring-[var(--line)]"
              }`}
            >
              <button
                type="button"
                aria-pressed={on}
                onClick={() => togglePack(pack.id)}
                className="flex min-h-11 w-full items-center justify-between gap-2 text-left font-medium"
              >
                {pack.title}
                <span className="tabular-nums text-sm font-normal text-[var(--muted)]">
                  {on
                    ? parsePriceText(prices[pack.id].orta) != null
                      ? `${tl(parsePriceText(prices[pack.id].orta)!)} / orta boy`
                      : "Fiyat yaz"
                    : "Sunmuyorum"}
                </span>
              </button>
              <span className="mt-0.5 block text-xs text-[var(--muted)]">{pack.blurb}</span>
              {on && (
                <div className="mt-2">
                  <div className="grid grid-cols-3 gap-2">
                    {STORED_LAUNDRY_SIZES.map((size) => {
                      const key: FieldKey = `${pack.id}:${size}`;
                      const bad = Boolean(fieldErr[key]);
                      return (
                        <label key={size} className="flex flex-col gap-1 text-xs text-[var(--muted)]">
                          <span className="font-medium text-[var(--ink)]">
                            {SIZE_LABELS[size].title} ₺
                          </span>
                          <input
                            inputMode="numeric"
                            aria-invalid={bad}
                            aria-label={`${pack.title} ${SIZE_LABELS[size].title} boy fiyatı (₺)`}
                            value={prices[pack.id][size]}
                            onChange={(e) => setPrice(pack.id, size, e.target.value)}
                            onBlur={() => validateField(pack.id, size)}
                            className={`w-full rounded-full bg-[var(--paper)] px-2 py-1 text-center tabular-nums ring-1 outline-none focus:ring-[var(--teal)] ${
                              bad ? "ring-[var(--clay)]" : "ring-[var(--line)]"
                            }`}
                          />
                          <span className="text-[10px]">{sizePriceRangeLabel(pack.id, size)}</span>
                        </label>
                      );
                    })}
                  </div>
                  {STORED_LAUNDRY_SIZES.map((size) => {
                    const msg = fieldErr[`${pack.id}:${size}`];
                    return msg ? (
                      <p key={size} className="mt-1 text-xs text-[var(--clay)]">
                        {msg}
                      </p>
                    ) : null;
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <h3 className="mt-4 text-sm font-medium">Kurutma</h3>
      <div className="mt-2 flex flex-wrap gap-2">
        {DRYING_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            aria-pressed={dryingType === opt.id}
            onClick={() => {
              setDryingType(opt.id);
              setOk("");
            }}
            className={`k-chip rounded-full px-3 py-1.5 text-sm ring-1 ${
              dryingType === opt.id ? "bg-[var(--teal)] text-white ring-[var(--teal)]" : "ring-[var(--line)]"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-[var(--muted)]">Teslim her zaman kapıda; eve kimse girmez.</p>

      {orderWarning && <p className="mt-3 text-xs text-[var(--load-low)]">{orderWarning}</p>}
      {err && <p className="mt-3 text-sm text-[var(--clay)]">{err}</p>}
      {ok && <p className="mt-3 text-sm text-[var(--teal)]">{ok}</p>}
      <button
        type="button"
        disabled={busy}
        onClick={() => void save()}
        className="k-press k-cta mt-4 w-full rounded-full bg-[var(--clay)] py-3 text-sm font-medium text-white shadow-[0_8px_20px_rgba(196,92,38,0.22)]"
      >
        {busy ? "Kaydediliyor…" : "Profili kaydet"}
      </button>
    </div>
  );
}
