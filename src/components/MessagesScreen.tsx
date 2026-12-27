"use client";

import { useEffect, useState } from "react";
import { OrderThread } from "@/components/OrderThread";
import { useInbox, useSession } from "@/lib/api";
import { useBackClose } from "@/lib/useBackClose";
import type { MessageInboxThread } from "@/lib/types";
import { threadStamp } from "@/lib/timeLabels";

export function MessagesScreen({
  openOrderId,
  onOpenThread,
}: {
  openOrderId?: string | null;
  onOpenThread: (orderId: string | null) => void;
}) {
  const { account } = useSession();
  const { threads, ready, failed, reload } = useInbox();
  const [picked, setPicked] = useState<string | null>(openOrderId ?? null);

  useEffect(() => {
    setPicked(openOrderId ?? null);
  }, [openOrderId]);

  function open(id: string) {
    setPicked(id);
    onOpenThread(id);
  }

  function back() {
    setPicked(null);
    onOpenThread(null);
    void reload();
  }

  // Sohbetteyken telefonun geri tuşu konuşma listesine döner.
  useBackClose(Boolean(picked), back);

  const active = threads.find((t) => t.orderId === picked);

  return (
    <div className="min-h-full bg-[var(--paper)]">
      <header className="mx-auto max-w-lg px-5 pr-16 pt-[max(1.25rem,env(safe-area-inset-top))]">
        {picked ? (
          <button
            type="button"
            onClick={back}
            className="k-press -ml-2 inline-flex min-h-11 items-center px-2 text-sm text-[var(--muted)]"
          >
            ← Konuşmalar
          </button>
        ) : (
          <p className="flex items-center gap-1.5 font-[family-name:var(--font-display)] text-2xl">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--teal)]" />
            Mesajlar
          </p>
        )}
        <p className="text-xs text-[var(--muted)]">
          {picked
            ? `${active?.peerName ?? "Karşı taraf"} · ${active?.title ?? "Sipariş"}`
            : "Sipariş başına bir konuşma."}
        </p>
      </header>

      <main className="mx-auto max-w-lg px-5 pt-4 pb-[calc(var(--tabbar)+1.5rem)]">
        {picked && account?.id ? (
          <OrderThread orderId={picked} selfId={account.id} fill />
        ) : !ready ? (
          <ul className="space-y-3">
            <li className="k-skel h-16 rounded-3xl" />
            <li className="k-skel h-16 rounded-3xl" />
          </ul>
        ) : threads.length === 0 && failed ? (
          <div className="k-rise rounded-3xl bg-[var(--card)] px-4 py-4 text-sm ring-1 ring-[var(--line)]">
            <p>Konuşmalar yüklenemedi.</p>
            <p className="mt-1 text-xs text-[var(--muted)]">Bağlantı gelince kendiliğinden yenilenir.</p>
            <button type="button" onClick={() => void reload()} className="mt-2 text-xs text-[var(--clay)]">
              Tekrar dene
            </button>
          </div>
        ) : threads.length === 0 ? (
          <p className="k-rise text-sm text-[var(--muted)]">
            Henüz konuşma yok. Sipariş verdiğinde hizmet verenle buradan yazışırsın.
          </p>
        ) : (
          <>
            {failed ? (
              <p className="mb-2 text-xs text-[var(--muted)]">Bağlantı yok; liste son yüklenen hâliyle duruyor.</p>
            ) : null}
            {threads.some((t) => t.hasMessages || t.unread > 0) ? (
              <ThreadList threads={threads.filter((t) => t.hasMessages || t.unread > 0)} onOpen={open} />
            ) : (
              <p className="text-sm text-[var(--muted)]">Henüz yazışma yok. Aşağıdaki siparişlerden birini seçip yazabilirsin.</p>
            )}
            {threads.some((t) => !t.hasMessages && t.unread === 0) ? (
              <details className="group mt-4" open={!threads.some((t) => t.hasMessages || t.unread > 0)}>
                <summary className="flex cursor-pointer list-none items-center justify-between rounded-2xl px-1 py-2 text-xs text-[var(--muted)] [&::-webkit-details-marker]:hidden">
                  <span>Mesajsız siparişler ({threads.filter((t) => !t.hasMessages && t.unread === 0).length})</span>
                  <span aria-hidden className="transition-transform group-open:rotate-180">⌄</span>
                </summary>
                <ThreadList
                  threads={threads.filter((t) => !t.hasMessages && t.unread === 0)}
                  onOpen={open}
                  compact
                />
              </details>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}

function ThreadList({
  threads,
  onOpen,
  compact,
}: {
  threads: MessageInboxThread[];
  onOpen: (orderId: string) => void;
  compact?: boolean;
}) {
  if (threads.length === 0) return null;
  return (
    <ul className={compact ? "mt-1 space-y-1.5" : "space-y-2"}>
      {threads.map((t) => (
        <li key={t.orderId}>
          <button
            type="button"
            onClick={() => onOpen(t.orderId)}
            className={`k-press flex w-full items-start justify-between gap-3 rounded-3xl bg-[var(--card)] text-left ring-1 ring-[var(--line)] ${
              compact ? "px-4 py-2.5" : "px-4 py-3"
            }`}
          >
            <span className="min-w-0">
              <span className="block text-sm font-medium">
                {t.peerName}
                {t.unread > 0 ? (
                  <span className="ml-2 rounded-full bg-[var(--clay)] px-1.5 py-0.5 text-[10px] font-medium text-white">
                    {t.unread > 9 ? "9+" : t.unread}
                  </span>
                ) : null}
              </span>
              <span className="mt-0.5 block text-xs text-[var(--muted)]">{t.title}</span>
              {compact ? null : <span className="mt-1 line-clamp-2 block text-sm">{t.preview}</span>}
            </span>
            <span className="shrink-0 text-[11px] text-[var(--muted)]">
              {threadStamp(t.updatedAt)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
