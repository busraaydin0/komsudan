"use client";

import { useEffect, useState } from "react";
import { fetchAdminSupport, patchSupportRequest, SUPPORT_TOPIC_LABELS } from "@/lib/supportApi";
import type { StaffSupportRequestItem } from "@/lib/services/supportService";
import { useConfirm } from "@/components/ui/ConfirmDialog";

function when(iso: string) {
  return new Date(iso).toLocaleString("tr-TR", {
    timeZone: "Europe/Istanbul",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Yönetim: destek talepleri; yanıt yaz (kullanıcıya bildirim gider) ve kapat. */
export function SupportInbox() {
  const [items, setItems] = useState<StaffSupportRequestItem[] | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    let live = true;
    fetchAdminSupport()
      .then((r) => live && setItems(r))
      .catch((e: unknown) => live && setErr(e instanceof Error ? e.message : "Yüklenemedi."));
    return () => {
      live = false;
    };
  }, []);

  function replace(next: StaffSupportRequestItem) {
    setItems((prev) => prev?.map((r) => (r.id === next.id ? next : r)) ?? prev);
  }

  const openCount = items?.filter((r) => r.status === "open").length ?? 0;
  // Açık talepler üstte; kendi içinde sunucu sırası (yeni → eski) korunur.
  const sorted = items ? [...items].sort((a, b) => Number(a.status === "closed") - Number(b.status === "closed")) : null;

  return (
    <section className="mt-6 rounded-3xl bg-[var(--card)] p-5 ring-1 ring-[var(--line)]">
      <h2 className="font-[family-name:var(--font-display)] text-xl">Destek talepleri</h2>
      {items && items.length > 0 ? (
        <p className="mt-1 text-xs text-[var(--muted)]">
          {openCount > 0 ? `${openCount} açık talep.` : "Açık talep yok."} Yanıt kullanıcıya bildirim olarak gider ve Yardım › Taleplerim’de görünür.
        </p>
      ) : null}
      {err ? (
        <p className="mt-2 text-sm text-[var(--clay)]">{err}</p>
      ) : !items ? (
        <p className="mt-2 text-sm text-[var(--muted)]">Yükleniyor…</p>
      ) : items.length === 0 ? (
        <p className="mt-2 text-sm text-[var(--muted)]">Talep yok.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {(sorted ?? items).map((r) => (
            <SupportItem key={r.id} item={r} onChange={replace} />
          ))}
        </ul>
      )}
    </section>
  );
}

function SupportItem({
  item: r,
  onChange,
}: {
  item: StaffSupportRequestItem;
  onChange: (next: StaffSupportRequestItem) => void;
}) {
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const closed = r.status === "closed";
  const [confirm, confirmDialog] = useConfirm();

  async function send(body: { reply?: string; close?: boolean }) {
    setBusy(true);
    setErr("");
    try {
      onChange(await patchSupportRequest(r.id, body));
      setReply("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Kaydedilemedi.");
    } finally {
      setBusy(false);
    }
  }

  const replyOk = reply.trim().length >= 5;

  return (
    <li className={`rounded-2xl bg-[var(--paper)] p-3 ring-1 ring-[var(--line)] ${closed ? "opacity-75" : ""}`}>
      <p className="flex flex-wrap justify-between gap-2 text-xs text-[var(--muted)]">
        <span>
          {SUPPORT_TOPIC_LABELS[r.topic as keyof typeof SUPPORT_TOPIC_LABELS] ?? r.topic}
          {r.orderCode ? ` · ${r.orderCode}` : ""}
        </span>
        <span>
          {when(r.createdAt)} ·{" "}
          <span className={closed ? "" : "font-medium text-[var(--clay)]"}>{closed ? "Kapalı" : "Açık"}</span>
        </span>
      </p>
      <p className="mt-1 text-sm whitespace-pre-wrap">{r.message}</p>
      <p className="mt-1 text-xs text-[var(--muted)]">
        {r.userName} · {r.userPhone}
      </p>
      {r.staffReply ? (
        <div className="mt-2 rounded-xl bg-[var(--sand)] px-3 py-2 text-sm">
          <p className="text-[11px] text-[var(--muted)]">
            Komşudan Destek yanıtı{r.repliedAt ? ` · ${when(r.repliedAt)}` : ""}
          </p>
          <p className="whitespace-pre-wrap">{r.staffReply}</p>
        </div>
      ) : null}
      {!closed ? (
        <div className="mt-2 space-y-2">
          <textarea
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            rows={2}
            maxLength={1000}
            aria-label="Yanıt"
            placeholder={r.staffReply ? "Ek yanıt yaz" : "Kullanıcıya yanıt yaz"}
            className="w-full rounded-xl bg-[var(--card)] px-3 py-2 text-sm ring-1 ring-[var(--line)] outline-none focus:ring-[var(--teal)]"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy || !replyOk}
              onClick={() => void send({ reply: reply.trim() })}
              className="k-press rounded-full bg-[var(--teal)] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
            >
              Yanıtla
            </button>
            <button
              type="button"
              disabled={busy || !replyOk}
              onClick={() => void send({ reply: reply.trim(), close: true })}
              className="k-press rounded-full bg-[var(--sand)] px-3 py-1.5 text-xs font-medium ring-1 ring-[var(--line)] disabled:opacity-50"
            >
              Yanıtla ve kapat
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (r.staffReply) {
                  void send({ close: true });
                  return;
                }
                void confirm({
                  title: "Yanıtsız kapatılsın mı?",
                  body: "Kullanıcıya yalnız “talebin çözüldü olarak kapatıldı” bildirimi gider. Kapalı talep yeniden açılmaz.",
                  confirmLabel: "Kapat",
                }).then((ok) => {
                  if (ok) void send({ close: true });
                });
              }}
              className="k-press min-h-9 rounded-full px-3 py-1.5 text-xs text-[var(--muted)] ring-1 ring-[var(--line)] disabled:opacity-50"
            >
              Çözüldü, kapat
            </button>
          </div>
          {err ? <p className="text-xs text-[var(--clay)]">{err}</p> : null}
        </div>
      ) : null}
      {confirmDialog}
    </li>
  );
}
