"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchWallet, postWalletTopup } from "@/lib/api";
import { tl } from "@/lib/pricing";
import type { WalletActivity, WalletSnapshot } from "@/lib/types";
import { TOPUP_METHODS, TOPUP_PRESETS } from "@/lib/walletMethods";
import { WithdrawForm } from "@/components/WithdrawForm";

/**
 * O1: liste "kullanılabilir bakiye"ye etkisine göre okunur. Rezervden tahsil ve bekleyen kazanç
 * bakiyeyi değiştirmez; işaretsiz bilgi satırı olarak gösterilir (eskiden para iki kez düşmüş gibi görünüyordu).
 */
function kindLabel(kind: string) {
  if (kind === "topup") return "Yükleme";
  if (kind === "hold") return "Sipariş için ayrıldı";
  if (kind === "release") return "Ayrılan tutar geri döndü";
  if (kind === "express_refund") return "Acil ücreti iadesi";
  if (kind === "capture") return "Teslimde ödendi (ayrılan tutardan)";
  if (kind === "earn") return "Kazanç";
  if (kind === "earn_pending") return "Kazanç geldi (bekliyor)";
  if (kind === "earn_release") return "Kazanç kullanılabilir oldu";
  if (kind === "payout") return "Çekim";
  return kind;
}

const INFO_KINDS = new Set(["capture", "earn_pending"]);

