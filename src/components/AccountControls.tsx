"use client";

import { useEffect, useState } from "react";
import type { Account } from "@/lib/types";
import { formatPhone } from "@/lib/phone";
import { applyTheme, readTheme } from "@/lib/theme";
import {
  DEFAULT_NOTIFICATION_PREFS,
  NOTIFICATION_PREF_LABELS,
  type NotificationPrefs,
  type ThemeChoice,
} from "@/lib/userControls";
import {
  downloadMyData,
  fetchBlocks,
  fetchNotificationPrefs,
  patchNotificationPrefs,
  requestPhoneChange,
  unblockProvider,
  verifyPhoneChange,
  type BlockedProvider,
} from "@/lib/userControlsApi";

/** Hesap ekranında açılır grupların içinde durur: hafif iç kart. */
const CARD = "rounded-2xl bg-[var(--paper)] p-4 ring-1 ring-[var(--line)]";
const TITLE = "text-sm font-medium";
const INPUT =
  "mt-1 w-full rounded-2xl bg-[var(--paper)] px-3 py-2.5 text-sm ring-1 ring-[var(--line)] outline-none focus:ring-[var(--teal)]";

function errText(e: unknown, fallback: string) {
  return e instanceof Error ? e.message : fallback;
}

export function Switch({ on, disabled, onChange, label }: { on: boolean; disabled?: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-10 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
        on ? "bg-[var(--teal)]" : "bg-[var(--line)]"
      }`}
    >
      <span
        className={`absolute top-0.5 h-5 w-5 rounded-full bg-[#fbf7f0] shadow transition-[left] ${on ? "left-[1.125rem]" : "left-0.5"}`}
      />
    </button>
  );
}

