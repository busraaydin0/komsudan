import { describe, expect, it } from "vitest";
import { updateUserPreferences } from "@/lib/db/auth";
import { insertOrderRow } from "@/lib/db/orders";
import { ApiError } from "@/lib/errors";
import { loadUser, requestOtp, verifyOtp } from "./authService";
import { doorTargetForViewer } from "./orderService";

function stub(id: string, userId: string, status: string, handoff: string) {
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
    status: status as "accepted",
    created_at: now,
    updated_at: now,
    user_id: userId,
    delivery_mode: "door",
    scheduled_window_start: now,
    size: "orta",
    machine_units: 2,
    handoff,
  });
}

describe("yol tarifi kime çıkar", () => {
  it("yıkayan alacaksa hedef müşteri kapısı, bırakacaksa yıkayan kapısı", async () => {
    const sent = requestOtp("5550007401");
    const customer = (await verifyOtp("5550007401", sent.demoCode!, true)).user;
    updateUserPreferences(customer.id, {
      preferredCategoryIds: null,
      preferredIntent: null,
      onboardingCompletedAt: null,
      homeLat: 39.901,
      homeLng: 32.801,
      homeNeighborhood: "Çukurambar",
    });
    stub("ho-pick", customer.id, "accepted", "provider_picks");
    stub("ho-drop", customer.id, "accepted", "customer_drops");
    const elif = loadUser("elif")!;
    const viewer = loadUser(customer.id)!;

    expect(doorTargetForViewer(elif, "ho-pick")).toEqual({ lat: 39.901, lng: 32.801 });
    expect(() => doorTargetForViewer(viewer, "ho-pick")).toThrow(ApiError);

    const drop = doorTargetForViewer(viewer, "ho-drop");
    expect(drop.lat).not.toBe(39.901);
    expect(() => doorTargetForViewer(elif, "ho-drop")).toThrow(ApiError);
  });
});
