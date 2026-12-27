"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchWallet, useVisiblePolling } from "@/lib/api";
import { tl } from "@/lib/pricing";
import type { WalletActivity, WalletSnapshot } from "@/lib/types";
import { WithdrawForm } from "@/components/WithdrawForm";

function kindLabel(kind: string) {
  if (kind === "earn") return "Tahsil";
  if (kind === "earn_pending") return "Bekleyen kazanç";
  if (kind === "earn_release") return "Kazanç kullanılabilir oldu";
  if (kind === "payout") return "Çekim";
  if (kind === "topup") return "Yükleme";
  if (kind === "hold") return "Sipariş";
  if (kind === "release") return "İade";
  if (kind === "express_refund") return "Acil iade";
  if (kind === "capture") return "Tahsil";
  return kind;
}

function timeTr(iso: string) {
  const d = new Date(iso);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleString("tr-TR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function waitLabel(ms: number | undefined) {
  if (!ms) return "24 saat";
  if (ms < 3_600_000) return `${Math.max(1, Math.round(ms / 60_000))} dakika`;
  return `${Math.round(ms / 3_600_000)} saat`;
}

/** `refreshKey` değişince (masa yenilenince) yeniden yüklenir; açılış anında ve 15 sn'de bir de tazelenir. */
export function ProviderPayoutPanel({ refreshKey = 0 }: { refreshKey?: number }) {
  const [wallet, setWallet] = useState<WalletSnapshot | null>(null);
  const [activity, setActivity] = useState<WalletActivity[]>([]);
  const [withdrawOpen, setWithdrawOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await fetchWallet();
      setWallet(data.wallet);
      setActivity(data.activity);
    } catch {
      /* son bilinen değer kalır */
    }
  }, []);

  useVisiblePolling(load, 15000);

  useEffect(() => {
    if (refreshKey > 0) void load();
  }, [refreshKey, load]);

  const nextAt = wallet?.nextReleaseAt ?? null;
  useEffect(() => {
    if (!nextAt) return;
    const wait = Math.max(0, Date.parse(nextAt) - Date.now()) + 1000;
    if (wait > 2_147_000_000) return;
    const t = setTimeout(() => void load(), wait);
    return () => clearTimeout(t);
  }, [nextAt, load]);

  return (
    <section className="k-rise mt-3 rounded-3xl bg-[var(--card)] p-5 ring-1 ring-[var(--line)]">
      <p className="text-[11px] font-medium tracking-[0.18em] text-[var(--muted)] uppercase">Kullanılabilir</p>
      <p className="mt-1 font-[family-name:var(--font-display)] text-3xl tabular-nums">
        {wallet ? tl(wallet.balance) : "—"}
      </p>
      <dl className="mt-3 grid gap-1.5 text-sm">
        <div className="flex justify-between">
          <dt className="text-[var(--muted)]">Ayrılan tutar (rezerv)</dt>
          <dd className="tabular-nums">{wallet ? tl(wallet.reserved ?? 0) : "—"}</dd>
        </div>
        <div className="flex justify-between">
          <dt className="text-[var(--muted)]">Bekleyen kazanç</dt>
          <dd className="tabular-nums text-right">
            {wallet ? tl(wallet.pending ?? 0) : "—"}
            {wallet?.pending && wallet.pending > 0 && wallet.nextReleaseAt ? (
              <span className="mt-0.5 block text-xs text-[var(--muted)]">
                Sıradaki: {tl(wallet.nextReleaseAmount ?? wallet.pending)} · {timeTr(wallet.nextReleaseAt)}
              </span>
            ) : null}
          </dd>
        </div>
      </dl>
      <p className="mt-2 text-xs text-[var(--muted)]">
        Teslimden sonra net kazancın önce “bekleyen”e düşer, {waitLabel(wallet?.pendingWaitMs)} sonra
        kullanılabilir olur. Ayrılan tutar, müşteri olarak verdiğin siparişler içindir. Tek cüzdan: kullanılabilir
        tutar yüklediğin bakiyeyi de içerir; çekim yalnız kullanılabilir tutardan.
      </p>

      <button
        type="button"
        aria-expanded={withdrawOpen}
        onClick={() => setWithdrawOpen((v) => !v)}
        className="k-press mt-4 flex w-full items-center justify-between rounded-2xl px-3 py-2.5 text-sm ring-1 ring-[var(--line)]"
      >
        Para çek
        <span className="text-xs text-[var(--muted)]">
          {withdrawOpen ? "Kapat" : wallet && wallet.balance <= 0 ? "Çekilebilir bakiye yok" : "Aç"}
        </span>
      </button>
      {withdrawOpen && wallet ? (
        <WithdrawForm
          balance={wallet.balance}
          onDone={(data) => {
            setWallet(data.wallet);
            setActivity(data.activity);
          }}
        />
      ) : null}

      {activity.filter((r) => r.kind === "earn" || r.kind === "earn_pending" || r.kind === "earn_release" || r.kind === "payout").length > 0 ? (
        <ul className="mt-4 space-y-1.5 border-t border-[var(--line)] pt-3">
          {activity
            .filter((r) => r.kind === "earn" || r.kind === "earn_pending" || r.kind === "earn_release" || r.kind === "payout")
            .slice(0, 8)
            .map((row) => (
              <li key={row.id} className="flex justify-between text-xs text-[var(--muted)]">
                <span>{kindLabel(row.kind)}</span>
                <span className="tabular-nums">
                  {row.amount > 0 ? "+" : ""}
                  {tl(row.amount)}
                </span>
              </li>
            ))}
        </ul>
      ) : null}
    </section>
  );
}
