"use client";

import { useCallback, useEffect, useState } from "react";
import { LAUNDRY_PACKAGES } from "@/lib/laundry/packages";
import {
  fetchOrderDetail,
  fetchOrderMessages,
  patchOrder,
  postDeliveryOverride,
  postOrderDelay,
  postPickupConfirm,
  uploadOrderPhoto,
} from "@/lib/api";
import { LAUNDRY_SIZES, SIZE_LABELS, type LaundrySize } from "@/lib/laundryModel";
import { MessageBadge } from "@/components/OrderThread";
import { tl } from "@/lib/pricing";
import {
  canAddPhotos,
  providerAdvanceLabel,
  statusBadgeClass,
  statusLabel,
  type OrderStatusId,
} from "@/lib/status";
import {
  doorStage,
  formatDayTr,
  formatMachines,
  formatSlotTr,
  formatWindowTr,
  hasPhotoKind,
  lastPhotoId,
  paymentLabel,
  providerNextStep,
  remainingDelayDays,
  respondCountdown,
} from "@/lib/laundry/providerOrderView";
import { isoDateInIstanbul } from "@/lib/capacity/istanbul";
import type { Order } from "@/lib/types";
import { PhotoAdd, PhotoStrip } from "@/components/Photos";
import { DoorRouteSheet } from "@/components/laundry/provider/DoorRouteSheet";

type ActBusy = "accept" | "reject" | "advance" | "deliver" | "pickup" | "override" | "delay" | null;

const DELAY_OPTIONS = [24, 48, 72] as const;
const DELAYABLE = new Set(["accepted", "dropped_off", "washing", "ironing", "ready"]);

type PhotoBusy = "work" | "dropoff" | "delivery" | null;

/** Liste hafif gelir (foto/randevu/ek yok); kart ayrıntıyı kendisi tamamlar. */
function mergeDetail(order: Order, detail: Order | null): Order {
  if (!detail) return order;
  return {
    ...detail,
    ...order,
    photos: detail.photos,
    pickup: detail.pickup,
    delivery: detail.delivery,
    addons: detail.addons,
    review: detail.review,
    customerName: detail.customerName,
    customerNeighborhood: detail.customerNeighborhood,
    doorAddress: detail.doorAddress,
    dispute: detail.dispute,
    customerLat: detail.customerLat,
    customerLng: detail.customerLng,
  };
}

