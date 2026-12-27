"use client";

import { useState } from "react";
import { markPermissionAsked, requestAppPermissions } from "@/lib/permissions";
import { KomsudanLogo } from "@/components/KomsudanLogo";

export function PermissionPrompt({
  variant = "overlay",
  onDone,
}: {
  variant?: "overlay" | "card" | "inline";
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);

  async function grant() {
    setBusy(true);
    try {
      await requestAppPermissions();
    } finally {
      setBusy(false);
      onDone();
    }
  }

  function skip() {
    markPermissionAsked();
    onDone();
  }

  const body = (
    <>
      {variant !== "inline" && (
        <p className="text-[11px] font-medium tracking-[0.14em] text-[var(--teal)] uppercase">İzinler</p>
      )}
      <h1
        className={`font-[family-name:var(--font-display)] text-2xl leading-tight sm:text-3xl ${
          variant === "inline" ? "" : "mt-1.5"
        }`}
      >
        Konum, bildirim ve kamera
      </h1>
      <ul className="mt-3 space-y-1.5 text-sm text-[var(--muted)]">
        <li>
          <span className="font-medium text-[var(--ink)]">Konum</span> · yakındaki komşuları gösterir
        </li>
        <li>
          <span className="font-medium text-[var(--ink)]">Bildirim</span> · sipariş ve kapı saati hatırlatması
        </li>
        <li>
          <span className="font-medium text-[var(--ink)]">Kamera</span> · teslim fotoğrafı
        </li>
      </ul>
      <p className="mt-2 text-xs text-[var(--muted)]">
        İzin vermesen de uygulama açılır; istediğin zaman Hesap’tan değiştirirsin.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void grant()}
        className="k-press k-cta mt-4 w-full rounded-full bg-[var(--clay)] px-5 py-2.5 text-sm font-medium text-white shadow-[0_8px_20px_rgba(196,92,38,0.28)]"
      >
        {busy ? "İsteniyor…" : "İzin ver"}
      </button>
      <button type="button" disabled={busy} onClick={skip} className="mt-1 min-h-11 w-full text-xs text-[var(--muted)]">
        Şimdi değil
      </button>
    </>
  );

  if (variant === "inline") return <div>{body}</div>;

  const card = (
    <div className="k-welcome k-glass rounded-3xl p-5 shadow-[var(--shadow-pop)] ring-1 ring-[var(--line)]">{body}</div>
  );

  // İlk açılış: kullanıcı uygulamayı ilk kez görüyor; izin kartının üstünde marka ve tek cümle bağlam.
  if (variant === "card")
    return (
      <div>
        <KomsudanLogo size="lg" />
        <p className="mt-3 mb-6 font-[family-name:var(--font-display)] text-xl leading-snug">
          Mahallendeki komşun çamaşırını kapından alır, yıkar, geri getirir.
        </p>
        {card}
      </div>
    );

  return (
    <div className="absolute inset-0 z-50">
      <div className="k-welcome-dim absolute inset-0 bg-[rgba(28,23,18,0.28)]" />
      <div className="absolute inset-x-0 top-[22%] z-10 mx-auto max-w-md px-4">{card}</div>
    </div>
  );
}
