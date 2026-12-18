import { describe, expect, it } from "vitest";
import { quoteForProvider } from "./customerUi";
import type { Provider } from "@/lib/types";

function stub(over: Partial<Provider> = {}): Provider {
  return {
    id: "p1",
    name: "Test",
    neighborhood: "Çukurambar",
    loc: { lat: 39.9, lng: 32.8 },
    rating: 5,
    reviews: 1,
    packages: [{ id: "tam", title: "Tam", blurb: "", pricePerPiece: 216 }],
    hasDryer: true,
    express: false,
    trust: "yeni",
    drops: ["kapi"],
    slots: [],
    bio: "",
    avatarUrl: null,
    workPhotos: [],
    recentReviews: [],
    ...over,
  };
}

describe("quoteForProvider", () => {
  it("teklif yalnız ızgaradan; eski pricePerPiece kullanılmaz", () => {
    const args = { size: "orta" as const, addons: [], pkg: "tam" as const, pickupDate: "2026-11-10" };
    const empty = quoteForProvider(stub({ laundryPrices: { sizes: { tam: {} }, addons: {} } }), args);
    expect(empty.total).toBe(0);
    const q = quoteForProvider(stub({ laundryPrices: { sizes: { tam: { orta: 240 } }, addons: {} } }), args);
    expect(q.total).toBe(240);
    expect(q.machineUnits).toBe(2);
  });
});
