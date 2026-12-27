"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useBackClose } from "@/lib/useBackClose";
import type { Account } from "@/lib/types";
import { logoutSession, patchAccount, postDeviceSms, postPasskey, requestOtp, verifyOtp } from "@/lib/api";
import { formatPhone } from "@/lib/phone";
import { PERSON_NAME_MAX, personNameError } from "@/lib/validation/personName";
import { KomsudanLogo } from "@/components/KomsudanLogo";
import { canUsePasskey, pilotPasskeyId, registerPasskey } from "@/lib/passkey";

type Step = "phone" | "otp" | "identity" | "passkey";

/** Sunucu: aynı numaraya dakikada bir giriş kodu. */
const OTP_RESEND_MS = 60_000;

/** Yapıştırılan / otomatik doldurulan koddan yalnız rakamlar (en çok 6). */
function codeDigits(raw: string) {
  return raw.replace(/\D/g, "").slice(0, 6);
}

function nextStep(account: Account | null): Step | "done" {
  if (!account) return "phone";
  if (!account.identityVerified) return "identity";
  if (!account.passkeyEnabled) return "passkey";
  return "done";
}

export function LoginGate({
  account,
  onReady,
}: {
  account: Account | null;
  onReady: () => Promise<void> | void;
}) {
  const start = nextStep(account);
  const [step, setStep] = useState<Step>(start === "done" ? "phone" : start);
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState(account?.name ?? "");
  const [sms, setSms] = useState("");
  const [demo, setDemo] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [me, setMe] = useState(account);
  const [terms, setTerms] = useState(false);
  const [faceBusy, setFaceBusy] = useState(false);
  const [smsLock, setSmsLock] = useState<{ hint: string; demo?: string } | null>(null);
  const [smsCode, setSmsCode] = useState("");
  /** Cihaz onay kodunu yeniden istemek için kalan saniye (O-N2). */
  const [smsWait, setSmsWait] = useState(0);
  /** Giriş kodu: aynı numaraya dakikada bir kod gider; geri dönüp tekrar istemek hata vermesin. */
  const [sentTo, setSentTo] = useState<{ digits: string; at: number } | null>(null);
  const [otpWait, setOtpWait] = useState(0);

  useEffect(() => {
    if (otpWait <= 0) return;
    const t = setTimeout(() => setOtpWait((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [otpWait]);

  useEffect(() => {
    if (smsWait <= 0) return;
    const t = setTimeout(() => setSmsWait((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [smsWait]);

  async function sendCode(resend = false) {
    if (busy) return;
    setErr("");
    const digits = phone.replace(/\D/g, "").slice(-10);
    if (!resend && sentTo?.digits === digits && Date.now() - sentTo.at < OTP_RESEND_MS && sms) {
      // Aynı numaraya az önce kod gitti: yenisini istemeden kod ekranına dön.
      setStep("otp");
      return;
    }
    setBusy(true);
    try {
      const res = await requestOtp(phone);
      setSms(res.sms);
      setDemo(res.demoCode);
      setCode("");
      setSentTo({ digits, at: Date.now() });
      setOtpWait(OTP_RESEND_MS / 1000);
      setStep("otp");
    } catch (e) {
      const timed =
        e instanceof DOMException || (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError"));
      setErr(timed ? "Sunucu meşguldü. Biraz sonra tekrar dene." : e instanceof Error ? e.message : "Kod gönderilemedi.");
    } finally {
      setBusy(false);
    }
  }

  async function checkCode(value = code) {
    if (busy) return;
    setErr("");
    setBusy(true);
    try {
      const a = await verifyOtp(phone, value, terms);
      setMe(a);
      const n = nextStep(a);
      if (n === "done") await onReady();
      else setStep(n);
    } catch (e) {
      const timed =
        e instanceof DOMException || (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError"));
      setErr(timed ? "Sunucu meşguldü. Biraz sonra tekrar dene." : e instanceof Error ? e.message : "Kod doğrulanamadı.");
      // Yanlış kodu silmek zorunda kalmasın: alan boşalır, yeniden yazabilir.
      setCode("");
    } finally {
      setBusy(false);
    }
  }

  async function checkIdentity() {
    setErr("");
    setBusy(true);
    try {
      const res = await patchAccount({ name, identity: true });
      setMe(res.account);
      const n = nextStep(res.account);
      if (n === "done") await onReady();
      else setStep(n);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Kimlik doğrulanamadı.");
    } finally {
      setBusy(false);
    }
  }

  async function afterLock() {
    await onReady();
  }

  async function lockDevice(kind: "face" | "pilot") {
    if (!me) return;
    setErr("");
    setFaceBusy(true);
    try {
      const id =
        kind === "face"
          ? await registerPasskey(me.id, me.phone, name || me.name)
          : pilotPasskeyId(me.id);
      await postPasskey(id);
      await afterLock();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Cihaz kilidi alınamadı.";
      setErr(
        e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "NotSupportedError")
          ? "Yüz veya parmak izi alınamadı. Bu cihazda yoksa aşağıdan SMS ile onaylayabilirsin."
          : msg,
      );
    } finally {
      setFaceBusy(false);
    }
  }

  async function askSmsLock() {
    setErr("");
    setBusy(true);
    try {
      const res = await postDeviceSms();
      if (res.account) {
        // Girişteki SMS kodu yeni doğrulandı: ikinci kod gerekmez, cihaz onaylandı.
        setMe(res.account);
        await afterLock();
        return;
      }
      setSmsLock({ hint: res.sms ?? "Kod telefonuna gönderildi.", demo: res.demoCode });
      setSmsCode("");
      setSmsWait(res.resendInSec ?? 60);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Kod gönderilemedi.";
      const wait = Number(/(\d+) sn/.exec(msg)?.[1] ?? 0);
      if (wait > 0) {
        setSmsWait(wait);
        setErr("");
      } else {
        setErr(msg);
      }
    } finally {
      setBusy(false);
    }
  }

  async function confirmSmsLock(value = smsCode) {
    if (busy) return;
    setErr("");
    setBusy(true);
    try {
      await postDeviceSms(value);
      await afterLock();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Kod doğrulanamadı.");
    } finally {
      setBusy(false);
    }
  }

  /** Her adımda bir öncekine dön: SMS → numara, kimlik → numara (oturumu kapatır), yüz → kimlik, SMS onayı → yüz seçenekleri. */
  function goBack() {
    setErr("");
    if (step === "otp") {
      setCode("");
      setStep("phone");
    } else if (step === "identity") {
      void signOut();
    } else if (step === "passkey") {
      if (smsLock) {
        setSmsLock(null);
        setSmsCode("");
      } else {
        setName(me?.name ?? name);
        setStep("identity");
      }
    }
  }

  // Telefonun / tarayıcının geri tuşu da bir önceki adıma götürsün (uygulamadan çıkmasın).
  // Her adım kendi geçmiş kaydını tutar; giriş bitince kayıtlar temizlenir.
  useBackClose(step !== "phone", () => {
    setErr("");
    if (step === "otp") {
      setCode("");
      setStep("phone");
    } else {
      void signOut();
    }
  });
  useBackClose(step === "passkey", () => {
    setErr("");
    setSmsLock(null);
    setSmsCode("");
    setName(me?.name ?? name);
    setStep("identity");
  });
  useBackClose(step === "passkey" && Boolean(smsLock), () => {
    setErr("");
    setSmsLock(null);
    setSmsCode("");
  });

  async function signOut() {
    setErr("");
    try {
      await logoutSession();
    } catch {
      /* oturum zaten yoksa da girişe dön */
    }
    setMe(null);
    setSmsLock(null);
    setCode("");
    setStep("phone");
  }

  return (
    <div className="flex min-h-dvh flex-col bg-[var(--paper)] px-5 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto flex w-full max-w-lg flex-1 flex-col">
        <KomsudanLogo size="lg" />
        {/* Kısa ekranda (iPhone SE) giriş kartı ilk bakışta görünsün: slogan küçülür / gizlenir. */}
        <p className="mt-3 font-[family-name:var(--font-display)] text-xl leading-snug [@media(max-height:700px)]:text-lg [@media(max-height:600px)]:hidden">
          Önceliğimiz, kendinizi evinizde gibi güvende hissetmeniz.
        </p>
        <p className="mt-1.5 text-sm text-[var(--muted)] [@media(max-height:700px)]:hidden">
          Çukurambar. Çamaşır kapında; eve kimse girmez.
        </p>

        <ol aria-label="Giriş adımları" className="mt-8 flex [@media(max-height:700px)]:mt-5 gap-2 text-[11px] font-medium tracking-wide text-[var(--muted)] uppercase">
          {(["Telefon", "SMS", "Kimlik", "Yüz"] as const).map((label, i) => {
            const order: Step[] = ["phone", "otp", "identity", "passkey"];
            const on = order.indexOf(step) >= i;
            return (
              <li
                key={label}
                aria-current={order.indexOf(step) === i ? "step" : undefined}
                className={on ? "text-[var(--teal)]" : undefined}
              >
                {label}
              </li>
            );
          })}
        </ol>

        <div className="k-rise mt-6 rounded-3xl bg-[var(--card)] p-5 [@media(max-height:700px)]:mt-4 shadow-[var(--shadow-card)] ring-1 ring-[var(--line)]">
          {step !== "phone" && (
            <button
              type="button"
              disabled={busy || faceBusy}
              onClick={goBack}
              className="k-press -mt-1 mb-2 -ml-1 inline-flex min-h-11 items-center gap-1 rounded-full px-2 text-sm text-[var(--muted)] disabled:opacity-50"
            >
              ← {step === "otp" || step === "identity" ? "Numarayı değiştir" : smsLock ? "Geri" : "Kimlik adımına dön"}
            </button>
          )}
          {step === "phone" && (
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                if (terms) void sendCode();
                else setErr("Devam etmek için onay kutusunu işaretle.");
              }}
            >
              <h1 className="font-[family-name:var(--font-display)] text-2xl">Giriş</h1>
              <p className="mt-2 text-sm text-[var(--muted)]">
                Numaranı yaz; SMS ile gelen 6 haneli kodla giriş yap. Hesabın yoksa ilk girişte açılır.
              </p>
              <label htmlFor="login-phone" className="mt-4 block text-xs text-[var(--muted)]">
                Cep telefonu
              </label>
              <input
                id="login-phone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                enterKeyHint="send"
                maxLength={20}
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (err) setErr("");
                }}
                placeholder="5XX XXX XX XX"
                className="mt-1 w-full rounded-2xl bg-[var(--paper)] px-3 py-3 text-base ring-1 ring-[var(--line)] outline-none focus:ring-[var(--teal)]"
              />
              <label className="mt-4 flex items-start gap-2.5 text-xs leading-relaxed text-[var(--muted)]">
                <input
                  type="checkbox"
                  checked={terms}
                  onChange={(e) => {
                    setTerms(e.target.checked);
                    if (err) setErr("");
                  }}
                  className="mt-0.5 size-5 shrink-0 accent-[var(--teal)]"
                />
                <span>
                  <Link href="/kvkk" target="_blank" rel="noopener" className="text-[var(--ink)] underline">
                    KVKK Aydınlatma Metni
                  </Link>
                  ’ni okudum,{" "}
                  <Link href="/kosullar" target="_blank" rel="noopener" className="text-[var(--ink)] underline">
                    Kullanım Koşulları
                  </Link>
                  ’nı kabul ediyorum.
                </span>
              </label>
              <button
                type="submit"
                disabled={busy || !terms}
                className="k-press k-cta mt-4 w-full rounded-full bg-[var(--clay)] py-3 text-sm font-medium text-white disabled:opacity-50"
              >
                {busy ? "Gönderiliyor…" : "SMS kodu al"}
              </button>
              {!terms ? (
                <p className="mt-2 text-center text-xs text-[var(--muted)]">
                  Devam etmek için yukarıdaki onay kutusunu işaretle.
                </p>
              ) : null}
            </form>
          )}

          {step === "otp" && (
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                if (code.length === 6) void checkCode();
                else setErr("Kod 6 haneli olmalı.");
              }}
            >
              <h1 className="font-[family-name:var(--font-display)] text-2xl">SMS kodu</h1>
              <p className="mt-2 text-sm text-[var(--muted)]">
                {demo && sms ? sms : `Kod ${formatPhone(phone)} numarasına gönderildi.`}
              </p>
              {demo && (
                <p className="mt-3 rounded-2xl bg-[var(--sand)] px-3 py-3 font-[family-name:var(--font-display)] text-2xl tracking-[0.35em] tabular-nums">
                  {demo}
                </p>
              )}
              <input
                inputMode="numeric"
                autoComplete="one-time-code"
                enterKeyHint="done"
                autoFocus
                maxLength={6}
                aria-label="SMS kodu"
                value={code}
                onChange={(e) => {
                  const v = codeDigits(e.target.value);
                  setCode(v);
                  if (err) setErr("");
                  // 6 hane girilince (veya SMS'ten otomatik dolunca) kendiliğinden doğrula.
                  if (v.length === 6 && v !== code) void checkCode(v);
                }}
                placeholder="6 haneli kod"
                aria-invalid={Boolean(err)}
                className="mt-4 w-full rounded-2xl bg-[var(--paper)] px-3 py-3 text-base tracking-[0.3em] ring-1 ring-[var(--line)] outline-none focus:ring-[var(--teal)]"
              />
              {/* Küçük ekranda hata kartın altında kalmasın: kod alanının hemen altında. */}
              {err ? (
                <p role="alert" className="mt-2 text-sm text-[var(--clay)]">
                  {err}
                </p>
              ) : null}
              <button
                type="submit"
                disabled={busy || code.length < 6}
                className="k-press k-cta mt-4 w-full rounded-full bg-[var(--clay)] py-3 text-sm font-medium text-white disabled:opacity-50"
              >
                {busy ? "Kontrol…" : "Doğrula"}
              </button>
              <div className="mt-2 flex justify-between gap-3 text-xs text-[var(--muted)]">
                <span className="inline-flex min-h-11 items-center tabular-nums">{formatPhone(phone)}</span>
                <button
                  type="button"
                  disabled={busy || otpWait > 0}
                  onClick={() => void sendCode(true)}
                  className="min-h-11 text-right text-[var(--clay)] disabled:text-[var(--muted)]"
                >
                  {otpWait > 0 ? `Tekrar gönder (${otpWait} sn)` : "Kodu tekrar gönder"}
                </button>
              </div>
            </form>
          )}

          {step === "identity" && (
            <form
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                if (!personNameError(name)) void checkIdentity();
              }}
            >
              <h1 className="font-[family-name:var(--font-display)] text-2xl">Kimlik</h1>
              <p className="mt-2 text-sm text-[var(--muted)]">
                Çamaşır kapıda, yüz yüze ve kodla el değiştirdiği için adını doğruluyoruz. Pilot sürümde e-Devlet
                doğrulaması simüle edilir; TC kimlik numaranı saklamıyoruz.
              </p>
              <label className="mt-4 block text-xs text-[var(--muted)]">Ad soyad</label>
              <input
                autoComplete="name"
                autoCapitalize="words"
                enterKeyHint="done"
                aria-label="Ad soyad"
                value={name}
                maxLength={PERSON_NAME_MAX}
                onChange={(e) => setName(e.target.value)}
                placeholder="Adın ve soyadın"
                className="mt-1 w-full rounded-2xl bg-[var(--paper)] px-3 py-3 text-base ring-1 ring-[var(--line)] outline-none focus:ring-[var(--teal)]"
              />
              {name.trim().length >= 3 && personNameError(name) ? (
                <p className="mt-1 text-xs text-[var(--clay)]">{personNameError(name)}</p>
              ) : null}
              <button
                type="submit"
                disabled={busy || Boolean(personNameError(name))}
                className="k-press k-cta mt-4 w-full rounded-full bg-[var(--ink)] py-3 text-sm font-medium text-[var(--paper)] disabled:opacity-50"
              >
                {busy ? "Doğrulanıyor…" : "Kimliğimi doğrula"}
              </button>
            </form>
          )}

          {step === "passkey" && (
            <>
              <h1 className="font-[family-name:var(--font-display)] text-2xl">Yüz ve kilit</h1>
              <p className="mt-2 text-sm text-[var(--muted)]">
                Face ID, Touch ID veya cihaz PIN’i. Yüz görüntüsü sunucuya gitmez; kilidi telefonun
                açar.
              </p>
              {canUsePasskey() ? (
                <button
                  type="button"
                  disabled={faceBusy || busy}
                  onClick={() => void lockDevice("face")}
                  className="k-press k-cta mt-4 w-full rounded-full bg-[var(--teal)] py-3 text-sm font-medium text-white disabled:opacity-60"
                >
                  {faceBusy ? "Telefonundaki onayı bekliyor…" : "Yüz veya parmak izi"}
                </button>
              ) : (
                <p className="mt-4 rounded-2xl bg-[var(--sand)] px-3 py-3 text-sm">
                  Bu tarayıcı yüz / parmak izi kilidini desteklemiyor. Cihazını SMS koduyla onaylayabilirsin.
                </p>
              )}

              <div className="mt-4 border-t border-[var(--line)] pt-4">
                {smsLock ? (
                  <>
                    <p className="text-sm text-[var(--muted)]">{smsLock.hint}</p>
                    {smsLock.demo ? (
                      <p className="mt-2 rounded-2xl bg-[var(--sand)] px-3 py-2 font-[family-name:var(--font-display)] text-xl tracking-[0.35em] tabular-nums">
                        {smsLock.demo}
                      </p>
                    ) : null}
                    <input
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      enterKeyHint="done"
                      autoFocus
                      value={smsCode}
                      maxLength={6}
                      onChange={(e) => {
                        const v = codeDigits(e.target.value);
                        setSmsCode(v);
                        if (v.length === 6 && v !== smsCode) void confirmSmsLock(v);
                      }}
                      placeholder="6 haneli kod"
                      aria-label="Cihaz onay kodu"
                      className="mt-3 w-full rounded-2xl bg-[var(--paper)] px-3 py-3 text-base tracking-[0.3em] ring-1 ring-[var(--line)] outline-none focus:ring-[var(--teal)]"
                    />
                    <button
                      type="button"
                      disabled={busy || smsCode.length < 6}
                      onClick={() => void confirmSmsLock()}
                      className="k-press mt-3 w-full rounded-full bg-[var(--ink)] py-3 text-sm font-medium text-[var(--paper)] disabled:opacity-50"
                    >
                      {busy ? "Kontrol…" : "Cihazı SMS ile onayla"}
                    </button>
                    <button
                      type="button"
                      disabled={busy || smsWait > 0}
                      onClick={() => void askSmsLock()}
                      className="mt-2 w-full text-xs text-[var(--clay)] disabled:text-[var(--muted)]"
                    >
                      {smsWait > 0 ? `Kodu yeniden gönder (${smsWait} sn)` : "Kodu yeniden gönder"}
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      disabled={busy || smsWait > 0}
                      onClick={() => void askSmsLock()}
                      className="w-full rounded-full py-2.5 text-sm ring-1 ring-[var(--line)] disabled:opacity-60"
                    >
                      {busy ? "Kontrol…" : "Bu cihazda yüz / parmak izi yok — SMS ile onayla"}
                    </button>
                    {smsWait > 0 ? (
                      <p className="mt-2 text-xs text-[var(--muted)]" role="status">
                        Yeni kod için {smsWait} sn bekle.
                      </p>
                    ) : null}
                  </>
                )}
                <p className="mt-2 text-xs text-[var(--muted)]">
                  Pilot yedeği: SMS onayı biyometrik kilit kadar güçlü değildir; cihaz kilidi yerine numarana gelen
                  kodla bu cihazı tanırız. Giriş kodunu son 10 dakikada girdiysen ikinci kod istemeyiz.
                </p>
              </div>

              {process.env.NODE_ENV !== "production" && (
                <button
                  type="button"
                  disabled={busy || faceBusy}
                  onClick={() => void lockDevice("pilot")}
                  className="mt-3 w-full text-xs text-[var(--muted)]"
                >
                  Geliştirme: pilot onay (kodsuz)
                </button>
              )}
            </>
          )}

          {err && step !== "otp" && (
            <p role="alert" className="mt-3 text-sm text-[var(--clay)]">
              {err}
            </p>
          )}
          {/* Kimlik adımında üstteki "Numarayı değiştir" aynı işi yapar; burada yalnız yüz adımında. */}
          {me && step === "passkey" ? (
            <button type="button" onClick={() => void signOut()} className="mt-2 min-h-11 w-full text-xs text-[var(--muted)]">
              Başka numarayla gir / çıkış yap
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
