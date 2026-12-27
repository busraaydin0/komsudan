import { describe, expect, it } from "vitest";
import { formatKm } from "./geo";

describe("formatKm", () => {
  it("1 km altını metre yazar", () => {
    expect(formatKm(0.05)).toBe("100 m");
    expect(formatKm(0.42)).toBe("420 m");
  });

  it("Türkçe ondalık virgül kullanır", () => {
    expect(formatKm(1.46)).toBe("1,5 km");
    expect(formatKm(12)).toBe("12,0 km");
  });
});
