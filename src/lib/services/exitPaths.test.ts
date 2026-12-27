import { afterEach, describe, expect, it, vi } from "vitest";
import { getAppointment } from "@/lib/db/appointments";
import { db } from "@/lib/db/client";
import { getOrderRow } from "@/lib/db/orders";
import { getExpiredCount } from "@/lib/db/providerStats";
import { remainingReservedForOrder } from "@/lib/db/wallets";
import { ApiError } from "@/lib/errors";
import { canCancel, canTransition } from "@/lib/status";
import { addPhoto } from "@/lib/services/photoService";
import { buildProviderCalendar, computeDeliveryDay } from "./calendarService";
import { loadUser, requestOtp, verifyOtp } from "./authService";
import { applyOrderAction, createOrder, getOrderFor } from "./orderService";
import { confirmPickupAtDoor } from "./pickupConfirmService";
import { delayOrder } from "./delayOrderService";
import { expireStaleRequests, noShowReason } from "./expireOrdersService";
import { listNotificationsForUser } from "@/lib/db/notifications";
import { topupWallet } from "./walletService";
import { openPickupWindowNow } from "@/lib/testing/pickupWindow";

const MINI_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function login(phone: string) {
  const sent = requestOtp(phone);
  return (await verifyOtp(phone, sent.demoCode!, true)).user;
}

function windows(express = false) {
  const cal = buildProviderCalendar("elif", new Date(), express).filter((w) => w.selectable);
  const pickup = cal[0]!;
  // Teslim günü sistemden (BR-017); acilde pencere ≤ alım + 24 sa.
  const day = computeDeliveryDay("elif", {
    pickupDate: pickup.date,
    windowStart: pickup.start,
    windowEnd: pickup.end,
    packageId: "katlama",
    size: "kucuk",
    addons: [],
    express,
  });
  if (!day.ok) throw new Error(day.reason);
  const delivery = day.windows[0]!;
  return {
    pickup: { date: pickup.date, windowStart: pickup.start, windowEnd: pickup.end },
    delivery: { date: delivery.date, windowStart: delivery.start, windowEnd: delivery.end },
  };
}

async function newOrder(
  phone: string,
  opts: { accept?: boolean; express?: boolean; handoff?: "provider_picks" | "customer_drops" } = {},
) {
  const customer = await login(phone);
  topupWallet(customer.id, "kart", 3000);
  const order = createOrder(
    {
      providerId: "elif",
      packageId: "katlama",
      size: "kucuk",
      addons: [],
      drop: "kapi",
      note: "",
      express: opts.express,
      handoff: opts.handoff,
      ...windows(opts.express),
    },
    customer.id,
  );
  const provider = loadUser("elif")!;
  if (opts.accept !== false) applyOrderAction(order.id, "accept", provider);
  return { customer, provider, id: order.id };
}

afterEach(() => vi.useRealTimers());

const MONDAY_10 = new Date("2026-06-15T10:00:00+03:00");

