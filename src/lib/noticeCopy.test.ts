import { describe, expect, it } from "vitest";
import { machinesLabel, pickOrderNotice, readyDescription } from "./noticeCopy";

const base = { packageId: "yikama", machineUnits: 2, orderId: "ord-internal-123", publicCode: "KL-4821" };

describe("bildirim metinleri", () => {
  it("iç id yerine public_code, yoksa 'Siparişin'", () => {
    const line = pickOrderNotice("completed", base);
    expect(line.body).toContain("KL-4821");
    expect(line.body).not.toContain("ord-internal-123");
    expect(pickOrderNotice("completed", { ...base, publicCode: null }).body).not.toContain("ord-internal");
  });

  it("kabul bildirimi alım penceresini söyler", () => {
    const line = pickOrderNotice("accepted", { ...base, pickupWindow: "Cmt 21 Ara 10:00–12:00" });
    expect(line.body).toBe("KL-4821 kabul edildi. Alım: Cmt 21 Ara 10:00–12:00. Çamaşır henüz alınmadı.");
  });

  it("müşteri bırakacaksa kabul ve yeni sipariş metni 'kapına gelir' demez", () => {
    const accepted = pickOrderNotice("accepted", { ...base, pickupWindow: "Cmt 21 Ara 10:00–12:00", handoff: "customer_drops" });
    expect(accepted.body).toContain("hizmet verenin kapısına sen götür");
    expect(accepted.body).not.toContain("henüz alınmadı");
    expect(pickOrderNotice("created", { ...base, handoff: "customer_drops" }).body).toContain("senin kapına getirecek");
    expect(pickOrderNotice("created", { ...base, handoff: "provider_picks" }).body).not.toContain("getirecek");
  });

  it("hazır metni pakete göre; katlanmış yalnız katlama/tam", () => {
    expect(readyDescription("yikama")).toBe("teslime hazır");
    expect(readyDescription("katlama")).toContain("katlanmış");
    expect(readyDescription("tam")).toContain("ütülü");
    expect(pickOrderNotice("ready", base).body).not.toMatch(/katlanmış|ütülü/);
  });

  it("yarım-makine birimi kullanıcıya makine olarak gösterilir; eski terimler yok", () => {
    expect(machinesLabel(1)).toBe("≈½ makine");
    expect(machinesLabel(2)).toBe("≈1 makine");
    expect(machinesLabel(3)).toBe("≈1,5 makine");
    for (const kind of ["created", "accepted", "ready", "completed", "rejected", "cancelled", "pickup"] as const) {
      const { title, body } = pickOrderNotice(kind, base);
      expect(`${title} ${body}`).not.toMatch(/otorizasyon|tutanak|makine birimi|simülasyon/i);
    }
  });
});
