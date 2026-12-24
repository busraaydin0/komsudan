"use client";

import { useMemo, useState } from "react";
import { LAUNDRY_PACKAGES } from "@/lib/laundry/packages";
import { LAUNDRY_PRODUCT_NAME, PILOT_AREA, PILOT_NEIGHBORHOODS } from "@/lib/laundry/pilot";
import { patchPreferences, postMyOffer, useCatalog } from "@/lib/api";
import { formatKm, kmBetween } from "@/lib/geo";
import {
  locationFeedback,
  rankByDistance,
  resolveLocationOrigin,
  type LocationKind,
} from "@/lib/geo/locationOrigin";
import { acquireLocation } from "@/lib/permissions";
import type { Account, DryingType, PackageId, PreferredIntent } from "@/lib/types";
import { HomeLaundryScene } from "@/components/HomeLaundryScene";
import { KomsudanLogo } from "@/components/KomsudanLogo";
import { LaundryOfferSetup } from "@/components/laundry/onboarding/LaundryOfferSetup";
import { parsePriceText, selectedOfferPriceIssue } from "@/lib/laundry/priceGrid";
import { OnboardingRoleCard } from "@/components/laundry/onboarding/OnboardingRoleCard";
import { useBackClose } from "@/lib/useBackClose";

type Step = "role" | "offer" | "location";

