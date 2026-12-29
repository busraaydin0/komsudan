"use client";

import { useState } from "react";
import { SIZE_LABELS } from "@/lib/laundryModel";
import { LAUNDRY_PACKAGES } from "@/lib/laundry/packages";
import { tl } from "@/lib/pricing";
import {
  isInsufficientBalance,
  patchOrder,
  postDispute,
  postPickupSummaryApprove,
  postPriceChange,
  postReview,
} from "@/lib/api";
import {
  closedOrderExplanation,
  handoffTrackLine,
  shortDayTr,
  suggestsOtherProvider,
  windowLineTr,
} from "@/lib/laundry/customerUi";
import {
  customerStatusHint,
  statusMeta,
  trackHighlightStatus,
  trackSteps,
} from "@/lib/status";
import { PhotoStrip, ReviewComposer, ReviewList } from "@/components/Photos";
import { DoorRouteSheet } from "@/components/laundry/provider/DoorRouteSheet";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import type { Order, Provider } from "@/lib/types";

export function CustomerOrderTrack({
  order,
  provider,
  backLabel,
  onBack,
  onReload,
  onOpenMessages,
  onOpenWallet,
  onPickOther,
  viewerId,
}: {
  order: Order;
  provider: Provider | undefined;
  backLabel: string;
  onBack: () => void;
  onReload: () => void;
  onOpenMessages?: (orderId: string) => void;
  /** 402 / bakiye yetersiz → cüzdan. */
  onOpenWallet?: () => void;
  /** Veren kaynaklı kapanışta haritaya dön (paket/boy ön seçili). */
  onPickOther?: (order: Order) => void;
  viewerId?: string | null;
}) {
  const steps = trackSteps(order.packageId);
  const highlight = trackHighlightStatus(order.status);
  const idx = steps.indexOf(highlight);
  const terminal = order.status === "cancelled" || order.status === "rejected" || order.status === "disputed";
  const [confirm, confirmDialog] = useConfirm();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [needsTopup, setNeedsTopup] = useState(false);
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState("");
  const [routeOpen, setRouteOpen] = useState(false);
  const isCustomer = Boolean(viewerId) && viewerId === order.customerId;
  const closed = order.status === "cancelled" || order.status === "rejected";
  const handoffLine = handoffTrackLine(order.handoff, order.status);
  const shownSize = order.confirmedSize ?? order.size;
  const approvedAmount = order.payment?.amount ?? order.total;
  const deliveryFirm = Boolean(order.promisedDeliveryDate) && order.status !== "pending";
  const packTitle = LAUNDRY_PACKAGES.find((x) => x.id === order.packageId)?.title;
  const doorPhotos = order.photos.filter((p) => p.kind === "dropoff" || p.kind === "pickup" || !p.kind);
  const deliveryPhotos = order.photos.filter((p) => p.kind === "delivery");
  const otherPhotos = order.photos.filter((p) => !doorPhotos.includes(p) && !deliveryPhotos.includes(p));
  const doorEvidence =
    doorPhotos.length > 0 ? (
      <>
        <p className="mt-3 text-xs font-medium text-[var(--muted)]">Kapı fotoğrafı (dokun, büyüt)</p>
        <PhotoStrip photos={doorPhotos} size="sm" />
      </>
    ) : (
      <p className="mt-3 text-xs text-[var(--muted)]">Kapı fotoğrafı yüklenmedi.</p>
    );
  const approvalCard =
    isCustomer &&
    !terminal &&
    (order.priceChange === "pending" || (Boolean(order.pickupConfirmedAt) && !order.pickupSummaryApprovedAt));
  const colorLine = order.colorGroups ? (
    <p className="mt-1 text-xs text-[var(--muted)]">Renk grubu: {order.colorGroups} (ayrı yıkanır, ek ücret yok)</p>
  ) : null;

  async function run(fn: () => Promise<unknown>, fallback: string) {
    setBusy(true);
    setErr("");
    setNeedsTopup(false);
    try {
      await fn();
      await onReload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : fallback);
      setNeedsTopup(isInsufficientBalance(e));
    } finally {
      setBusy(false);
    }
  }

  const errBox = err ? (
    <div role="alert" className="k-rise mt-3 rounded-2xl bg-[var(--paper)] px-3 py-2 text-sm text-[var(--clay)] ring-1 ring-[var(--clay)]">
      <p>{err}</p>
      {needsTopup && onOpenWallet ? (
        <button
          type="button"
          onClick={onOpenWallet}
          className="k-press mt-2 rounded-full bg-[var(--clay)] px-4 py-1.5 text-xs font-medium text-white"
        >
          Bakiye yükle
        </button>
      ) : null}
    </div>
  ) : null;
  const priceCard =
    isCustomer && order.priceChange === "pending" && !terminal ? (
    <div className="k-rise mt-4 rounded-2xl bg-[var(--paper)] p-4 ring-1 ring-[var(--clay)]">
      <p className="text-sm font-medium">Kapıda farklı boy veya ek</p>
      <p className="mt-1 text-sm">
        Sipariş: {SIZE_LABELS[order.size]?.title ?? order.size} ({tl(approvedAmount)}) → Kapıda:{" "}
        {SIZE_LABELS[shownSize]?.title ?? shownSize} ({tl(order.total)}).{" "}
        {order.total !== approvedAmount
          ? `Fark ${order.total > approvedAmount ? "+" : "−"}${tl(Math.abs(order.total - approvedAmount))}.`
          : ""}
      </p>
      {doorEvidence}
      {colorLine}
      <p className="mt-2 text-xs text-[var(--muted)]">
        Fotoğrafa bak. Onaylarsan yeni tutar ve kapı özeti birlikte onaylanır, hizmet veren alım kodunla çamaşırı alır; reddedersen
        sipariş ücretsiz iptal olur.
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={busy}
          className="k-press k-cta flex-1 rounded-full bg-[var(--teal)] py-2 text-sm text-white disabled:opacity-40"
          onClick={() => void run(() => postPriceChange(order.id, "approve"), "Onay alınamadı.")}
        >
          Onayla
        </button>
        <button
          type="button"
          disabled={busy}
          className="k-press flex-1 rounded-full py-2 text-sm ring-1 ring-[var(--line)] disabled:opacity-40"
          onClick={() => void run(() => postPriceChange(order.id, "reject"), "Red alınamadı.")}
        >
          Reddet (ücretsiz iptal)
        </button>
      </div>
      {errBox}
    </div>
  ) : null;
  const summaryCard =
    isCustomer &&
    order.pickupConfirmedAt &&
    !order.pickupSummaryApprovedAt &&
    order.priceChange !== "pending" &&
    !terminal ? (
      <div className="k-rise mt-4 rounded-2xl bg-[var(--paper)] p-4 ring-1 ring-[var(--teal)]">
        <p className="text-sm font-medium">Kapıdaki özet doğru mu?</p>
        <p className="mt-1 text-sm">
          {SIZE_LABELS[shownSize]?.title ?? shownSize} · {tl(order.total)}
        </p>
        {colorLine}
        {doorEvidence}
        <p className="mt-2 text-xs text-[var(--muted)]">
          Boy, ekler ve fotoğraf doğruysa onayla; ardından hizmet veren alım kodunu girerek çamaşırı alır.
        </p>
        <button
          type="button"
          disabled={busy}
          className="k-press k-cta mt-3 w-full rounded-full bg-[var(--teal)] py-2 text-sm text-white"
          onClick={() => void run(() => postPickupSummaryApprove(order.id), "Onay alınamadı.")}
        >
          Özeti onayla
        </button>
      </div>
    ) : null;
  const codeCard =
    order.pickupHandoffCode ? (
    <div className="k-rise mt-4 rounded-2xl bg-[var(--paper)] px-4 py-3 ring-1 ring-[var(--line)]">
      <p className="text-[11px] font-medium tracking-[0.14em] text-[var(--muted)] uppercase">Alım kodu</p>
      <p className="mt-1 font-[family-name:var(--font-display)] text-4xl tabular-nums tracking-[0.28em]">
        {order.pickupHandoffCode}
      </p>
      <p className="mt-2 text-xs text-[var(--muted)]">
        {order.pickupSummaryApprovedAt
          ? "Hizmet verene söyle; kodu girince çamaşır teslim alınmış olur."
          : "Kapıda hizmet verene söyle. Kod, kapı fotoğrafı ve özet onayından sonra girilebilir."}
      </p>
    </div>
  ) : null;

  return (
    <div className="p-4 pt-2">
      {confirmDialog}
      <button type="button" onClick={onBack} className="k-press -my-2 -ml-2 inline-flex min-h-11 items-center px-2 text-sm text-[var(--muted)]">
        ← {backLabel}
      </button>
      <h2 className="mt-2 font-[family-name:var(--font-display)] text-2xl">
        {order.publicCode ?? `Sipariş ${order.id}`}
      </h2>
      <p className="text-sm text-[var(--muted)]">
        {provider?.name ? `${provider.name} · ` : ""}
        {packTitle ? `${packTitle} · ` : ""}
        {SIZE_LABELS[shownSize]?.title ?? shownSize} · {tl(order.total)}
      </p>
      {order.express ? (
        <span className="mt-1 inline-block rounded-full bg-[var(--clay)] px-2 py-0.5 text-[11px] font-medium text-white">
          Acil · 24 sa
        </span>
      ) : null}
      <div className="mt-2 space-y-0.5 text-sm">
        {order.pickup ? <p>Alım: {windowLineTr(order.pickup)}</p> : null}
        {order.delivery ? (
          <p>
            Teslim: {windowLineTr(order.delivery)}{" "}
            <span className="text-xs text-[var(--muted)]">({deliveryFirm ? "kesin" : "tahmini"})</span>
          </p>
        ) : null}
        {order.delayCount > 0 && order.promisedDeliveryDate ? (
          <p className="text-xs text-[var(--clay)]">
            Teslim ertelendi: yeni tarih {shortDayTr(order.promisedDeliveryDate)}
            {order.originalPromisedDate && order.originalPromisedDate !== order.promisedDeliveryDate
              ? ` (ilk söz: ${shortDayTr(order.originalPromisedDate)})`
              : ""}
            {order.delayReason ? (
              <span className="block text-[var(--muted)]">Gerekçe: {order.delayReason}</span>
            ) : null}
          </p>
        ) : null}
        {order.expressRefund > 0 ? (
          <p className="text-xs text-[var(--teal)]">
            24 saat aşıldı · acil ücreti iade edildi: +{tl(order.expressRefund)}
          </p>
        ) : null}
      </div>
      {order.doorAddress ? (
        <p className="mt-1 text-sm">
          Kapı adresi: <span className="text-[var(--muted)]">{order.doorAddress}</span>
        </p>
      ) : null}
      {handoffLine ? <p className="mt-1 text-xs text-[var(--muted)]">{handoffLine}</p> : null}
      {isCustomer &&
        order.status === "accepted" &&
        order.handoff === "customer_drops" &&
        order.providerLat != null && (
        <button
          type="button"
          onClick={() => setRouteOpen(true)}
          className="k-press mt-2 rounded-full bg-[var(--teal)] px-3 py-1.5 text-xs font-medium text-white"
        >
          Bırakmak için yol tarifi
        </button>
      )}
      {routeOpen && (
        <DoorRouteSheet
          orderId={order.id}
          title="Kapısına bırak"
          onClose={() => setRouteOpen(false)}
          // Alım kodu yol tarifiyle aynı anda: kapıya varmayı beklemez; özet onayı da buradan.
          doorWork={
            codeCard || summaryCard || priceCard ? (
              <div className="w-full">
                {priceCard}
                {summaryCard}
                {codeCard}
              </div>
            ) : null
          }
          doorWorkLabel="Alım kodu"
          error={err}
        />
      )}
      {priceCard}
      {closed && (
        <div className="mt-3">
          <p className="text-sm text-[var(--clay)]">{closedOrderExplanation(order.status, order.cancelReason)}</p>
          {order.cancelNote ? <p className="mt-1 text-xs text-[var(--muted)]">Not: {order.cancelNote}</p> : null}
          {isCustomer && onPickOther && suggestsOtherProvider(order.status, order.cancelReason) ? (
            <button
              type="button"
              onClick={() => onPickOther(order)}
              className="k-press k-cta mt-3 rounded-full bg-[var(--clay)] px-5 py-2 text-sm font-medium text-white"
            >
              Başka hizmet veren seç
            </button>
          ) : null}
        </div>
      )}
      {summaryCard}
      {codeCard}
      {order.status === "ready" && order.returnHandoffCode && !order.adminHold && (
        <div className="k-rise mt-4 rounded-2xl bg-[var(--paper)] px-4 py-3 ring-1 ring-[var(--teal)]">
          <p className="text-[11px] font-medium tracking-[0.14em] text-[var(--teal)] uppercase">Teslim kodu</p>
          <p className="mt-1 font-[family-name:var(--font-display)] text-4xl tabular-nums tracking-[0.28em]">
            {order.returnHandoffCode}
          </p>
          <p className="mt-2 text-xs text-[var(--muted)]">
            Teslimde kodu söyle; komşuya veya kapıya bırakma yok. Kod girilince {tl(order.total)} tahsil edilir.
          </p>
        </div>
      )}
      {order.adminHold && order.disputeWindowEnd && (
        <div className="k-rise mt-4 rounded-2xl bg-[var(--paper)] p-4 ring-1 ring-[var(--clay)]">
          <p className="text-sm font-medium">Kodsuz teslim bildirimi</p>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Hizmet veren kod olmadan teslim bildirdi.{" "}
            {order.dispute?.canOpen
              ? `${new Date(order.disputeWindowEnd).toLocaleString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} tarihine kadar itiraz edebilirsin.`
              : "Yönetim inceliyor."}
          </p>
          {order.deliveryOverrideNote ? (
            <p className="mt-1 text-xs">Hizmet verenin notu: “{order.deliveryOverrideNote}”</p>
          ) : null}
        </div>
      )}
      {isCustomer && order.dispute?.openId ? (
        <p className="k-rise mt-3 rounded-2xl bg-[var(--sand)] px-4 py-3 text-sm">
          İtirazın alındı; yönetim inceliyor. Sonuç bildirim olarak gelir.
        </p>
      ) : null}
      {isCustomer && order.dispute?.canOpen && !order.dispute.openId && (
        <div className="mt-3">
          {!disputeOpen ? (
            <button
              type="button"
              onClick={() => setDisputeOpen(true)}
              className="k-press w-full rounded-full py-2.5 text-sm text-[var(--clay)] ring-1 ring-[var(--clay)]"
            >
              İtiraz et
            </button>
          ) : (
            <div className="rounded-2xl bg-[var(--paper)] p-3 ring-1 ring-[var(--line)]">
              <label className="text-sm font-medium" htmlFor={`dispute-${order.id}`}>
                Ne oldu?
              </label>
              <textarea
                id={`dispute-${order.id}`}
                value={disputeReason}
                onChange={(e) => setDisputeReason(e.target.value)}
                rows={3}
                maxLength={500}
                placeholder="Örn. Çamaşır elime ulaşmadı / eksik geldi."
                className="mt-2 w-full resize-none rounded-xl bg-[var(--card)] px-3 py-2 text-sm ring-1 ring-[var(--line)] outline-none focus:ring-[var(--teal)]"
              />
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  disabled={busy || disputeReason.trim().length < 8}
                  onClick={() =>
                    void run(async () => {
                      await postDispute(order.id, disputeReason.trim());
                      setDisputeOpen(false);
                      setDisputeReason("");
                    }, "İtiraz gönderilemedi.")
                  }
                  className="k-press flex-1 rounded-full bg-[var(--clay)] py-2 text-sm text-white disabled:opacity-40"
                >
                  {busy ? "Gönderiliyor…" : "İtirazı gönder"}
                </button>
                <button
                  type="button"
                  onClick={() => setDisputeOpen(false)}
                  className="k-press rounded-full px-4 py-2 text-sm ring-1 ring-[var(--line)]"
                >
                  Vazgeç
                </button>
              </div>
              {disputeReason.trim().length > 0 && disputeReason.trim().length < 8 ? (
                <p className="mt-1 text-xs text-[var(--muted)]">Biraz daha ayrıntı yaz (en az 8 karakter).</p>
              ) : null}
            </div>
          )}
        </div>
      )}
      {order.paymentStatus === "authorized" &&
        !terminal &&
        order.status !== "ready" &&
        order.status !== "admin_pending" && (
        <p className="mt-3 text-xs text-[var(--muted)]">
          Bakiyende {tl(approvedAmount)} bu sipariş için ayrıldı. Teslim kodunda ödenir.
        </p>
      )}
      {order.paymentStatus === "captured" && (
        <p className="mt-3 text-sm text-[var(--teal)]">
          Ödeme alındı · {tl(order.total)}
          {order.paidAt
            ? ` · ${new Date(order.paidAt).toLocaleString("tr-TR", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" })}`
            : ""}
        </p>
      )}
      {deliveryPhotos.length > 0 && (
        <>
          <h3 className="mt-4 text-sm font-medium">Teslim fotoğrafı</h3>
          <PhotoStrip photos={deliveryPhotos} />
        </>
      )}
      {doorPhotos.length > 0 && !approvalCard && (
        <>
          <h3 className="mt-4 text-sm font-medium">Kapı fotoğrafı</h3>
          <PhotoStrip photos={doorPhotos} />
        </>
      )}
      {otherPhotos.length > 0 && (
        <>
          <h3 className="mt-4 text-sm font-medium">İş fotoğrafları</h3>
          <PhotoStrip photos={otherPhotos} />
        </>
      )}
      {closed ? null : (
      <ol className="mt-5">
        {steps.map((s, i) => {
          const done = i < idx;
          const current = i === idx && !terminal;
          return (
            <li key={s} className="relative flex gap-3 pb-4 last:pb-0">
              {i < steps.length - 1 && (
                <span
                  className={`absolute top-3 left-[5px] h-[calc(100%-4px)] w-px ${
                    done ? "bg-[var(--teal)]" : "bg-[var(--line)]"
                  }`}
                />
              )}
              <span
                className={`relative z-10 mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full ${
                  current
                    ? "k-pulse-dot bg-[var(--teal)]"
                    : done
                      ? "bg-[var(--teal)]"
                      : "bg-[var(--line)]"
                }`}
              />
              <span
                className={`text-sm ${
                  current || done ? "text-[var(--ink)]" : "text-[var(--muted)]"
                } ${current ? "font-medium" : ""}`}
              >
                {statusMeta(s).trackLabel}
              </span>
            </li>
          );
        })}
      </ol>
      )}
      {closed ? null : <p className="mt-2 text-xs text-[var(--muted)]">{customerStatusHint(order.status, Boolean(order.review))}</p>}
      {order.status === "pending" ? (
        <p className="mt-1 text-xs text-[var(--muted)]">
          Hizmet veren kabul etmeden ücretsiz iptal edebilirsin; ayrılan tutar bakiyene döner.
        </p>
      ) : null}
      {onOpenMessages && (
        <button
          type="button"
          onClick={() => onOpenMessages(order.id)}
          className="k-press mt-4 w-full rounded-2xl bg-[var(--card)] py-3 text-sm ring-1 ring-[var(--line)]"
        >
          Mesajlar’da aç
        </button>
      )}
      {isCustomer && order.canCustomerCancel && (
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            const ok = await confirm({
              title: order.delayFreeCancel ? "Teslim tarihi değişti; ücretsiz iptal edilsin mi?" : "Sipariş iptal edilsin mi?",
              body: "Ayrılan tutar bakiyene döner.",
              confirmLabel: "İptal et",
              cancelLabel: "Vazgeç",
              tone: "danger",
            });
            if (!ok) return;
            void run(() => patchOrder(order.id, "cancel"), "İptal alınamadı.");
          }}
          className="k-press mt-4 w-full rounded-full py-2.5 text-sm text-[var(--clay)] ring-1 ring-[var(--line)] disabled:opacity-40"
        >
          {busy ? "…" : order.delayFreeCancel ? "Ücretsiz iptal (tarih değişti)" : "Siparişi iptal et"}
        </button>
      )}
      {(order.priceChange !== "pending" || terminal) && !(isCustomer && order.status === "completed" && !order.review)
        ? errBox
        : null}
      {order.status === "completed" && order.review && (
        <div className="mt-4">
          <h3 className="text-sm font-medium">Yorumun</h3>
          <ReviewList reviews={[order.review]} />
        </div>
      )}
      {isCustomer && order.status === "completed" && !order.review && (
        <ReviewComposer
          busy={busy}
          err={err}
          onSubmit={(input) => void run(() => postReview(order.id, input), "Yorum alınamadı.")}
        />
      )}
    </div>
  );
}