describe("çıkış yolları (Prompt 11, BR-019)", () => {
  it("canCancel kuralı ve tehlikeli kenarlar", () => {
    expect(canCancel("pending")).toBe(true);
    expect(canCancel("accepted", { pickupConfirmedAt: null, delayCount: 0 })).toBe(true);
    expect(canCancel("accepted", { pickupConfirmedAt: "x", delayCount: 0 })).toBe(false);
    expect(canCancel("accepted", { pickupConfirmedAt: "x", delayCount: 1 })).toBe(true);
    expect(canCancel("washing", { pickupConfirmedAt: "x", delayCount: 2 })).toBe(false);
    expect(canTransition("accepted", "washing", "admin", { packageId: "katlama" })).toBe(false);
    expect(canTransition("dropped_off", "cancelled", "admin", { packageId: "katlama" })).toBe(false);
    expect(canTransition("pending", "dropped_off", "admin", { packageId: "katlama" })).toBe(false);
  });

  it("K2: müşteri kabul edilmiş (alınmamış) siparişi ücretsiz iptal eder; rezerv döner", async () => {
    vi.useFakeTimers({ now: MONDAY_10 });
    const { customer, id } = await newOrder("5550007101");
    expect(getOrderFor(customer, id).canCustomerCancel).toBe(true);
    applyOrderAction(id, "cancel", customer);
    const row = getOrderRow(id)!;
    expect(row.status).toBe("cancelled");
    expect(row.cancel_reason).toBe("customer_cancelled");
    expect(remainingReservedForOrder(id)).toBe(0);
  });

  it("K2: veren kabul edilmiş siparişi yalnız gerekçeyle reddeder", async () => {
    vi.useFakeTimers({ now: MONDAY_10 });
    const { provider, id } = await newOrder("5550007102");
    expect(() => applyOrderAction(id, "reject", provider)).toThrow(
      expect.objectContaining({ status: 400 }),
    );
    applyOrderAction(id, "reject", provider, undefined, "Makine bozuldu, gelemiyorum");
    const row = getOrderRow(id)!;
    expect(row.status).toBe("rejected");
    expect(row.cancel_reason).toBe("provider_rejected");
    expect(row.cancel_note).toBe("Makine bozuldu, gelemiyorum");
    expect(remainingReservedForOrder(id)).toBe(0);
  });

  it("kapıda doğrulanmış sipariş: veren reddedemez, müşteri ertelenmedikçe iptal edemez", async () => {
    vi.useFakeTimers({ now: MONDAY_10 });
    const { customer, provider, id } = await newOrder("5550007103");
    openPickupWindowNow(id);
    addPhoto(id, MINI_PNG, "dropoff");
    confirmPickupAtDoor(provider, id, { confirmedSize: "kucuk", addons: [], colorGroups: 1 });
    expect(() => applyOrderAction(id, "reject", provider, undefined, "Vazgeçtim artık")).toThrow(ApiError);
    expect(() => applyOrderAction(id, "cancel", customer)).toThrow(ApiError);

    delayOrder(provider, id, "Yoğunluk var", 24);
    const dto = getOrderFor(customer, id);
    expect(dto.canCustomerCancel).toBe(true);
    expect(dto.delayFreeCancel).toBe(true);
    applyOrderAction(id, "cancel", customer);
    expect(getOrderRow(id)!.cancel_reason).toBe("delay_free_cancel");
  });

  it("Y8: toplam erteleme ilk söz verilen tarihten en fazla 72 saat; teslim randevusu taşınır", async () => {
    vi.useFakeTimers({ now: MONDAY_10 });
    const { customer, provider, id } = await newOrder("5550007104");
    const original = getOrderRow(id)!.promised_delivery_date!;
    expect(getOrderRow(id)!.original_promised_date).toBe(original);
    delayOrder(provider, id, "Yoğunluk var", 48);
    const after = getOrderRow(id)!;
    expect(after.original_promised_date).toBe(original);
    expect(getAppointment(id, "delivery")!.date >= after.promised_delivery_date!).toBe(true);
    expect(() => delayOrder(provider, id, "Yine yoğunluk", 48)).toThrow(
      expect.objectContaining({ status: 400, code: "DELAY_LIMIT" }),
    );
    delayOrder(provider, id, "Son kez", 24);
    expect(getOrderFor(customer, id).originalPromisedDate).toBe(original);
  });

  it("veren gelmezse alım penceresi + 2 sa sonra otomatik iptal, rezerv serbest", async () => {
    vi.useFakeTimers({ now: MONDAY_10 });
    const { id } = await newOrder("5550007105");
    const pickup = getAppointment(id, "pickup")!;
    const end = new Date(`${pickup.date}T${pickup.window_end}:00+03:00`).getTime();
    expireStaleRequests(new Date(end + 60 * 60_000));
    expect(getOrderRow(id)!.status).toBe("accepted");
    expireStaleRequests(new Date(end + 2 * 3_600_000 + 60_000));
    const row = getOrderRow(id)!;
    expect(row.status).toBe("cancelled");
    expect(row.cancel_reason).toBe("provider_no_show");
    expect(remainingReservedForOrder(id)).toBe(0);
  });

  it("müşteri bırakacakken getirmezse iptal müşteri kaynaklı yazılır; 'veren gelmedi' denmez", async () => {
    vi.useFakeTimers({ now: MONDAY_10 });
    const { customer, id } = await newOrder("5550007106", { handoff: "customer_drops" });
    const pickup = getAppointment(id, "pickup")!;
    const end = new Date(`${pickup.date}T${pickup.window_end}:00+03:00`).getTime();
    expireStaleRequests(new Date(end + 2 * 3_600_000 + 60_000));
    const row = getOrderRow(id)!;
    expect(row.status).toBe("cancelled");
    expect(row.cancel_reason).toBe("customer_no_show");
    expect(remainingReservedForOrder(id)).toBe(0);
    const note = listNotificationsForUser(customer.id).find((n) => n.order_id === id && n.title === "Alım yapılmadı");
    expect(note?.body).toContain("bırakılmadı");
    expect(note?.body).not.toContain("hizmet veren alım penceresinde gelmedi");
  });

  it("noShowReason: kapı kontrolü yapıldıysa pickup_timeout, yoksa yönteme göre", () => {
    expect(noShowReason({ pickup_confirmed_at: "x", handoff: "customer_drops" })).toBe("pickup_timeout");
    expect(noShowReason({ pickup_confirmed_at: null, handoff: "customer_drops" })).toBe("customer_no_show");
    expect(noShowReason({ pickup_confirmed_at: null, handoff: "provider_picks" })).toBe("provider_no_show");
    expect(noShowReason({ pickup_confirmed_at: null })).toBe("provider_no_show");
  });
});

