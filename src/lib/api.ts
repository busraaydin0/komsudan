"use client";

import { useCallback, useEffect, useState } from "react";

export function useVisiblePolling(reload: () => void | Promise<void>, intervalMs: number) {
  useEffect(() => {
    void reload();
    let timer: ReturnType<typeof setInterval> | null = null;
    const tick = () => {
      if (!document.hidden) void reload();
    };
    const start = () => {
      if (timer) return;
      timer = setInterval(tick, intervalMs);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    const onVis = () => (document.hidden ? stop() : start());
    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [reload, intervalMs]);
}
import { errorMessageFromBody, readJson, unwrapEnvelope } from "@/lib/http/client";
import { useNotificationsStore } from "@/lib/notificationsStore";
import type { LaundrySize } from "./laundryModel";
import type { DoorRoute } from "./laundry/routeGuide";
import type { Account, AppNotification, CreateOrderInput, LngLat, MessageInboxThread, Order, OrderConversation, OrderMessage, Provider, Review, WalletActivity, WalletSnapshot, WorkPhoto } from "./types";

export type Catalog = {
  providers: Provider[];
};

export function useCatalog() {
  const [catalog, setCatalog] = useState<Catalog>({ providers: [] });
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState("");

  const reload = useCallback(async () => {
    try {
      const data = await readJson<Catalog>(await fetch("/api/catalog"));
      setCatalog({ providers: data.providers });
      setErr("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Hizmet verenler yüklenemedi.");
    } finally {
      setReady(true);
    }
  }, []);

  useVisiblePolling(reload, 15000);

  return { ...catalog, ready, err, reload };
}

/** HTTP durumunu ve hata kodunu taşıyan istemci hatası (402 → "Bakiye yükle"). */
export class ApiRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null,
  ) {
    super(message);
  }
}

async function readJsonWithStatus<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as T & { error?: unknown };
  if (!res.ok) {
    const err = data.error as { code?: unknown } | string | undefined;
    const code = err && typeof err === "object" && typeof err.code === "string" ? err.code : null;
    throw new ApiRequestError(errorMessageFromBody(data), res.status, code);
  }
  return data;
}

/** Bakiye yetersiz mi (402 veya INSUFFICIENT_BALANCE). */
export function isInsufficientBalance(e: unknown): boolean {
  return e instanceof ApiRequestError && (e.status === 402 || e.code === "INSUFFICIENT_BALANCE");
}

