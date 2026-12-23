import { describe, expect, it } from "vitest";
import { KEY_TONES, NOTICE_TONES, TAP_TONES, setSoundsEnabled, soundsEnabled } from "./uiSound";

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

  it("bildirim çanı tıklamadan uzun ve çok notalıdır", () => {
    const tapEnd = Math.max(...TAP_TONES.map((t) => t.at + t.dur));
    const keyEnd = Math.max(...KEY_TONES.map((t) => t.at + t.dur));
    const noticeEnd = Math.max(...NOTICE_TONES.map((t) => t.at + t.dur));
    expect(TAP_TONES).toHaveLength(1);
    expect(KEY_TONES).toHaveLength(1);
    expect(NOTICE_TONES.length).toBeGreaterThan(1);
    expect(tapEnd).toBeLessThan(0.06);
    expect(keyEnd).toBeLessThan(tapEnd);
    expect(noticeEnd).toBeGreaterThan(0.3);
    expect(TAP_TONES[0]!.gain).toBeGreaterThan(0.2);
    expect(NOTICE_TONES[0]!.gain).toBeGreaterThan(0.2);
    expect(NOTICE_TONES.map((t) => t.freq).join(",")).not.toBe(String(TAP_TONES[0]!.freq));
  });
});
