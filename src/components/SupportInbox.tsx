"use client";

import { useEffect, useState } from "react";
import { fetchAdminSupport, SUPPORT_TOPIC_LABELS } from "@/lib/supportApi";
import type { SupportRequestItem } from "@/lib/services/supportService";

function when(iso: string) {
  return new Date(iso).toLocaleString("tr-TR", {
    timeZone: "Europe/Istanbul",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Yönetim: son destek talepleri (salt okunur). */
export function SupportInbox() {
  const [items, setItems] = useState<SupportRequestItem[] | null>(null);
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

  return (
    <section className="mt-6 rounded-3xl bg-[var(--card)] p-5 ring-1 ring-[var(--line)]">
      <h2 className="font-[family-name:var(--font-display)] text-xl">Destek talepleri</h2>
      {err ? (
        <p className="mt-2 text-sm text-[var(--clay)]">{err}</p>
      ) : !items ? (
        <p className="mt-2 text-sm text-[var(--muted)]">Yükleniyor…</p>
      ) : items.length === 0 ? (
        <p className="mt-2 text-sm text-[var(--muted)]">Talep yok.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {items.map((r) => (
            <li key={r.id} className="rounded-2xl bg-[var(--paper)] p-3 ring-1 ring-[var(--line)]">
              <p className="flex flex-wrap justify-between gap-2 text-xs text-[var(--muted)]">
                <span>
                  {SUPPORT_TOPIC_LABELS[r.topic as keyof typeof SUPPORT_TOPIC_LABELS] ?? r.topic}
                  {r.orderCode ? ` · ${r.orderCode}` : ""}
                </span>
                <span>{when(r.createdAt)}</span>
              </p>
              <p className="mt-1 text-sm whitespace-pre-wrap">{r.message}</p>
              <p className="mt-1 text-xs text-[var(--muted)]">
                {r.userName} · {r.userPhone}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
