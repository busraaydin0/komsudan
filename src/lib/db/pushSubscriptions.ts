import { db } from "./client";

export type PushSubscriptionRow = {
  endpoint: string;
  user_id: string;
  p256dh: string;
  auth: string;
  created_at: string;
};

export function upsertPushSubscription(input: {
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}) {
  db()
    .prepare(
      `INSERT INTO push_subscriptions (endpoint, user_id, p256dh, auth, created_at)
       VALUES (@endpoint, @user_id, @p256dh, @auth, @created_at)
       ON CONFLICT(endpoint) DO UPDATE SET
         user_id = excluded.user_id,
         p256dh = excluded.p256dh,
         auth = excluded.auth`,
    )
    .run({
      endpoint: input.endpoint,
      user_id: input.userId,
      p256dh: input.p256dh,
      auth: input.auth,
      created_at: new Date().toISOString(),
    });
}

export function listPushSubscriptions(userId: string): PushSubscriptionRow[] {
  return db()
    .prepare(`SELECT * FROM push_subscriptions WHERE user_id = ?`)
    .all(userId) as PushSubscriptionRow[];
}

export function deletePushSubscription(endpoint: string) {
  db().prepare(`DELETE FROM push_subscriptions WHERE endpoint = ?`).run(endpoint);
}

export function deletePushSubscriptionsForUser(userId: string) {
  db().prepare(`DELETE FROM push_subscriptions WHERE user_id = ?`).run(userId);
}
