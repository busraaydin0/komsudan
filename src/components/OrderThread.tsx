"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  deleteOrderMessage,
  fetchOrderMessages,
  patchOrderMessagesRead,
  postOrderMessage,
  reportOrderMessage,
} from "@/lib/api";
import type { OrderMessage } from "@/lib/types";
import { useConfirm } from "@/components/ui/ConfirmDialog";

/** Balon saati: İstanbul saatiyle HH:mm. */
function hhmm(iso: string) {
  return new Date(iso).toLocaleTimeString("tr-TR", {
    timeZone: "Europe/Istanbul",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function OrderThread({
  orderId,
  selfId,
  compact,
  fill,
}: {
  orderId: string;
  selfId: string;
  compact?: boolean;
  fill?: boolean;
}) {
  const [messages, setMessages] = useState<OrderMessage[]>([]);
  const [unread, setUnread] = useState(0);
  const [closed, setClosed] = useState(false);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [warn, setWarn] = useState("");
  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [reportedIds, setReportedIds] = useState<string[]>([]);
  const listRef = useRef<HTMLUListElement | null>(null);
  const [confirm, confirmDialog] = useConfirm();
  const lastId = messages[messages.length - 1]?.id;

  // Yeni mesaj gelince (veya ilk yüklemede) listeyi en alta kaydır.
  useEffect(() => {
    const el = listRef.current;
    if (el && lastId) el.scrollTop = el.scrollHeight;
  }, [lastId]);

  const reload = useCallback(async () => {
    try {
      const data = await fetchOrderMessages(orderId);
      setMessages(data.messages ?? []);
      setUnread(data.unreadCount ?? 0);
      setClosed(data.conversation?.status === "closed" || data.conversation?.status === "blocked");
    } catch {
      /* oturum yoksa sessiz */
    }
  }, [orderId]);

  useEffect(() => {
    void reload();
    const t = setInterval(() => void reload(), 15_000);
    return () => clearInterval(t);
  }, [reload]);

  useEffect(() => {
    if (unread === 0) return;
    void patchOrderMessagesRead(orderId)
      .then((data) => {
        setMessages(data.messages ?? []);
        setUnread(0);
      })
      .catch(() => undefined);
  }, [orderId, unread]);

  async function send() {
    const text = body.trim();
    if (!text || busy) return;
    setBusy(true);
    setErr("");
    setWarn("");
    try {
      const result = await postOrderMessage(orderId, text, crypto.randomUUID());
      setBody("");
      if (result.warning) {
        setWarn("Mesaj iletildi. Lütfen Komşudan üzerinden konuşmaya devam et.");
      }
      await reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Mesaj gönderilemedi.");
    } finally {
      setBusy(false);
    }
  }

  async function submitReport(messageId: string) {
    const reason = reportReason.trim();
    if (reason.length < 4) {
      setErr("Bildirim gerekçesi en az 4 karakter olsun.");
      return;
    }
    setErr("");
    try {
      await reportOrderMessage(orderId, messageId, reason);
      setReportedIds((ids) => [...ids, messageId]);
      setReportingId(null);
      setReportReason("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Bildirilemedi.");
    }
  }

  return (
    <div
      className={
        fill
          ? "flex h-[calc(100dvh-var(--tabbar)-9rem-env(safe-area-inset-top))] min-h-64 flex-col"
          : compact
            ? "mt-3"
            : "mt-5"
      }
    >
      {!fill && (
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-medium">Mesaj</h3>
        {unread > 0 && (
          <span className="rounded-full bg-[var(--clay)] px-1.5 py-0.5 text-[10px] font-medium text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </div>
      )}
      {messages.length === 0 ? (
        <p
          className={`mt-2 rounded-2xl bg-[var(--paper)] px-3 py-3 text-sm text-[var(--muted)] ring-1 ring-[var(--line)] ${
            fill ? "mb-auto" : ""
          }`}
        >
          Henüz mesaj yok. Alım saati veya kapı tarifi için yaz.
        </p>
      ) : (
      <ul
        ref={listRef}
        className={`mt-2 space-y-1.5 overflow-y-auto ${fill ? "min-h-0 flex-1" : "max-h-48"}`}
      >
        {messages.map((m) => {
          const mine = m.senderId === selfId;
          const reported = reportedIds.includes(m.id);
          return (
            <li
              key={m.id}
              className={`rounded-2xl px-3 py-2 text-sm ring-1 ring-[var(--line)] ${
                mine ? "ml-8 bg-[var(--paper)]" : "mr-8 bg-[var(--card)]"
              }`}
            >
              <p className={m.deleted ? "text-[var(--muted)] italic" : ""}>{m.body}</p>
              <div className="mt-1 flex items-center gap-2 text-[11px] text-[var(--muted)]">
                <time dateTime={m.createdAt} className="tabular-nums">
                  {hhmm(m.createdAt)}
                </time>
                {mine && !m.deleted && (
                  <button
                    type="button"
                    className="-my-2 px-2 py-2"
                    onClick={() => {
                      void confirm({
                        title: "Mesaj kaldırılsın mı?",
                        body: "Karşı taraf “Bu mesaj kaldırıldı” görür.",
                        confirmLabel: "Kaldır",
                        tone: "danger",
                      }).then((ok) => {
                        if (!ok) return;
                        void deleteOrderMessage(orderId, m.id)
                          .then(() => reload())
                          .catch((e) => setErr(e instanceof Error ? e.message : "Kaldırılamadı."));
                      });
                    }}
                  >
                    Kaldır
                  </button>
                )}
                {!mine && !m.deleted && !reported && reportingId !== m.id && (
                  <button
                    type="button"
                    className="-my-2 px-2 py-2"
                    onClick={() => {
                      setReportingId(m.id);
                      setReportReason("");
                    }}
                  >
                    Bildir
                  </button>
                )}
                {reported && <span className="text-[var(--teal)]">Bildirildi</span>}
              </div>
              {reportingId === m.id && (
                <form
                  className="mt-2 flex gap-1.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void submitReport(m.id);
                  }}
                >
                  <input
                    autoFocus
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value.slice(0, 200))}
                    placeholder="Kısa gerekçe (ör. hakaret)"
                    enterKeyHint="send"
                    aria-label="Bildirim gerekçesi"
                    className="min-w-0 flex-1 rounded-full bg-[var(--paper)] px-3 py-1.5 text-xs ring-1 ring-[var(--line)] outline-none focus:ring-[var(--teal)]"
                  />
                  <button type="submit" className="shrink-0 rounded-full bg-[var(--ink)] px-3 py-1.5 text-xs text-[var(--paper)]">
                    Gönder
                  </button>
                  <button
                    type="button"
                    onClick={() => setReportingId(null)}
                    className="shrink-0 px-1 text-xs text-[var(--muted)]"
                  >
                    Vazgeç
                  </button>
                </form>
              )}
            </li>
          );
        })}
      </ul>
      )}
      {warn && <p className="mt-2 text-xs text-[var(--muted)]">{warn}</p>}
      {err && <p className="mt-2 text-sm text-[var(--clay)]">{err}</p>}
      {closed ? (
        <p className={`mt-2 text-xs text-[var(--muted)] ${fill ? "shrink-0 pt-1" : ""}`}>
          Bu sipariş kapandı; yeni mesaj gönderilemez. Sorun varsa Yardım › Destek’e yaz.
        </p>
      ) : (
      <form
        className={`mt-2 flex gap-2 ${fill ? "shrink-0 pt-1" : ""}`}
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <input
          value={body}
          onChange={(e) => setBody(e.target.value.slice(0, 500))}
          placeholder="Sipariş hakkında yaz…"
          aria-label="Mesaj"
          enterKeyHint="send"
          autoComplete="off"
          maxLength={500}
          className="min-w-0 flex-1 rounded-full bg-[var(--paper)] px-3 py-2 text-sm ring-1 ring-[var(--line)] outline-none focus:ring-[var(--teal)]"
        />
        <button
          type="submit"
          disabled={busy || !body.trim()}
          className="k-press k-cta shrink-0 rounded-full bg-[var(--teal)] px-3 py-2 text-xs text-white disabled:opacity-50"
        >
          {busy ? "…" : "Gönder"}
        </button>
      </form>
      )}
      {confirmDialog}
    </div>
  );
}

export function MessageBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="ml-1 rounded-full bg-[var(--clay)] px-1.5 py-0.5 text-[10px] font-medium text-white">
      {count > 9 ? "9+" : count}
    </span>
  );
}