/** Müşteri itirazı (kodsuz teslim / teslim sonrası). */
export async function postDispute(orderId: string, reason: string) {
  const data = unwrapEnvelope(
    await readJsonWithStatus<{ data?: { dispute: { id: string } }; dispute?: { id: string } }>(
      await fetch(`/api/orders/${orderId}/disputes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      }),
    ),
  );
  return data.dispute!;
}

export type MyProvider = {
  card: Provider | null;
  suspended: boolean;
  suspendedReason: string | null;
  suspendedAt: string | null;
};

/** Verenin kendi kartı (katalog kendini listelemez, K-011). `missing` = profil yok. */
export function useMyProvider() {
  const [me, setMe] = useState<MyProvider | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing" | "error">("loading");

  const reload = useCallback(async () => {
    try {
      const res = await fetch("/api/providers/me/profile", { credentials: "same-origin" });
      if (res.status === 404 || res.status === 403) {
        setMe(null);
        setState("missing");
        return;
      }
      const data = unwrapEnvelope(await readJson<{ data?: MyProvider } & Partial<MyProvider>>(res));
      setMe({
        card: data.card ?? null,
        suspended: Boolean(data.suspended),
        suspendedReason: data.suspendedReason ?? null,
        suspendedAt: data.suspendedAt ?? null,
      });
      setState("ready");
    } catch {
      setState((prev) => (prev === "ready" ? prev : "error"));
    }
  }, []);

  useVisiblePolling(reload, 30000);

  return { me, state, reload };
}

export async function fetchDoorRoute(orderId: string, from: LngLat): Promise<DoorRoute> {
  const data = unwrapEnvelope(
    await readJson<{ data?: { route: DoorRoute }; route?: DoorRoute }>(
      await fetch(`/api/orders/${orderId}/door-route`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(from),
      }),
    ),
  );
  return data.route!;
}

/** Tek sipariş (fotoğraf, randevu, ekler dahil); liste hafif gelir. */
export async function fetchOrderDetail(orderId: string): Promise<Order> {
  const data = unwrapEnvelope(
    await readJson<{ data?: { order: Order }; order?: Order }>(
      await fetch(`/api/orders/${orderId}`, { credentials: "same-origin" }),
    ),
  );
  return data.order!;
}

export function useOrders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState("");

  const reload = useCallback(async () => {
    try {
      const res = await fetch("/api/orders", { credentials: "same-origin" });
      const data = unwrapEnvelope(await readJson<{ data?: { orders: Order[] }; orders?: Order[] }>(res));
      const list = Array.isArray(data.orders) ? data.orders : [];
      setOrders(list);
      setErr("");
      setReady(true);
    } catch (e) {
      setOrders([]);
      setErr(e instanceof Error ? e.message : "Siparişler alınamadı.");
      setReady(true);
    }
  }, []);

  useVisiblePolling(reload, 12000);

  return { orders, ready, reload, err };
}

/** Paylaşılan bildirim deposu (tek polling); bkz. notificationsStore. */
export function useNotifications() {
  return useNotificationsStore();
}

export function useInbox() {
  const [threads, setThreads] = useState<MessageInboxThread[]>([]);
  const [unreadTotal, setUnreadTotal] = useState(0);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    try {
      const data = unwrapEnvelope(
        await readJson<{
          data?: { threads: MessageInboxThread[]; unreadTotal: number };
          threads?: MessageInboxThread[];
          unreadTotal?: number;
        }>(await fetch("/api/me/messages")),
      );
      setThreads(data.threads ?? []);
      setUnreadTotal(data.unreadTotal ?? 0);
      setFailed(false);
      setReady(true);
    } catch {
      // Çevrimdışı / hata: eldeki liste korunur; boş liste "konuşma yok" diye yanıltmasın (O20).
      setFailed(true);
      setReady(true);
    }
  }, []);

  useVisiblePolling(reload, 12000);

  useEffect(() => {
    const onOnline = () => void reload();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [reload]);

  return { threads, unreadTotal, ready, failed, reload };
}

export async function markNotificationRead(id: string) {
  const data = unwrapEnvelope(
    await readJson<{
      data?: { notifications: AppNotification[]; unread: number };
      notifications?: AppNotification[];
      unread?: number;
    }>(
      await fetch(`/api/notifications/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ read: true }),
      }),
    ),
  );
  return { notifications: data.notifications ?? [], unread: data.unread ?? 0 };
}

export async function markAllNotificationsRead() {
  const data = unwrapEnvelope(
    await readJson<{
      data?: { notifications: AppNotification[]; unread: number };
      notifications?: AppNotification[];
      unread?: number;
    }>(await fetch("/api/notifications/read-all", { method: "POST" })),
  );
  return { notifications: data.notifications ?? [], unread: data.unread ?? 0 };
}

export async function fetchWallet(amount?: number) {
  const qs = amount != null && amount > 0 ? `?amount=${encodeURIComponent(String(amount))}` : "";
  const data = unwrapEnvelope(
    await readJson<{
      data?: { wallet: WalletSnapshot; activity: WalletActivity[]; presets: number[] };
      wallet?: WalletSnapshot;
      activity?: WalletActivity[];
      presets?: number[];
    }>(await fetch(`/api/me/wallet${qs}`)),
  );
  return {
    wallet: data.wallet!,
    activity: data.activity ?? [],
    presets: data.presets ?? [100, 250, 500, 1000],
  };
}

