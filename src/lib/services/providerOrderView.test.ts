import { describe, expect, it } from "vitest";
import { updateUserName, updateUserPreferences } from "@/lib/db/auth";
import { insertOrderRow } from "@/lib/db/orders";
import { loadUser, requestOtp, verifyOtp } from "./authService";
import { getOrderFor, listOrdersFor } from "./orderService";

function stubOrder(id: string, userId: string, status: string) {
  const now = new Date().toISOString();
  insertOrderRow({
    id,
    provider_id: "elif",
    package_id: "yikama",
    express: 0,
    drop_method: "kapi",
    slot: "Bugün 10:00–12:00",
    note: "",
    total: 156,
    commission: 16,
    status: status as "pending",
    created_at: now,
    updated_at: now,
    user_id: userId,
    delivery_mode: "door",
    scheduled_window_start: now,
    size: "orta",
    machine_units: 2,
  });
}

describe("veren sipariş görünümü: müşteri adı ve mahallesi (04-Y4)", () => {
  it("kabulden sonra veren müşteri adını ve mahallesini görür; bekleyende görmez", async () => {
    const sent = requestOtp("5550007301");
    const customer = (await verifyOtp("5550007301", sent.demoCode!, true)).user;
    updateUserName(customer.id, "Deniz Yılmaz");
    updateUserPreferences(customer.id, {
      preferredCategoryIds: null,
      preferredIntent: null,
      onboardingCompletedAt: null,
      homeLat: 39.90313,
      homeLng: 32.80286,
      homeNeighborhood: "Çukurambar",
    });
    stubOrder("pov-accepted", customer.id, "accepted");
    stubOrder("pov-pending", customer.id, "pending");
    const elif = loadUser("elif")!;

    const accepted = getOrderFor(elif, "pov-accepted");
    expect(accepted.customerName).toBeTruthy();
    expect(accepted.customerNeighborhood).toBe("Çukurambar");
    expect(accepted.customerLat).toBe(39.90313);
    expect(accepted.customerLng).toBe(32.80286);
    expect(getOrderFor(elif, "pov-pending").customerName).toBeUndefined();
    expect(getOrderFor(elif, "pov-pending").customerLat).toBeUndefined();
    // Müşteri kendi siparişinde bu alanları almaz; liste (hafif) de taşımaz.
    expect(getOrderFor(loadUser(customer.id)!, "pov-accepted").customerName).toBeUndefined();
    expect(listOrdersFor(elif).find((o) => o.id === "pov-accepted")?.customerName).toBeUndefined();
  });
});
