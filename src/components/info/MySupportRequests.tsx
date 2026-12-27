"use client";

import { useEffect, useState } from "react";
import { fetchMySupport, SUPPORT_TOPIC_LABELS } from "@/lib/supportApi";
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

/** Yardım › Taleplerim: kullanıcının destek talepleri ve yönetim yanıtları. Giriş yoksa görünmez. */
export function MySupportRequests({ reloadKey }: { reloadKey: number }) {
  const [items, setItems] = useState<SupportRequestItem[] | null>(null);

  useEffect(() => {
    let live = true;
    fetchMySupport()
      .then((r) => live && setItems(r))
      .catch(() => live && setItems(null));
    return () => {
      live = false;
    };
  }, [reloadKey]);

  useEffect(() => {
    if (items && window.location.hash === "#taleplerim") {
      document.getElementById("taleplerim")?.scrollIntoView({ block: "start" });
    }
  }, [items]);

  // Giriş yoksa (istek başarısız) hiç gösterme; girişliyse boş liste de görünür ki Hesap › "Taleplerim" bağlantısı boşa düşmesin.
  if (!items) return null;

  return (
    <div id="taleplerim" className="mt-6 scroll-mt-6 border-t border-[var(--line)] pt-4">
      <h3 className="text-sm font-medium">Taleplerim</h3>
      {items.length === 0 ? (
        <p className="mt-2 text-sm text-[var(--muted)]">Henüz destek talebin yok. Yazdığın talepler ve yanıtlarımız burada görünür.</p>
      ) : null}
      <ul className="mt-2 space-y-2">
        {items.map((r) => (
          <li key={r.id} className="rounded-2xl bg-[var(--paper)] p-3 text-sm ring-1 ring-[var(--line)]">
            <p className="flex flex-wrap justify-between gap-2 text-xs text-[var(--muted)]">
              <span>
                {SUPPORT_TOPIC_LABELS[r.topic as keyof typeof SUPPORT_TOPIC_LABELS] ?? r.topic}
                {r.orderCode ? ` · ${r.orderCode}` : ""} · {when(r.createdAt)}
              </span>
              <span className={r.status === "closed" ? "" : "text-[var(--teal)]"}>
                {r.status === "closed" ? "Kapandı" : r.staffReply ? "Yanıtlandı" : "İnceleniyor"}
              </span>
            </p>
            <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-[var(--muted)]">{r.message}</p>
            {r.staffReply ? (
              <div className="mt-2 rounded-xl bg-[var(--sand)] px-3 py-2">
                <p className="text-[11px] text-[var(--muted)]">
                  Komşudan Destek{r.repliedAt ? ` · ${when(r.repliedAt)}` : ""}
                </p>
                <p className="whitespace-pre-wrap">{r.staffReply}</p>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
