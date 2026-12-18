import { describe, expect, it } from "vitest";
import { maskPhone } from "./phone";

describe("maskPhone", () => {
  it("logda numaranın ortasını gizler", () => {
    expect(maskPhone("5321100001")).toBe("532***0001");
    expect(maskPhone("12")).toBe("***");
  });
});
