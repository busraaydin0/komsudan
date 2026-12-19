import { describe, expect, it } from "vitest";
import { checkCapacityForm, parseMachines } from "./capacityForm";

describe("kapasite formu (04-Y6/Y7/Y8)", () => {
  it("ham metin: boş alan sessizce 0 olmaz", () => {
    expect(parseMachines("")).toBeNull();
    expect(parseMachines("2,5")).toBe(2.5);
    expect(parseMachines("05")).toBe(5);
    expect(parseMachines("1.3")).toBeNull();
  });

  it("günlük makine silinip yazılırken acil kontenjan düşmez, yalnız hata gösterilir", () => {
    const typing = checkCapacityForm({ machinesText: "", quotaText: "1", express: true });
    expect(typing.dailyError).toBeTruthy();
    expect(typing.expressQuota).toBe(2);
    const done = checkCapacityForm({ machinesText: "5", quotaText: "1", express: true });
    expect(done).toMatchObject({ dailyError: null, quotaError: null, halfUnitsPerDay: 10, expressQuota: 2, normalLeftMachines: 4 });
  });

  it("acil ≤ günlük − ½ makine; acil kapalıysa kontenjan 0", () => {
    expect(checkCapacityForm({ machinesText: "1", quotaText: "1", express: true }).quotaError).toMatch(/tamamı/);
    expect(checkCapacityForm({ machinesText: "1", quotaText: "2", express: true }).quotaError).toMatch(/aşamaz/);
    expect(checkCapacityForm({ machinesText: "1", quotaText: "0,5", express: true }).quotaError).toBeNull();
    expect(checkCapacityForm({ machinesText: "1", quotaText: "0", express: true }).quotaError).toMatch(/en az/);
    const off = checkCapacityForm({ machinesText: "3", quotaText: "2", express: false });
    expect(off).toMatchObject({ quotaError: null, expressQuota: 0, normalLeftMachines: 3 });
  });

  it("aralık dışı", () => {
    expect(checkCapacityForm({ machinesText: "0,5", quotaText: "", express: false }).dailyError).toMatch(/en az 1/);
    expect(checkCapacityForm({ machinesText: "15", quotaText: "", express: false }).dailyError).toMatch(/en fazla 12/);
  });
});
