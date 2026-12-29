import { afterEach, describe, expect, it, vi } from "vitest";
import { getHandoffCode } from "@/lib/db/handoffCodes";
import { getOrderRow } from "@/lib/db/orders";
import { parseAllocations } from "@/lib/db/providerCapacity";
import { remainingReservedForOrder } from "@/lib/db/wallets";
import { ApiError } from "@/lib/errors";
import { normalizeAddonLines, requiresPriceApproval } from "@/lib/pickupRules";
import { pickupConfirmSchema } from "@/lib/validation/order.schema";
import { addPhoto } from "@/lib/services/photoService";
import { buildProviderCalendar } from "./calendarService";
import { loadUser, requestOtp, verifyOtp } from "./authService";
import { applyOrderAction, createOrder } from "./orderService";
import { approvePickupSummary } from "./handoffService";
import { confirmPickupAtDoor, respondPriceChange } from "./pickupConfirmService";
import { paymentForOrder } from "./paymentService";
import { topupWallet } from "./walletService";
import { openPickupWindowNow } from "@/lib/testing/pickupWindow";

const MINI_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const YORGAN1 = [{ addon: "yorgan" as const, variant: "tek" as const, qty: 1 }];

async function login(phone: string) {
  const sent = requestOtp(phone);
  return (await verifyOtp(phone, sent.demoCode!, true)).user;
}

function windows() {
  const cal = buildProviderCalendar("elif", new Date(), false).filter((w) => w.selectable);
  const pickup = cal[0]!;
  const delivery = cal[cal.length - 1]!;
  return {
    pickup: { date: pickup.date, windowStart: pickup.start, windowEnd: pickup.end },
    delivery: { date: delivery.date, windowStart: delivery.start, windowEnd: delivery.end },
  };
}

async function acceptedOrder(phone: string, balance: number, addons = YORGAN1) {
  const customer = await login(phone);
  topupWallet(customer.id, "kart", balance);
  const order = createOrder(
    { providerId: "elif", packageId: "katlama", size: "kucuk", addons, drop: "kapi", note: "", ...windows() },
    customer.id,
  );
  const provider = loadUser("elif")!;
  applyOrderAction(order.id, "accept", provider);
  openPickupWindowNow(order.id);
  addPhoto(order.id, MINI_PNG, "dropoff");
  return { customer, provider, id: order.id, total: order.total };
}

afterEach(() => vi.useRealTimers());

