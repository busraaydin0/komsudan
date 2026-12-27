"use client";

import { useState } from "react";
import { postWalletPayout } from "@/lib/api";
import { tl } from "@/lib/pricing";
import type { WalletActivity, WalletSnapshot } from "@/lib/types";
import { ibanError, maskIban } from "@/lib/validation/iban";
import { PERSON_NAME_MAX, personNameError } from "@/lib/validation/personName";
import { PAYOUT_METHODS } from "@/lib/walletMethods";

const FIELD =
  "mt-1 w-full rounded-2xl bg-[var(--paper)] px-3 py-2.5 text-sm ring-1 ring-[var(--line)] outline-none focus:ring-[var(--teal)]";

/** Para çek (simülasyon): IBAN + hesap sahibi veya Papara no, tutar kontrolü. Hizmet veren masası ve hesap silme kullanır. */
export function WithdrawForm({
  balance,
  onDone,
}: {
  balance: number;
  onDone: (data: { wallet: WalletSnapshot; activity: WalletActivity[] }) => void;
}) {
  const [method, setMethod] = useState<(typeof PAYOUT_METHODS)[number]["id"]>("iban");
  const [iban, setIban] = useState("");
  const [holder, setHolder] = useState("");
  const [papara, setPapara] = useState("");
  const [custom, setCustom] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [ok, setOk] = useState("");
  /** Alan hatası yazarken değil, alandan çıkınca (veya Çek'e basınca) görünür. */
  const [seen, setSeen] = useState({ iban: false, holder: false, papara: false });

  const amount = custom.trim() ? Number(custom.replace(",", ".")) : balance;
  const amountError =
    balance <= 0
      ? "Çekilebilir bakiyen yok."
      : !Number.isFinite(amount) || !Number.isInteger(amount)
        ? "Tam lira yaz."
        : amount <= 0
          ? "Çekilecek tutar 0 ₺’den büyük olmalı."
          : amount > balance
            ? `Çekilebilir bakiyen ${tl(balance)}; en fazla bu kadar çekebilirsin.`
            : null;
  const ibanErr = iban.trim() ? ibanError(iban) : null;
  const holderErr = holder.trim() ? personNameError(holder) : null;
  const paparaErr =
    papara.trim() && !/^\d{10}$/.test(papara.replace(/\s+/g, "")) ? "Papara numarası 10 rakam olmalı." : null;
  const destError = method === "iban" ? (ibanErr ?? holderErr) : paparaErr;
  const destShown =
    method === "iban"
      ? ((seen.iban ? ibanErr : null) ?? (seen.holder ? holderErr : null))
      : seen.papara
        ? paparaErr
        : null;
  const destFilled = method === "iban" ? Boolean(iban.trim() && holder.trim()) : Boolean(papara.trim());
  const ready = !amountError && !destError && destFilled;
  /** Y-N9: yazılan tutar hatalıysa buton o tutarı gösterir ve kapalı kalır; sessizce "tümünü çek"e dönmez. */
  const customBad = Boolean(custom.trim()) && Boolean(amountError);

  async function submit() {
    setErr("");
    setOk("");
    setSeen({ iban: true, holder: true, papara: true });
    if (!ready) {
      setErr(amountError ?? destError ?? (method === "iban" ? "IBAN ve hesap sahibini yaz." : "Papara numaranı yaz."));
      return;
    }
    setBusy(true);
    try {
      const data = await postWalletPayout(
        method,
        amount,
        method === "iban" ? { iban, holder } : { paparaNo: papara.replace(/\s+/g, "") },
      );
      onDone(data);
      setOk(
        `${tl(amount)} ${method === "iban" ? maskIban(iban) : "Papara"} hesabına gönderildi (simülasyon; gerçek para aktarılmaz).`,
      );
      setCustom("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Çekim alınamadı.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h3 className="mt-4 text-sm font-medium">Nereye</h3>
      <div className="mt-2 grid grid-cols-2 gap-2">
        {PAYOUT_METHODS.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={method === m.id}
            onClick={() => setMethod(m.id)}
            className={`rounded-2xl px-3 py-2.5 text-left ring-1 ${
              method === m.id ? "bg-[var(--sand)] ring-[var(--clay)]" : "ring-[var(--line)]"
            }`}
          >
            <span className="block text-sm">{m.label}</span>
            <span className="text-[11px] text-[var(--muted)]">Simülasyon</span>
          </button>
        ))}
      </div>
      {method === "iban" ? (
        <>
          <label className="mt-3 block text-xs text-[var(--muted)]">
            IBAN
            <input
              value={iban}
              onChange={(e) => setIban(e.target.value.toUpperCase())}
              onBlur={() => setSeen((v) => ({ ...v, iban: true }))}
              aria-invalid={Boolean(seen.iban && ibanErr)}
              inputMode="text"
              autoComplete="off"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck={false}
              maxLength={34}
              placeholder="TR00 0000 0000 0000 0000 0000 00"
              className={`${FIELD} tabular-nums`}
            />
          </label>
          <label className="mt-2 block text-xs text-[var(--muted)]">
            Hesap sahibi (ad soyad)
            <input
              value={holder}
              onChange={(e) => setHolder(e.target.value)}
              onBlur={() => setSeen((v) => ({ ...v, holder: true }))}
              aria-invalid={Boolean(seen.holder && holderErr)}
              autoComplete="name"
              autoCapitalize="words"
              maxLength={PERSON_NAME_MAX}
              className={FIELD}
            />
          </label>
        </>
      ) : (
        <label className="mt-3 block text-xs text-[var(--muted)]">
          Papara numarası
          <input
            value={papara}
            onChange={(e) => setPapara(e.target.value.replace(/[^\d\s]/g, ""))}
            onBlur={() => setSeen((v) => ({ ...v, papara: true }))}
            aria-invalid={Boolean(seen.papara && paparaErr)}
            inputMode="numeric"
            maxLength={13}
            placeholder="10 haneli numara"
            className={`${FIELD} tabular-nums`}
          />
        </label>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setCustom("")}
          className={`k-chip rounded-full px-3 py-1.5 text-sm ring-1 ${
            !custom ? "bg-[var(--teal)] text-white ring-[var(--teal)]" : "ring-[var(--line)]"
          }`}
        >
          Tümünü çek · {tl(balance)}
        </button>
      </div>
      <input
        value={custom}
        onChange={(e) => setCustom(e.target.value.replace(/[^\d]/g, ""))}
        inputMode="numeric"
        enterKeyHint="done"
        maxLength={6}
        aria-label="Çekilecek tutar"
        placeholder="Daha az tutar (₺)"
        className={FIELD}
      />
      {(custom.trim() && amountError) || destShown || err ? (
        <p role="alert" className="mt-2 text-sm text-[var(--clay)]">
          {err || (custom.trim() && amountError) || destShown}
        </p>
      ) : null}
      {ok ? <p className="mt-2 text-sm text-[var(--teal)]">{ok}</p> : null}
      <button
        type="button"
        disabled={busy || balance <= 0 || customBad}
        onClick={() => void submit()}
        className="k-press mt-3 w-full rounded-2xl bg-[var(--ink)] py-3 text-sm text-[var(--paper)] disabled:opacity-50"
      >
        {busy
          ? "Gönderiliyor…"
          : balance <= 0
            ? "Çekilebilir bakiye yok"
            : customBad
              ? "Tutarı düzelt"
              : `Çek · ${tl(amount)}`}
      </button>
    </div>
  );
}
