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
import { ProviderReportsPanel } from "@/components/ProviderReportsPanel";
import { SupportInbox } from "@/components/SupportInbox";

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

export function AdminDesk() {
  const [month, setMonth] = useState(istanbulYearMonth);
  const [providers, setProviders] = useState<AdminProviderItem[]>([]);
  const [kpi, setKpi] = useState<AdminKpi | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [profile, setProfile] = useState<AdminMonthlyProfile | null>(null);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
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
      setErr("Askıya alma / açma için neden yaz.");
      return;
    }
    const question = item.suspended
      ? `${item.name} için askı kaldırılsın mı? Yeniden haritada görünür.`
      : `${item.name} askıya alınsın mı? Haritadan düşer, açık işleri sürer.`;
    if (!window.confirm(question)) return;
    setBusy(true);
    try {
      await postAdminSuspend(item.id, { suspended: !item.suspended, reason: why });
      setReason("");
      setErr("");
      await reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "İşlem yapılamadı.");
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
          <p className="text-xs text-[var(--muted)]">Hizmet admini · Çukurambar pilotu</p>
        </div>
      </header>

      <main className="mx-auto max-w-lg px-5 pb-[calc(var(--tabbar)+1.5rem)]">
        <label className="k-rise mt-6 block text-xs text-[var(--muted)]">
          Ay
          <input
            type="month"
            value={month}
            max={istanbulYearMonth()}
            onChange={(e) => {
              if (e.target.value) setMonth(e.target.value);
            }}
            className="mt-1 w-full rounded-2xl bg-[var(--card)] px-4 py-3 text-sm ring-1 ring-[var(--line)]"
          />
        </label>

        {err ? <p className="mt-3 text-sm text-[var(--clay)]">{err}</p> : null}

        <h2 className="k-rise mt-6 font-[family-name:var(--font-display)] text-xl">Pilot KPI</h2>
        {!ready || !kpi ? (
          <div className="k-skel mt-3 h-28 rounded-3xl" />
        ) : (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <KpiCard label="Tekrar sipariş" value={pct(kpi.repeatOrderRate)} />
            <KpiCard label="Müşteri iptali" value={pct(kpi.customerCancelRate)} />
            <KpiCard label="Veren reddi" value={pct(kpi.providerRejectRate)} />
            <KpiCard label="Cevapsız talep" value={pct(kpi.unansweredRate)} />
            <KpiCard label="Ort. teslim sapması (+ geç / − erken)" value={signedHours(kpi.avgDeliveryDeltaHours)} />
            <KpiCard label="Toplam sipariş" value={String(kpi.totalOrders)} />
            <KpiCard label="Komisyon" value={tl(kpi.totalCommission)} />
          </div>
        )}

        <DecisionQueue onChanged={reload} />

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
                      {p.attention ? (
                        <span className="rounded-full bg-[var(--clay)]/15 px-2 py-0.5 text-[10px] font-medium text-[var(--clay)]">
                          dikkat
                        </span>
                      ) : null}
                      {p.attention && p.attentionReasons.length ? (
                        <span className="text-[10px] text-[var(--clay)]">{p.attentionReasons.join(" · ")}</span>
                      ) : null}
                      <span className="text-[10px] text-[var(--muted)]">
                        {p.suspended ? "askıda" : p.paused ? "duraklatılmış" : "açık"}
                      </span>
                    </span>
                  </button>
                  {on && shownProfile && chosen ? (
                    <ProviderProfileCard
                      refEl={profileRef}
                      chosen={chosen}
                      profile={shownProfile}
                      reason={reason}
                      onReason={setReason}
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
    </div>
  );
}

function ProviderProfileCard({
  refEl,
  chosen,
  profile,
  reason,
  onReason,
  busy,
  onToggle,
}: {
  refEl: RefObject<HTMLElement | null>;
  chosen: AdminProviderItem;
  profile: AdminMonthlyProfile;
  reason: string;
  onReason: (v: string) => void;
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
        <Stat label="Veren reddi" value={profile.providerRejected} />
        <Stat label="Cevapsız talep" value={profile.unanswered} />
        <Stat label="Geç teslim" value={profile.delayed} />
        <Stat label="Geç acil teslim" value={profile.delayedExpress} />
        <Stat
          label="Puan"
          value={profile.averageRating ? profile.averageRating.toLocaleString("tr-TR") : "—"}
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
        className="k-press mt-3 w-full rounded-2xl bg-[var(--ink)] py-3 text-sm text-[var(--paper)] disabled:opacity-50"
      >
        {chosen.suspended ? "Askıyı kaldır" : "Askıya al"}
      </button>
    </section>
  );
}

const OPENER_LABEL: Record<string, string> = {
  customer: "Müşteri",
  provider: "Hizmet veren",
  admin: "Yönetim",
};

function DecisionQueue({ onChanged }: { onChanged: () => Promise<void> }) {
  const [queue, setQueue] = useState<AdminDecisionQueue | null | undefined>(undefined);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setQueue(await fetchAdminDecisionQueue());
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Karar kuyruğu alınamadı.");
      setQueue({ overrides: [], disputes: [] });
    }
  }, []);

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
          Yalnız süper admin onaylar. Kodsuz teslim ve itiraz kararları süper admin hesabından verilir.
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
                          window.confirm("Hizmet veren haklı: kodsuz teslim onaylanıp sipariş tamamlansın mı?") &&
                          void run(d.id, () => patchAdminDisputeDecision(d.id, "provider"), "İtiraz kapandı; teslim onaylandı.")
                        }
                        className="k-press rounded-2xl bg-[var(--teal)] py-2.5 text-xs text-white disabled:opacity-50"
                      >
                        Veren haklı
                      </button>
                      <button
                        type="button"
                        disabled={busyId === d.id}
                        onClick={() =>
                          window.confirm("Müşteri haklı: sipariş kodlu teslime dönsün mü?") &&
                          void run(d.id, () => patchAdminDisputeDecision(d.id, "customer"), "İtiraz kapandı; sipariş kodlu teslime döndü.")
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
                        window.confirm("İtiraz kapatılsın mı? Bekletilen ödeme serbest kalır.") &&
                        void run(d.id, () => patchAdminDisputeDecision(d.id, "provider"), "İtiraz kapandı.")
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
    </section>
  );
}

function KpiCard({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-[var(--card)] p-3 ring-1 ring-[var(--line)]">
      <p className="text-xs text-[var(--muted)]">{label}</p>
      <p className="font-[family-name:var(--font-display)] text-xl tabular-nums">{value}</p>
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
