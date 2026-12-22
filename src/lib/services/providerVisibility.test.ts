import { describe, expect, it } from "vitest";
import { addCalendarDaysIso, isoDateInIstanbul } from "@/lib/capacity/istanbul";
import { db } from "@/lib/db/client";
import { ApiError } from "@/lib/errors";
import { providersLive } from "./catalogService";
import { createOrder } from "./orderService";
import { getProviderPublic, getProviderSelf } from "./providerService";
import { requestOtp, verifyOtp } from "./authService";

async function login(phone: string) {
  const sent = requestOtp(phone);
  return (await verifyOtp(phone, sent.demoCode!, true)).user;
}

function orderInput(providerId: string) {
  const tomorrow = addCalendarDaysIso(isoDateInIstanbul(new Date()), 1);
  return {
    packageId: "katlama" as const,
    size: "kucuk" as const,
    addons: [],
    drop: "kapi" as const,
    note: "",
    pickup: { date: tomorrow, windowStart: "10:00", windowEnd: "12:00" },
    delivery: { date: addCalendarDaysIso(tomorrow, 2), windowStart: "10:00", windowEnd: "12:00" },
    providerId,
  };
}

function setProfile(id: string, sql: string) {
  db().prepare(`UPDATE provider_profiles SET ${sql} WHERE user_id = ?`).run(id);
}

function expectCode(fn: () => unknown, status: number, code: string) {
  try {
    fn();
    expect.fail(`${code} bekleniyordu`);
  } catch (e) {
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ status, code });
  }
}

describe("O6 / Prompt 13 veren görünürlüğü", () => {
  it("askıdaki veren herkese açık profilde 404; kendi panelinde görünür", () => {
    try {
      setProfile("leyla", "suspended = 1");
      expectCode(() => getProviderPublic("leyla"), 404, "NOT_FOUND");
      expect(getProviderSelf("leyla").id).toBe("leyla");
    } finally {
      setProfile("leyla", "suspended = 0");
    }
    expect(getProviderPublic("leyla").id).toBe("leyla");
  });

  it("duraklatılmış veren katalogda yok ve sipariş almaz (409 PROVIDER_PAUSED)", async () => {
    const customer = await login("5550006201");
    try {
      setProfile("leyla", "status = 'paused'");
      expect(providersLive().some((p) => p.id === "leyla")).toBe(false);
      expectCode(() => createOrder(orderInput("leyla"), customer.id), 409, "PROVIDER_PAUSED");
    } finally {
      setProfile("leyla", "status = 'active'");
    }
    expect(providersLive().some((p) => p.id === "leyla")).toBe(true);
  });

  it("doğrulaması reddedilen veren katalogda yok ve sipariş almaz (409)", async () => {
    const customer = await login("5550006202");
    const before = db()
      .prepare("SELECT verification_status AS v FROM provider_profiles WHERE user_id = 'leyla'")
      .get() as { v: string };
    try {
      setProfile("leyla", "verification_status = 'rejected'");
      expect(providersLive().some((p) => p.id === "leyla")).toBe(false);
      expectCode(() => createOrder(orderInput("leyla"), customer.id), 409, "PROVIDER_REJECTED");
    } finally {
      db().prepare("UPDATE provider_profiles SET verification_status = ? WHERE user_id = 'leyla'").run(before.v);
    }
  });
});
