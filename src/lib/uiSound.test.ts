import { describe, expect, it } from "vitest";
import { KEY_CLICK, NOTICE_TONES, TAP_CLICK, setSoundsEnabled, soundsEnabled } from "./uiSound";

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

  it("uygulama içi ses kısa tık, bildirim uzun zildir", () => {
    const noticeEnd = Math.max(...NOTICE_TONES.map((t) => t.at + t.dur));
    expect(TAP_CLICK.dur).toBeLessThan(0.04);
    expect(KEY_CLICK.dur).toBeLessThan(TAP_CLICK.dur);
    expect(NOTICE_TONES.length).toBeGreaterThan(1);
    expect(noticeEnd).toBeGreaterThan(0.5);
    expect(TAP_CLICK.gain).toBeGreaterThan(0.2);
    expect(NOTICE_TONES[0]!.gain).toBeGreaterThan(0.2);
  });
});
