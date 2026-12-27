"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { Account, WorkPhoto } from "@/lib/types";
import { formatPhone } from "@/lib/phone";
import {
  deleteMyAccount,
  deleteMyPhoto,
  fetchMyPhotos,
  fetchDeletionBlock,
  fetchWallet,
  logoutSession,
  markAllNotificationsRead,
  markNotificationRead,
  patchAccount,
  uploadMyAvatar,
  uploadMyPhoto,
  useNotifications,
} from "@/lib/api";
import { tl } from "@/lib/pricing";
import { normalizePersonName, PERSON_NAME_MAX, personNameError } from "@/lib/validation/personName";
import {
  cameraState,
  clearPermissionAsked,
  locationState,
  notificationState,
  permLabel,
  requestCamera,
  requestLocation,
  requestNotifications,
  type PermState,
} from "@/lib/permissions";
import { PhotoAdd, PhotoStrip } from "@/components/Photos";
import { Avatar } from "@/components/Avatar";
import { WalletPanel } from "@/components/WalletPanel";
import {
  BlocksCard,
  DataExportCard,
  NotificationPrefsCard,
  PhoneChangeCard,
  Switch,
  ThemeCard,
} from "@/components/AccountControls";
import { WithdrawForm } from "@/components/WithdrawForm";
import { HelpLinksCard } from "@/components/HelpLinksCard";
import { useConfirm } from "@/components/ui/ConfirmDialog";

/** Geliştirme dışı ekranlarda görünmeyen deneme ayarları (SMS simülasyonu). */
const DEV = process.env.NODE_ENV !== "production";

/** Hesap ekranında açılır grup: başlık satırı her zaman görünür, içerik dokununca açılır (D18). */
function Group({
  title,
  hint,
  badge,
  tone,
  children,
}: {
  title: string;
  hint?: string;
  badge?: string | number | null;
  tone?: "danger";
  children: ReactNode;
}) {
  return (
    <details className="group rounded-3xl bg-[var(--card)] ring-1 ring-[var(--line)]">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
        <span className="min-w-0">
          <span className={`block text-base font-medium ${tone === "danger" ? "text-[var(--load-full)]" : ""}`}>
            {title}
            {badge ? (
              <span className="ml-2 rounded-full bg-[var(--clay)] px-1.5 py-0.5 align-middle text-[10px] font-semibold text-white">
                {badge}
              </span>
            ) : null}
          </span>
          {hint ? <span className="mt-0.5 block text-xs text-[var(--muted)]">{hint}</span> : null}
        </span>
        <span aria-hidden className="shrink-0 text-[var(--muted)] transition-transform group-open:rotate-90">
          ›
        </span>
      </summary>
      <div className="space-y-3 px-5 pb-5">{children}</div>
    </details>
  );
}
import { playNotice, setSoundsEnabled, soundsEnabled } from "@/lib/uiSound";

function PermRow({
  title,
  hint,
  state,
  busy,
  onAsk,
}: {
  title: string;
  hint: string;
  state: PermState;
  busy: boolean;
  onAsk: () => void;
}) {
  const open = state === "granted";
  return (
    <li className="flex items-start justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
      <div>
        <p className="text-sm">{title}</p>
        <p className="text-xs text-[var(--muted)]">{hint}</p>
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className={`text-sm ${open ? "text-[var(--teal)]" : "text-[var(--muted)]"}`}>
          {permLabel(state)}
        </span>
        {state === "denied" ? (
          <span className="text-[11px] text-[var(--muted)]">Tarayıcı / telefon ayarından aç</span>
        ) : state !== "granted" && state !== "unsupported" && (
          <button
            type="button"
            disabled={busy}
            onClick={onAsk}
            className="text-xs text-[var(--clay)]"
          >
            İzin ver
          </button>
        )}
      </div>
    </li>
  );
}

