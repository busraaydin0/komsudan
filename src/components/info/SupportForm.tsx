"use client";

import { useState, type FormEvent } from "react";
import { postSupportRequest, SUPPORT_TOPIC_LABELS } from "@/lib/supportApi";
import { SUPPORT_TOPICS, type SupportTopic } from "@/lib/validation/support.schema";
import { MySupportRequests } from "./MySupportRequests";

export function SupportForm() {
  const [reloadKey, setReloadKey] = useState(0);
  return (
    <>
      <SupportFormInner onSent={() => setReloadKey((n) => n + 1)} />
      <MySupportRequests reloadKey={reloadKey} />
    </>
  );
}

function SupportFormInner({ onSent }: { onSent: () => void }) {
  const [topic, setTopic] = useState<SupportTopic>("siparis");
  const [message, setMessage] = useState("");
  const [orderCode, setOrderCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [sent, setSent] = useState(false);
  const len = message.trim().length;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      await postSupportRequest({ topic, message, ...(orderCode.trim() ? { orderCode: orderCode.trim() } : {}) });
      setSent(true);
      onSent();
      setMessage("");
      setOrderCode("");
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Gönderilemedi.";
      setErr(msg === "Giriş gerekli." ? "Destek talebi için önce uygulamada giriş yap." : msg);
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="space-y-3">
        <p className="rounded-2xl bg-[var(--sand)] px-4 py-3 text-sm">
          Talebin alındı. Yanıtımız bildirim olarak gelir ve aşağıda “Taleplerim”de görünür.
        </p>
        <button type="button" onClick={() => setSent(false)} className="min-h-11 text-sm text-[var(--teal)]">
          Yeni talep yaz
        </button>
      </div>
    );
  }

  const field =
    "mt-1 w-full rounded-2xl bg-[var(--paper)] px-3 py-3 text-base ring-1 ring-[var(--line)] outline-none focus:ring-[var(--teal)]";

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-3">
      <label className="block text-xs text-[var(--muted)]">
        Konu
        <select value={topic} onChange={(e) => setTopic(e.target.value as SupportTopic)} className={field}>
          {SUPPORT_TOPICS.map((t) => (
            <option key={t} value={t}>
              {SUPPORT_TOPIC_LABELS[t]}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-xs text-[var(--muted)]">
        Sipariş kodu (varsa)
        <input
          value={orderCode}
          onChange={(e) => setOrderCode(e.target.value)}
          placeholder="KL-4F7K"
          maxLength={20}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="next"
          className={field}
        />
      </label>
      <label className="block text-xs text-[var(--muted)]">
        Mesajın
        <textarea
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          rows={5}
          maxLength={1000}
          placeholder="Ne oldu, nasıl yardımcı olalım?"
          className={field}
        />
        <span className="mt-1 flex justify-between gap-2 tabular-nums">
          <span>{len < 10 ? `En az 10 karakter (${10 - len} kaldı)` : ""}</span>
          <span>{len}/1000</span>
        </span>
      </label>
      <button
        type="submit"
        disabled={busy || len < 10}
        className="k-press w-full rounded-full bg-[var(--clay)] py-3 text-sm font-medium text-white disabled:opacity-50"
      >
        {busy ? "Gönderiliyor…" : "Destek’e gönder"}
      </button>
      {err && <p className="text-sm text-[var(--clay)]">{err}</p>}
    </form>
  );
}
