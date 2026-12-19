import { describe, expect, it } from "vitest";
import { pickTrackedOrderId, sortOrdersForChips } from "./pickTrackedOrder";

describe("pickTrackedOrderId", () => {
  const ready = { id: "demo-ready", status: "ready", createdAt: "2026-11-09T00:00:00.000Z" };
  const pending = { id: "new-pending", status: "pending", createdAt: "2026-11-09T00:10:00.000Z" };
  const accepted = { id: "demo-acc", status: "accepted", createdAt: "2026-11-09T00:05:00.000Z" };

  it("yeni bırakılan pending, hazır demoya yenilmez", () => {
    expect(pickTrackedOrderId([ready, accepted, pending], "new-pending")).toBe("new-pending");
  });

  it("seçim yoksa en yeni onayı bekleyen açılır", () => {
    expect(pickTrackedOrderId([ready, pending, accepted], null)).toBe("new-pending");
  });

  it("kullanıcının seçimi poll'da korunur", () => {
    expect(pickTrackedOrderId([ready, accepted, pending], "demo-ready")).toBe("demo-ready");
  });

  it("odak (yeni sipariş / bildirim) seçimden önce gelir", () => {
    expect(pickTrackedOrderId([ready, accepted, pending], "demo-ready", "demo-acc")).toBe("demo-acc");
    expect(pickTrackedOrderId([ready], "demo-ready", "yok")).toBe("demo-ready");
  });

  it("çipler: açıklar önde", () => {
    const done = { id: "d", status: "completed", createdAt: "2026-11-10T00:00:00.000Z" };
    expect(sortOrdersForChips([done, ready, pending]).map((o) => o.id)).toEqual(["new-pending", "demo-ready", "d"]);
  });
});
