"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import {
  fetchAdminDecisionQueue,
  fetchAdminKpi,
  fetchAdminMonthly,
  fetchAdminProviders,
  patchAdminDisputeDecision,
  postAdminOverrideDecision,
  postAdminSuspend,
  type AdminDecisionQueue,
  type AdminKpi,
  type AdminMonthlyProfile,
  type AdminProviderItem,
} from "@/lib/api";
import { istanbulYearMonth } from "@/lib/capacity/istanbul";
import { monthLabel } from "@/lib/laundry/orderMonthGroup";
import { tl } from "@/lib/pricing";
import { recentMonths } from "@/lib/timeLabels";
import { ProviderReportsPanel } from "@/components/ProviderReportsPanel";
import { SupportInbox } from "@/components/SupportInbox";
import { useConfirm } from "@/components/ui/ConfirmDialog";

function pct(n: number) {
  return `%${Math.round(n * 100)}`;
}

/** "+5,5 sa" geç, "−3 sa" erken. */
function signedHours(n: number) {
  if (n === 0) return "0 sa";
  const abs = Math.abs(n).toLocaleString("tr-TR", { maximumFractionDigits: 1 });
  return `${n > 0 ? "+" : "−"}${abs} sa`;
}

function dateTr(iso: string | null) {
  if (!iso) return "";
  return new Date(iso).toLocaleString("tr-TR", {
    timeZone: "Europe/Istanbul",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function AdminDesk({ superAdmin = false }: { superAdmin?: boolean }) {
  const [month, setMonth] = useState(istanbulYearMonth);
  const [providers, setProviders] = useState<AdminProviderItem[]>([]);
  const [kpi, setKpi] = useState<AdminKpi | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [profile, setProfile] = useState<AdminMonthlyProfile | null>(null);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [actionErr, setActionErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [confirm, confirmDialog] = useConfirm();
  const profileRef = useRef<HTMLElement | null>(null);

  const reload = useCallback(async () => {
    try {
      const [list, summary] = await Promise.all([fetchAdminProviders(month), fetchAdminKpi(month)]);
      setProviders(list);
      setKpi(summary);
      setErr("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Yönetim verisi alınamadı.");
    } finally {
      setReady(true);
    }
  }, [month]);

  useEffect(() => {
    void reload();
  }, [reload]);

  function choose(id: string | null) {
    setSelected(id);
    setProfile(null);
    setReason("");
    setErr("");
    setActionErr("");
  }

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    fetchAdminMonthly(selected, month)
      .then((p) => {
        if (!cancelled) setProfile(p);
      })
      .catch((e) => {
        if (!cancelled) setErr(e instanceof Error ? e.message : "Profil alınamadı.");
      });
    return () => {
      cancelled = true;
    };
  }, [selected, month]);

  useEffect(() => {
    if (profile) profileRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [profile]);

  async function toggleSuspend(item: AdminProviderItem) {
    const why = reason.trim();
    if (!why) {
      setActionErr(item.suspended ? "Askıyı kaldırmak için neden yaz." : "Askıya almak için neden yaz.");
      return;
    }
    setActionErr("");
    const ok = await confirm(
      item.suspended
        ? { title: "Askı kaldırılsın mı?", body: `${item.name} yeniden haritada görünür.`, confirmLabel: "Askıyı kaldır" }
        : {
            title: "Askıya alınsın mı?",
            body: `${item.name} haritadan düşer; açık işleri sürer.`,
            confirmLabel: "Askıya al",
            tone: "danger",
          },
    );
    if (!ok) return;
    setBusy(true);
    try {
      await postAdminSuspend(item.id, { suspended: !item.suspended, reason: why });
      setReason("");
      setActionErr("");
      await reload();
    } catch (e) {
      setActionErr(e instanceof Error ? e.message : "İşlem yapılamadı.");
    } finally {
      setBusy(false);
    }
  }

  const chosen = providers.find((p) => p.id === selected) ?? null;
  const shownProfile = chosen && profile?.providerId === chosen.id && profile.month === month ? profile : null;

  return (
    <div className="min-h-full bg-[var(--paper)]">
      <header className="k-rise mx-auto flex max-w-lg items-center justify-between px-5 pr-16 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <div>
          <p className="flex items-center gap-1.5 font-[family-name:var(--font-display)] text-2xl">
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--teal)]" />
            Yönetim
          </p>
          <p className="text-xs text-[var(--muted)]">
            {superAdmin ? "Süper admin" : "Hizmet admini"} · Çukurambar pilotu
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-lg px-5 pb-[calc(var(--tabbar)+1.5rem)]">
        <label className="k-rise mt-6 block text-xs text-[var(--muted)]">
          Ay
          <select
            value={month}
            onChange={(e) => {
              if (e.target.value) setMonth(e.target.value);
            }}
            className="mt-1 w-full rounded-2xl bg-[var(--card)] px-4 py-3 text-sm text-[var(--ink)] ring-1 ring-[var(--line)]"
          >
            {recentMonths(istanbulYearMonth()).map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
        </label>

        {err ? <p className="mt-3 text-sm text-[var(--clay)]">{err}</p> : null}

        <h2 className="k-rise mt-6 font-[family-name:var(--font-display)] text-xl">Pilot KPI</h2>
        {!ready || !kpi ? (
          <div className="k-skel mt-3 h-28 rounded-3xl" />
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <KpiCard label="Toplam sipariş" value={kpi.totalOrders.toLocaleString("tr-TR")} hint="Bu ay verilen" />
            <KpiCard label="Komisyon" value={tl(kpi.totalCommission)} hint="Tahsil edilen ödemelerden" />
            <KpiCard label="Tekrar sipariş" value={pct(kpi.repeatOrderRate)} hint="2+ sipariş veren müşteri" />
            <KpiCard label="Müşteri iptali" value={pct(kpi.customerCancelRate)} hint="Siparişlere oranı" />
            <KpiCard label="Hizmet veren reddi" value={pct(kpi.providerRejectRate)} hint="Siparişlere oranı" />
            <KpiCard label="Cevapsız talep" value={pct(kpi.unansweredRate)} hint="Süresi dolan talepler" />
            <KpiCard
              label="Ort. teslim sapması"
              value={signedHours(kpi.avgDeliveryDeltaHours)}
              hint="Söz verilen saate göre · + geç / − erken"
              wide
            />
          </div>
        )}

        <DecisionQueue onChanged={reload} superAdmin={superAdmin} />

        <ProviderReportsPanel />

        <h2 className="k-rise mt-8 font-[family-name:var(--font-display)] text-xl">Hizmet verenler</h2>
        {!ready ? (
          <ul className="mt-3 space-y-2">
            {[0, 1, 2].map((i) => (
              <li key={i} className="k-skel h-16 rounded-3xl" />
            ))}
          </ul>
        ) : (
          <ul className="mt-3 space-y-2">
            {providers.map((p) => {
              const on = selected === p.id;
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => choose(on ? null : p.id)}
                    aria-expanded={on}
                    className={`k-press flex w-full items-center justify-between rounded-3xl px-4 py-3 text-left ring-1 ${
                      on ? "bg-[var(--sand)] ring-[var(--teal)]" : "bg-[var(--card)] ring-[var(--line)]"
                    }`}
                  >
                    <span>
                      <span className="font-[family-name:var(--font-display)] text-lg">{p.name}</span>
                      {p.neighborhood ? (
                        <span className="mt-0.5 block text-xs text-[var(--muted)]">{p.neighborhood}</span>
                      ) : null}
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                          p.suspended
                            ? "bg-[var(--load-full)]/15 text-[var(--load-full)]"
                            : p.paused
                              ? "bg-[var(--sand)] text-[var(--muted)] ring-1 ring-[var(--line)]"
                              : "bg-[var(--teal)]/12 text-[var(--teal)]"
                        }`}
                      >
                        {p.suspended ? "Askıda" : p.paused ? "Duraklatıldı" : "Açık"}
                      </span>
                      {p.attention ? (
                        <span className="text-[11px] text-[var(--clay)]">
                          Dikkat{p.attentionReasons.length ? `: ${p.attentionReasons.join(" · ")}` : ""}
                        </span>
                      ) : null}
                    </span>
                  </button>
                  {on && shownProfile && chosen ? (
                    <ProviderProfileCard
                      refEl={profileRef}
                      chosen={chosen}
                      profile={shownProfile}
                      reason={reason}
                      onReason={(v) => {
                        setReason(v);
                        if (v.trim()) setActionErr("");
                      }}
                      error={actionErr}
                      busy={busy}
                      onToggle={() => void toggleSuspend(chosen)}
                    />
                  ) : on ? (
                    <div className="k-skel mt-2 h-40 rounded-3xl" />
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}

        <SupportInbox />
      </main>
      {confirmDialog}
    </div>
  );
}

function ProviderProfileCard({
  refEl,
  chosen,
  profile,
  reason,
  onReason,
  error,
  busy,
  onToggle,
}: {
  refEl: RefObject<HTMLElement | null>;
  chosen: AdminProviderItem;
  profile: AdminMonthlyProfile;
  reason: string;
  onReason: (v: string) => void;
  error: string;
  busy: boolean;
  onToggle: () => void;
}) {
  return (
    <section ref={refEl} className="k-rise mt-2 rounded-3xl bg-[var(--card)] p-4 ring-1 ring-[var(--line)]">
      <p className="font-[family-name:var(--font-display)] text-xl">{profile.name}</p>
      <p className="text-xs text-[var(--muted)]">{monthLabel(profile.month)}</p>
      {chosen.suspended ? (
        <p className="mt-2 rounded-2xl bg-[var(--clay)]/10 px-3 py-2 text-xs text-[var(--clay)]">
          Askıda: {chosen.suspendedReason || "neden yazılmamış"}
          {chosen.suspendedAt ? ` · ${dateTr(chosen.suspendedAt)}` : ""}
        </p>
      ) : null}
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <Stat label="Sipariş" value={profile.orderCount} />
        <Stat label="Tamamlanan" value={profile.completed} />
        <Stat label="Müşteri iptali" value={profile.customerCancelled} />
        <Stat label="Hizmet veren reddi" value={profile.providerRejected} />
        <Stat label="Cevapsız talep" value={profile.unanswered} />
        <Stat label="Geç teslim" value={profile.delayed} />
        <Stat label="Geç acil teslim" value={profile.delayedExpress} />
        <Stat
          label="Bu ayın puanı"
          value={
            profile.averageRating
              ? `${profile.averageRating.toLocaleString("tr-TR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} / 5`
              : "Puan yok"
          }
        />
        <Stat label="İtiraz" value={profile.disputeCount} />
        <Stat label="Ciro" value={tl(profile.revenue)} />
        <Stat label="Komisyon" value={tl(profile.commission)} />
        <Stat label="Ort. doluluk" value={pct(profile.averageOccupancy)} />
      </dl>
      <label className="mt-4 block text-xs text-[var(--muted)]">
        Neden (zorunlu)
        <textarea
          value={reason}
          onChange={(e) => onReason(e.target.value)}
          rows={2}
          className="mt-1 w-full rounded-2xl bg-[var(--paper)] px-3 py-2 text-sm ring-1 ring-[var(--line)]"
          placeholder={chosen.suspended ? "Askıyı kaldırma gerekçesi" : "Askıya alma gerekçesi"}
        />
      </label>
      <button
        type="button"
        disabled={busy}
        onClick={onToggle}
        className={`k-press mt-3 w-full rounded-2xl py-3 text-sm font-medium text-white disabled:opacity-50 ${
          chosen.suspended ? "bg-[var(--teal)]" : "bg-[var(--load-full)]"
        }`}
      >
        {chosen.suspended ? "Askıyı kaldır" : "Askıya al"}
      </button>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-[var(--clay)]">
          {error}
        </p>
      ) : null}
    </section>
  );
}

const OPENER_LABEL: Record<string, string> = {
  customer: "Müşteri",
  provider: "Hizmet veren",
  admin: "Yönetim",
};

function DecisionQueue({ onChanged, superAdmin }: { onChanged: () => Promise<void>; superAdmin: boolean }) {
  const [queue, setQueue] = useState<AdminDecisionQueue | null | undefined>(undefined);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirm, confirmDialog] = useConfirm();

  const load = useCallback(async () => {
    // Y-N11: hizmet admini kuyruğu hiç istemez (403 konsol hatası yok).
    if (!superAdmin) {
      setQueue(null);
      return;
    }
    try {
      setQueue(await fetchAdminDecisionQueue());
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Karar kuyruğu alınamadı.");
      setQueue({ overrides: [], disputes: [] });
    }
  }, [superAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  async function run(id: string, task: () => Promise<void>, done: string) {
    setBusyId(id);
    setMsg("");
    try {
      await task();
      setMsg(done);
      await Promise.all([load(), onChanged()]);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "İşlem yapılamadı.");
    } finally {
      setBusyId(null);
    }
  }

  function decideOverride(orderId: string, id: string, approve: boolean) {
    const note = (notes[id] ?? "").trim();
    if (note.length < 3) {
      setMsg("Karar notu zorunlu (en az 3 karakter).");
      return;
    }
    void run(
      id,
      () => postAdminOverrideDecision(orderId, { approve, reason: note }),
      approve ? "Kodsuz teslim onaylandı." : "Kodsuz teslim reddedildi; sipariş kodlu teslime döndü.",
    );
  }

  if (queue === undefined) return <div className="k-skel mt-6 h-20 rounded-3xl" />;

  return (
    <section className="k-rise mt-8">
      <h2 className="font-[family-name:var(--font-display)] text-xl">Kodsuz teslim talepleri</h2>
      {queue === null ? (
        <p className="mt-2 rounded-2xl bg-[var(--card)] px-4 py-3 text-sm text-[var(--muted)] ring-1 ring-[var(--line)]">
          Kodsuz teslim ve itiraz kararlarını yalnız süper admin verir. Bu hesap hizmet admini; kararlar için süper
          admin hesabıyla giriş yap.
        </p>
      ) : (
        <>
          {msg ? <p className="mt-2 text-sm text-[var(--clay)]">{msg}</p> : null}
          {queue.overrides.length === 0 ? (
            <p className="mt-2 text-sm text-[var(--muted)]">Bekleyen talep yok.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {queue.overrides.map((o) => (
                <li key={o.id} className="rounded-3xl bg-[var(--card)] p-4 ring-1 ring-[var(--line)]">
                  <p className="text-sm font-medium">
                    {o.publicCode ?? "Sipariş"} · {o.providerName ?? "Hizmet veren"} → {o.customerName ?? "Müşteri"}
                  </p>
                  <p className="text-xs text-[var(--muted)]">
                    Talep: {dateTr(o.createdAt)}
                    {o.disputeWindowEnd ? ` · itiraz süresi ${dateTr(o.disputeWindowEnd)}` : ""}
                  </p>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={o.photoUrl}
                    alt="Teslim fotoğrafı"
                    className="mt-2 max-h-56 w-full rounded-2xl object-cover ring-1 ring-[var(--line)]"
                  />
                  <p className="mt-2 text-sm">Gerekçe: {o.note}</p>
                  {o.hasOpenDispute ? (
                    <p className="mt-2 text-xs text-[var(--clay)]">Açık itiraz var; önce aşağıdan itirazı karara bağla.</p>
                  ) : (
                    <>
                      <label className="mt-3 block text-xs text-[var(--muted)]">
                        Karar notu (zorunlu)
                        <textarea
                          value={notes[o.id] ?? ""}
                          onChange={(e) => setNotes((m) => ({ ...m, [o.id]: e.target.value }))}
                          rows={2}
                          className="mt-1 w-full rounded-2xl bg-[var(--paper)] px-3 py-2 text-sm ring-1 ring-[var(--line)]"
                        />
                      </label>
                      <div className="mt-2 grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          disabled={busyId === o.id}
                          onClick={() => decideOverride(o.orderId, o.id, true)}
                          className="k-press rounded-2xl bg-[var(--teal)] py-2.5 text-sm text-white disabled:opacity-50"
                        >
                          Onayla
                        </button>
                        <button
                          type="button"
                          disabled={busyId === o.id}
                          onClick={() => decideOverride(o.orderId, o.id, false)}
                          className="k-press rounded-2xl py-2.5 text-sm ring-1 ring-[var(--line)] disabled:opacity-50"
                        >
                          Reddet
                        </button>
                      </div>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}

          <h2 className="mt-6 font-[family-name:var(--font-display)] text-xl">Açık itirazlar</h2>
          {queue.disputes.length === 0 ? (
            <p className="mt-2 text-sm text-[var(--muted)]">Açık itiraz yok.</p>
          ) : (
            <ul className="mt-3 space-y-3">
              {queue.disputes.map((d) => (
                <li key={d.id} className="rounded-3xl bg-[var(--card)] p-4 ring-1 ring-[var(--line)]">
                  <p className="text-sm font-medium">
                    {d.publicCode ?? "Sipariş"} · {OPENER_LABEL[d.openerRole] ?? "Taraf"} itirazı
                  </p>
                  <p className="text-xs text-[var(--muted)]">
                    {d.providerName ?? "Hizmet veren"} / {d.customerName ?? "Müşteri"} · {dateTr(d.createdAt)}
                  </p>
                  <p className="mt-2 text-sm">{d.reason}</p>
                  {d.orderStatus === "disputed" ? (
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={busyId === d.id}
                        onClick={() =>
                          void confirm({
                            title: "Hizmet veren haklı mı?",
                            body: "Kodsuz teslim onaylanır, sipariş tamamlanır ve kazanç serbest kalır.",
                            confirmLabel: "Veren haklı",
                          }).then((ok) => {
                            if (ok) void run(d.id, () => patchAdminDisputeDecision(d.id, "provider"), "İtiraz kapandı; teslim onaylandı.");
                          })
                        }
                        className="k-press rounded-2xl bg-[var(--teal)] py-2.5 text-xs text-white disabled:opacity-50"
                      >
                        Veren haklı
                      </button>
                      <button
                        type="button"
                        disabled={busyId === d.id}
                        onClick={() =>
                          void confirm({
                            title: "Müşteri haklı mı?",
                            body: "Sipariş kodlu teslime döner; hizmet veren teslim kodunu müşteriden almalı.",
                            confirmLabel: "Müşteri haklı",
                          }).then((ok) => {
                            if (ok) {
                              void run(
                                d.id,
                                () => patchAdminDisputeDecision(d.id, "customer"),
                                "İtiraz kapandı; sipariş kodlu teslime döndü.",
                              );
                            }
                          })
                        }
                        className="k-press rounded-2xl py-2.5 text-xs ring-1 ring-[var(--line)] disabled:opacity-50"
                      >
                        Müşteri haklı
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === d.id}
                      onClick={() =>
                        void confirm({
                          title: "İtiraz kapatılsın mı?",
                          body: "Bekletilen ödeme hizmet verene serbest kalır.",
                          confirmLabel: "İtirazı kapat",
                        }).then((ok) => {
                          if (ok) void run(d.id, () => patchAdminDisputeDecision(d.id, "provider"), "İtiraz kapandı.");
                        })
                      }
                      className="k-press mt-3 w-full rounded-2xl py-2.5 text-sm ring-1 ring-[var(--line)] disabled:opacity-50"
                    >
                      İtirazı kapat
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {confirmDialog}
    </section>
  );
}

function KpiCard({ label, value, hint, wide }: { label: string; value: string; hint?: string; wide?: boolean }) {
  return (
    <div className={`rounded-2xl bg-[var(--card)] p-3 ring-1 ring-[var(--line)] ${wide ? "col-span-2" : ""}`}>
      <p className="text-xs font-medium text-[var(--ink)]">{label}</p>
      <p className="font-[family-name:var(--font-display)] text-xl tabular-nums">{value}</p>
      {hint ? <p className="text-[11px] leading-snug text-[var(--muted)]">{hint}</p> : null}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <dt className="text-xs text-[var(--muted)]">{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}
