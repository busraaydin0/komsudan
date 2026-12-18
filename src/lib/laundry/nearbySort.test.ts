import { describe, expect, it } from "vitest";
import type { Provider } from "@/lib/types";
import { NEARBY_SORTS, sortNearby } from "./nearbySort";

describe("NEARBY_SORTS", () => {
  it("Bugün yer var başta, uzaktan yakına yok", () => {
    expect(NEARBY_SORTS[0]?.id).toBe("space");
    expect(NEARBY_SORTS.map((s): string => s.id).includes("far")).toBe(false);
  });
});

describe("sortNearby fiyat", () => {
  function row(id: string, tamOrta: number, legacy: number, km: number) {
    const p = {
      id,
      rating: 4.5,
      reviews: 10,
      packages: [{ id: "tam", title: "Tam", blurb: "", pricePerPiece: legacy }],
      laundryPrices: { sizes: { tam: { orta: tamOrta } }, addons: {} },
    } as unknown as Provider;
    return { p, km };
  }

  it("ızgaradaki orta boy fiyatına göre sıralar (eski alan değil)", () => {
    const rows = [row("a", 240, 10, 1), row("b", 180, 99, 2)];
    expect(sortNearby(rows, "priceLow").map((r) => r.p.id)).toEqual(["b", "a"]);
    expect(sortNearby(rows, "priceHigh").map((r) => r.p.id)).toEqual(["a", "b"]);
  });
});
