import { describe, expect, it } from "vitest";
import { readTheme, setTheme } from "./theme";

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

describe("theme", () => {
  it("varsayılan açık, koyu seçilince koyu kalır", () => {
    const store = memory();
    expect(readTheme(store)).toBe("light");
    setTheme("dark", store);
    expect(readTheme(store)).toBe("dark");
    setTheme("light", store);
    expect(readTheme(store)).toBe("light");
  });
});
