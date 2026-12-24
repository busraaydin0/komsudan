import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/errors";
import { insertOrderItem } from "@/lib/db/orderItems";
import { insertOrderRow, getOrderRow } from "@/lib/db/orders";
import { requestOtp, verifyOtp, loadUser } from "./authService";
import { listDisputesOnOrder, listMyDisputes, openDispute, resolveDispute } from "./disputeService";

async function customer(phone: string) {
  const sent = requestOtp(phone);
  const session = await verifyOtp(phone, sent.demoCode!, true);
  return session.user;
}

function seedOrder(id: string, userId: string, providerId = "elif", status: "ready" | "completed" = "ready") {
  const now = new Date().toISOString();
  insertOrderRow({
    id,
    provider_id: providerId,
    package_id: "yikama",
    express: 0,
    drop_method: "kapi",
    slot: "Bugün 18:00–19:00",
    note: "",
    total: 240,
    commission: 24,
    status,
    created_at: now,
    updated_at: now,
    user_id: userId,
    delivery_mode: "door",
    scheduled_window_start: now,
    size: "orta",
    machine_units: 2,
  });
  insertOrderItem({
    order_id: id,
    kind: "size",
    variant: "orta",
    qty: 1,
    unit_price: 240,
  });
}

describe("itiraz kaydı", () => {
  it("müşteri açar, ikinci açık itiraz olmaz; veren kapatamaz, açan geri çeker", async () => {
    const user = await customer("5550000201");
    seedOrder("ord-dsp-1", user.id);
    const opened = openDispute(user, "ord-dsp-1", "Teslim eksik geldi, üç gömlek yok.");
    expect(opened.status).toBe("open");
    expect(opened.openerRole).toBe("customer");
    expect(opened.orderId).toBe("ord-dsp-1");

    expect(() => openDispute(user, "ord-dsp-1", "Aynı siparişe ikinci itiraz.")).toThrow(ApiError);

    const provider = loadUser("elif");
    expect(provider).toBeTruthy();
    const listed = listDisputesOnOrder(provider!, "ord-dsp-1");
    expect(listed).toHaveLength(1);
    expect(listMyDisputes(provider!).some((d) => d.id === opened.id)).toBe(true);

    // Y5: şikâyet edilen veren itirazı kapatamaz.
    expect(() => resolveDispute(provider!, opened.id)).toThrow(expect.objectContaining({ status: 403 }));

    const closed = resolveDispute(user, opened.id);
    expect(closed.status).toBe("resolved");
    expect(closed.resolvedAt).toBeTruthy();
    expect(getOrderRow("ord-dsp-1")?.status).toBe("ready");

    expect(() => openDispute(provider!, "ord-dsp-1", "Sağlayıcı itiraz açamasın.")).toThrow(ApiError);
    const again = openDispute(user, "ord-dsp-1", "Müşteri ikinci kez, ilki kapandı.");
    expect(again.openerRole).toBe("customer");
    expect(again.status).toBe("open");
  });

  it("bekleyen kazancı olmayan tamamlanmış siparişe itiraz 409", async () => {
    const user = await customer("5550000204");
    seedOrder("ord-dsp-3", user.id, "elif", "completed");
    expect(() => openDispute(user, "ord-dsp-3", "Teslim eksik geldi, üç gömlek yok.")).toThrow(
      expect.objectContaining({ status: 409, message: "Bu aşamada itiraz açılamaz." }),
    );
  });

  it("yabancı siparişe itiraz açamaz", async () => {
    const owner = await customer("5550000202");
    const stranger = await customer("5550000203");
    seedOrder("ord-dsp-2", owner.id);
    expect(() => openDispute(stranger, "ord-dsp-2", "Bu sipariş bana ait değil.")).toThrow(ApiError);
  });
});
