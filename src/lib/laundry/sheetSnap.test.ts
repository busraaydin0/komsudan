import { describe, expect, it } from "vitest";
import { sheetHeightPx, sheetSnapAfterDrag } from "./sheetSnap";

describe("sheetSnapAfterDrag", () => {
  it("aşağı sürükleyince bir kademe iner", () => {
    expect(sheetSnapAfterDrag("tall", -40)).toBe("mid");
    expect(sheetSnapAfterDrag("mid", -40)).toBe("low");
    expect(sheetSnapAfterDrag("low", -40)).toBe("low");
  });

  it("yukarı sürükleyince bir kademe çıkar", () => {
    expect(sheetSnapAfterDrag("low", 40)).toBe("mid");
    expect(sheetSnapAfterDrag("mid", 40)).toBe("tall");
    expect(sheetSnapAfterDrag("tall", 40)).toBe("tall");
  });

  it("kısa dokunuş açık ile orta arasında değişir", () => {
    expect(sheetSnapAfterDrag("tall", 4)).toBe("mid");
    expect(sheetSnapAfterDrag("mid", -3)).toBe("tall");
    expect(sheetSnapAfterDrag("low", 2)).toBe("tall");
  });
});

describe("sheetHeightPx", () => {
  it("kademe yüksekliklerini verir", () => {
    expect(sheetHeightPx("tall", 800, 640)).toBe(640);
    expect(sheetHeightPx("mid", 800, 640)).toBe(304);
    expect(sheetHeightPx("low", 800, 640)).toBe(72);
  });
});
