"use client";

import { useCallback, useEffect, useState } from "react";
import type { Account, WorkPhoto } from "@/lib/types";
import { formatPhone } from "@/lib/phone";
import { deleteMyAccount, deleteMyPhoto, fetchMyPhotos, logoutSession, markAllNotificationsRead, markNotificationRead, patchAccount, uploadMyAvatar, uploadMyPhoto, useNotifications } from "@/lib/api";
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
import { playNotice, setSoundsEnabled, soundsEnabled } from "@/lib/uiSound";
import { readTheme, setTheme, type Theme } from "@/lib/theme";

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
        {state !== "granted" && state !== "unsupported" && (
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
  const [theme, setThemeState] = useState<Theme>("light");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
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
  const { notifications, unread, reload: reloadInbox } = useNotifications();
  const [inboxBusy, setInboxBusy] = useState(false);

  useEffect(() => {
    setSoundOn(soundsEnabled());
    setThemeState(readTheme());
  }, []);

  const staff = account.role === "admin" || account.role === "service_admin";
  const locked = account.role === "provider" || staff;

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
    if (staff) return;
    void fetchMyPhotos()
      .then(setPhotos)
      .catch(() => setPhotos([]));
  }, [staff]);

  useEffect(() => {
    void refreshPerms();
  }, [refreshPerms]);

  async function save() {
    setBusy(true);
    setMsg("");
    try {
      await patchAccount({ name });
      localStorage.setItem("komsu_sms", sms ? "1" : "0");
      await onRefresh();
      setMsg("Kaydedildi.");
    } catch (e) {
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
    await logoutSession();
    onLogout();
  }

  async function removeAccount() {
    setDeleteBusy(true);
    setDeleteErr("");
    try {
      await deleteMyAccount();
      clearPermissionAsked();
      onLogout();
    } catch (e) {
      setDeleteErr(e instanceof Error ? e.message : "Hesap silinemedi.");
      setDeleteBusy(false);
    }
  }

  return (
    <div className="min-h-full bg-[var(--paper)]">
      <header className="mx-auto max-w-lg px-5 pr-16 pt-[max(1.25rem,env(safe-area-inset-top))]">
        <p className="flex items-center gap-1.5 font-[family-name:var(--font-display)] text-2xl">
          <span className="h-1.5 w-1.5 rounded-full bg-[var(--teal)]" />
          Hesap
        </p>
        <p className="text-xs text-[var(--muted)]">{formatPhone(account.phone)}</p>
      </header>

      <main className="mx-auto max-w-lg space-y-4 px-5 pt-5 pb-[calc(var(--tabbar)+2.75rem)]">
        {onEditDiscovery && !staff && (
          <button
            type="button"
            onClick={onEditDiscovery}
            className="k-rise flex w-full items-center justify-between rounded-3xl bg-[var(--card)] px-5 py-4 text-left ring-1 ring-[var(--line)]"
          >
            <span>
              <span className="block text-sm font-medium">Keşif tercihleri</span>
              <span className="text-xs text-[var(--muted)]">Rol ve konum</span>
            </span>
            <span className="text-xs text-[var(--clay)]">Düzenle</span>
          </button>
        )}
        {staff ? null : <WalletPanel />}

        <section className="rounded-3xl bg-[var(--card)] p-5 ring-1 ring-[var(--line)]">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-[family-name:var(--font-display)] text-xl">Bildirimler</h2>
              <p className="mt-1 text-xs text-[var(--muted)]">
                Sipariş durumu ve seçtiğin alana göre hatırlatmalar. İzin açıksa uygulama bildirimi de gider.
              </p>
            </div>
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
            <p className="mt-3 text-sm text-[var(--muted)]">Henüz bildirim yok.</p>
          ) : (
            <ul className="mt-3 divide-y divide-[var(--line)]">
              {notifications.map((n) => {
                const unreadItem = !n.readAt;
                const toMap = n.type === "nudge";
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      disabled={(!unreadItem && !toMap) || inboxBusy}
                      onClick={() => {
                        if (unreadItem) void readOne(n.id, false);
                        if (toMap) onOpenMap?.();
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
        </section>

        <section className="rounded-3xl bg-[var(--card)] p-5 ring-1 ring-[var(--line)]">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-start gap-3">
              <label className="relative shrink-0 cursor-pointer" aria-label="Profil fotoğrafını değiştir">
                <Avatar
                  name={account.name || "K"}
                  url={avatarUrl}
                  size="lg"
                  className={avatarBusy ? "opacity-50" : ""}
                />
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
              <div className="min-w-0 pt-0.5">
                <h2 className="font-[family-name:var(--font-display)] text-xl">Profilim</h2>
                <p className="mt-1 text-sm">{account.name || "Ad soyad"}</p>
                <p className="text-xs text-[var(--muted)]">{formatPhone(account.phone)}</p>
              </div>
            </div>
            {staff ? null : (
              <PhotoAdd label="İş karesi" busy={photoBusy} onPick={(file) => void addPhoto(file)} />
            )}
          </div>
          {staff ? null : (
            <>
              <p className="mt-3 text-xs text-[var(--muted)]">
                Yüzün haritada ve listede görünür. İş karelerin hizmet veren kartında yorumların yanında.
                Silmek için ×.
              </p>
              {photos.length ? (
                <PhotoStrip photos={photos} onRemove={(id) => void removePhoto(id)} removingId={removingId} />
              ) : (
                <p className="mt-3 text-sm text-[var(--muted)]">Henüz fotoğraf yok.</p>
              )}
            </>
          )}
          {photoErr && <p className="mt-2 text-xs text-[var(--clay)]">{photoErr}</p>}
        </section>

        <section className="rounded-3xl bg-[var(--card)] p-5 ring-1 ring-[var(--line)]">
          <h2 className="font-[family-name:var(--font-display)] text-xl">İzinler</h2>
          <p className="mt-1 text-xs text-[var(--muted)]">
            Kapalıysa tarayıcı veya telefon ayarından yeniden açılır.
          </p>
          <ul className="mt-3 divide-y divide-[var(--line)]">
            <PermRow
              title="Konum"
              hint="Haritada yakındaki komşular"
              state={geo}
              busy={permBusy === "geo"}
              onAsk={() => void ask("geo")}
            />
            <PermRow
              title="Bildirim"
              hint="Sipariş ve hatırlatma"
              state={push}
              busy={permBusy === "push"}
              onAsk={() => void ask("push")}
            />
            <PermRow
              title="Kamera"
              hint="İş fotoğrafı"
              state={cam}
              busy={permBusy === "cam"}
              onAsk={() => void ask("cam")}
            />
          </ul>
        </section>

        <section className="rounded-3xl bg-[var(--card)] p-5 ring-1 ring-[var(--line)]">
          <h2 className="font-[family-name:var(--font-display)] text-xl">Ayarlar</h2>
          <label className="mt-3 block text-xs text-[var(--muted)]">Ad soyad</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full rounded-2xl bg-[var(--paper)] px-3 py-2.5 text-sm ring-1 ring-[var(--line)] outline-none focus:ring-[var(--teal)]"
          />
          <label className="mt-4 flex items-center gap-2 text-sm">
            <input type="checkbox" checked={sms} onChange={(e) => setSms(e.target.checked)} />
            SMS simülasyonu (kod ve durum)
          </label>
          <div className="mt-4 flex items-start justify-between gap-3">
            <div>
              <p className="text-sm">Sesler</p>
              <p className="text-xs text-[var(--muted)]">Tıklama ve bildirim</p>
            </div>
            <button
              type="button"
              aria-pressed={soundOn}
              onClick={() => {
                const on = !soundOn;
                setSoundsEnabled(on);
                setSoundOn(on);
                if (on) playNotice();
              }}
              className={`text-sm ${soundOn ? "text-[var(--teal)]" : "text-[var(--muted)]"}`}
            >
              {soundOn ? "Açık" : "Kapalı"}
            </button>
          </div>
          <div className="mt-4">
            <p className="text-sm">Renk</p>
            <p className="text-xs text-[var(--muted)]">Açık veya koyu görünüm</p>
            <div className="mt-2 flex gap-2">
              {(["light", "dark"] as const).map((id) => {
                const on = theme === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      setTheme(id);
                      setThemeState(id);
                    }}
                    className={`rounded-full px-3 py-1.5 text-sm ring-1 ${
                      on ? "bg-[var(--teal)] text-white ring-[var(--teal)]" : "ring-[var(--line)]"
                    }`}
                  >
                    {id === "light" ? "Açık" : "Koyu"}
                  </button>
                );
              })}
            </div>
          </div>
          <ul className="mt-4 space-y-1.5 text-sm">
            <li className="flex justify-between">
              <span className="text-[var(--muted)]">Kimlik</span>
              <span>{account.identityVerified ? "Doğrulandı" : "Eksik"}</span>
            </li>
            <li className="flex justify-between">
              <span className="text-[var(--muted)]">Yüz / cihaz kilidi</span>
              <span>{account.passkeyEnabled ? "Açık" : "Kapalı"}</span>
            </li>
          </ul>
          <button
            type="button"
            disabled={busy}
            onClick={() => void save()}
            className="k-press k-cta mt-4 w-full rounded-full bg-[var(--ink)] py-2.5 text-sm font-medium text-[var(--paper)]"
          >
            {busy ? "Kaydediliyor…" : "Kaydet"}
          </button>
          {msg && <p className="mt-2 text-xs text-[var(--muted)]">{msg}</p>}
        </section>

        <button
          type="button"
          onClick={() => void out()}
          className="w-full py-2 text-sm text-[var(--clay)]"
        >
          Çıkış yap
        </button>

        <section className="scroll-mb-[var(--tabbar)] rounded-3xl bg-[var(--card)] p-5 ring-1 ring-[var(--line)]">
          <h2 className="font-[family-name:var(--font-display)] text-xl">Hesabı kapat</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Telefonun, oturumun ve profilin silinir. Geçmiş siparişler hizmet verende kalır; adın
            kalkar. Bu geri alınmaz.
          </p>
          {locked ? (
            <p className="mt-3 text-sm text-[var(--muted)]">
              {staff ? "Yönetim hesabı buradan silinmez." : "Pilot hizmet veren hesabı silinmez."}
            </p>
          ) : confirmDelete ? (
            <div className="mt-4 space-y-2">
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => void removeAccount()}
                className="k-press w-full rounded-full bg-[var(--load-full)] py-2.5 text-sm font-medium text-white"
              >
                {deleteBusy ? "Siliniyor…" : "Evet, hesabımı sil"}
              </button>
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
              onClick={() => setConfirmDelete(true)}
              className="mt-4 w-full py-2 text-sm text-[var(--load-full)]"
            >
              Hesabımı sil
            </button>
          )}
          {deleteErr && <p className="mt-2 text-xs text-[var(--clay)]">{deleteErr}</p>}
        </section>
      </main>
    </div>
  );
}