export function AccountScreen({
  account,
  onLogout,
  onRefresh,
  onOpenMap,
  onEditDiscovery,
}: {
  account: Account;
  onLogout: () => void;
  onRefresh: () => Promise<void> | void;
  onOpenMap?: () => void;
  onEditDiscovery?: () => void;
}) {
  const [name, setName] = useState(account.name);
  const [sms, setSms] = useState(true);
  const [soundOn, setSoundOn] = useState(true);
  const [msg, setMsg] = useState("");
  const [msgTone, setMsgTone] = useState<"ok" | "err">("ok");
  const [busy, setBusy] = useState(false);
  const [confirm, confirmDialog] = useConfirm();
  const [photos, setPhotos] = useState<WorkPhoto[]>([]);
  const [photoErr, setPhotoErr] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState(account.avatarUrl);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [geo, setGeo] = useState<PermState>("prompt");
  const [push, setPush] = useState<PermState>("prompt");
  const [cam, setCam] = useState<PermState>("prompt");
  const [permBusy, setPermBusy] = useState<"geo" | "push" | "cam" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteErr, setDeleteErr] = useState("");
  const [deleteBalance, setDeleteBalance] = useState<number | null>(null);
  const [forfeit, setForfeit] = useState(false);
  const [withdrawForDelete, setWithdrawForDelete] = useState(false);
  const [deleteWithdrawn, setDeleteWithdrawn] = useState(0);
  const [deleteBlock, setDeleteBlock] = useState<string | null>(null);
  const { notifications, unread, reload: reloadInbox } = useNotifications();
  const [inboxBusy, setInboxBusy] = useState(false);
  const router = useRouter();

  useEffect(() => {
    setSoundOn(soundsEnabled());
  }, []);

  const staff = account.role === "admin" || account.role === "service_admin";
  /** İş kareleri yalnız hizmet veren kartında görünür; müşteriye ve yönetime gösterilmez. */
  const showWorkPhotos = account.role === "provider";
  const nameError = name.trim() && normalizePersonName(name) !== account.name ? personNameError(name) : null;
  const nameChanged = normalizePersonName(name) !== account.name;

  const refreshPerms = useCallback(async () => {
    const [g, n, c] = await Promise.all([locationState(), notificationState(), cameraState()]);
    setGeo(g);
    setPush(n);
    setCam(c);
  }, []);

  useEffect(() => {
    setName(account.name);
    setAvatarUrl(account.avatarUrl);
    const stored = localStorage.getItem("komsu_sms");
    if (stored === "0") setSms(false);
  }, [account.name, account.avatarUrl]);

  useEffect(() => {
    if (!showWorkPhotos) return;
    void fetchMyPhotos()
      .then(setPhotos)
      .catch(() => setPhotos([]));
  }, [showWorkPhotos]);

  useEffect(() => {
    void refreshPerms();
  }, [refreshPerms]);

  async function save() {
    const error = personNameError(name);
    if (nameChanged && error) {
      setMsgTone("err");
      setMsg(error);
      return;
    }
    setBusy(true);
    setMsg("");
    try {
      if (nameChanged) await patchAccount({ name: normalizePersonName(name) });
      if (DEV) localStorage.setItem("komsu_sms", sms ? "1" : "0");
      await onRefresh();
      setMsgTone("ok");
      setMsg(nameChanged ? "Adın güncellendi. Hizmet veren kartın ve yazışmalarda yeni adın görünür." : "Kaydedildi.");
    } catch (e) {
      setMsgTone("err");
      setMsg(e instanceof Error ? e.message : "Kaydedilemedi.");
    } finally {
      setBusy(false);
    }
  }

  async function addPhoto(file: File) {
    setPhotoBusy(true);
    setPhotoErr("");
    try {
      const res = await uploadMyPhoto(file);
      setPhotos(res.photos);
    } catch (e) {
      setPhotoErr(e instanceof Error ? e.message : "Fotoğraf yüklenemedi.");
    } finally {
      setPhotoBusy(false);
    }
  }

  async function changeAvatar(file: File) {
    setAvatarBusy(true);
    setPhotoErr("");
    try {
      const url = await uploadMyAvatar(file);
      setAvatarUrl(url);
      await onRefresh();
    } catch (e) {
      setPhotoErr(e instanceof Error ? e.message : "Profil fotoğrafı yüklenemedi.");
    } finally {
      setAvatarBusy(false);
    }
  }

  async function removePhoto(id: string) {
    const ok = await confirm({
      title: "Fotoğraf silinsin mi?",
      body: "İş karelerinden kaldırılır; geri alınamaz.",
      confirmLabel: "Sil",
      tone: "danger",
    });
    if (!ok) return;
    setRemovingId(id);
    setPhotoErr("");
    try {
      setPhotos(await deleteMyPhoto(id));
    } catch (e) {
      setPhotoErr(e instanceof Error ? e.message : "Fotoğraf silinemedi.");
    } finally {
      setRemovingId(null);
    }
  }

  async function ask(kind: "geo" | "push" | "cam") {
    setPermBusy(kind);
    try {
      if (kind === "geo") await requestLocation();
      if (kind === "push") {
        await requestNotifications();
        const { enablePhonePush } = await import("@/lib/push/client");
        await enablePhonePush().catch(() => false);
      }
      if (kind === "cam") await requestCamera();
      await refreshPerms();
    } finally {
      setPermBusy(null);
    }
  }

  async function readOne(id: string, alreadyRead: boolean) {
    if (alreadyRead || inboxBusy) return;
    setInboxBusy(true);
    try {
      await markNotificationRead(id);
      await reloadInbox();
    } finally {
      setInboxBusy(false);
    }
  }

  async function readAll() {
    if (inboxBusy || unread === 0) return;
    setInboxBusy(true);
    try {
      await markAllNotificationsRead();
      await reloadInbox();
    } finally {
      setInboxBusy(false);
    }
  }

  async function out() {
    // Yanlışlıkla dokunulursa yeniden SMS + yüz kilidi gerekir: önce sor.
    const ok = await confirm({
      title: "Çıkış yapılsın mı?",
      body: "Tekrar girmek için SMS kodu ve yüz / parmak izi onayı gerekir.",
      confirmLabel: "Çıkış yap",
    });
    if (!ok) return;
    await logoutSession();
    onLogout();
  }

  async function startDelete() {
    setDeleteErr("");
    setForfeit(false);
    setWithdrawForDelete(false);
    setConfirmDelete(true);
    setDeleteBlock(null);
    try {
      const [wallet, block] = await Promise.all([fetchWallet(), fetchDeletionBlock().catch(() => null)]);
      setDeleteBlock(block);
      setDeleteBalance(wallet.wallet.balance);
    } catch {
      setDeleteBalance(null);
    }
  }

  async function removeAccount() {
    setDeleteBusy(true);
    setDeleteErr("");
    try {
      await deleteMyAccount({ forfeitBalance: forfeit });
      clearPermissionAsked();
      onLogout();
    } catch (e) {
      setDeleteErr(e instanceof Error ? e.message : "Hesap silinemedi.");
      setDeleteBusy(false);
    }
  }

  const hasBalance = (deleteBalance ?? 0) > 0;

  return (
    <div className="min-h-full bg-[var(--paper)]">
      <header className="mx-auto max-w-lg px-5 pr-16 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <p className="flex items-center gap-1.5 font-[family-name:var(--font-display)] text-2xl">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--teal)]" />
          Hesap
        </p>
        <p className="text-xs text-[var(--muted)]">{formatPhone(account.phone)}</p>
      </header>

      <main className="mx-auto max-w-lg space-y-3 px-5 pt-5 pb-[calc(var(--tabbar)+2.75rem)]">
        <section className="k-rise flex items-center gap-3 rounded-3xl bg-[var(--card)] p-4 ring-1 ring-[var(--line)]">
          <label className="relative shrink-0 cursor-pointer" aria-label="Profil fotoğrafını değiştir">
            <Avatar name={account.name || "K"} url={avatarUrl} size="lg" className={avatarBusy ? "opacity-50" : ""} />
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="user"
              className="sr-only"
              disabled={avatarBusy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void changeAvatar(file);
              }}
            />
          </label>
          <div className="min-w-0">
            <p className="truncate font-[family-name:var(--font-display)] text-xl">{account.name || "Ad soyad"}</p>
            <p className="text-xs text-[var(--muted)]">
              {account.identityVerified ? "Kimlik doğrulandı" : "Kimlik eksik"} ·{" "}
              {account.passkeyEnabled ? "Cihaz kilidi açık" : "Cihaz kilidi kapalı"}
            </p>
            <p className="text-[11px] text-[var(--muted)]">Fotoğrafı değiştirmek için yüzüne dokun.</p>
          </div>
        </section>
        {photoErr ? <p className="px-1 text-xs text-[var(--clay)]">{photoErr}</p> : null}

        {staff ? null : <WalletPanel />}

        <Group
          title="Bildirimler"
          hint={staff ? "Gelen kutusu" : "Gelen kutusu ve hangi bildirimlerin geleceği"}
          badge={unread > 0 ? (unread > 9 ? "9+" : unread) : null}
        >
          <div className="flex items-start justify-between gap-3">
            <p className="text-xs text-[var(--muted)]">
              {staff
                ? "Yönetim bildirimleri. İzin açıksa telefon bildirimi de gelir."
                : "Sipariş durumu, destek yanıtları ve hatırlatmalar. İzin açıksa telefon bildirimi de gelir."}
            </p>
            {unread > 0 && (
              <button
                type="button"
                disabled={inboxBusy}
                onClick={() => void readAll()}
                className="shrink-0 text-xs text-[var(--clay)]"
              >
                Tümünü oku
              </button>
            )}
          </div>
          {notifications.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">Henüz bildirim yok.</p>
          ) : (
            <ul className="max-h-80 divide-y divide-[var(--line)] overflow-y-auto">
              {notifications.map((n) => {
                const unreadItem = !n.readAt;
                const toMap = n.type === "nudge";
                const toSupport = n.type.startsWith("support_");
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      disabled={(!unreadItem && !toMap && !toSupport) || inboxBusy}
                      onClick={() => {
                        if (unreadItem) void readOne(n.id, false);
                        if (toMap) onOpenMap?.();
                        if (toSupport) router.push("/yardim#taleplerim");
                      }}
                      className={`flex w-full items-start gap-2 py-2.5 text-left first:pt-0 last:pb-0 ${
                        unreadItem ? "" : "opacity-70"
                      }`}
                    >
                      <span
                        className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                          unreadItem ? "bg-[var(--clay)]" : "bg-transparent"
                        }`}
                      />
                      <span className="min-w-0">
                        <span className="block text-sm">{n.title}</span>
                        <span className="mt-0.5 block text-xs text-[var(--muted)]">{n.body}</span>
                        <span className="mt-1 block text-[11px] text-[var(--muted)]">
                          {new Date(n.createdAt).toLocaleString("tr-TR", {
                            day: "numeric",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {staff ? null : <NotificationPrefsCard />}
        </Group>

        <Group
          title="Profil"
          hint={staff ? "Ad soyad" : showWorkPhotos ? "Ad soyad, iş kareleri, keşif tercihleri" : "Ad soyad, keşif tercihleri"}
        >
          <div>
            <label htmlFor="account-name" className="block text-xs text-[var(--muted)]">
              Ad soyad
            </label>
            <input
              id="account-name"
              value={name}
              maxLength={PERSON_NAME_MAX}
              autoComplete="name"
              autoCapitalize="words"
              enterKeyHint="done"
              onChange={(e) => {
                setName(e.target.value);
                setMsg("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !busy && !nameError && nameChanged) {
                  e.preventDefault();
                  void save();
                }
              }}
              aria-invalid={nameError ? true : undefined}
              className="mt-1 w-full rounded-2xl bg-[var(--paper)] px-3 py-2.5 text-sm ring-1 ring-[var(--line)] outline-none focus:ring-[var(--teal)]"
            />
            <p className={`mt-1 text-xs ${nameError ? "text-[var(--clay)]" : "text-[var(--muted)]"}`}>
              {nameError ??
                (account.role === "provider"
                  ? "Müşteriler kartında kısaltılmış hâlini görür (ör. Ayşe K.)."
                  : staff
                    ? "Yönetim hesabının görünen adı."
                    : "Teslim kodunda ve yazışmalarda bu ad görünür.")}
            </p>
            {DEV ? (
              <label className="mt-3 flex items-center gap-2 text-sm">
                <input type="checkbox" checked={sms} onChange={(e) => setSms(e.target.checked)} />
                SMS simülasyonu (yalnız geliştirme)
              </label>
            ) : null}
            <button
              type="button"
              disabled={busy || Boolean(nameError) || (!nameChanged && !DEV)}
              onClick={() => void save()}
              className="k-press k-cta mt-3 w-full rounded-full bg-[var(--ink)] py-2.5 text-sm font-medium text-[var(--paper)] disabled:opacity-50"
            >
              {busy ? "Kaydediliyor…" : "Kaydet"}
            </button>
            {msg && (
              <p className={`mt-2 text-xs ${msgTone === "err" ? "text-[var(--clay)]" : "text-[var(--teal)]"}`}>{msg}</p>
            )}
          </div>

          {!showWorkPhotos ? null : (
            <div className="rounded-2xl bg-[var(--paper)] p-4 ring-1 ring-[var(--line)]">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-medium">İş kareleri</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Hizmet veren kartında yorumların yanında görünür. Silmek için ×.
                  </p>
                </div>
                <div className="shrink-0 whitespace-nowrap">
                  <PhotoAdd label="+ Fotoğraf" busy={photoBusy} onPick={(file) => void addPhoto(file)} />
                </div>
              </div>
              {photos.length ? (
                <PhotoStrip photos={photos} onRemove={(id) => void removePhoto(id)} removingId={removingId} />
              ) : (
                <p className="mt-3 text-sm text-[var(--muted)]">Henüz fotoğraf yok.</p>
              )}
            </div>
          )}

          {onEditDiscovery && !staff ? (
            <button
              type="button"
              onClick={onEditDiscovery}
              className="flex w-full items-center justify-between rounded-2xl bg-[var(--paper)] px-4 py-3 text-left ring-1 ring-[var(--line)]"
            >
              <span>
                <span className="block text-sm font-medium">Keşif tercihleri</span>
                <span className="text-xs text-[var(--muted)]">Rol ve konum</span>
              </span>
              <span className="text-xs text-[var(--clay)]">Düzenle</span>
            </button>
          ) : null}
        </Group>

        <Group title="Uygulama" hint="Görünüm (açık/koyu), sesler ve izinler">
          <ThemeCard />
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-[var(--paper)] p-4 ring-1 ring-[var(--line)]">
            <div>
              <p className="text-sm font-medium">Sesler</p>
              <p className="mt-1 text-xs text-[var(--muted)]">Tıklama ve bildirim sesi</p>
            </div>
            <Switch
              on={soundOn}
              label="Sesler"
              onChange={(on) => {
                setSoundsEnabled(on);
                setSoundOn(on);
                if (on) playNotice();
              }}
            />
          </div>
          <div className="rounded-2xl bg-[var(--paper)] p-4 ring-1 ring-[var(--line)]">
            <p className="text-sm font-medium">İzinler</p>
            <p className="mt-1 text-xs text-[var(--muted)]">Kapalıysa tarayıcı veya telefon ayarından yeniden açılır.</p>
            <ul className="mt-3 divide-y divide-[var(--line)]">
              {staff ? null : (
                <PermRow
                  title="Konum"
                  hint="Haritada yakındaki komşular"
                  state={geo}
                  busy={permBusy === "geo"}
                  onAsk={() => void ask("geo")}
                />
              )}
              <PermRow
                title="Bildirim"
                hint={staff ? "Destek ve yönetim bildirimleri" : "Sipariş ve hatırlatma"}
                state={push}
                busy={permBusy === "push"}
                onAsk={() => void ask("push")}
              />
              {staff ? null : (
                <PermRow
                  title="Kamera"
                  hint="Alım/teslim ve profil fotoğrafı"
                  state={cam}
                  busy={permBusy === "cam"}
                  onAsk={() => void ask("cam")}
                />
              )}
            </ul>
          </div>
        </Group>

        <Group
          title="Güvenlik ve gizlilik"
          hint={staff ? "Telefon numarası, verilerim" : "Telefon numarası, engellediklerim, verilerim"}
        >
          <PhoneChangeCard account={account} onRefresh={onRefresh} />
          {staff ? null : <BlocksCard />}
          <DataExportCard />
        </Group>

        {staff ? null : (
        <Group title="Hesabı kapat" hint="Hesabını kalıcı olarak sil" tone="danger">
          <p className="text-sm text-[var(--muted)]">
            Telefonun, oturumun ve profilin silinir. Geçmiş siparişler karşı tarafta kalır; adın kalkar.
            {account.role === "provider" ? " Hizmet veren kartın haritadan kalkar." : ""} Bu geri alınmaz.
          </p>
          {confirmDelete ? (
            <div className="space-y-3">
              {deleteBalance === null ? (
                <div className="k-skel h-10 rounded-2xl" />
              ) : deleteBlock ? (
                <p role="alert" className="rounded-2xl bg-[var(--sand)] p-3 text-sm ring-1 ring-[var(--line)]">
                  {deleteBlock}
                </p>
              ) : hasBalance ? (
                <div className="rounded-2xl bg-[var(--sand)] p-3 text-sm ring-1 ring-[var(--line)]">
                  <p className="font-medium">Cüzdanında {tl(deleteBalance)} kullanılabilir bakiye var.</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    Hesap silinince bu tutar geri alınamaz. Önce bakiyeni çek ya da vazgeçtiğini onayla.
                  </p>
                  {withdrawForDelete ? (
                    <WithdrawForm
                      balance={deleteBalance}
                      onDone={(data) => {
                        setDeleteWithdrawn(deleteBalance - data.wallet.balance);
                        setDeleteBalance(data.wallet.balance);
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => setWithdrawForDelete(true)}
                      className="k-press mt-2 w-full rounded-full bg-[var(--teal)] py-2.5 text-sm font-medium text-white"
                    >
                      Önce bakiyemi çek
                    </button>
                  )}
                  <label className="mt-3 flex items-start gap-2 text-xs">
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={forfeit}
                      onChange={(e) => setForfeit(e.target.checked)}
                    />
                    {tl(deleteBalance)} bakiyeden vazgeçiyorum; hesabım bu tutarla birlikte silinsin.
                  </label>
                </div>
              ) : null}
              {deleteWithdrawn > 0 && !hasBalance ? (
                <p className="text-sm text-[var(--teal)]" role="status">
                  {tl(deleteWithdrawn)} hesabına gönderildi (simülasyon). Bakiyen sıfır; hesabını silebilirsin.
                </p>
              ) : null}
              {deleteBlock ? null : (
              <button
                type="button"
                disabled={deleteBusy || deleteBalance === null || (hasBalance && !forfeit)}
                onClick={() => void removeAccount()}
                className="k-press w-full rounded-full bg-[var(--load-full)] py-2.5 text-sm font-medium text-white disabled:opacity-50"
              >
                {deleteBusy ? "Siliniyor…" : "Evet, hesabımı kalıcı olarak sil"}
              </button>
              )}
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => setConfirmDelete(false)}
                className="w-full py-2 text-xs text-[var(--muted)]"
              >
                Vazgeç
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void startDelete()}
              className="w-full rounded-full py-2.5 text-sm text-[var(--load-full)] ring-1 ring-[var(--line)]"
            >
              Hesabımı sil
            </button>
          )}
          {deleteErr && <p className="text-xs text-[var(--clay)]">{deleteErr}</p>}
        </Group>
        )}

        <HelpLinksCard />

        <button type="button" onClick={() => void out()} className="min-h-11 w-full py-2 text-sm text-[var(--clay)]">
          Çıkış yap
        </button>
      </main>
      {confirmDialog}
    </div>
  );
}
