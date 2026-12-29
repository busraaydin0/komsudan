import { describe, expect, it } from "vitest";
import { insertAppointment } from "@/lib/db/appointments";
import { insertOrderItem } from "@/lib/db/orderItems";
import { ensureProviderPriceGrid } from "@/lib/db/providerPrices";
import { getHandoffCode } from "@/lib/db/handoffCodes";
import { getOrderRow, insertOrderRow } from "@/lib/db/orders";
import { addCalendarDaysIso, isoDateInIstanbul } from "@/lib/capacity/istanbul";
import { hasPhotoKind } from "@/lib/laundry/providerOrderView";
import { openPickupWindowNow } from "@/lib/testing/pickupWindow";
import { loadUser, requestOtp, verifyOtp } from "./authService";
import { addOrderPhoto, applyOrderAction, getOrderFor } from "./orderService";
import { confirmPickupAtDoor } from "./pickupConfirmService";
import { approvePickupSummary } from "./handoffService";
import { authorizePayment } from "./paymentService";

const MINI_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

const PICKUP_DATE = addCalendarDaysIso(isoDateInIstanbul(new Date()), 3);

async function login(phone: string) {
  const sent = requestOtp(phone);
  return (await verifyOtp(phone, sent.demoCode!, true)).user;
}

function seedPending(id: string, userId: string) {
  const now = new Date().toISOString();
  ensureProviderPriceGrid("elif");
  insertOrderRow({
    id,
    provider_id: "elif",
    package_id: "katlama",
    express: 0,
    drop_method: "kapi",
    slot: "2026-10-08 10:00–11:00",
    note: "",
    total: 150,
    commission: 15,
    status: "pending",
    created_at: now,
    updated_at: now,
    user_id: userId,
    delivery_mode: "door",
    scheduled_window_start: now,
    size: "kucuk",
    machine_units: 1,
    estimated_delivery_date: addCalendarDaysIso(PICKUP_DATE, 2),
    respond_by: new Date(Date.now() + 3_600_000).toISOString(),
    public_code: "KL-PKND",
  });
  insertOrderItem({ order_id: id, kind: "size", variant: "kucuk", qty: 1, unit_price: 150 });
  insertAppointment({
    orderId: id,
    kind: "pickup",
    date: PICKUP_DATE,
    windowStart: "10:00",
    windowEnd: "11:00",
    at: now,
  });
  authorizePayment({ orderId: id, amount: 150, commission: 15, at: now });
}

describe("sipariş fotoğraf türü", () => {
  it("yıkama sırasında iş fotoğrafı `work` olarak saklanır, kapı fotoğrafı sayılmaz", async () => {
    const customer = await login("5550008301");
    const provider = loadUser("elif")!;
    const id = "ord-photo-kind-work";
    seedPending(id, customer.id);
    applyOrderAction(id, "accept", provider);
    openPickupWindowNow(id);

    // Alım aşamasında tür gönderilmezse kapı fotoğrafı sayılır (geriye uyum).
    expect(addOrderPhoto(provider, id, MINI_PNG).kind).toBe("dropoff");
    confirmPickupAtDoor(provider, id, { confirmedSize: "kucuk", addons: [], colorGroups: 1 });
    approvePickupSummary(customer, id);
    applyOrderAction(id, "advance", provider, getHandoffCode(id, "pickup")!.code);
    applyOrderAction(id, "advance", provider);
    expect(getOrderRow(id)!.status).toBe("washing");

    const explicit = addOrderPhoto(provider, id, MINI_PNG, "work");
    const implicit = addOrderPhoto(provider, id, MINI_PNG);
    expect(explicit.kind).toBe("work");
    expect(implicit.kind).toBe("work");

    const photos = getOrderFor(customer, id).photos;
    expect(photos.filter((p) => p.kind === "dropoff")).toHaveLength(1);
    expect(photos.filter((p) => p.kind === "work").map((p) => p.id).sort()).toEqual(
      [explicit.id, implicit.id].sort(),
    );
  });

  it("alımda yalnız iş fotoğrafı varsa kapı doğrulaması geçmez", async () => {
    const customer = await login("5550008302");
    const provider = loadUser("elif")!;
    const id = "ord-photo-kind-door";
    seedPending(id, customer.id);
    applyOrderAction(id, "accept", provider);
    openPickupWindowNow(id);

    addOrderPhoto(provider, id, MINI_PNG, "work");
    expect(hasPhotoKind(getOrderFor(provider, id).photos, "dropoff")).toBe(false);
    expect(() =>
      confirmPickupAtDoor(provider, id, { confirmedSize: "kucuk", addons: [], colorGroups: 1 }),
    ).toThrow("Kapıda en az bir fotoğraf gerekli.");

    addOrderPhoto(provider, id, MINI_PNG, "dropoff");
    confirmPickupAtDoor(provider, id, { confirmedSize: "kucuk", addons: [], colorGroups: 1 });
    expect(getOrderRow(id)!.pickup_confirmed_at).toBeTruthy();
  });
});
