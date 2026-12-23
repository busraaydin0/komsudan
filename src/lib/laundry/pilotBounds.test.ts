import { describe, expect, it } from "vitest";
import { isInsidePilotBounds, PILOT_AREA } from "./pilot";

describe("isInsidePilotBounds", () => {
  it("Çukurambar merkezi harita sınırının içindedir", () => {
    expect(isInsidePilotBounds(PILOT_AREA.center)).toBe(true);
  });

  it("pilot dışındaki nokta dışarıdadır", () => {
    expect(isInsidePilotBounds({ lng: 32.85, lat: 39.92 })).toBe(false);
  });
});