function shortDay(iso: string) {
  return new Date(iso).toLocaleString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function whenTr(iso: string) {
  return new Date(iso).toLocaleString("tr-TR", { dateStyle: "short", timeStyle: "short" });
}

export function WalletPanel() {
  const [wallet, setWallet] = useState<WalletSnapshot | null>(null);
  const [activity, setActivity] = useState<WalletActivity[]>([]);
  const [presets, setPresets] = useState<number[]>([...TOPUP_PRESETS]);
  const [method, setMethod] = useState<(typeof TOPUP_METHODS)[number]["id"]>("kart");
  const [amount, setAmount] = useState(250);
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const load = useCallback(async () => {
    setLoadFailed(false);
    try {
      const data = await fetchWallet();
      setWallet(data.wallet);
      setActivity(data.activity);
      setPresets(data.presets);
    } catch {
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const chosen = custom.trim() ? Number(custom.replace(",", ".")) : amount;
  const valid = Number.isFinite(chosen) && chosen >= 50 && chosen <= 10000 && Number.isInteger(chosen);

  async function submit() {
    setErr("");
    setOk("");
    if (!valid) {
      setErr("50–10.000 ₺ arası tam tutar yaz.");
      return;
    }
    setBusy(true);
    try {
      const data = await postWalletTopup(method, chosen);
      setWallet(data.wallet);
      setActivity(data.activity);
      setOk(`${tl(chosen)} yüklendi.`);
      setCustom("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Yükleme alınamadı.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="k-rise rounded-3xl bg-[var(--card)] p-5 ring-1 ring-[var(--line)]">
      <p className="text-[11px] font-medium tracking-[0.18em] text-[var(--muted)] uppercase">Kullanılabilir</p>
      {wallet ? (
        <p className="mt-1 font-[family-name:var(--font-display)] text-3xl tabular-nums">{tl(wallet.balance)}</p>
      ) : loadFailed ? (
        <p className="mt-1 text-sm text-[var(--clay)]">
          Bakiye yüklenemedi.{" "}
          <button type="button" onClick={() => void load()} className="min-h-10 underline underline-offset-2">
            Tekrar dene
          </button>
        </p>
      ) : (
        <p className="k-skel mt-2 h-8 w-32 rounded-xl" aria-label="Bakiye yükleniyor" />
      )}
      <dl className="mt-3 grid gap-1.5 text-sm">
        <div className="flex justify-between">
          <dt className="text-[var(--muted)]">Ayrılan tutar (rezerv)</dt>
          <dd className="tabular-nums">{wallet ? tl(wallet.reserved ?? 0) : "—"}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-[var(--muted)]">Bekleyen</dt>
          <dd className="tabular-nums text-right">
            {wallet ? tl(wallet.pending ?? 0) : "—"}
            {wallet?.pending && wallet.pending > 0 && wallet.nextReleaseAt ? (
              <span className="mt-0.5 block text-xs text-[var(--muted)]">
                {tl(wallet.pending)}, {whenTr(wallet.nextReleaseAt)} itibarıyla kullanılabilir
              </span>
            ) : null}
          </dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-[var(--muted)]">
        Sipariş verince tutar bakiyende ayrılır. Teslimde ödenir, iptalde geri döner. Bakiye yetmezse sipariş verilemez; çekim yalnız kullanılabilir tutardan yapılır.
      </p>

      <h3 className="mt-5 text-sm font-medium">Yükleme yöntemi</h3>
      <div className="mt-2 grid gap-2">
        {TOPUP_METHODS.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMethod(m.id)}
            className={`rounded-2xl px-3 py-2.5 text-left ring-1 ${
              method === m.id ? "bg-[var(--sand)] ring-[var(--clay)]" : "ring-[var(--line)]"
            }`}
          >
            <span className="block text-sm">{m.label}</span>
            <span className="text-xs text-[var(--muted)]">{m.hint}</span>
          </button>
        ))}
      </div>

      <h3 className="mt-5 text-sm font-medium">Tutar</h3>
      <div className="mt-2 flex flex-wrap gap-2">
        {presets.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => {
              setAmount(n);
              setCustom("");
            }}
            className={`k-chip min-h-10 rounded-full px-3.5 py-1.5 text-sm ring-1 ${
              !custom && amount === n ? "bg-[var(--teal)] text-white ring-[var(--teal)]" : "ring-[var(--line)]"
            }`}
          >
            {tl(n)}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <input
          value={custom}
          onChange={(e) => setCustom(e.target.value.replace(/\D/g, ""))}
          inputMode="numeric"
          enterKeyHint="done"
          maxLength={5}
          aria-label="Başka tutar (₺)"
          placeholder="Başka tutar (₺)"
          className="mt-2 w-full rounded-2xl bg-[var(--paper)] px-3 py-2 text-sm ring-1 ring-[var(--line)] outline-none focus:ring-[var(--teal)]"
        />
      </form>
      {err ? <p className="mt-2 text-sm text-[var(--clay)]">{err}</p> : null}
      {ok ? <p className="mt-2 text-sm text-[var(--teal)]">{ok}</p> : null}
      <button
        type="button"
        disabled={busy}
        onClick={() => void submit()}
        className="k-press mt-3 w-full rounded-2xl bg-[var(--ink)] py-3 text-sm text-[var(--paper)] disabled:opacity-50"
      >
        {busy ? "Yükleniyor…" : "Bakiyeyi yükle"}
      </button>

      {/* Y-N9: müşteri de hesabını silmeden kullanılabilir bakiyesini çekebilir. */}
      {wallet && wallet.balance > 0 ? (
        <>
          <button
            type="button"
            aria-expanded={withdrawOpen}
            onClick={() => setWithdrawOpen((v) => !v)}
            className="k-press mt-3 flex w-full items-center justify-between rounded-2xl px-3 py-2.5 text-sm ring-1 ring-[var(--line)]"
          >
            Bakiyeyi çek
            <span className="text-xs text-[var(--muted)]">{withdrawOpen ? "Kapat" : "Aç"}</span>
          </button>
          {withdrawOpen ? (
            <WithdrawForm
              balance={wallet.balance}
              onDone={(data) => {
                const sent = wallet.balance - data.wallet.balance;
                setWallet(data.wallet);
                setActivity(data.activity);
                if (data.wallet.balance <= 0) {
                  setWithdrawOpen(false);
                  setOk(`${tl(sent)} hesabına gönderildi (simülasyon; gerçek para aktarılmaz).`);
                }
              }}
            />
          ) : null}
        </>
      ) : null}

      {activity.length > 0 ? (
        <>
        <p className="mt-4 border-t border-[var(--line)] pt-3 text-[11px] text-[var(--muted)]">
          Son hareketler · parantezli satırlar kullanılabilir bakiyeyi değiştirmez.
        </p>
        <ul className="mt-1.5 space-y-1.5">
          {activity.slice(0, 6).map((row) => (
            <li key={row.id} className="flex justify-between gap-3 text-xs text-[var(--muted)]">
              <span className="min-w-0">
                {kindLabel(row.kind)}
                <span className="ml-1.5 text-[11px] opacity-80">· {shortDay(row.createdAt)}</span>
              </span>
              {INFO_KINDS.has(row.kind) ? (
                <span className="tabular-nums opacity-70" title="Kullanılabilir bakiyeyi değiştirmez">
                  ({tl(Math.abs(row.amount))})
                </span>
              ) : (
                <span className="tabular-nums text-[var(--ink)]">
                  {row.amount > 0 ? "+" : "−"}
                  {tl(Math.abs(row.amount))}
                </span>
              )}
            </li>
          ))}
        </ul>
        </>
      ) : null}
    </section>
  );
}
