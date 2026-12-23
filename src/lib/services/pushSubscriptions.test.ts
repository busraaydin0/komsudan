import { describe, expect, it } from "vitest";
import {
  deletePushSubscriptionsForUser,
  listPushSubscriptions,
  upsertPushSubscription,
} from "@/lib/db/pushSubscriptions";

describe("push aboneliği", () => {
  it("aynı uç nokta kullanıcıya yazılır ve hesap silinince kalkar", () => {
    upsertPushSubscription({
      userId: "elif",
      endpoint: "https://push.example/elif",
      p256dh: "p256dh-test-key",
      auth: "auth-test-key",
    });
    expect(listPushSubscriptions("elif").some((row) => row.endpoint === "https://push.example/elif")).toBe(true);
    deletePushSubscriptionsForUser("elif");
    expect(listPushSubscriptions("elif")).toEqual([]);
  });
});
