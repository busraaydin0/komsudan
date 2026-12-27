import { describe, expect, it } from "vitest";
import { isAllowedPushEndpoint, pushSubscribeSchema } from "./push.schema";

describe("push uç noktası (SSRF)", () => {
  it("gerçek push servisleri kabul", () => {
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    expect(isAllowedPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/x")).toBe(true);
    expect(isAllowedPushEndpoint("https://web.push.apple.com/QH")).toBe(true);
    expect(isAllowedPushEndpoint("https://wns2-db5p.notify.windows.com/w/?token=1")).toBe(true);
  });

  it("iç ağ, metadata, http ve benzer adlı hostlar red", () => {
    expect(isAllowedPushEndpoint("http://fcm.googleapis.com/x")).toBe(false);
    expect(isAllowedPushEndpoint("https://169.254.169.254/latest/meta-data")).toBe(false);
    expect(isAllowedPushEndpoint("https://localhost:3000/api/me")).toBe(false);
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com.evil.test/x")).toBe(false);
    expect(isAllowedPushEndpoint("https://evilpush.apple.com.test/x")).toBe(false);
    expect(isAllowedPushEndpoint("https://user:pw@fcm.googleapis.com/x")).toBe(false);
    expect(isAllowedPushEndpoint("https://fcm.googleapis.com:8443/x")).toBe(false);
    const parsed = pushSubscribeSchema.safeParse({
      endpoint: "https://internal.example/x",
      keys: { p256dh: "p256dh-key", auth: "auth-key1" },
    });
    expect(parsed.success).toBe(false);
  });
});
