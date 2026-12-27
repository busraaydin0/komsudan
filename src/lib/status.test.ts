import { describe, expect, it } from "vitest";
import {
  ACCEPTED_CUSTOMER_HINT,
  ALLOWED_TRANSITIONS,
  PENDING_CUSTOMER_HINT,
  canTransition,
  customerStatusHint,
  nextOperationalStatus,
  pendingCustomerHint,
  STATUS_META,
  statusLabel,
  statusMeta,
  trackHighlightStatus,
  trackSteps,
} from "./status";

describe("ALLOWED_TRANSITIONS", () => {
  it("pending çıkışları", () => {
    expect(ALLOWED_TRANSITIONS.pending).toEqual(["accepted", "rejected", "cancelled"]);
    expect(canTransition("pending", "dropped_off", "provider", { packageId: "katlama" })).toBe(false);
    expect(canTransition("pending", "washing", "provider", { packageId: "katlama" })).toBe(false);
  });
});

describe("canTransition", () => {
  it("admin tüm grafik geçişlerini yapabilir (paket kuralları hariç)", () => {
    expect(canTransition("pending", "accepted", "admin", { packageId: "katlama" })).toBe(true);
    expect(canTransition("washing", "ready", "admin", { packageId: "katlama" })).toBe(true);
  });

  it("provider kabul ve operasyon adımları", () => {
    expect(canTransition("pending", "accepted", "provider", { packageId: "yikama" })).toBe(true);
    expect(canTransition("accepted", "dropped_off", "provider", { packageId: "yikama" })).toBe(true);
    expect(canTransition("ready", "completed", "provider", { packageId: "yikama" })).toBe(true);
  });

  it("müşteri teslim kodu / completed yapamaz", () => {
    expect(canTransition("ready", "completed", "customer", { packageId: "yikama" })).toBe(false);
  });

  it("müşteri accepted yapamaz", () => {
    expect(canTransition("pending", "accepted", "customer", { packageId: "katlama" })).toBe(false);
  });

  it("tam pakette yıkama → hazır yasak", () => {
    expect(canTransition("washing", "ready", "provider", { packageId: "tam" })).toBe(false);
    expect(canTransition("washing", "ironing", "provider", { packageId: "tam" })).toBe(true);
  });

  it("ütü olmayan pakette ironing yasak", () => {
    expect(canTransition("washing", "ironing", "provider", { packageId: "katlama" })).toBe(false);
  });

  it("grafik dışı geçiş", () => {
    expect(canTransition("completed", "pending", "admin", { packageId: "katlama" })).toBe(false);
    expect(canTransition("pending", "washing", "provider", { packageId: "katlama" })).toBe(false);
  });

  it("accepted → cancelled yalnız müşteri", () => {
    expect(canTransition("accepted", "cancelled", "customer", { packageId: "katlama" })).toBe(true);
    expect(canTransition("accepted", "cancelled", "provider", { packageId: "katlama" })).toBe(false);
  });
});

describe("operasyon adımları", () => {
  it("tam pakette ütü basamağı", () => {
    expect(trackSteps("tam")).toEqual([
      "pending",
      "accepted",
      "dropped_off",
      "washing",
      "ironing",
      "ready",
      "completed",
    ]);
    expect(nextOperationalStatus("accepted", "yikama")).toBe("dropped_off");
    expect(nextOperationalStatus("washing", "tam")).toBe("ironing");
    expect(nextOperationalStatus("washing", "katlama")).toBe("ready");
    expect(nextOperationalStatus("pending", "katlama")).toBeNull();
  });
});

describe("müşteri durum metni", () => {
  it("pending onay bekliyor, accepted kabul, teslim alındı değil", () => {
    expect(customerStatusHint("pending")).toBe(PENDING_CUSTOMER_HINT);
    expect(customerStatusHint("accepted")).toBe(ACCEPTED_CUSTOMER_HINT);
    expect(statusMeta("pending").label).toBe("Onay bekliyor");
    expect(statusMeta("accepted").trackLabel).toBe("Kabul edildi · alım bekleniyor");
    expect(statusMeta("accepted").trackLabel).not.toMatch(/teslim alındı/i);
  });

  it("yorum yapılmışsa tekrar yorum istenmez", () => {
    expect(customerStatusHint("completed")).toMatch(/yorum/);
    expect(customerStatusHint("completed", true)).toBe("Teslim bitti. Yorumun için teşekkürler.");
  });
});

describe("sipariş verildi bildirimi", () => {
  const now = Date.parse("2026-12-27T10:00:00Z");
  it("veren çalışıyorsa süre dakika olarak", () => {
    const soon = new Date(now + 45 * 60_000).toISOString();
    expect(pendingCustomerHint(false, soon, now)).toContain("45 dakika içinde");
    expect(pendingCustomerHint(true, null, now)).toContain("15 dakika içinde");
  });
  it("çalışma saati dışındaysa '45 dakika' yerine son yanıt anı yazılır", () => {
    const tomorrow = "2026-12-28T05:45:00Z"; // 08:45 İstanbul
    const text = pendingCustomerHint(false, tomorrow, now);
    expect(text).not.toContain("45 dakika");
    expect(text).toContain("08:45");
    expect(text).toContain("çalışma saatinde değil");
  });
});

describe("durum etiketleri (müşteri / hizmet veren)", () => {
  it("dropped_off müşteriye 'Çamaşırın alındı', verene 'Teslim alındı'", () => {
    expect(statusLabel("dropped_off")).toBe("Çamaşırın alındı");
    expect(statusLabel("dropped_off", "provider")).toBe("Teslim alındı");
    expect(statusLabel("accepted", "provider")).toBe("Kabul edildi");
    expect(Object.values(STATUS_META).some((m) => /kapıda bırakıldı/i.test(m.label))).toBe(false);
  });
  it("takip adımlarında dropped_off var ve vurgulanır", () => {
    expect(trackSteps("katlama")).toContain("dropped_off");
    expect(trackHighlightStatus("dropped_off")).toBe("dropped_off");
    expect(trackHighlightStatus("admin_pending")).toBe("ready");
  });
});