describe("kabul ve cevap süresi (Prompt 5.2, Prompt 17.3-4)", () => {
  it("O1: süresi dolmuş talep kabul edilemez → 409 EXPIRED ve talep düşer", async () => {
    vi.useFakeTimers({ now: MONDAY_10 });
    const { provider, id } = await newOrder("5550007201", { accept: false });
    db().prepare(`UPDATE orders SET respond_by = ? WHERE id = ?`).run(new Date(Date.now() - 60_000).toISOString(), id);
    expect(() => applyOrderAction(id, "accept", provider)).toThrow(
      expect.objectContaining({ status: 409, code: "EXPIRED" }),
    );
    expect(getOrderRow(id)!.status).toBe("rejected");
    expect(getOrderRow(id)!.capacity_allocations).toBeNull();
  });

  it("Y2: acilde ön süre 75 dk; respondBy alım cutoff'unu geçmez; cutoff reddi risk sayacını artırmaz", async () => {
    // 08:40'ta 10:00 penceresi: 80 dk kala → acil seçilebilir.
    vi.useFakeTimers({ now: new Date("2026-06-16T08:40:00+03:00") });
    const { id } = await newOrder("5550007202", { accept: false, express: true });
    const row = getOrderRow(id)!;
    const pickup = getAppointment(id, "pickup")!;
    const start = new Date(`${pickup.date}T${pickup.window_start}:00+03:00`).getTime();
    expect(start - Date.now()).toBeGreaterThanOrEqual(75 * 60_000);
    expect(Date.parse(row.respond_by!)).toBeLessThanOrEqual(start - 3_600_000);

    // Cutoff kaynaklı düşüş (respond_by henüz dolmadı): sayaç artmaz.
    db().prepare(`UPDATE orders SET respond_by = ? WHERE id = ?`).run(new Date(start).toISOString(), id);
    const before = getExpiredCount("elif");
    expireStaleRequests(new Date(start - 30 * 60_000));
    expect(getOrderRow(id)!.status).toBe("rejected");
    expect(getExpiredCount("elif")).toBe(before);
  });

  it("acilde 75 dakikadan az kala sipariş reddedilir", async () => {
    vi.useFakeTimers({ now: new Date("2026-06-16T08:50:00+03:00") });
    const customer = await login("5550007203");
    topupWallet(customer.id, "kart", 3000);
    const all = buildProviderCalendar("elif", new Date(), false).filter((w) => w.selectable);
    const delivery = all[all.length - 1]!;
    expect(() =>
      createOrder(
        {
          providerId: "elif",
          packageId: "katlama",
          size: "kucuk",
          addons: [],
          drop: "kapi",
          note: "",
          express: true,
          pickup: { date: "2026-06-16", windowStart: "10:00", windowEnd: "12:00" },
          delivery: { date: delivery.date, windowStart: delivery.start, windowEnd: delivery.end },
        },
        customer.id,
      ),
    ).toThrow(expect.objectContaining({ code: "EXPRESS_LEAD_TIME" }));
  });
});
