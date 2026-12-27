import { sendNotification, setVapidDetails } from "web-push";
import { logger } from "@/lib/logger";
import type { AuthUser } from "@/lib/auth/types";
import { ApiError } from "@/lib/errors";
import {
  deletePushSubscription,
  listPushSubscriptions,
  upsertPushSubscription,
} from "@/lib/db/pushSubscriptions";
import { vapidPrivateKey, vapidPublicKey, vapidSubject } from "@/lib/push/vapid";
import { isAllowedPushEndpoint } from "@/lib/validation/push.schema";

export function pushPublicKey() {
  const key = vapidPublicKey();
  if (!key) throw new ApiError(503, "Telefon bildirimi bu sunucuda kapalı.", "PUSH_DISABLED");
  return { publicKey: key };
}

export function savePushSubscription(
  user: AuthUser,
  input: { endpoint: string; keys: { p256dh: string; auth: string } },
) {
  if (!isAllowedPushEndpoint(input.endpoint)) {
    throw new ApiError(400, "Bildirim adresi desteklenen bir push servisine ait değil.", "VALIDATION_ERROR");
  }
  upsertPushSubscription({
    userId: user.id,
    endpoint: input.endpoint,
    p256dh: input.keys.p256dh,
    auth: input.keys.auth,
  });
  return { saved: true as const };
}

/** Bildirim satırı yazıldıktan sonra telefona düşer. Push hatası siparişi bozmaz. */
export async function sendPushToUser(
  userId: string,
  payload: { title: string; body: string; tag?: string; url?: string },
) {
  const publicKey = vapidPublicKey();
  const privateKey = vapidPrivateKey();
  if (!publicKey || !privateKey) return;
  setVapidDetails(vapidSubject(), publicKey, privateKey);
  const body = JSON.stringify({
    title: payload.title,
    body: payload.body,
    tag: payload.tag ?? "komsudan",
    url: payload.url ?? "/",
  });
  for (const row of listPushSubscriptions(userId)) {
    // Kural öncesi kaydedilmiş satırlar da sunucuyu keyfi adrese istek atmaya zorlayamasın (SSRF).
    if (!isAllowedPushEndpoint(row.endpoint)) {
      deletePushSubscription(row.endpoint);
      continue;
    }
    try {
      await sendNotification(
        { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
        body,
      );
    } catch (err) {
      const status = typeof err === "object" && err && "statusCode" in err ? Number(err.statusCode) : 0;
      if (status === 404 || status === 410) deletePushSubscription(row.endpoint);
      else logger.warn({ err, userId }, "Telefon bildirimi gönderilemedi.");
    }
  }
}
