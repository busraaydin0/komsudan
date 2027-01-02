import { describe, expect, it } from "vitest";
import { doorPanelMaxRatio, visualViewportBox } from "./visualViewportBox";

describe("görünen ekran kutusu", () => {
  it("visualViewport yoksa pencere yüksekliğini kullanır", () => {
    expect(visualViewportBox({ innerHeight: 844 })).toEqual({ top: 0, height: 844 });
  });

  it("klavye açılınca görünen yüksekliği ve kaymayı alır", () => {
    expect(visualViewportBox({ innerHeight: 844, visualHeight: 480, offsetTop: 12 })).toEqual({
      top: 12,
      height: 480,
    });
  });

  it("kısa ekranda kod paneli daha yüksek açılır", () => {
    expect(doorPanelMaxRatio(844)).toBe(0.4);
    expect(doorPanelMaxRatio(480)).toBe(0.72);
  });
});
