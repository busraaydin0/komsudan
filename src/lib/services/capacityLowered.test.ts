import { describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { listCapacityDays, upsertCapacitySettings } from "@/lib/db/providerCapacity";
import { planOrder, reserveOrderCapacity, scheduleLine } from "./capacityService";

const PROVIDER = "elif";
const NOW = new Date("2026-06-15T09:00:00+03:00"); // Pazartesi
const TODAY = "2026-06-15";

function setHalfUnits(half: number) {
  upsertCapacitySettings({
    providerId: PROVIDER,
    halfUnitsPerDay: half,
    workingDays: [1, 2, 3, 4, 5, 6, 7],
    maxUnitsPerOrder: 10,
    expressQuota: 0,
  });
}

function line(machineUnits: number) {
  return scheduleLine({ packageId: "yikama", machineUnits, addons: [], pickupDate: TODAY });
}

describe("kapasite düşürülünce plan ve rezerv aynı sınırı kullanır (01-Y3)", () => {
  it("8 → 4 düşürülünce büyük sipariş CAPACITY_CONFLICT vermez, sonraki güne kayar", () => {
    db().prepare(`DELETE FROM provider_capacity_days WHERE provider_id = ?`).run(PROVIDER);
    setHalfUnits(8);
    const first = db().transaction(() => reserveOrderCapacity(PROVIDER, line(1), NOW))();
    const firstDay = first.allocations[0]!.date;
    expect(listCapacityDays(PROVIDER, firstDay, firstDay)[0]).toMatchObject({ maxUnits: 8, usedUnits: 1 });

    setHalfUnits(4);
    const plan = planOrder(PROVIDER, line(4), NOW);
    expect(plan).not.toBeNull();
    // Eski gün satırında 1 birim dolu: 4 birimlik iş artık o güne sığmaz.
    expect(plan!.allocations.some((a) => a.date === firstDay && a.units === 4)).toBe(false);

    const second = db().transaction(() => reserveOrderCapacity(PROVIDER, line(4), NOW))();
    expect(second.allocations.reduce((s, a) => s + a.units, 0)).toBe(4);
  });
});
