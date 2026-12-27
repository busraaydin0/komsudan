"use client";

import {
  ADDON_KINDS,
  ADDON_VARIANTS,
  LAUNDRY_SIZES,
  halfUnitsToMachines,
  machineUnitsFor,
  SIZE_LABELS,
  type LaundrySize,
  type OrderAddonLine,
} from "@/lib/laundryModel";
import { addonQty, setAddonQty } from "@/lib/laundry/addonLines";
import {
  ADDRESS_MAX,
  ADDRESS_MIN,
  ADDON_KIND_LABELS,
  ADDON_VARIANT_LABELS,
  addonUnitPrice,
  checkoutBackLabel,
  checkoutPlaceState,
  notePlaceholder,
  placeBlockReason,
  priceBreakdown,
  priceBreakdownText,
  sizeExceedsLimit,
  sizeUnitPrice,
  windowLineTr,
} from "@/lib/laundry/customerUi";
import { tl } from "@/lib/pricing";
import { AppointmentCalendar } from "@/components/AppointmentCalendar";
import { CALENDAR_COPY } from "@/lib/calendar/gapCopy";
import type { AppointmentWindow, PackageId, Provider } from "@/lib/types";

export function CustomerCheckoutSheet({
  p,
  pkg,
  size,
  onSize,
  addons,
  onAddons,
  express,
  expressBlock,
  onExpress,
  scheduleStep,
  onScheduleStep,
  pickup,
  onPickup,
  delivery,
  onDelivery,
  maxPickupDate,
  note,
  onNote,
  address,
  onAddress,
  handoff,
  onHandoff,
  quote,
  walletBalance,
  err,
  placing,
  onBack,
  onPlace,
  onTopUp,
}: {
  p: Provider;
  pkg: PackageId;
  size: LaundrySize;
  onSize: (s: LaundrySize) => void;
  addons: OrderAddonLine[];
  onAddons: (a: OrderAddonLine[]) => void;
  express: boolean;
  /** Acil seçilemiyorsa neden (düğme disabled + gerekçe). */
  expressBlock: string | null;
  onExpress: (v: boolean) => void;
  scheduleStep: "pickup" | "delivery";
  onScheduleStep: (s: "pickup" | "delivery") => void;
  pickup: AppointmentWindow | null;
  onPickup: (w: AppointmentWindow) => void;
  delivery: AppointmentWindow | null;
  onDelivery: (w: AppointmentWindow) => void;
  maxPickupDate?: string;
  note: string;
  onNote: (s: string) => void;
  /** Y10: kapı adresi (bina / daire / kapı notu); verene kabulden sonra görünür. */
  address: string;
  onAddress: (s: string) => void;
  handoff: "provider_picks" | "customer_drops";
  onHandoff: (v: "provider_picks" | "customer_drops") => void;
  quote: {
    total: number;
    subtotal: number;
    sizePrice: number;
    machineUnits?: number;
  };
  walletBalance: number | null;
  err: string;
  placing: boolean;
  onBack: () => void;
  onPlace: () => void;
  /** Bakiye eksik → cüzdan (checkout state korunur). */
  onTopUp?: () => void;
}) {
  const blockReason = placeBlockReason(p, quote.machineUnits);
  const placeState = checkoutPlaceState({
    blockReason,
    pickup,
    delivery,
    total: quote.total,
    walletBalance,
    address,
  });
  const breakdown = priceBreakdownText(priceBreakdown(p, { pkg, size, addons, express }, quote), quote.total);

  return (
    <div className="flex min-h-full flex-col">
      <div className="flex-1 p-4 pt-2 pb-28">
      <button
        type="button"
        onClick={onBack}
        className="k-press -my-2 -ml-2 inline-flex min-h-11 items-center px-2 text-sm text-[var(--muted)]"
      >
        {checkoutBackLabel()}
      </button>
      <h2 className="mt-2 font-[family-name:var(--font-display)] text-2xl">Boy</h2>
      <p className="mt-1 text-xs text-[var(--muted)]">
        Küçük / orta / büyük veya 3–5 makine. Renk ayrımı standart; ek ücret yok.
        {p.capacity?.configured
          ? ` Bu hizmet veren tek siparişte en fazla ≈${halfUnitsToMachines(p.capacity.maxUnitsPerOrder)} makine alır.`
          : ""}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {LAUNDRY_SIZES.map((s) => {
          const tooBig = sizeExceedsLimit(p, machineUnitsFor(s, []));
          return (
          <button
            key={s}
            type="button"
            disabled={tooBig && size !== s}
            onClick={() => onSize(s)}
            className={`k-chip rounded-2xl px-4 py-3 text-left ring-1 disabled:cursor-not-allowed disabled:opacity-40 ${
              size === s ? "bg-[var(--teal)] text-white ring-[var(--teal)]" : "ring-[var(--line)]"
            }`}
          >
            <span className="flex items-baseline justify-between gap-2">
              <span className="font-medium">{SIZE_LABELS[s].title}</span>
              {sizeUnitPrice(p, pkg, s) != null ? (
                <span className="text-xs tabular-nums">{tl(sizeUnitPrice(p, pkg, s)!)}</span>
              ) : null}
            </span>
            <span className="mt-0.5 block text-xs opacity-90">
              {tooBig ? "Bu hizmet verenin tek sipariş sınırını aşar" : SIZE_LABELS[s].hint}
            </span>
          </button>
          );
        })}
      </div>
      <h3 className="mt-5 text-sm font-medium">Ekler</h3>
      <p className="mt-1 text-xs text-[var(--muted)]">Yorgan / battaniye · her ek ≈ 1 makine</p>
      <div className="mt-2 space-y-2">
        {ADDON_KINDS.map((kind) => (
          <div key={kind} className="rounded-2xl ring-1 ring-[var(--line)] p-3">
            <p className="text-sm font-medium">{ADDON_KIND_LABELS[kind]}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {ADDON_VARIANTS.map((variant) => {
                const qty = addonQty(addons, kind, variant);
                return (
                  <div key={variant} className="flex items-center gap-2 rounded-full bg-[var(--paper)] px-2 py-1 ring-1 ring-[var(--line)]">
                    <span className="text-xs">
                      {ADDON_VARIANT_LABELS[variant]}
                      {addonUnitPrice(p, kind, variant) != null ? ` · ${tl(addonUnitPrice(p, kind, variant)!)}` : ""}
                    </span>
                    <button
                      type="button"
                      aria-label="Azalt"
                      className="k-press px-2"
                      onClick={() => onAddons(setAddonQty(addons, kind, variant, Math.max(0, qty - 1)))}
                    >
                      −
                    </button>
                    <span className="tabular-nums text-sm w-4 text-center">{qty}</span>
                    <button
                      type="button"
                      aria-label="Artır"
                      className="k-press px-2"
                      onClick={() => onAddons(setAddonQty(addons, kind, variant, qty + 1))}
                    >
                      +
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {blockReason ? <p className="mt-2 text-xs text-[var(--clay)]">{blockReason}</p> : null}
      <button
        type="button"
        disabled={!express && expressBlock != null}
        aria-pressed={express}
        onClick={() => onExpress(!express)}
        className={`k-chip mt-4 min-h-9 rounded-full px-3 py-1.5 text-xs ring-1 disabled:cursor-not-allowed disabled:opacity-40 ${
          express ? "bg-[var(--teal)] text-white ring-[var(--teal)]" : "ring-[var(--line)]"
        }`}
      >
        Acil teslim
      </button>
      {!express && expressBlock ? <p className="mt-1 text-xs text-[var(--muted)]">{expressBlock}</p> : null}
      {express ? (
        <p className="mt-2 text-xs text-[var(--muted)]">
          Bugün alım · teslim alımdan sonraki 24 saat içinde · 15 dk cevap · +%40. Seçtiğin teslim penceresi
          aşılırsa acil ücreti iade edilir.
        </p>
      ) : null}
      <p className="mt-3 text-sm font-medium">Çamaşırı kim götürecek?</p>
      <div className="mt-2 grid gap-2">
        <button
          type="button"
          aria-pressed={handoff === "provider_picks"}
          onClick={() => onHandoff("provider_picks")}
          className={`rounded-2xl px-3 py-2 text-left text-sm ring-1 ${
            handoff === "provider_picks" ? "bg-[var(--sand)] ring-[var(--teal)]" : "ring-[var(--line)]"
          }`}
        >
          Yıkayan kapımdan alsın
        </button>
        <button
          type="button"
          aria-pressed={handoff === "customer_drops"}
          onClick={() => onHandoff("customer_drops")}
          className={`rounded-2xl px-3 py-2 text-left text-sm ring-1 ${
            handoff === "customer_drops" ? "bg-[var(--sand)] ring-[var(--teal)]" : "ring-[var(--line)]"
          }`}
        >
          Ben götürüp bırakayım
        </button>
      </div>
      <p className="mt-2 text-sm text-[var(--muted)]">
        {handoff === "customer_drops"
          ? "Alım penceresinde çamaşırı hizmet verenin kapısına sen bırakırsın. Yol tarifi sana çıkar. Hazır olunca hizmet veren kapına getirir."
          : "Hizmet veren alım penceresinde kapına gelir, çamaşırı yüz yüze alır. Yol tarifi ona çıkar. Hazır olunca yine kapına getirir."}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => onScheduleStep("pickup")}
          className={`k-chip min-h-9 rounded-full px-3 py-1.5 text-xs ring-1 ${scheduleStep === "pickup" ? "bg-[var(--ink)] text-[var(--paper)]" : "ring-[var(--line)]"}`}
        >
          1 · Alım{pickup ? ` · ${windowLineTr(pickup)}` : ""}
        </button>
        <button
          type="button"
          disabled={!pickup}
          onClick={() => onScheduleStep("delivery")}
          title={!pickup ? CALENDAR_COPY.pickupFirst : undefined}
          className={`k-chip min-h-9 rounded-full px-3 py-1.5 text-xs ring-1 ${scheduleStep === "delivery" ? "bg-[var(--ink)] text-[var(--paper)]" : "ring-[var(--line)]"} disabled:opacity-40`}
        >
          2 · Teslim{delivery ? ` · ${windowLineTr(delivery)}` : ""}
        </button>
      </div>
      {!pickup ? <p className="mt-2 text-xs text-[var(--muted)]">{CALENDAR_COPY.pickupFirst}</p> : null}
      {blockReason ? (
        <p className="mt-3 rounded-2xl bg-[var(--paper)] px-3 py-2 text-xs text-[var(--muted)] ring-1 ring-[var(--line)]">
          Takvim, seçim bu hizmet verenin sınırına sığınca açılır.
        </p>
      ) : scheduleStep === "pickup" || !pickup ? (
        <AppointmentCalendar
          providerId={p.id}
          title="Alım penceresi (2 saat)"
          maxDate={maxPickupDate}
          express={express}
          neededUnits={quote.machineUnits}
          value={pickup}
          onPick={onPickup}
        />
      ) : (
        <AppointmentCalendar
          providerId={p.id}
          title="Teslim penceresi"
          delivery={{ pickup, packageId: pkg, size, addons, express }}
          value={delivery}
          onPick={onDelivery}
        />
      )}
      <label className="mt-4 block text-sm font-medium" htmlFor="checkout-address">
        Kapı adresi
      </label>
      <p className="text-xs text-[var(--muted)]">
        Sokak, bina, daire. Temiz çamaşır bu adrese getirilir; hizmet veren adresi yalnız kabul edince görür.
      </p>
      <textarea
        id="checkout-address"
        value={address}
        onChange={(e) => onAddress(e.target.value)}
        maxLength={ADDRESS_MAX}
        autoComplete="street-address"
        placeholder="Örn. Cevizlidere Cad. 12/5, B blok, kapı kodu 1907"
        enterKeyHint="next"
        className="mt-1 w-full scroll-mb-56 resize-none rounded-2xl bg-[var(--paper)] px-3 py-2 text-sm ring-1 ring-[var(--line)] outline-none transition-[box-shadow] duration-200 focus:ring-[var(--teal)]"
        rows={2}
      />
      {address.trim().length > 0 && address.trim().length < ADDRESS_MIN ? (
        <p className="mt-1 text-xs text-[var(--clay)]">
          Adres çok kısa: en az {ADDRESS_MIN} karakter yaz (sokak, bina, daire).
        </p>
      ) : null}
      <textarea
        value={note}
        onChange={(e) => onNote(e.target.value)}
        placeholder={notePlaceholder()}
        aria-label="Hizmet verene not"
        maxLength={500}
        className="mt-4 w-full scroll-mb-56 resize-none rounded-2xl bg-[var(--paper)] px-3 py-2 text-sm ring-1 ring-[var(--line)] outline-none transition-[box-shadow] duration-200 focus:ring-[var(--teal)]"
        rows={2}
      />
      {err ? (
        <p role="alert" className="k-rise mt-2 text-sm text-[var(--clay)]">
          {err}
        </p>
      ) : null}
      </div>
      <div className="sticky bottom-0 z-10 border-t border-[var(--line)] bg-[var(--card)] px-4 pb-4 pt-3">
        <p className="font-[family-name:var(--font-display)] text-2xl tabular-nums">{tl(quote.total)}</p>
        {breakdown ? <p className="text-xs text-[var(--muted)]">{breakdown}</p> : null}
        <p className="mt-0.5 text-xs text-[var(--muted)]">
          {walletBalance != null ? `Bakiyen ${tl(walletBalance)} · ` : ""}
          Bu sipariş için {tl(quote.total)} ayrılacak; teslim kodunda ödenir.
        </p>
        {placeState.shortfall > 0 && onTopUp ? (
          <button
            type="button"
            onClick={onTopUp}
            className="k-press mt-2 w-full rounded-full py-2 text-sm text-[var(--clay)] ring-1 ring-[var(--clay)]"
          >
            {tl(placeState.shortfall)} eksik · Bakiye yükle
          </button>
        ) : null}
        <button
          type="button"
          disabled={placing || placeState.reason != null}
          onClick={onPlace}
          className="k-press k-cta mt-3 w-full rounded-full bg-[var(--clay)] py-3 text-sm font-medium text-white shadow-[0_8px_20px_rgba(196,92,38,0.22)] disabled:opacity-40"
        >
          {placing ? "Gönderiliyor…" : (placeState.reason ?? "Siparişi ver")}
        </button>
      </div>
    </div>
  );
}