export async function postWalletTopup(method: string, amount: number) {
  const data = unwrapEnvelope(
    await readJson<{
      data?: { wallet: WalletSnapshot; activity: WalletActivity[] };
      wallet?: WalletSnapshot;
      activity?: WalletActivity[];
    }>(
      await fetch("/api/me/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method, amount }),
      }),
    ),
  );
  return { wallet: data.wallet!, activity: data.activity ?? [] };
}

export async function postWalletPayout(
  method: string,
  amount: number,
  dest: { iban?: string; holder?: string; paparaNo?: string } = {},
) {
  const data = unwrapEnvelope(
    await readJson<{
      data?: { wallet: WalletSnapshot; activity: WalletActivity[] };
      wallet?: WalletSnapshot;
      activity?: WalletActivity[];
    }>(
      await fetch("/api/me/wallet/payout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ method, amount, ...dest }),
      }),
    ),
  );
  return { wallet: data.wallet!, activity: data.activity ?? [] };
}

export async function postOrder(input: CreateOrderInput) {
  const data = unwrapEnvelope(
    await readJsonWithStatus<{ data?: { order: Order }; order?: Order }>(
      await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
    ),
  );
  return data.order!;
}

export async function postPickupConfirm(
  orderId: string,
  body: {
    confirmedSize: LaundrySize;
    addons: { addon: "yorgan" | "battaniye"; variant: "tek" | "cift"; qty: number }[];
    colorGroups: number;
  },
) {
  const data = unwrapEnvelope(
    await readJson<{ data?: { order: Order }; order?: Order }>(
      await fetch(`/api/orders/${orderId}/pickup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    ),
  );
  return data.order!;
}

export async function postDeliveryOverride(
  orderId: string,
  input: { photoId: string; note: string; lat?: number; lng?: number },
) {
  const data = unwrapEnvelope(
    await readJson<{ data?: { order: Order }; order?: Order }>(
      await fetch(`/api/orders/${orderId}/delivery-override`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
    ),
  );
  return data.order!;
}

export async function postPickupSummaryApprove(orderId: string) {
  const data = unwrapEnvelope(
    await readJson<{ data?: { order: Order }; order?: Order }>(
      await fetch(`/api/orders/${orderId}/pickup-summary/approve`, { method: "POST" }),
    ),
  );
  return data.order!;
}

export async function postPriceChange(orderId: string, action: "approve" | "reject") {
  const data = unwrapEnvelope(
    await readJsonWithStatus<{ data?: { order: Order }; order?: Order }>(
      await fetch(`/api/orders/${orderId}/price-change`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      }),
    ),
  );
  return data.order!;
}

export async function patchOrder(
  id: string,
  action: "accept" | "reject" | "advance" | "deliver" | "cancel",
  code?: string,
  reason?: string,
) {
  const data = unwrapEnvelope(
    await readJson<{ data?: { order: Order }; order?: Order }>(
      await fetch(`/api/orders/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, code, reason: reason?.trim() || undefined }),
      }),
    ),
  );
  return data.order!;
}

/** Y3: hizmet veren teslimi 24–72 saat erteler (gerekçe zorunlu; toplam ≤ 72 sa). */
export async function postOrderDelay(id: string, extendHours: number, reason: string) {
  unwrapEnvelope(
    await readJson<{ data?: { orderId: string }; orderId?: string }>(
      await fetch(`/api/orders/${id}/delay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ extendHours, reason: reason.trim() }),
      }),
    ),
  );
}

export type OrderThread = {
  conversation: OrderConversation;
  messages: OrderMessage[];
  unreadCount: number;
};

export async function fetchOrderMessages(orderId: string) {
  return unwrapEnvelope(
    await readJson<{ data?: OrderThread } & Partial<OrderThread>>(
      await fetch(`/api/orders/${orderId}/messages`),
    ),
  );
}

export async function postOrderMessage(orderId: string, body: string, clientMessageId: string) {
  return unwrapEnvelope(
    await readJson<{ data?: { message: OrderMessage; warning: boolean }; message?: OrderMessage; warning?: boolean }>(
      await fetch(`/api/orders/${orderId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body, clientMessageId }),
      }),
    ),
  );
}

