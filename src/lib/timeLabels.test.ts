import { describe, expect, it } from "vitest";
import { messageStamp, recentMonths, threadStamp } from "@/lib/timeLabels";

describe("recentMonths", () => {
  it("yeni → eski ve yıl geçişi", () => {
    expect(recentMonths("2026-02", 4)).toEqual(["2026-02", "2026-01", "2025-12", "2025-11"]);
  });
  it("varsayılan 12 ay", () => {
    const list = recentMonths("2026-12");
    expect(list).toHaveLength(12);
    expect(list[0]).toBe("2026-12");
    expect(list[11]).toBe("2026-01");
  });
});

describe("mesaj zaman etiketleri (İstanbul)", () => {
  const now = new Date("2026-12-27T10:00:00Z"); // 13:00 İstanbul
  it("bugün yalnız saat", () => {
    expect(messageStamp("2026-12-27T07:31:00Z", now)).toBe("10:31");
    expect(threadStamp("2026-12-27T07:31:00Z", now)).toBe("10:31");
  });
  it("önceki gün tarih + saat / yalnız tarih", () => {
    expect(messageStamp("2026-12-12T07:00:00Z", now)).toBe("12 Ara 10:00");
    expect(threadStamp("2026-12-12T07:00:00Z", now)).toBe("12 Ara");
  });
  it("UTC gece yarısı İstanbul'da ertesi gün sayılır", () => {
    // 26 Ara 22:30Z = 27 Ara 01:30 İstanbul → bugün
    expect(messageStamp("2026-12-26T22:30:00Z", now)).toBe("01:30");
  });
});
