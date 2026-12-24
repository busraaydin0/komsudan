import { afterEach, describe, expect, it, vi } from "vitest";
import { reserveAllocations, upsertCapacitySettings } from "@/lib/db/providerCapacity";
import { buildDeliveryWindows, buildProviderCalendarDays, computeDeliveryDay } from "./calendarService";
import { capacitySummariesForProviders } from "./capacityService";
import { createOrder } from "./orderService";
import { requestOtp, verifyOtp } from "./authService";
import { holdForOrder, topupWallet } from "./walletService";
import { insertAppointment } from "@/lib/db/appointments";
import { getOrderRow, insertOrderRow } from "@/lib/db/orders";
import { authorizePayment, capturePayment } from "./paymentService";
import { expressBumpPortion } from "@/lib/pricing";

afterEach(() => vi.useRealTimers());

function merveMonFri() {
  upsertCapacitySettings({
    providerId: "merve",
    halfUnitsPerDay: 4,
    workingDays: [1, 2, 3, 4, 5],
    maxUnitsPerOrder: 10,
    expressQuota: 0,
  });
}

const base = { windowStart: "10:00", windowEnd: "12:00", size: "kucuk" as const, addons: [], express: false };

describe("sistem teslim günü (Prompt 4)", () => {
  it("Cuma alımı (katlama 48 sa) → Pazartesi teslim", () => {
    merveMonFri();
    const now = new Date("2026-06-17T09:00:00+03:00");
    const res = computeDeliveryDay("merve", { ...base, pickupDate: "2026-06-19", packageId: "katlama" }, now);
    expect(res).toMatchObject({ ok: true, deliveryDate: "2026-06-22" });
  });

  it("yorgan eki tam pakete +24 sa ekler", () => {
    merveMonFri();
    const now = new Date("2026-06-14T09:00:00+03:00");
    const plain = computeDeliveryDay("merve", { ...base, pickupDate: "2026-06-15", packageId: "tam" }, now);
    const heavy = computeDeliveryDay(
      "merve",
      { ...base, pickupDate: "2026-06-15", packageId: "tam", addons: [{ addon: "yorgan", variant: "tek", qty: 1 }] },
      now,
    );
    expect(plain).toMatchObject({ ok: true, deliveryDate: "2026-06-18" });
    expect(heavy).toMatchObject({ ok: true, deliveryDate: "2026-06-19" });
  });

  it("yıkama kapasitesi dolu gün teslim için açık; teslim takvimi 14 gün", () => {
    merveMonFri();
    const now = new Date("2026-06-15T07:00:00+03:00");
    reserveAllocations("merve", [{ date: "2026-06-17", units: 4 }], 4, 0);
    const pickupDay = buildProviderCalendarDays("merve", now).find((d) => d.date === "2026-06-17");
    expect(pickupDay?.status).toBe("full");
    const delivery = buildDeliveryWindows("merve", "2026-06-15", 14, now);
    expect(delivery).toHaveLength(14);
    expect(delivery.find((d) => d.date === "2026-06-17")?.windows.length).toBeGreaterThan(0);
    // Cuma/Cumartesi alımı 7 günlük takvime takılmaz.
    expect(delivery.at(-1)?.date).toBe("2026-06-28");
  });

  it("en erken teslim çalışılmayan güne düşmez", () => {
    merveMonFri();
    const now = new Date("2026-06-19T07:00:00+03:00"); // Cuma
    const summary = capacitySummariesForProviders(["merve"], now).get("merve")!;
    expect(summary.earliestDelivery).toBe("2026-06-22");
  });

  it("acil: teslim penceresi alım + 24 sa'yi aşarsa sipariş reddedilir", async () => {
    vi.useFakeTimers({ now: new Date("2026-06-15T08:40:00+03:00") });
    const sent = requestOtp("5550008801");
    const user = (await verifyOtp("5550008801", sent.demoCode!, true)).user;
    topupWallet(user.id, "kart", 3000);
    const day = computeDeliveryDay("elif", {
      ...base,
      pickupDate: "2026-06-15",
      packageId: "katlama",
      express: true,
    });
    expect(day).toMatchObject({ ok: true, deliveryDate: "2026-06-16" });
    if (!day.ok) return;
    expect(day.windows.map((w) => w.end)).toEqual(["10:00"]);
    const input = {
      providerId: "elif",
      packageId: "katlama" as const,
      size: "kucuk" as const,
      addons: [],
      drop: "kapi" as const,
      note: "",
      express: true,
      pickup: { date: "2026-06-15", windowStart: "10:00", windowEnd: "12:00" },
    };
    expect(() =>
      createOrder({ ...input, delivery: { date: "2026-06-16", windowStart: "16:00", windowEnd: "18:00" } }, user.id),
    ).toThrow(expect.objectContaining({ code: "EXPRESS_NO_DELIVERY_WINDOW" }));
    const ok = createOrder({ ...input, delivery: { date: "2026-06-16", windowStart: "08:00", windowEnd: "10:00" } }, user.id);
    expect(ok.estimatedDeliveryDate).toBe("2026-06-16");
  });
});

describe("acil iade: seçilen teslim penceresinin bitişi", () => {
  function seed(id: string, userId: string, total: number) {
    const created = "2026-06-15T08:00:00.000Z";
    insertOrderRow({
      id,
      provider_id: "elif",
      package_id: "katlama",
      express: 1,
      drop_method: "kapi",
      slot: "2026-06-15 14:00–16:00",
      note: "",
      total,
      commission: 14,
      status: "ready",
      created_at: created,
      updated_at: created,
      user_id: userId,
      delivery_mode: "door",
      scheduled_window_start: "2026-06-15T14:00:00+03:00",
      size: "kucuk",
      machine_units: 1,
    });
    insertAppointment({ orderId: id, kind: "pickup", date: "2026-06-15", windowStart: "14:00", windowEnd: "16:00", at: created });
    insertAppointment({ orderId: id, kind: "delivery", date: "2026-06-16", windowStart: "08:00", windowEnd: "10:00", at: created });
    authorizePayment({ orderId: id, amount: total, commission: 14, at: created });
    holdForOrder(userId, id, total);
  }

  it("alım + 24 sa dolmadan ama seçilen pencere bitişi geçtiyse iade edilir", async () => {
    const sent = requestOtp("5550008802");
    const user = (await verifyOtp("5550008802", sent.demoCode!, true)).user;
    topupWallet(user.id, "kart", 280);
    seed("ord-ex-window-late", user.id, 140);
    seed("ord-ex-window-ok", user.id, 140);
    capturePayment("ord-ex-window-late", "2026-06-16T11:00:00+03:00");
    capturePayment("ord-ex-window-ok", "2026-06-16T09:30:00+03:00");
    expect(getOrderRow("ord-ex-window-late")!.express_refund).toBe(expressBumpPortion(140));
    expect(getOrderRow("ord-ex-window-ok")!.express_refund).toBe(0);
  });
});
