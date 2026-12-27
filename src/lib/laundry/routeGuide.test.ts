import { describe, expect, it } from "vitest";
import { formatDistance, shouldRefreshRoute, stepText, straightRoute } from "./routeGuide";

describe("routeGuide", () => {
  it("manevrayı Türkçe yazar", () => {
    expect(stepText({ maneuver: { type: "depart" }, name: "Öğretmenler Caddesi" })).toBe(
      "Öğretmenler Caddesi üzerinden yola çık",
    );
    expect(stepText({ maneuver: { type: "turn", modifier: "left" }, name: "Kızılırmak" })).toBe("sola dön, Kızılırmak");
    expect(stepText({ maneuver: { type: "arrive" } })).toBe("Kapıya vardın");
  });

  it("mesafe ve yedek çizgi kapıya gider", () => {
    expect(formatDistance(240)).toBe("240 m");
    const route = straightRoute({ lat: 39.90313, lng: 32.80286 }, { lat: 39.9055, lng: 32.8091 });
    expect(route.fallback).toBe(true);
    expect(route.coordinates).toHaveLength(2);
    expect(route.steps.at(-1)?.text).toBe("Kapıya vardın");
    expect(route.distanceM).toBeGreaterThan(100);
  });

  it("kısa yürüyüşte rota yenilenmez, uzaklaşınca yenilenir", () => {
    const start = { lat: 39.90313, lng: 32.80286 };
    expect(shouldRefreshRoute(start, null)).toBe(true);
    expect(shouldRefreshRoute({ lat: 39.9032, lng: 32.80286 }, start)).toBe(false);
    expect(shouldRefreshRoute({ lat: 39.9042, lng: 32.80286 }, start)).toBe(true);
  });
});
