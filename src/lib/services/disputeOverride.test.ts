import { afterEach, describe, expect, it, vi } from "vitest";
import { insertUser, setUserSuperAdmin } from "@/lib/db/auth";
import { db } from "@/lib/db/client";
import { getHandoffCode } from "@/lib/db/handoffCodes";
import { insertOrderItem } from "@/lib/db/orderItems";
import { getOrderRow, insertOrderRow } from "@/lib/db/orders";
import { ensureProviderPriceGrid } from "@/lib/db/providerPrices";
import { getPendingEarningForOrder, getWalletRow } from "@/lib/db/wallets";
import type { AuthUser } from "@/lib/auth/types";
import { ApiError } from "@/lib/errors";
import { addPhoto } from "@/lib/services/photoService";
import { loadUser, requestOtp, verifyOtp } from "./authService";
import { applyOrderAction } from "./orderService";
import { approvePickupSummary, HANDOFF_LOCKED_MESSAGE, verifyHandoffPin } from "./handoffService";
import { confirmPickupAtDoor } from "./pickupConfirmService";
import { adminResolveOverride, requestDeliveryOverride } from "./deliveryOverrideService";
import { disputeStateForOrder, openDispute, resolveDispute } from "./disputeService";
import { expireStaleRequests } from "./expireOrdersService";
import { createReview } from "./reviewService";
import { authorizePayment } from "./paymentService";
import { holdForOrder, releaseMaturedEarnings, topupWallet } from "./walletService";

const MINI_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function customer(phone: string) {
  const sent = requestOtp(phone);
  return (await verifyOtp(phone, sent.demoCode!, true)).user;
}

function superAdmin(phone: string): AuthUser {
  const row = insertUser(phone, "admin");
  setUserSuperAdmin(row.id, true);
  return loadUser(row.id)!;
}

/** Kabul edilmiş, 150 ₺ rezervli sipariş → kapı → alım kodu → yıkama → hazır. */
async function readyOrder(id: string, phone: string) {
  const user = await customer(phone);
  topupWallet(user.id, "kart", 150);
  const now = new Date().toISOString();
  ensureProviderPriceGrid("elif");
  insertOrderRow({
    id,
    provider_id: "elif",
    package_id: "katlama",
    express: 0,
    drop_method: "kapi",
    slot: "Bugün 18:00–19:00",
    note: "",
    total: 150,
    commission: 15,
    status: "accepted",
    created_at: now,
    updated_at: now,
    user_id: user.id,
    delivery_mode: "door",
    scheduled_window_start: now,
    size: "kucuk",
    machine_units: 1,
  });
  insertOrderItem({ order_id: id, kind: "size", variant: "kucuk", qty: 1, unit_price: 150 });
  authorizePayment({ orderId: id, amount: 150, commission: 15, at: now });
  holdForOrder(user.id, id, 150);
  const provider = loadUser("elif")!;
  addPhoto(id, MINI_PNG, "dropoff");
  confirmPickupAtDoor(provider, id, { confirmedSize: "kucuk", addons: [], colorGroups: 1 });
  approvePickupSummary(user, id);
  applyOrderAction(id, "advance", provider, getHandoffCode(id, "pickup")!.code);
  applyOrderAction(id, "advance", provider);
  applyOrderAction(id, "advance", provider);
  expect(getOrderRow(id)!.status).toBe("ready");
  return { user, provider };
}

function override(provider: AuthUser, id: string) {
  const photo = addPhoto(id, MINI_PNG, "delivery");
  requestDeliveryOverride(provider, id, { photoId: photo.id, note: "Müşteri kapıda yoktu" });
}

afterEach(() => vi.useRealTimers());

