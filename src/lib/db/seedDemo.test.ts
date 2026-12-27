import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "./client";
import { getOrderRow } from "./orders";
import { getAppointment } from "./appointments";
import { getSizePrice } from "./providerPrices";
import { pickExpressDemoWindows, seedDemoScenario, DEMO_CUSTOMER_ID } from "./seedDemo";
import { getOrderFor } from "@/lib/services/orderService";
import { loadUser } from "@/lib/services/authService";

const SLOTS = [1, 2, 3, 4, 5, 6].map((d) => ({ day_of_week: d, start_time: "08:00", end_time: "20:00" }));
const DAYS = [1, 2, 3, 4, 5, 6];

afterEach(() => vi.useRealTimers());

describe("demo seed now'a göre", () => {
  it("acil pencere: bugün ≥ 75 dk sonraki ilk pencere, teslim ≤ +24 sa", () => {
    const w = pickExpressDemoWindows(SLOTS, DAYS, new Date("2026-06-15T09:00:00+03:00"));
    expect(w?.pickup).toEqual({ date: "2026-06-15", start: "12:00", end: "14:00" });
    expect(w?.delivery.date).toBe("2026-06-16");
    expect(w!.delivery.end <= "12:00").toBe(true);
  });

  it("akşam pencere kalmadıysa acil seed edilmez", () => {
    expect(pickExpressDemoWindows(SLOTS, DAYS, new Date("2026-06-15T17:30:00+03:00"))).toBeNull();
  });

  it("bekleyen +6 sa; kabul edilende alım kodu görünür; kodlar gerçekçi", () => {
    vi.useFakeTimers({ now: new Date("2026-06-15T09:00:00+03:00") });
    seedDemoScenario();
    const pending = getOrderRow("demo-live-pending")!;
    expect(Date.parse(pending.respond_by!) - Date.now()).toBe(6 * 3_600_000);

    // Seed tutarı vitrin fiyatıyla aynı; kabul edilen siparişin 2 saatlik penceresi şu an başlar.
    expect(pending.total).toBe(getSizePrice("elif", "yikama", "buyuk"));
    expect(getAppointment("demo-live-accepted", "pickup")).toMatchObject({
      date: "2026-06-15",
      window_start: "09:00",
      window_end: "11:00",
    });

    const customer = loadUser(DEMO_CUSTOMER_ID)!;
    expect(getOrderFor(customer, "demo-live-accepted").pickupHandoffCode).toBe("1234");

    const express = getOrderRow("demo-live-express")!;
    expect(express.express).toBe(1);
    expect(Date.parse(express.respond_by!)).toBeGreaterThan(Date.now());

    const codes = db()
      .prepare(`SELECT public_code AS c FROM orders WHERE id LIKE 'demo-live-%'`)
      .all() as { c: string }[];
    expect(codes.length).toBeGreaterThanOrEqual(7);
    for (const { c } of codes) expect(c).toMatch(/^KL-[A-Z0-9]{4}$/);
    expect(codes.map((x) => x.c)).not.toContain("KL-EADY");
    // Oluşturma zamanları gelecekte değil.
    const future = db()
      .prepare(`SELECT COUNT(*) AS n FROM orders WHERE id LIKE 'demo-live-%' AND created_at > ?`)
      .get(new Date().toISOString()) as { n: number };
    expect(future.n).toBe(0);
  });
});