export async function patchOrderMessagesRead(orderId: string) {
  return unwrapEnvelope(
    await readJson<{ data?: OrderThread } & Partial<OrderThread>>(
      await fetch(`/api/orders/${orderId}/messages/read`, { method: "PATCH" }),
    ),
  );
}

export async function reportOrderMessage(orderId: string, messageId: string, reason: string) {
  return unwrapEnvelope(
    await readJson<{ data?: { ok: true } }>(
      await fetch(`/api/orders/${orderId}/messages/${messageId}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      }),
    ),
  );
}

export async function deleteOrderMessage(orderId: string, messageId: string) {
  return unwrapEnvelope(
    await readJson<{ data?: { message: OrderMessage }; message?: OrderMessage }>(
      await fetch(`/api/orders/${orderId}/messages/${messageId}`, { method: "DELETE" }),
    ),
  );
}

export function useSession() {
  const [account, setAccount] = useState<Account | null>(null);
  const [ready, setReady] = useState(false);

  const reload = useCallback(async () => {
    try {
      const data = await readJson<{ account: Account | null }>(
        await fetch("/api/auth/session", { signal: AbortSignal.timeout(8000) }),
      );
      setAccount(data.account);
    } catch {
      setAccount(null);
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { account, ready, reload };
}

export async function requestOtp(phone: string) {
  return readJson<{ ok: boolean; sms: string; demoCode: string }>(
    await fetch("/api/auth/otp", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone }),
      signal: AbortSignal.timeout(8000),
    }),
  );
}

export async function verifyOtp(phone: string, code: string, acceptTerms = false) {
  const data = await readJson<{ account: Account }>(
    await fetch("/api/auth/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone, code, acceptTerms }),
      signal: AbortSignal.timeout(8000),
    }),
  );
  return data.account;
}

export async function patchAccount(body: { name: string; identity?: boolean }) {
  return readJson<{ account: Account }>(
    await fetch("/api/account", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

export async function postPasskey(credentialId: string) {
  return readJson<{ account: Account }>(
    await fetch("/api/auth/passkey", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ credentialId }),
    }),
  );
}

/** Yüz/parmak izi yoksa: SMS kodu iste veya kodla cihazı onayla. */
export async function postDeviceSms(code?: string) {
  return unwrapEnvelope(
    await readJson<{
      data?: { sms?: string; demoCode?: string; account?: Account; resendInSec?: number };
      sms?: string;
      demoCode?: string;
      resendInSec?: number;
      account?: Account;
    }>(
      await fetch("/api/auth/device-sms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(code ? { code } : {}),
      }),
    ),
  );
}

export async function logoutSession() {
  await readJson<{ ok: boolean }>(await fetch("/api/auth/session", { method: "DELETE" }));
}

/** Y-N15: hesap silme engeli (pilot veren, açık iş, bekleyen tutar); yoksa null. */
export async function fetchDeletionBlock(): Promise<string | null> {
  const data = unwrapEnvelope(
    await readJson<{ data?: { deletionBlock?: string | null }; deletionBlock?: string | null }>(await fetch("/api/me")),
  );
  return data.deletionBlock ?? null;
}

export async function deleteMyAccount(opts: { forfeitBalance?: boolean } = {}) {
  await readJson<{ data?: { ok: boolean }; ok?: boolean }>(
    await fetch("/api/me", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(opts),
    }),
  );
}

export async function fetchMyPhotos() {
  const data = await readJson<{ data: { photos: WorkPhoto[] } }>(await fetch("/api/me/photos"));
  return data.data.photos;
}

/** iOS kamera dosya adı UTF-8 olunca Safari `filename*` ekler; sunucu formu ASCII adla alır. */
function asciiUploadFile(file: File): File {
  const ext = file.type.includes("png") ? "png" : file.type.includes("webp") ? "webp" : "jpg";
  const ascii = /^[\x20-\x7E]+$/.test(file.name) && !file.name.includes("*");
  if (ascii && file.name) return file;
  return new File([file], `photo.${ext}`, { type: file.type || "image/jpeg" });
}

export async function uploadMyPhoto(file: File) {
  const body = new FormData();
  body.append("file", asciiUploadFile(file));
  const data = await readJson<{ data: { photo: WorkPhoto; photos: WorkPhoto[] } }>(
    await fetch("/api/me/photos", { method: "POST", body }),
  );
  return data.data;
}

export async function deleteMyPhoto(id: string) {
  const data = await readJson<{ data: { photos: WorkPhoto[] } }>(
    await fetch(`/api/me/photos/${id}`, { method: "DELETE" }),
  );
  return data.data.photos;
}

export async function uploadMyAvatar(file: File) {
  const body = new FormData();
  body.append("file", asciiUploadFile(file));
  const data = await readJson<{ data: { avatarUrl: string } }>(
    await fetch("/api/me/avatar", { method: "POST", body }),
  );
  return data.data.avatarUrl;
}

export async function uploadOrderPhoto(orderId: string, file: File, kind?: string) {
  const body = new FormData();
  body.append("file", asciiUploadFile(file));
  if (kind) body.append("kind", kind);
  const data = unwrapEnvelope(
    await readJson<{ data?: { photo: WorkPhoto }; photo?: WorkPhoto }>(
      await fetch(`/api/orders/${orderId}/photos`, { method: "POST", body }),
    ),
  );
  return data.photo!;
}

export async function postReview(
  orderId: string,
  input: {
    rating: number;
    body: string;
    files: File[];
    quality?: number | null;
    timeliness?: number | null;
    communication?: number | null;
    wouldRepeat?: boolean | null;
  },
) {
  const body = new FormData();
  body.append("rating", String(input.rating));
  body.append("body", input.body);
  if (input.quality != null) body.append("quality", String(input.quality));
  if (input.timeliness != null) body.append("timeliness", String(input.timeliness));
  if (input.communication != null) body.append("communication", String(input.communication));
  if (input.wouldRepeat != null) body.append("wouldRepeat", input.wouldRepeat ? "yes" : "no");
  for (const file of input.files) body.append("file", asciiUploadFile(file));
  const data = unwrapEnvelope(
    await readJson<{ data?: { review: Review }; review?: Review }>(
      await fetch(`/api/orders/${orderId}/review`, { method: "POST", body }),
    ),
  );
  return data.review!;
}

export async function patchPreferences(body: {
  intent?: "seek" | "offer" | "both" | null;
  categoryIds?: string[];
  homeLat?: number | null;
  homeLng?: number | null;
  homeNeighborhood?: string | null;
  completed?: boolean;
  skipped?: boolean;
}) {
  await readJson(
    await fetch("/api/me/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

export async function patchMyProviderProfile(body: {
  bio?: string;
  lat?: number;
  lng?: number;
  neighborhood?: string;
  hasDryer?: boolean;
  dryingType?: "makine" | "ip" | "ikisi";
  status?: "active" | "paused";
  categoryId?: string;
  express?: boolean;
  drops?: "kapi"[];
  /** Boy ızgarası (₺): orta zorunlu; küçük/büyük gelmezse sunucu ortadan türetir. */
  packages?: { id: "yikama" | "katlama" | "tam"; orta: number; kucuk?: number; buyuk?: number }[];
}) {
  const data = unwrapEnvelope(
    await readJson<{ data?: { provider: Record<string, unknown> }; provider?: Record<string, unknown> }>(
      await fetch("/api/providers/me/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    ),
  );
  return data.provider!;
}

export async function postMyOffer(body: {
  categoryId?: "camasir";
  dryingType?: "makine" | "ip" | "ikisi";
  packages?: { id: "yikama" | "katlama" | "tam"; orta: number; kucuk?: number; buyuk?: number }[];
  lat: number;
  lng: number;
  neighborhood: string;
}) {
  const data = unwrapEnvelope(
    await readJson<{ data?: { provider: Record<string, unknown> }; provider?: Record<string, unknown> }>(
      await fetch("/api/providers/me/offer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    ),
  );
  return data.provider!;
}

export type AdminProviderItem = {
  id: string;
  name: string;
  neighborhood: string | null;
  paused: boolean;
  suspended: boolean;
  suspendedAt: string | null;
  suspendedReason: string | null;
  attention: boolean;
  attentionReasons: string[];
};

export type AdminMonthlyProfile = {
  providerId: string;
  name: string;
  month: string;
  orderCount: number;
  completed: number;
  customerCancelled: number;
  providerRejected: number;
  unanswered: number;
  delayed: number;
  delayedExpress: number;
  averageRating: number;
  disputeCount: number;
  revenue: number;
  commission: number;
  averageOccupancy: number;
};

export type AdminKpi = {
  month: string;
  repeatOrderRate: number;
  customerCancelRate: number;
  providerRejectRate: number;
  unansweredRate: number;
  avgDeliveryDeltaHours: number;
  totalOrders: number;
  totalCommission: number;
};

export async function fetchAdminProviders(month: string) {
  const data = unwrapEnvelope(
    await readJson<{ data?: { providers: AdminProviderItem[] }; providers?: AdminProviderItem[] }>(
      await fetch(`/api/admin/providers?month=${encodeURIComponent(month)}`),
    ),
  );
  return data.providers ?? [];
}

export async function fetchAdminMonthly(providerId: string, month: string) {
  const data = unwrapEnvelope(
    await readJson<{ data?: { profile: AdminMonthlyProfile }; profile?: AdminMonthlyProfile }>(
      await fetch(
        `/api/admin/providers/${encodeURIComponent(providerId)}/monthly?month=${encodeURIComponent(month)}`,
      ),
    ),
  );
  return data.profile!;
}

export async function fetchAdminKpi(month: string) {
  const data = unwrapEnvelope(
    await readJson<{ data?: { kpi: AdminKpi }; kpi?: AdminKpi }>(
      await fetch(`/api/admin/kpi?month=${encodeURIComponent(month)}`),
    ),
  );
  return data.kpi!;
}

export async function postAdminSuspend(providerId: string, body: { suspended: boolean; reason: string }) {
  const data = unwrapEnvelope(
    await readJson<{
      data?: { provider: { id: string; suspended: boolean } };
      provider?: { id: string; suspended: boolean };
    }>(
      await fetch(`/api/admin/providers/${encodeURIComponent(providerId)}/suspend`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
    ),
  );
  return data.provider!;
}

export type AdminOverrideItem = {
  id: string;
  orderId: string;
  publicCode: string | null;
  providerName: string | null;
  customerName: string | null;
  photoUrl: string;
  note: string;
  createdAt: string;
  disputeWindowEnd: string | null;
  hasOpenDispute: boolean;
};

export type AdminDisputeItem = {
  id: string;
  orderId: string;
  publicCode: string | null;
  orderStatus: string;
  openerRole: string;
  reason: string;
  createdAt: string;
  providerName: string | null;
  customerName: string | null;
};

export type AdminDecisionQueue = { overrides: AdminOverrideItem[]; disputes: AdminDisputeItem[] };

/** Süper admin karar kuyruğu; yetki yoksa (service_admin) null. */
export async function fetchAdminDecisionQueue(): Promise<AdminDecisionQueue | null> {
  const res = await fetch("/api/admin/queue");
  if (res.status === 403) return null;
  const data = unwrapEnvelope(await readJson<{ data?: AdminDecisionQueue } & Partial<AdminDecisionQueue>>(res));
  return { overrides: data.overrides ?? [], disputes: data.disputes ?? [] };
}

export async function postAdminOverrideDecision(orderId: string, body: { approve: boolean; reason: string }) {
  await readJson<unknown>(
    await fetch(`/api/orders/${encodeURIComponent(orderId)}/delivery-override/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

export async function patchAdminDisputeDecision(disputeId: string, outcome: "provider" | "customer") {
  await readJson<unknown>(
    await fetch(`/api/disputes/${encodeURIComponent(disputeId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "resolved", outcome }),
    }),
  );
}