export function ProviderOrderCard({
  order: listOrder,
  onChanged,
  delay,
  onOpenMessages,
  actorId,
}: {
  order: Order;
  onChanged: () => void | Promise<void>;
  delay: number;
  onOpenMessages?: (orderId: string) => void;
  actorId?: string | null;
}) {
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState<ActBusy>(null);
  const [photoBusy, setPhotoBusy] = useState<PhotoBusy>(null);
  const [code, setCode] = useState("");
  const [overrideNote, setOverrideNote] = useState("");
  const [deliveryPhotoId, setDeliveryPhotoId] = useState<string | null>(null);
  const [confirmReject, setConfirmReject] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [delayOpen, setDelayOpen] = useState(false);
  const [delayHours, setDelayHours] = useState<number>(24);
  const [delayReason, setDelayReason] = useState("");
  const [delayDone, setDelayDone] = useState("");
  const [unread, setUnread] = useState(0);
  const [detail, setDetail] = useState<Order | null>(null);
  const [routeOpen, setRouteOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const order = mergeDetail(listOrder, detail);
  const st = order.status as OrderStatusId;
  const pack = LAUNDRY_PACKAGES.find((x) => x.id === order.packageId);
  const shownSize = order.confirmedSize ?? order.size;
  const [pickupSize, setPickupSize] = useState<LaundrySize>(order.size);
  const [colorGroups, setColorGroups] = useState(1);
  const stage = doorStage(order);
  const needsPickup = stage === "pickup";
  const needsPickupCode = stage === "pickup_code";
  const advanceLabel = providerAdvanceLabel(st, order.packageId, {
    needsPickupCode,
    pickupConfirmed: Boolean(order.pickupConfirmedAt),
    priceChangePending: order.priceChange === "pending",
  });
  const isProvider = Boolean(actorId) && actorId === order.providerId;
  const hasDropoffPhoto = hasPhotoKind(order.photos, "dropoff");
  const hasDeliveryPhoto = hasPhotoKind(order.photos, "delivery");
  const overridePhotoId = deliveryPhotoId ?? lastPhotoId(order.photos, "delivery");
  const nextStep = isProvider ? providerNextStep(order) : null;
  const countdown = st === "pending" ? respondCountdown(order.respondBy, now) : null;
  const pay = paymentLabel(order.paymentStatus);
  // O15: kodsuz teslim teslim gününden önce yok. Kapı kontrolü kabul edilir edilmez açık (kapıya erken varılabilir).
  const codelessLocked = Boolean(order.delivery?.date) && isoDateInIstanbul(new Date(now)) < order.delivery!.date;
  const delayDaysLeft = remainingDelayDays(
    order.originalPromisedDate,
    order.promisedDeliveryDate ?? order.estimatedDeliveryDate,
  );
  const canDelay = isProvider && DELAYABLE.has(st) && !order.express && !order.adminHold && delayDaysLeft > 0;
  const needsRejectReason = st === "accepted";
  const heldAmount = order.payment?.amount;

  const loadDetail = useCallback(async () => {
    try {
      setDetail(await fetchOrderDetail(listOrder.id));
    } catch {
      /* liste verisiyle devam */
    }
  }, [listOrder.id]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail, listOrder.updatedAt, listOrder.status]);

  useEffect(() => {
    if (st !== "pending" && st !== "accepted" && st !== "ready") return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [st]);

  useEffect(() => {
    let alive = true;
    const pull = () =>
      void fetchOrderMessages(listOrder.id)
        .then((data) => {
          if (alive) setUnread(data.unreadCount ?? 0);
        })
        .catch(() => undefined);
    pull();
    const t = setInterval(pull, 15_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [listOrder.id]);

  async function refresh() {
    await Promise.all([loadDetail(), onChanged()]);
  }

  async function act(action: "accept" | "reject" | "advance" | "deliver") {
    if (busy) return;
    setBusy(action);
    setErr("");
    try {
      const pin = action === "deliver" || (action === "advance" && needsPickupCode) ? code : undefined;
      await patchOrder(order.id, action, pin, action === "reject" ? rejectReason : undefined);
      setCode("");
      setConfirmReject(false);
      setRejectReason("");
      await refresh();
      if (action === "accept") {
        // Kabul eder etmez kapı adımı (fotoğraf, boy, kod) ekranda olsun.
        window.setTimeout(() => {
          document
            .querySelector(`[data-door-check="${order.id}"]`)
            ?.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 150);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "İşlem alınamadı.");
    } finally {
      setBusy(null);
    }
  }

  async function upload(file: File, kind: Exclude<PhotoBusy, null>) {
    if (photoBusy) return;
    setPhotoBusy(kind);
    setErr("");
    try {
      const photo = await uploadOrderPhoto(order.id, file, kind === "work" ? undefined : kind);
      if (kind === "delivery") setDeliveryPhotoId(photo.id);
      await refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Fotoğraf yüklenemedi.");
    } finally {
      setPhotoBusy(null);
    }
  }

  async function confirmPickup() {
    setBusy("pickup");
    setErr("");
    try {
      await postPickupConfirm(order.id, { confirmedSize: pickupSize, addons: order.addons, colorGroups });
      await refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Doğrulama kaydedilemedi.");
    } finally {
      setBusy(null);
    }
  }

  async function submitDelay() {
    if (busy) return;
    setBusy("delay");
    setErr("");
    try {
      await postOrderDelay(order.id, Math.min(delayHours, delayDaysLeft * 24), delayReason);
      setDelayOpen(false);
      setDelayReason("");
      setDelayDone("Teslim ertelendi; müşteriye bildirildi.");
      await refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Erteleme kaydedilemedi.");
    } finally {
      setBusy(null);
    }
  }

  async function requestOverride() {
    if (!overridePhotoId) return;
    setBusy("override");
    setErr("");
    try {
      await postDeliveryOverride(order.id, { photoId: overridePhotoId, note: overrideNote.trim() });
      setOverrideNote("");
      await refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Talep açılamadı.");
    } finally {
      setBusy(null);
    }
  }

  const deliveryDate = order.delivery?.date;
  const promised = order.promisedDeliveryDate;

  const codeEntry =
    isProvider && needsPickupCode ? (
        <div className="w-full">
          <label className="text-xs text-[var(--muted)]">Müşterinin 4 haneli alım kodu</label>
          <input
            inputMode="numeric"
            maxLength={4}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
            onFocus={(e) => e.currentTarget.scrollIntoView({ block: "center", behavior: "smooth" })}
            className="mt-1 w-24 rounded-full bg-[var(--paper)] px-3 py-1.5 text-center font-[family-name:var(--font-display)] text-lg tabular-nums tracking-[0.2em] ring-1 ring-[var(--line)]"
          />
        </div>
    ) : null;
  const advanceButton =
    isProvider && advanceLabel && st !== "pending" && st !== "ready" && st !== "admin_pending" ? (
        <button
          type="button"
          disabled={busy !== null || (needsPickupCode && code.length !== 4)}
          onClick={() => void act("advance")}
          className="k-press k-cta rounded-full bg-[var(--ink)] min-h-10 px-4 py-2 text-xs text-[var(--paper)] disabled:opacity-50"
        >
          {busy === "advance" ? "…" : advanceLabel}
        </button>
    ) : null;
  const doorCheck =
    isProvider && needsPickup ? (
        <div data-door-check={order.id} className="mt-1 w-full rounded-2xl bg-[var(--paper)] p-3 ring-1 ring-[var(--line)]">
          <p className="text-xs font-medium text-[var(--teal)]">Kapıda doğrula</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <PhotoAdd
              label={photoBusy === "dropoff" ? "Yükleniyor…" : hasDropoffPhoto ? "Bir kare daha" : "Kapı fotoğrafı"}
              busy={photoBusy !== null}
              onPick={(file) => void upload(file, "dropoff")}
            />
            {hasDropoffPhoto ? (
              <span className="text-xs text-[var(--teal)]">✓ Kapı fotoğrafı yüklendi</span>
            ) : (
              <span className="text-xs text-[var(--muted)]">Önce fotoğraf çek</span>
            )}
          </div>
          <PhotoStrip photos={order.photos.filter((p) => p.kind === "dropoff")} size="sm" />
          <p className="mt-3 text-xs text-[var(--muted)]">Gerçek boy</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {LAUNDRY_SIZES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setPickupSize(s)}
                className={`k-chip min-h-9 rounded-full px-3 py-1.5 text-xs ring-1 ${
                  pickupSize === s ? "bg-[var(--teal)] text-white" : "ring-[var(--line)]"
                }`}
              >
                {SIZE_LABELS[s].title}
              </button>
            ))}
          </div>
          <label className="mt-2 block text-xs text-[var(--muted)]">
            Renk grubu sayısı
            <select
              className="mt-1 w-full rounded-lg bg-[var(--card)] px-2 py-1 text-sm ring-1 ring-[var(--line)]"
              value={colorGroups}
              onChange={(e) => setColorGroups(Number(e.target.value))}
            >
              {[1, 2, 3].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            disabled={busy !== null || !hasDropoffPhoto || !detail}
            className="k-press k-cta mt-3 w-full rounded-full bg-[var(--clay)] py-2 text-xs text-white disabled:opacity-50"
            onClick={() => void confirmPickup()}
          >
            {busy === "pickup" ? "Kaydediliyor…" : "Boyu kaydet ve müşteriye gönder"}
          </button>
        </div>
    ) : null;
  const deliveryForm =
    isProvider && st === "ready" && !order.adminHold ? (
        <form
          className="mt-3"
          onSubmit={(e) => {
            e.preventDefault();
            void act("deliver");
          }}
        >
          <p className="text-xs text-[var(--muted)]">
            Önce teslim fotoğrafı yükle. Müşterinin 4 haneli teslim kodunu gir; kapıya/komşuya bırakma yok.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <PhotoAdd
              label={photoBusy === "delivery" ? "Yükleniyor…" : "Teslim fotoğrafı"}
              busy={photoBusy !== null}
              onPick={(file) => void upload(file, "delivery")}
            />
            {hasDeliveryPhoto && <span className="text-xs text-[var(--teal)]">✓ Teslim fotoğrafı yüklendi</span>}
          </div>
          <div className="mt-2 flex gap-2">
            <input
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={4}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
              onFocus={(e) => e.currentTarget.scrollIntoView({ block: "center", behavior: "smooth" })}
              placeholder="••••"
              className="w-24 rounded-full bg-[var(--paper)] px-3 py-1.5 text-center font-[family-name:var(--font-display)] text-lg tabular-nums tracking-[0.2em] ring-1 ring-[var(--line)] outline-none focus:ring-[var(--teal)]"
              aria-label="Teslim kodu"
            />
            <button
              type="submit"
              disabled={busy !== null || code.length !== 4 || !hasDeliveryPhoto}
              className="k-press k-cta rounded-full bg-[var(--teal)] min-h-10 px-4 py-2 text-xs text-white disabled:opacity-50"
            >
              {busy === "deliver" ? "…" : "Doğrula · tahsil et"}
            </button>
          </div>
          <div className="mt-3 border-t border-[var(--line)] pt-3">
            <p className="text-xs text-[var(--muted)]">
              Müşteri kodu veremiyorsa (evde yok); kapıya bırakma yasak.
              {codelessLocked && order.delivery ? ` Kodsuz teslim ${formatDayTr(order.delivery.date)} günü açılır.` : ""}
            </p>
            <textarea
              value={overrideNote}
              onChange={(e) => setOverrideNote(e.target.value)}
              placeholder="Kısa gerekçe"
              rows={2}
              className="mt-1 w-full rounded-xl bg-[var(--paper)] px-3 py-2 text-xs ring-1 ring-[var(--line)]"
            />
            <button
              type="button"
              disabled={
                busy !== null ||
                codelessLocked ||
                !hasDeliveryPhoto ||
                !overridePhotoId ||
                overrideNote.trim().length < 3
              }
              className="k-press mt-2 w-full rounded-full py-2 text-xs ring-1 ring-[var(--clay)] disabled:opacity-50"
              onClick={() => void requestOverride()}
            >
              {busy === "override" ? "…" : "Kodsuz teslim bildir (admin onayı)"}
            </button>
          </div>
        </form>
    ) : null;

  /** Kapıda yapılacak iş (fotoğraf, boy, kod, teslim) şu an var mı: yol tarifinden de açılır. */
  const doorWork = Boolean(codeEntry || doorCheck || deliveryForm);

  return (
    <li
      className="k-rise rounded-3xl bg-[var(--card)] p-4 ring-1 ring-[var(--line)] transition-shadow duration-200 hover:shadow-[0_10px_28px_rgba(28,23,18,0.08)]"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <p className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium ${statusBadgeClass(st)}`}>
          {statusLabel(st, "provider")}
        </p>
        {order.express && (
          <p className="inline-flex rounded-full bg-[var(--clay)] px-2 py-0.5 text-[11px] font-medium text-white">
            ACİL · 24 sa
          </p>
        )}
        {countdown && <p className="text-[11px] font-medium text-[var(--clay)] tabular-nums">{countdown}</p>}
      </div>
      <p className="mt-2 font-medium">
        {order.publicCode ? `${order.publicCode} · ` : ""}
        {SIZE_LABELS[shownSize]?.title ?? shownSize} · ≈{formatMachines(order.machineUnits)} makine
        {pack ? ` · ${pack.title}` : ""}
      </p>
      <div className="mt-1 space-y-0.5 text-sm text-[var(--muted)]">
        <p>Alım: {order.pickup ? formatWindowTr(order.pickup) : formatSlotTr(order.slot)}</p>
        {(order.delivery || promised) && (
          <p>
            Teslim:{" "}
            {order.delivery ? formatWindowTr(order.delivery) : formatDayTr(promised!)}
            {promised && deliveryDate && promised !== deliveryDate ? ` (söz verilen: ${formatDayTr(promised)})` : ""}
          </p>
        )}
        {isProvider && st !== "pending" && st !== "rejected" && (
          <p>
            {order.customerName
              ? `Müşteri: ${order.customerName}${order.customerNeighborhood ? ` · ${order.customerNeighborhood}` : ""}`
              : null}
          </p>
        )}
        {isProvider && order.doorAddress && (
          <p className="text-[var(--ink)]">Kapı adresi: {order.doorAddress}</p>
        )}
        {isProvider && detail && !order.doorAddress && ["accepted", "dropped_off", "washing", "ironing", "ready"].includes(st) && (
          <p className="text-xs">Kapı adresi girilmemiş; Mesajlar’dan sor.</p>
        )}
        {isProvider && st === "pending" && (
          <p className="text-xs">Kapı adresi kabul edince görünür.</p>
        )}
        {isProvider && (st === "pending" || st === "accepted") && (
          <p className="text-xs font-medium text-[var(--teal)]">
            {order.handoff === "customer_drops"
              ? "Müşteri çamaşırı senin kapına getirecek."
              : "Çamaşırı müşterinin kapısından sen alacaksın."}
          </p>
        )}
        {isProvider &&
          order.customerLat != null &&
          order.customerLng != null &&
          // Yol tarifi isteğe bağlı: kapıya gidilen her aşamada açılabilir (kapı kontrolünden sonra da, kod beklerken).
          (st === "ready" || (st === "accepted" && order.handoff !== "customer_drops")) && (
          <button
            type="button"
            onClick={() => setRouteOpen(true)}
            className="k-press mt-2 rounded-full bg-[var(--teal)] min-h-10 px-4 py-2 text-xs font-medium text-white"
          >
            {st === "ready" ? "Teslim için yol tarifi" : "Alım için yol tarifi"}
          </button>
        )}
      </div>
      {routeOpen && (
        <DoorRouteSheet
          orderId={order.id}
          title={st === "ready" ? "Müşteri kapısına teslim" : "Müşteri kapısından alım"}
          onClose={() => setRouteOpen(false)}
          doorWork={
            doorWork ? (
              <>
                {codeEntry}
                {advanceButton}
                {doorCheck}
                {deliveryForm}
              </>
            ) : null
          }
          doorWorkLabel={st === "ready" ? "Teslim fotoğrafı ve kod" : "Fotoğraf ve kod"}
          error={err}
        />
      )}
      {order.note && <p className="mt-1 text-sm">Not: {order.note}</p>}
      {order.photos.length > 0 && !needsPickup && <PhotoStrip photos={order.photos} size="sm" />}
      <p className="mt-2 text-sm tabular-nums">
        {order.priceChange === "pending" && heldAmount && heldAmount !== order.total ? (
          <span className="mr-1 text-[var(--muted)] line-through">{tl(heldAmount)}</span>
        ) : null}
        {tl(order.total)}
        {st === "cancelled" || st === "rejected" ? "" : ` · Net kazancın ${tl(order.total - order.commission)}`}
        {pay ? ` · ${pay}` : ""}
      </p>
      {nextStep && (
        <p className="mt-2 text-xs text-[var(--teal)]">
          <span className="font-medium">Sıradaki adım:</span> {nextStep}
        </p>
      )}
      {err && <p className="k-rise mt-2 text-sm text-[var(--clay)]">{err}</p>}
      {isProvider && stage === "price_pending" && (
        <p className="mt-2 rounded-2xl bg-[var(--sand)] px-3 py-2 text-xs leading-snug">
          Müşteri yeni boyu ({SIZE_LABELS[shownSize]?.title ?? shownSize}, {tl(order.total)}) onaylıyor. Onaylarsa alım
          kodu açılır, reddederse sipariş iptal olur.
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {isProvider && st === "pending" && (
          <>
            <button
              type="button"
              disabled={busy !== null}
              onClick={() => void act("accept")}
              className="k-press k-cta rounded-full bg-[var(--teal)] min-h-10 px-4 py-2 text-xs text-white disabled:opacity-50"
            >
              {busy === "accept" ? "…" : "Kabul et"}
            </button>
            {!confirmReject ? (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => setConfirmReject(true)}
                className="k-press rounded-full min-h-10 px-4 py-2 text-xs ring-1 ring-[var(--line)]"
              >
                Reddet
              </button>
            ) : null}
          </>
        )}
        {isProvider && st === "accepted" && order.canProviderReject && !confirmReject && (
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => setConfirmReject(true)}
            className="k-press rounded-full min-h-10 px-4 py-2 text-xs ring-1 ring-[var(--line)]"
          >
            Alamayacağım · iptal et
          </button>
        )}
        {isProvider && confirmReject && (st === "pending" || order.canProviderReject) && (
          <div className="w-full rounded-2xl bg-[var(--paper)] p-3 ring-1 ring-[var(--line)]">
            <label className="text-xs text-[var(--muted)]" htmlFor={`reject-${order.id}`}>
              {needsRejectReason ? "Gerekçe (müşteriye gösterilir, zorunlu)" : "Gerekçe (isteğe bağlı, müşteriye gösterilir)"}
            </label>
            <textarea
              id={`reject-${order.id}`}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={2}
              maxLength={300}
              placeholder="Örn. Bu hafta makinem arızalı."
              className="mt-1 w-full resize-none rounded-xl bg-[var(--card)] px-3 py-2 text-xs ring-1 ring-[var(--line)]"
            />
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                disabled={busy !== null || (needsRejectReason && rejectReason.trim().length < 3)}
                onClick={() => void act("reject")}
                className="k-press rounded-full bg-[var(--clay)] min-h-10 px-4 py-2 text-xs text-white disabled:opacity-50"
              >
                {busy === "reject" ? "…" : "Reddet · müşteriye bildir"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmReject(false);
                  setRejectReason("");
                }}
                className="k-press rounded-full min-h-10 px-4 py-2 text-xs ring-1 ring-[var(--line)]"
              >
                Vazgeç
              </button>
            </div>
          </div>
        )}
        {isProvider && stage === "summary_pending" && (
          <p className="w-full text-xs text-[var(--muted)]">Müşteri kapı özetini onaylayınca alım kodunu girebilirsin.</p>
        )}
        {codeEntry}
        {advanceButton}
        {doorCheck}
        <button
          type="button"
          onClick={() => onOpenMessages?.(order.id)}
          className="k-press rounded-full min-h-10 px-4 py-2 text-xs ring-1 ring-[var(--line)]"
        >
          Mesajlar
          <MessageBadge count={unread} />
        </button>
        {isProvider && canAddPhotos(order.status) && !needsPickup && st !== "ready" && (
          <PhotoAdd
            label={photoBusy === "work" ? "Yükleniyor…" : "İş fotoğrafı"}
            busy={photoBusy !== null}
            onPick={(file) => void upload(file, "work")}
          />
        )}
      </div>
      {deliveryForm}
      {canDelay && !delayOpen && (
        <button
          type="button"
          onClick={() => {
            setDelayDone("");
            setDelayHours((h) => Math.min(h, delayDaysLeft * 24));
            setDelayOpen(true);
          }}
          className="k-press mt-1 min-h-10 text-xs text-[var(--muted)] underline underline-offset-2"
        >
          Teslimi ertele
        </button>
      )}
      {canDelay && delayOpen && (
        <div className="mt-3 rounded-2xl bg-[var(--paper)] p-3 ring-1 ring-[var(--line)]">
          <p className="text-xs font-medium">Teslimi ertele</p>
          <p className="mt-1 text-[11px] text-[var(--muted)]">
            Toplam erteleme ilk söz verilen günden
            {order.originalPromisedDate ?? promised ? ` (${formatDayTr((order.originalPromisedDate ?? promised)!)})` : ""} en
            fazla 72 saat; kalan hakkın {delayDaysLeft} gün. Müşteriye bildirilir; çamaşır alınmadıysa ücretsiz iptal
            hakkı doğar.
          </p>
          <div className="mt-2 flex gap-1.5" role="group" aria-label="Erteleme süresi">
            {DELAY_OPTIONS.filter((h) => h <= delayDaysLeft * 24).map((h) => (
              <button
                key={h}
                type="button"
                aria-pressed={delayHours === h}
                onClick={() => setDelayHours(h)}
                className={`k-chip min-h-9 rounded-full px-3 py-1.5 text-xs ring-1 ${
                  delayHours === h ? "bg-[var(--ink)] text-[var(--paper)] ring-[var(--ink)]" : "ring-[var(--line)]"
                }`}
              >
                {h / 24} gün
              </button>
            ))}
          </div>
          <textarea
            value={delayReason}
            onChange={(e) => setDelayReason(e.target.value)}
            rows={2}
            maxLength={500}
            placeholder="Gerekçe (müşteriye gösterilir)"
            className="mt-2 w-full resize-none rounded-xl bg-[var(--card)] px-3 py-2 text-xs ring-1 ring-[var(--line)]"
          />
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              disabled={busy !== null || delayReason.trim().length < 3}
              onClick={() => void submitDelay()}
              className="k-press rounded-full bg-[var(--clay)] min-h-10 px-4 py-2 text-xs text-white disabled:opacity-50"
            >
              {busy === "delay" ? "…" : "Ertele · müşteriye bildir"}
            </button>
            <button
              type="button"
              onClick={() => setDelayOpen(false)}
              className="k-press rounded-full min-h-10 px-4 py-2 text-xs ring-1 ring-[var(--line)]"
            >
              Vazgeç
            </button>
          </div>
        </div>
      )}
      {delayDone && !delayOpen ? <p className="k-rise mt-2 text-xs text-[var(--teal)]">{delayDone}</p> : null}
      {isProvider && DELAYABLE.has(st) && !order.express && !order.adminHold && order.delayCount > 0 && delayDaysLeft === 0 ? (
        <p className="mt-3 text-[11px] text-[var(--muted)]">Erteleme hakkı doldu (ilk sözden en fazla 3 gün).</p>
      ) : null}
      {st === "admin_pending" && order.adminHold && (
        <p className="mt-3 text-xs text-[var(--clay)]">Kodsuz teslim inceleniyor; müşteri itiraz süresi açık.</p>
      )}
    </li>
  );
}