describe("kodsuz teslim (Prompt 12.5)", () => {
  it("kanıt teslim fotoğrafı olmalı; ikinci talep 409 (500 değil)", async () => {
    const { provider } = await readyOrder("ord-ov-1", "5550007301");
    const dropoff = addPhoto("ord-ov-1", MINI_PNG, "dropoff");
    expect(() =>
      requestDeliveryOverride(provider, "ord-ov-1", { photoId: dropoff.id, note: "Kapıda yoktu" }),
    ).toThrow(expect.objectContaining({ status: 400 }));
    override(provider, "ord-ov-1");
    adminResolveOverride(superAdmin("5550007391"), "ord-ov-1", false, "Kanıt yetersiz");
    expect(getOrderRow("ord-ov-1")!.status).toBe("ready");
    const photo = addPhoto("ord-ov-1", MINI_PNG, "delivery");
    expect(() =>
      requestDeliveryOverride(provider, "ord-ov-1", { photoId: photo.id, note: "Tekrar deniyorum" }),
    ).toThrow(expect.objectContaining({ status: 409, code: "OVERRIDE_USED" }));
  });

  it("O4: onayda tamamlanma zamanı talep anı; tek transaction", async () => {
    vi.useFakeTimers({ now: new Date("2026-06-15T10:00:00+03:00") });
    const { provider } = await readyOrder("ord-ov-2", "5550007302");
    override(provider, "ord-ov-2");
    vi.setSystemTime(new Date("2026-06-15T20:00:00+03:00"));
    adminResolveOverride(superAdmin("5550007392"), "ord-ov-2", true, "Foto ve konum uygun");
    const row = getOrderRow("ord-ov-2")!;
    expect(row.status).toBe("completed");
    expect(row.admin_hold).toBe(0);
    expect(row.completed_at).toBe(new Date("2026-06-15T10:00:00+03:00").toISOString());
  });

  it("itiraz süresi dolar ve itiraz yoksa kodsuz teslim otomatik tamamlanır", async () => {
    const { provider } = await readyOrder("ord-ov-3", "5550007303");
    override(provider, "ord-ov-3");
    expireStaleRequests(new Date(Date.now() + 25 * 3_600_000));
    expect(getOrderRow("ord-ov-3")!.status).toBe("completed");
    expect(getOrderRow("ord-ov-3")!.payment_status).toBe("captured");
  });
});

describe("itiraz (Prompt 12.1-2, Y7)", () => {
  it("admin_pending'de itiraz → disputed; veren kapatamaz; açık itirazda override reddedilir; admin karar verir", async () => {
    const { user, provider } = await readyOrder("ord-dp-1", "5550007311");
    override(provider, "ord-dp-1");
    const d = openDispute(user, "ord-dp-1", "Çamaşırımı hiç teslim almadım.");
    expect(getOrderRow("ord-dp-1")!.status).toBe("disputed");
    expect(() => resolveDispute(provider, d.id)).toThrow(expect.objectContaining({ status: 403 }));

    const admin = superAdmin("5550007393");
    expect(() => adminResolveOverride(admin, "ord-dp-1", true, "Onaylıyorum")).toThrow(
      expect.objectContaining({ code: "DISPUTE_OPEN" }),
    );
    // Süre dolsa da açık itirazda otomatik tamamlanmaz.
    expireStaleRequests(new Date(Date.now() + 25 * 3_600_000));
    expect(getOrderRow("ord-dp-1")!.status).toBe("disputed");

    resolveDispute(admin, d.id, "customer");
    expect(getOrderRow("ord-dp-1")!.status).toBe("ready");
    expect(getOrderRow("ord-dp-1")!.payment_status).toBe("authorized");

    // Y-N1: karar iki tarafa da (kritik tür) bildirilir.
    const resolvedFor = (uid: string) =>
      db()
        .prepare(`SELECT body FROM notifications WHERE user_id = ? AND order_id = ? AND type = 'dispute_resolved'`)
        .all(uid, "ord-dp-1") as { body: string }[];
    expect(resolvedFor(user.id)).toHaveLength(1);
    expect(resolvedFor(user.id)[0].body).toContain("haklı buldu");
    expect(resolvedFor("elif")).toHaveLength(1);
    // Y-N4: müşteri kazandıktan sonra hazır siparişte yeni itiraz açılmaz.
    expect(disputeStateForOrder(getOrderRow("ord-dp-1")!).canOpen).toBe(false);
  });

  it("süresi dolmuş kodsuz teslimde ve iptal edilmiş siparişte itiraz açılamaz", async () => {
    const { user, provider } = await readyOrder("ord-dp-2", "5550007312");
    override(provider, "ord-dp-2");
    db().prepare(`UPDATE orders SET dispute_window_end = ? WHERE id = ?`).run(
      new Date(Date.now() - 1000).toISOString(),
      "ord-dp-2",
    );
    expect(() => openDispute(user, "ord-dp-2", "Geç kalmış itiraz denemesi.")).toThrow(
      expect.objectContaining({ status: 409 }),
    );
  });

  it("tamamlanmış siparişte itiraz bekleyen kazancı bloke eder; karar sonrası serbest", async () => {
    const { user, provider } = await readyOrder("ord-dp-3", "5550007313");
    addPhoto("ord-dp-3", MINI_PNG, "delivery");
    applyOrderAction("ord-dp-3", "deliver", provider, getHandoffCode("ord-dp-3", "return")!.code);
    const d = openDispute(user, "ord-dp-3", "Üç gömlek eksik geldi, kontrol edin.");
    expect(getPendingEarningForOrder("ord-dp-3")!.held).toBe(1);
    releaseMaturedEarnings("elif", new Date(Date.now() + 30 * 86_400_000).toISOString());
    expect(getPendingEarningForOrder("ord-dp-3")!.released_at).toBeNull();
    // Diğer kazançlar bakiyeye geçti; bloke kazanç beklemede kaldı.
    expect(getWalletRow("elif")!.pending).toBe(getPendingEarningForOrder("ord-dp-3")!.amount);

    resolveDispute(superAdmin("5550007394"), d.id);
    expect(getPendingEarningForOrder("ord-dp-3")!.held).toBe(0);
  });

  it("super_admin müşteri yerine yorum yazamaz", async () => {
    const { provider } = await readyOrder("ord-dp-4", "5550007314");
    addPhoto("ord-dp-4", MINI_PNG, "delivery");
    applyOrderAction("ord-dp-4", "deliver", provider, getHandoffCode("ord-dp-4", "return")!.code);
    expect(() => createReview(superAdmin("5550007395"), "ord-dp-4", { rating: 1, body: "Admin yorumu" })).toThrow(
      expect.objectContaining({ status: 403 }),
    );
  });
});

