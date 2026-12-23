import { describe, expect, it } from "vitest";
import { setSoundsEnabled, soundsEnabled } from "./uiSound";

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe("uiSound", () => {
  it("ses varsayılan açık, kapatılınca kapalı kalır", () => {
    const store = memory();
    expect(soundsEnabled(store)).toBe(true);
    setSoundsEnabled(false, store);
    expect(soundsEnabled(store)).toBe(false);
    setSoundsEnabled(true, store);
    expect(soundsEnabled(store)).toBe(true);
  });
});