describe("kapıda onaysız fiyat artışı yok (Prompt 10)", () => {
  it("şema aynı eki iki satırda kabul etmez; normalize toplar", () => {
    const dup = [
      { addon: "yorgan", variant: "tek", qty: 1 },
      { addon: "yorgan", variant: "tek", qty: 3 },
    ];
    expect(pickupConfirmSchema.safeParse({ confirmedSize: "kucuk", addons: dup, colorGroups: 1 }).success).toBe(
      false,
    );
    expect(normalizeAddonLines(dup as typeof YORGAN1)).toEqual([{ addon: "yorgan", variant: "tek", qty: 4 }]);
  });

  it("K1: çift satır (1+3 yorgan) servise doğrudan gelse de onay ister; tutar ödemeye yazılmaz", async () => {
    vi.useFakeTimers({ now: new Date("2026-06-15T10:00:00+03:00") });
    const { provider, id, total } = await acceptedOrder("5550007001", 2000);
    confirmPickupAtDoor(provider, id, {
      confirmedSize: "kucuk",
      addons: [
        { addon: "yorgan", variant: "tek", qty: 1 },
        { addon: "yorgan", variant: "tek", qty: 3 },
      ],
      colorGroups: 1,
    });
    const row = getOrderRow(id)!;
    expect(row.price_change).toBe("pending");
    expect(row.total).toBeGreaterThan(total);
    expect(paymentForOrder(id)?.amount).toBe(total);
    expect(remainingReservedForOrder(id)).toBe(total);
  });

  it("tutar bazlı güvenlik ağı: boy/ek aynı ama tutar arttıysa onay gerekir", () => {
    expect(requiresPriceApproval("kucuk", [], "kucuk", [], { approved: 200, next: 260 })).toBe(true);
    expect(requiresPriceApproval("kucuk", [], "kucuk", [], { approved: 200, next: 200 })).toBe(false);
  });

  it("onaylı özet sonradan değişirse onay sıfırlanır; kod aynı kalır ama yeni onaya kadar girilemez", async () => {
    vi.useFakeTimers({ now: new Date("2026-06-15T10:00:00+03:00") });
    const { customer, provider, id } = await acceptedOrder("5550007002", 2000);
    confirmPickupAtDoor(provider, id, { confirmedSize: "kucuk", addons: YORGAN1, colorGroups: 1 });
    approvePickupSummary(customer, id);
    const oldPin = getHandoffCode(id, "pickup")!.code;

    // Veren özeti yeniden gönderir (yorgan sayısını düşürür): müşteri onayı düşer, kod aynı kalır.
    confirmPickupAtDoor(provider, id, { confirmedSize: "kucuk", addons: [], colorGroups: 2 });
    expect(getOrderRow(id)!.pickup_summary_approved_at).toBeNull();
    expect(getHandoffCode(id, "pickup")!.code).toBe(oldPin);
    expect(() => applyOrderAction(id, "advance", provider, oldPin)).toThrow(ApiError);
    expect(getOrderRow(id)!.status).toBe("accepted");
    approvePickupSummary(customer, id);
    applyOrderAction(id, "advance", provider, oldPin);
    expect(getOrderRow(id)!.status).toBe("dropped_off");
  });

  it("ikinci kez aynı artışı göndermek onayı atlatmaz (taban = onaylı ödeme)", async () => {
    vi.useFakeTimers({ now: new Date("2026-06-15T10:00:00+03:00") });
    const { provider, id } = await acceptedOrder("5550007003", 2000);
    const bigger = { confirmedSize: "orta" as const, addons: YORGAN1, colorGroups: 1 };
    confirmPickupAtDoor(provider, id, bigger);
    confirmPickupAtDoor(provider, id, bigger);
    expect(getOrderRow(id)!.price_change).toBe("pending");
  });

  it("Y4: onayda birim değiştiyse kapasite yeni birimle yeniden ayrılır", async () => {
    vi.useFakeTimers({ now: new Date("2026-06-15T10:00:00+03:00") });
    const { customer, provider, id } = await acceptedOrder("5550007004", 2000);
    const before = parseAllocations(getOrderRow(id)!.capacity_allocations).reduce((s, a) => s + a.units, 0);
    confirmPickupAtDoor(provider, id, {
      confirmedSize: "kucuk",
      addons: [{ addon: "yorgan", variant: "tek", qty: 2 }],
      colorGroups: 1,
    });
    // Onaydan önce kapasite değişmez.
    expect(parseAllocations(getOrderRow(id)!.capacity_allocations).reduce((s, a) => s + a.units, 0)).toBe(before);
    respondPriceChange(customer, id, "approve");
    const row = getOrderRow(id)!;
    const after = parseAllocations(row.capacity_allocations).reduce((s, a) => s + a.units, 0);
    expect(after).toBe(row.machine_units);
    expect(after).toBeGreaterThan(before);
    expect(remainingReservedForOrder(id)).toBe(row.total);
  });

  it("super_admin müşteri yerine fiyat değişikliğini onaylayamaz", async () => {
    vi.useFakeTimers({ now: new Date("2026-06-15T10:00:00+03:00") });
    const { provider, id } = await acceptedOrder("5550007005", 2000);
    confirmPickupAtDoor(provider, id, { confirmedSize: "orta", addons: YORGAN1, colorGroups: 1 });
    const { insertUser, setUserSuperAdmin } = await import("@/lib/db/auth");
    const adminRow = insertUser("5550007099", "admin");
    setUserSuperAdmin(adminRow.id, true);
    expect(() => respondPriceChange(loadUser(adminRow.id)!, id, "approve")).toThrow(
      expect.objectContaining({ status: 403 }),
    );
  });
});