export function OnboardingFlow({
  account,
  onDone,
  onCancel,
  presetOffer = false,
}: {
  account: Account;
  /** `offerAdded`: bu akışta hizmet (fiyat + kurutma) kaydedildi → hizmet masasına gidilir. */
  onDone: (intent: PreferredIntent | null, offerAdded: boolean) => void;
  /** Hizmet sekmesindeki "Başla": hizmet verme niyeti işaretli açılır. */
  presetOffer?: boolean;
  /** Uygulamanın içinden açıldıysa: değişiklik kaydetmeden geri dön. */
  onCancel?: () => void;
}) {
  const [step, setStep] = useState<Step>("role");
  const [seek, setSeek] = useState(account.preferredIntent !== "offer");
  const [offer, setOffer] = useState(
    presetOffer || account.preferredIntent === "offer" || account.preferredIntent === "both",
  );
  const [dryingType, setDryingType] = useState<DryingType | null>(null);
  const [offered, setOffered] = useState<PackageId[]>([]);
  const [prices, setPrices] = useState<Record<PackageId, string>>({
    yikama: "",
    katlama: "",
    tam: "",
  });
  const [laundryAdded, setLaundryAdded] = useState(false);
  const [neighborhood, setNeighborhood] = useState(account.homeNeighborhood ?? "");
  const [home, setHome] = useState<{ lat: number; lng: number; neighborhood: string } | null>(
    account.homeLat != null && account.homeLng != null
      ? {
          lat: account.homeLat,
          lng: account.homeLng,
          neighborhood: account.homeNeighborhood ?? "",
        }
      : null,
  );
  const [busy, setBusy] = useState(false);
  const [locBusy, setLocBusy] = useState(false);
  const [locKind, setLocKind] = useState<LocationKind | "loading" | "idle">("idle");
  const [err, setErr] = useState("");
  const { providers, ready: catalogReady } = useCatalog();

  // Her adımda geri: buton ve telefonun geri tuşu (konum → hizmet → seçim → uygulama).
  function toRole() {
    setErr("");
    setStep("role");
  }
  function toOffer() {
    setErr("");
    setStep("offer");
  }
  useBackClose(Boolean(onCancel), () => onCancel?.());
  useBackClose(step !== "role", toRole);
  useBackClose(step === "location" && offer, toOffer);

  const intent: PreferredIntent | null = seek && offer ? "both" : seek ? "seek" : offer ? "offer" : null;

  function addLaundry() {
    if (!dryingType) {
      setErr("Kurutma tipini seç.");
      return false;
    }
    const issue = selectedOfferPriceIssue(offered, prices);
    if (issue) {
      setErr(issue);
      return false;
    }
    setLaundryAdded(true);
    setErr("");
    return true;
  }

  async function persistOffer() {
    if (!offer) return;
    if (!laundryAdded || !dryingType) return;
    const lat = home?.lat ?? PILOT_AREA.center.lat;
    const lng = home?.lng ?? PILOT_AREA.center.lng;
    const place = (home?.neighborhood || neighborhood || PILOT_AREA.label).trim().slice(0, 80);
    await postMyOffer({
      categoryId: "camasir",
      dryingType,
      packages: offered.map((id) => ({ id, orta: parsePriceText(prices[id])! })),
      lat,
      lng,
      neighborhood: place || PILOT_AREA.label,
    });
  }

  async function persist(extra: { completed?: boolean; skipped?: boolean }) {
    await persistOffer();
    await patchPreferences({
      intent,
      categoryIds: ["camasir"],
      homeLat: home?.lat ?? null,
      homeLng: home?.lng ?? null,
      homeNeighborhood: home?.neighborhood || neighborhood || null,
      completed: extra.completed,
      skipped: extra.skipped,
    });
  }

  async function skip() {
    setErr("");
    setBusy(true);
    try {
      await persist({ skipped: true, completed: true });
      onDone(intent, offer && laundryAdded);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Kaydedilemedi.");
    } finally {
      setBusy(false);
    }
  }

  function nextFromRole() {
    if (!intent) {
      setErr("En az birini seç veya şimdi değil de.");
      return;
    }
    setErr("");
    setStep(offer ? "offer" : "location");
  }

  function nextFromOffer() {
    if (!laundryAdded && !addLaundry()) return;
    setErr("");
    setStep("location");
  }

  const nearbyPreview = useMemo(
    () =>
      rankByDistance(providers, home ? { lat: home.lat, lng: home.lng } : PILOT_AREA.center).slice(
        0,
        5,
      ),
    [providers, home],
  );
  const locFeedback = locKind === "idle" ? null : locationFeedback(locKind);

  async function captureLocation() {
    setErr("");
    setLocBusy(true);
    setLocKind("loading");
    try {
      const result = await acquireLocation();
      const resolved = resolveLocationOrigin(
        result.status === "ok" ? result.loc : null,
        result.status === "ok" ? null : result.status,
        PILOT_AREA.center,
        PILOT_AREA.radiusKm,
      );
      // Etiket, alınan koordinata en yakın pilot mahallesi olur (önceki seçim kalıp yanlış etiketlemesin).
      const nearest = [...PILOT_NEIGHBORHOODS].sort(
        (a, b) => kmBetween(resolved.origin, a.loc) - kmBetween(resolved.origin, b.loc),
      )[0];
      const name = resolved.kind === "ok" ? (nearest?.name ?? "Çukurambar") : "Çukurambar";
      setNeighborhood(name);
      setHome({ lat: resolved.origin.lat, lng: resolved.origin.lng, neighborhood: name });
      setLocKind(resolved.kind);
    } finally {
      setLocBusy(false);
    }
  }

  function pickNeighborhood(name: string) {
    const row = PILOT_NEIGHBORHOODS.find((n) => n.name === name);
    setNeighborhood(name);
    if (row) setHome({ lat: row.loc.lat, lng: row.loc.lng, neighborhood: name });
  }

  async function finishCustomer() {
    setErr("");
    setBusy(true);
    try {
      await persist({ completed: true });
      onDone(intent, offer && laundryAdded);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Kaydedilemedi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-dvh flex-col bg-[var(--paper)] px-5 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto flex min-h-0 w-full max-w-lg flex-1 flex-col">
        <KomsudanLogo size="lg" className="shrink-0" />
        <p className="mt-3 shrink-0 font-[family-name:var(--font-display)] text-xl leading-snug">
          {LAUNDRY_PRODUCT_NAME} — harita ona göre açılsın.
        </p>

        <div className="k-rise mt-6 flex min-h-0 flex-1 flex-col rounded-3xl bg-[var(--card)] p-5 shadow-[var(--shadow-card)] ring-1 ring-[var(--line)]">
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {step !== "role" || onCancel ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => (step === "location" && offer ? toOffer() : step !== "role" ? toRole() : onCancel?.())}
              className="k-press -mt-1 mb-2 -ml-1 inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-sm text-[var(--muted)] disabled:opacity-50"
            >
              ← {step === "role" ? "Vazgeç" : "Geri"}
            </button>
          ) : null}
          {step === "role" && (
            <>
              <HomeLaundryScene />
              <h1 className="font-[family-name:var(--font-display)] text-2xl">Nasıl başlayalım?</h1>
              <p className="mt-2 text-sm text-[var(--muted)]">
                İkisini de seçebilirsin; seçili kartta ✓ görünür. Dokununca seçim açılır/kapanır.
              </p>
              <div className="mt-4 grid gap-2">
                <OnboardingRoleCard
                  on={seek}
                  title="Hizmet arıyorum"
                  hint="Çamaşırını kapında teslim et, mahalledeki komşun yıkayıp geri getirsin."
                  onClick={() => {
                    setSeek((v) => !v);
                    setErr("");
                  }}
                />
                <OnboardingRoleCard
                  on={offer}
                  title="Hizmet vermek istiyorum"
                  hint="Makine kapasiteni gir, talepleri kabul et, kazancın teslimden sonra cüzdanına yatsın."
                  onClick={() => {
                    setOffer((v) => !v);
                    setLaundryAdded(false);
                    setErr("");
                  }}
                />
              </div>
            </>
          )}

          {step === "offer" && (
            <>
              <h1 className="font-[family-name:var(--font-display)] text-2xl">{LAUNDRY_PRODUCT_NAME}</h1>
              <p className="mt-2 text-sm text-[var(--muted)]">
                Sunduğun paketleri seç. Yalnız seçili kutuya orta boy fiyatı yaz.
              </p>
              <LaundryOfferSetup
                dryingType={dryingType}
                offered={offered}
                prices={prices}
                added={laundryAdded}
                onDrying={(id) => {
                  setDryingType(id);
                  setLaundryAdded(false);
                  setErr("");
                }}
                onTogglePack={(id) => {
                  setOffered((prev) => {
                    if (prev.includes(id)) return prev.filter((x) => x !== id);
                    return LAUNDRY_PACKAGES.map((p) => p.id).filter((x) => x === id || prev.includes(x));
                  });
                  setLaundryAdded(false);
                  setErr("");
                }}
                onPrice={(id, raw) => {
                  setPrices((prev) => ({ ...prev, [id]: raw }));
                  setLaundryAdded(false);
                  setErr("");
                }}
                onAdd={() => void addLaundry()}
              />
            </>
          )}

          {step === "location" && (
            <>
              <h1 className="font-[family-name:var(--font-display)] text-2xl">Konum</h1>
              <p className="mt-2 text-sm text-[var(--muted)]">
                Yakındaki komşular için. İzin yoksa mahalle seç — Çukurambar pilotu.
              </p>
              <button
                type="button"
                disabled={busy || locBusy}
                onClick={() => void captureLocation()}
                className="k-press mt-4 w-full rounded-full bg-[var(--teal)] py-3 text-sm font-medium text-white"
              >
                {locBusy ? "Konum alınıyor…" : "Konumumu kullan"}
              </button>
              {locFeedback && (
                <div className="mt-3 rounded-2xl bg-[var(--paper)] px-3 py-2.5 ring-1 ring-[var(--line)]" role="status">
                  <p className="text-sm">{locFeedback.message}</p>
                  {locFeedback.hint && (
                    <p className="mt-1 text-xs text-[var(--muted)]">{locFeedback.hint}</p>
                  )}
                  {locFeedback.retry && (
                    <button
                      type="button"
                      disabled={locBusy}
                      onClick={() => void captureLocation()}
                      className="k-press mt-2 text-xs font-medium text-[var(--teal)]"
                    >
                      Yeniden dene
                    </button>
                  )}
                </div>
              )}
              {locKind !== "idle" && locKind !== "loading" && (
                <ul className="mt-3 space-y-1.5" aria-label="Yakındakiler">
                  {!catalogReady ? (
                    <li className="text-xs text-[var(--muted)]">Yakındakiler yükleniyor…</li>
                  ) : nearbyPreview.length === 0 ? (
                    <li className="text-xs text-[var(--muted)]">
                      Katalog boş; Çukurambar merkezi yine de açık. Mahalle seçebilirsin.
                    </li>
                  ) : (
                    nearbyPreview.map(({ item, km }) => (
                      <li
                        key={item.id}
                        className="flex items-baseline justify-between rounded-xl bg-[var(--paper)] px-3 py-2 text-sm ring-1 ring-[var(--line)]"
                      >
                        <span className="truncate font-medium">{item.name}</span>
                        <span className="ml-2 shrink-0 tabular-nums text-xs text-[var(--muted)]">
                          {item.neighborhood} · {formatKm(km)}
                        </span>
                      </li>
                    ))
                  )}
                </ul>
              )}
              <p className="mt-4 text-xs text-[var(--muted)]">veya mahalle</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {PILOT_NEIGHBORHOODS.map((n) => (
                  <button
                    key={n.name}
                    type="button"
                    onClick={() => pickNeighborhood(n.name)}
                    className={`min-h-9 rounded-full px-3 py-1.5 text-xs ring-1 ${
                      neighborhood === n.name
                        ? "bg-[var(--teal)] text-white ring-[var(--teal)]"
                        : "bg-[var(--paper)] ring-[var(--line)]"
                    }`}
                  >
                    {n.name}
                  </button>
                ))}
              </div>
            </>
          )}
          </div>

          <div className="shrink-0 border-t border-[var(--line)] pt-3">
            {err && <p className="mb-3 text-sm text-[var(--load-full)]">{err}</p>}
            {step === "role" && (
              <button
                type="button"
                disabled={busy}
                onClick={nextFromRole}
                className="k-press k-cta w-full rounded-full bg-[var(--clay)] py-3 text-sm font-medium text-white"
              >
                Devam
              </button>
            )}
            {step === "offer" && (
              <button
                type="button"
                disabled={busy}
                onClick={nextFromOffer}
                className="k-press k-cta w-full rounded-full bg-[var(--clay)] py-3 text-sm font-medium text-white"
              >
                Devam
              </button>
            )}
            {step === "location" && (
              <button
                type="button"
                disabled={busy || locBusy}
                onClick={() => void finishCustomer()}
                className="k-press k-cta w-full rounded-full bg-[var(--clay)] py-3 text-sm font-medium text-white"
              >
                {busy ? "Kaydediliyor…" : offer && laundryAdded ? "Hizmet masasına geç" : "Haritaya geç"}
              </button>
            )}
            <button type="button" disabled={busy || locBusy} onClick={() => void skip()} className="mt-1 min-h-11 w-full text-xs text-[var(--muted)]">
              Şimdi değil
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