describe("kod güvenliği (Prompt 17)", () => {
  it("D9/O2: 15 hatalı denemede kod kilitlenir; dakikada 5 deneme sınırı", async () => {
    vi.useFakeTimers({ now: new Date("2026-06-15T10:00:00+03:00") });
    await readyOrder("ord-hs-1", "5550007321");
    const row = getOrderRow("ord-hs-1")!;
    const at = new Date().toISOString();
    let last: unknown;
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < 5; i++) {
        try {
          verifyHandoffPin(row, "return", "0000", "elif", at);
        } catch (e) {
          last = e;
        }
      }
      if (round === 0) {
        expect(() => verifyHandoffPin(row, "return", "0000", "elif", at)).toThrow(
          expect.objectContaining({ status: 429 }),
        );
      }
      vi.advanceTimersByTime(61_000);
    }
    expect(last).toMatchObject({ code: "CODE_LOCKED", message: HANDOFF_LOCKED_MESSAGE });
    expect(getHandoffCode("ord-hs-1", "return")!.locked).toBe(1);
    const real = getHandoffCode("ord-hs-1", "return")!.code;
    expect(() => verifyHandoffPin(row, "return", real, "elif", at)).toThrow(
      expect.objectContaining({ code: "CODE_LOCKED" }),
    );
  });

  it("O3: tahsil düşerse kod 'kullanıldı' işaretlenmez, sipariş ready kalır", async () => {
    const { provider } = await readyOrder("ord-hs-2", "5550007322");
    addPhoto("ord-hs-2", MINI_PNG, "delivery");
    // Rezerv ile ödeme tutarını bozarak capture hatası üret.
    db().prepare(`UPDATE payments SET amount = 999 WHERE order_id = ?`).run("ord-hs-2");
    const pin = getHandoffCode("ord-hs-2", "return")!.code;
    expect(() => applyOrderAction("ord-hs-2", "deliver", provider, pin)).toThrow(ApiError);
    expect(getOrderRow("ord-hs-2")!.status).toBe("ready");
    expect(getHandoffCode("ord-hs-2", "return")!.used_at).toBeNull();
  });

  it("D3: alım özeti yalnız kabul edilmiş ve kodu kullanılmamış siparişte onaylanır", async () => {
    const { user } = await readyOrder("ord-hs-3", "5550007323");
    expect(() => approvePickupSummary(user, "ord-hs-3")).toThrow(expect.objectContaining({ status: 409 }));
    expect(getHandoffCode("ord-hs-3", "pickup")!.used_at).not.toBeNull();
  });
});