export function ThemeCard() {
  const [theme, setTheme] = useState<ThemeChoice>("system");
  useEffect(() => setTheme(readTheme()), []);
  const options: { id: ThemeChoice; label: string }[] = [
    { id: "system", label: "Sistem" },
    { id: "light", label: "Açık" },
    { id: "dark", label: "Koyu" },
  ];
  return (
    <section className={CARD}>
      <h2 className={TITLE}>Görünüm</h2>
      <p className="mt-1 text-xs text-[var(--muted)]">Sistem seçiliyse telefonunun açık/koyu ayarını izler.</p>
      <div role="radiogroup" aria-label="Tema" className="mt-3 grid grid-cols-3 gap-1 rounded-full bg-[var(--paper)] p-1 ring-1 ring-[var(--line)]">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={theme === o.id}
            onClick={() => {
              applyTheme(o.id);
              setTheme(o.id);
            }}
            className={`k-press rounded-full py-2 text-sm ${
              theme === o.id ? "bg-[var(--ink)] text-[var(--paper)]" : "text-[var(--muted)]"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </section>
  );
}

export function NotificationPrefsCard() {
  const [prefs, setPrefs] = useState<NotificationPrefs>(DEFAULT_NOTIFICATION_PREFS);
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    void fetchNotificationPrefs()
      .then(setPrefs)
      .catch(() => setErr("Tercihler yüklenemedi."))
      .finally(() => setReady(true));
  }, []);

  async function toggle(key: keyof NotificationPrefs, value: boolean) {
    const prev = prefs;
    setPrefs({ ...prefs, [key]: value });
    setErr("");
    try {
      setPrefs(await patchNotificationPrefs({ [key]: value }));
    } catch (e) {
      setPrefs(prev);
      setErr(errText(e, "Kaydedilemedi."));
    }
  }

  return (
    <section className={CARD}>
      <h2 className={TITLE}>Bildirim tercihleri</h2>
      <p className="mt-1 text-xs text-[var(--muted)]">
        Teslim ve alım kodu, iptal, gecikme ve itiraz bildirimleri her zaman gelir.
      </p>
      <ul className="mt-3 divide-y divide-[var(--line)]">
        {(Object.keys(NOTIFICATION_PREF_LABELS) as (keyof NotificationPrefs)[]).map((key) => (
          <li key={key} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
            <div>
              <p className="text-sm">{NOTIFICATION_PREF_LABELS[key].title}</p>
              <p className="text-xs text-[var(--muted)]">{NOTIFICATION_PREF_LABELS[key].hint}</p>
            </div>
            <Switch
              on={prefs[key]}
              disabled={!ready}
              label={NOTIFICATION_PREF_LABELS[key].title}
              onChange={(v) => void toggle(key, v)}
            />
          </li>
        ))}
      </ul>
      {err && <p className="mt-2 text-xs text-[var(--clay)]">{err}</p>}
    </section>
  );
}

export function PhoneChangeCard({ account, onRefresh }: { account: Account; onRefresh: () => Promise<void> | void }) {
  const [step, setStep] = useState<"idle" | "phone" | "code">("idle");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [hint, setHint] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  function reset() {
    setStep("idle");
    setPhone("");
    setCode("");
    setHint("");
    setErr("");
  }

  async function sendCode() {
    setBusy(true);
    setErr("");
    try {
      const res = await requestPhoneChange(phone);
      setPhone(res.phone);
      setHint(res.sms);
      setStep("code");
    } catch (e) {
      setErr(errText(e, "Kod gönderilemedi."));
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    setBusy(true);
    setErr("");
    try {
      await verifyPhoneChange(phone, code);
      reset();
      setHint("Numaran güncellendi. Diğer cihazlardaki oturumlar kapatıldı.");
      await onRefresh();
    } catch (e) {
      setErr(errText(e, "Kod doğrulanamadı."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={CARD}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className={TITLE}>Telefon numarası</h2>
          <p className="mt-1 text-sm">{formatPhone(account.phone)}</p>
        </div>
        {step === "idle" && (
          <button
            type="button"
            onClick={() => setStep("phone")}
            className="-mr-2 -mt-2 min-h-11 shrink-0 px-2 text-xs text-[var(--clay)]"
          >
            Numarayı değiştir
          </button>
        )}
      </div>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (busy) return;
          if (step === "phone" && phone.trim()) void sendCode();
          if (step === "code" && code.length >= 4) void confirm();
        }}
      >
      {step === "phone" && (
        <div className="mt-3">
          <label className="block text-xs text-[var(--muted)]">Yeni cep telefonu</label>
          <input
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            enterKeyHint="send"
            autoFocus
            maxLength={20}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="5XX XXX XX XX"
            className={INPUT}
          />
          <p className="mt-1 text-xs text-[var(--muted)]">Doğrulama kodu yeni numaraya gider.</p>
        </div>
      )}
      {step === "code" && (
        <div className="mt-3">
          <label className="block text-xs text-[var(--muted)]">{formatPhone(phone)} numarasına gelen kod</label>
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            enterKeyHint="done"
            autoFocus
            aria-label="Doğrulama kodu"
            maxLength={6}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            className={`${INPUT} tracking-[0.3em] tabular-nums`}
          />
        </div>
      )}
      {step !== "idle" && (
        <div className="mt-3 flex gap-2">
          <button
            type="submit"
            disabled={busy || (step === "phone" ? !phone.trim() : code.length < 4)}
            className="k-press flex-1 rounded-full bg-[var(--ink)] py-2.5 text-sm font-medium text-[var(--paper)] disabled:opacity-50"
          >
            {busy ? "Bekle…" : step === "phone" ? "Kod gönder" : "Onayla"}
          </button>
          <button type="button" disabled={busy} onClick={reset} className="min-h-11 px-3 text-xs text-[var(--muted)]">
            Vazgeç
          </button>
        </div>
      )}
      </form>
      {hint && <p className="mt-2 text-xs text-[var(--muted)]">{hint}</p>}
      {err && <p className="mt-2 text-xs text-[var(--clay)]">{err}</p>}
    </section>
  );
}

export function BlocksCard() {
  const [blocks, setBlocks] = useState<BlockedProvider[] | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    void fetchBlocks()
      .then(setBlocks)
      .catch(() => setBlocks([]));
  }, []);

  async function unblock(id: string) {
    setBusyId(id);
    setErr("");
    try {
      setBlocks(await unblockProvider(id));
    } catch (e) {
      setErr(errText(e, "Engel kaldırılamadı."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className={CARD}>
      <h2 className={TITLE}>Engellediklerim</h2>
      <p className="mt-1 text-xs text-[var(--muted)]">
        Engellediğin hizmet veren listede görünmez ve yeni sipariş alamaz. Açık siparişin yazışması sürer.
      </p>
      {blocks === null ? (
        <div className="k-skel mt-3 h-10 rounded-2xl" />
      ) : blocks.length === 0 ? (
        <p className="mt-3 text-sm text-[var(--muted)]">Engellediğin kimse yok.</p>
      ) : (
        <ul className="mt-3 divide-y divide-[var(--line)]">
          {blocks.map((b) => (
            <li key={b.providerId} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
              <span className="text-sm">{b.name}</span>
              <button
                type="button"
                disabled={busyId === b.providerId}
                onClick={() => void unblock(b.providerId)}
                className="shrink-0 text-xs text-[var(--clay)]"
              >
                Engeli kaldır
              </button>
            </li>
          ))}
        </ul>
      )}
      {err && <p className="mt-2 text-xs text-[var(--clay)]">{err}</p>}
    </section>
  );
}

export function DataExportCard() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  async function run() {
    setBusy(true);
    setMsg("");
    try {
      await downloadMyData();
      setMsg("Verilerin JSON dosyası olarak indirildi.");
    } catch (e) {
      setMsg(errText(e, "Veriler indirilemedi."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={CARD}>
      <h2 className={TITLE}>Verilerim</h2>
      <p className="mt-1 text-xs text-[var(--muted)]">
        KVKK md. 11 kapsamında hesabın, siparişlerin, mesajların, cüzdan hareketlerin ve bildirimlerin tek bir
        JSON dosyasında. Diğer kişilerin yalnız adı yer alır.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void run()}
        className="k-press mt-3 w-full rounded-full py-2.5 text-sm font-medium ring-1 ring-[var(--line)] disabled:opacity-50"
      >
        {busy ? "Hazırlanıyor…" : "Verilerimi indir"}
      </button>
      {msg && <p className="mt-2 text-xs text-[var(--muted)]">{msg}</p>}
    </section>
  );
}
