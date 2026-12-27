"use client";

import { useMemo, useState } from "react";
import { useMyProvider, useOrders, useSession } from "@/lib/api";
import type { Order } from "@/lib/types";
import { LaundryProfile } from "@/components/LaundryProfile";
import { ProviderPayoutPanel } from "@/components/ProviderPayoutPanel";
import { ProviderOrderCard } from "@/components/laundry/provider/ProviderOrderCard";
import { monthKey, monthLabel } from "@/lib/laundry/orderMonthGroup";
import { ProviderCapacityPanel } from "@/components/ProviderCapacityPanel";

export function ProviderDesk({
  onEditDiscovery,
  onOpenMessages,
  onStartOffering,
}: {
  onEditDiscovery?: () => void;
  onOpenMessages?: (orderId: string) => void;
  onStartOffering?: () => void;
}) {
  const { account } = useSession();
  const { me, state: meState, reload: reloadMe } = useMyProvider();
  const [refreshKey, setRefreshKey] = useState(0);
  /** null: henüz bilinmiyor. false: kapasite kaydı yok → veren haritada görünmez. */
  const [capConfigured, setCapConfigured] = useState<boolean | null>(null);
  const { orders, ready, reload, err: ordersErr } = useOrders();
  const actorId = account?.id;
  const deskOrders = useMemo(
    () => (actorId ? orders.filter((o) => o.providerId === actorId) : []),
    [orders, actorId],
  );
  const open = deskOrders.filter(
    (o) =>
      o.status !== "completed" &&
      o.status !== "cancelled" &&
      o.status !== "rejected" &&
      o.status !== "disputed",
  );
  const [openMonth, setOpenMonth] = useState<string | null>(null);
  const months = useMemo(() => {
    const map = new Map<string, Order[]>();
    for (const o of deskOrders) {
      if (
        o.status !== "completed" &&
        o.status !== "cancelled" &&
        o.status !== "rejected" &&
        o.status !== "disputed"
      ) {
        continue;
      }
      const key = monthKey(o.createdAt);
      const list = map.get(key);
      if (list) list.push(o);
      else map.set(key, [o]);
    }
    return [...map.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  }, [deskOrders]);

  async function reloadAll() {
    setRefreshKey((k) => k + 1);
    await Promise.all([reload(), reloadMe()]);
  }

  const waitingCustomer = open.filter(
    (o) => o.status === "accepted" && o.pickupConfirmedAt && !o.pickupSummaryApprovedAt,
  ).length;
  const pendingCount = open.filter((o) => o.status === "pending").length;
  const readyCount = open.filter((o) => o.status === "ready").length;
  const noCard = meState === "missing" || (meState === "ready" && !me?.card);

  // Hizmet veren profili olmayan hesap: kazanç/kapasite formu yerine tek davet kartı (03-Y10).
  if (meState === "missing" && ready && deskOrders.length === 0) {
    return (
      <div className="min-h-full bg-[var(--paper)]">
        <main className="mx-auto max-w-lg px-5 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[calc(var(--tabbar)+1.5rem)]">
          <div className="k-rise rounded-3xl bg-[var(--card)] p-6 ring-1 ring-[var(--line)]">
            <p className="font-[family-name:var(--font-display)] text-2xl">Komşularına çamaşır hizmeti ver</p>
            <p className="mt-2 text-sm text-[var(--muted)]">
              Evindeki makineyle mahallende çamaşır yıka, katla, ütüle. Paketini ve fiyatını sen belirlersin.
            </p>
            <button
              type="button"
              onClick={() => (onStartOffering ?? onEditDiscovery)?.()}
              className="k-press k-cta mt-5 rounded-full bg-[var(--clay)] px-5 py-2.5 text-sm font-medium text-white"
            >
              Başla
            </button>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-full bg-[var(--paper)]">
      <header className="k-rise mx-auto flex max-w-lg items-center justify-between px-5 pr-16 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <div>
          <p className="flex items-center gap-1.5 font-[family-name:var(--font-display)] text-2xl">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--teal)]" />
            Hizmet veren
          </p>
          {onEditDiscovery ? (
            <button type="button" onClick={onEditDiscovery} className="k-press -ml-2 inline-flex min-h-11 items-center px-2 text-sm text-[var(--muted)]">
              ← Hizmet al / ver
            </button>
          ) : (
            <p className="text-xs text-[var(--muted)]">Çukurambar pilotu</p>
          )}
        </div>
      </header>

      <main className="mx-auto max-w-lg px-5 pb-[calc(var(--tabbar)+1.5rem)]">
        {me?.suspended && (
          <p className="k-rise mt-6 rounded-2xl bg-[var(--clay)] px-4 py-3 text-sm text-white">
            Hesabın askıda: {me.suspendedReason?.trim() || "Yönetim inceliyor"}. Yeni sipariş alamazsın; açık işlerin
            devam eder.
          </p>
        )}
        {!noCard && capConfigured === false && !me?.suspended ? (
          <div className="k-rise mt-6 rounded-2xl bg-[var(--clay)] px-4 py-3 text-sm text-white">
            <p className="font-medium">Son adım: kapasiteni kaydet</p>
            <p className="mt-0.5 text-white/90">
              Günde kaç makine yıkayacağını ve çalışma günlerini kaydedince müşteriler seni haritada görür.
            </p>
            <button
              type="button"
              onClick={() => document.getElementById("kapasite")?.scrollIntoView({ behavior: "smooth", block: "start" })}
              className="k-press mt-2 min-h-11 rounded-full bg-white px-4 text-sm font-medium text-[var(--clay)]"
            >
              Kapasiteye git
            </button>
          </div>
        ) : null}
        {noCard && (
          <p className="k-rise mt-6 rounded-2xl bg-[var(--sand)] px-4 py-3 text-sm">
            Hizmet kartın görünmüyor. Keşifte “Hizmet vermek istiyorum”u işaretleyip çamaşır paketini kaydet; kart ve
            gelen işler bu sekmede açılır.
          </p>
        )}

        <div className="mt-6 grid grid-cols-3 gap-2">
          {[
            { label: "Açık iş", value: open.length },
            { label: "Cevap bekleyen", value: pendingCount },
            { label: "Teslime hazır", value: readyCount },
          ].map((tile, i) => (
            <div
              key={tile.label}
              className="k-rise rounded-2xl bg-[var(--card)] p-3 ring-1 ring-[var(--line)]"
              style={{ animationDelay: `${40 + i * 30}ms` }}
            >
              <p className="text-xs text-[var(--muted)]">{tile.label}</p>
              <p className="font-[family-name:var(--font-display)] text-2xl tabular-nums">{tile.value}</p>
            </div>
          ))}
        </div>
        {waitingCustomer > 0 && (
          <p className="mt-2 text-xs text-[var(--muted)]">{waitingCustomer} siparişte müşteri onayı bekleniyor.</p>
        )}

        <h2 className="k-rise mt-8 font-[family-name:var(--font-display)] text-xl">Gelen siparişler</h2>
        {ordersErr ? <p className="mt-2 text-sm text-[var(--clay)]">{ordersErr}</p> : null}
        {!ready ? (
          <ul className="mt-3 space-y-3">
            {[0, 1].map((i) => (
              <li key={i} className="k-skel h-32 rounded-3xl" />
            ))}
          </ul>
        ) : deskOrders.length === 0 ? (
          <p className="k-rise mt-3 text-sm text-[var(--muted)]">
            {capConfigured === false
              ? "Henüz gelen sipariş yok. Kapasiteni kaydedince müşteriler seni haritada görür."
              : capConfigured && !noCard && !me?.suspended
                ? "Henüz gelen sipariş yok. Müşteriler seni haritada görüyor; talep gelince burada ve bildirimde görürsün."
                : "Henüz gelen sipariş yok."}
          </p>
        ) : (
          <div className="mt-3 space-y-5">
            {open.length === 0 && <p className="text-sm text-[var(--muted)]">Şu an açık iş yok.</p>}
            {open.length > 0 && (
              <div>
                <p className="text-xs font-medium tracking-wide text-[var(--teal)] uppercase">Açık</p>
                <ul className="mt-2 space-y-3">
                  {open.map((o, i) => (
                    <ProviderOrderCard
                      key={o.id}
                      order={o}
                      onChanged={reloadAll}
                      delay={i * 40}
                      onOpenMessages={onOpenMessages}
                      actorId={actorId}
                    />
                  ))}
                </ul>
              </div>
            )}
            {months.length > 0 && (
              <div>
                <p className="text-xs font-medium tracking-wide text-[var(--muted)] uppercase">Aylar</p>
                <ul className="mt-2 space-y-2">
                  {months.map(([key, list]) => {
                    const on = openMonth === key;
                    return (
                      <li key={key} className="overflow-hidden rounded-3xl ring-1 ring-[var(--line)]">
                        <button
                          type="button"
                          aria-expanded={on}
                          onClick={() => setOpenMonth(on ? null : key)}
                          className="k-press flex w-full items-baseline justify-between bg-[var(--card)] px-4 py-3 text-left"
                        >
                          <span className="font-[family-name:var(--font-display)] text-lg">
                            {monthLabel(key)}
                          </span>
                          <span className="text-xs text-[var(--muted)]">{list.length} iş</span>
                        </button>
                        {on && (
                          <ul className="space-y-3 bg-[var(--paper)] px-3 pt-1 pb-3">
                            {list.map((o, i) => (
                              <ProviderOrderCard
                                key={o.id}
                                order={o}
                                          onChanged={reloadAll}
                                delay={i * 30}
                                onOpenMessages={onOpenMessages}
                                actorId={actorId}
                              />
                            ))}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        )}

        <h2 id="kapasite" className="k-rise mt-8 scroll-mt-4 font-[family-name:var(--font-display)] text-xl">
          Kapasite
        </h2>
        <ProviderCapacityPanel onSaved={() => void reloadAll()} onConfigured={setCapConfigured} />
        <LaundryProfile me={me?.card ?? undefined} onChanged={() => void reloadAll()} />
        <h2 className="k-rise mt-8 font-[family-name:var(--font-display)] text-xl">Bakiye ve kazanç</h2>
        <ProviderPayoutPanel refreshKey={refreshKey} />

      </main>
    </div>
  );
}

