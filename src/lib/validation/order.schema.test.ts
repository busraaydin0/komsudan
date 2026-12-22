import { describe, expect, it } from "vitest";
import { createOrderSchema } from "./order.schema";

describe("createOrderSchema", () => {
  it("size + addons kabul eder, client total yutmaz", () => {
    const parsed = createOrderSchema.parse({
      providerId: "p1",
      packageId: "tam",
      size: "orta",
      addons: [{ addon: "yorgan", variant: "tek", qty: 1 }],
      pickup: { date: "2026-10-08", windowStart: "10:00", windowEnd: "12:00" },
      delivery: { date: "2026-10-10", windowStart: "14:00", windowEnd: "16:00" },
      address: "Cevizlidere Cad. 12/5",
      total: 999,
    });
    expect(parsed.size).toBe("orta");
    expect(parsed.express).toBe(false);
    expect("total" in parsed).toBe(false);
  });

  it("3 ve 5 makine boyunu kabul eder", () => {
    const base = {
      providerId: "p1",
      packageId: "tam" as const,
      addons: [],
      address: "Cevizlidere Cad. 12/5",
      pickup: { date: "2026-10-08", windowStart: "10:00", windowEnd: "12:00" },
      delivery: { date: "2026-10-10", windowStart: "14:00", windowEnd: "16:00" },
    };
    expect(createOrderSchema.parse({ ...base, size: "makine3" }).size).toBe("makine3");
    expect(createOrderSchema.parse({ ...base, size: "makine5" }).size).toBe("makine5");
  });
});

describe("Türkçe doğrulama mesajları", () => {
  it("özel mesajı olmayan alanda bile zod metni Türkçe", async () => {
    const { z } = await import("zod");
    const { parseValue } = await import("./parse");
    expect(() => parseValue({ n: "x" }, z.object({ n: z.number() }))).toThrow(/Geçersiz|beklenen/i);
    try {
      parseValue({ n: "x" }, z.object({ n: z.number() }));
    } catch (e) {
      expect((e as Error).message).not.toMatch(/expected|invalid input/i);
    }
  });

  it("kodsuz teslim notu kısa ise Türkçe mesaj", async () => {
    const { parseValue } = await import("./parse");
    const { deliveryOverrideSchema } = await import("./order.schema");
    expect(() => parseValue({ photoId: "p1", note: "a" }, deliveryOverrideSchema)).toThrow(
      "Açıklama en az 3 karakter olmalı.",
    );
  });

  it("kapı adresi zorunlu (Y10)", () => {
    const base = {
      providerId: "p1",
      size: "orta" as const,
      pickup: { date: "2026-10-08", windowStart: "10:00", windowEnd: "12:00" },
      delivery: { date: "2026-10-10", windowStart: "14:00", windowEnd: "16:00" },
    };
    expect(createOrderSchema.safeParse(base).success).toBe(false);
    expect(createOrderSchema.safeParse({ ...base, address: "   " }).success).toBe(false);
    expect(createOrderSchema.parse({ ...base, address: "  Cadde 1/2  " }).address).toBe("Cadde 1/2");
  });
});
