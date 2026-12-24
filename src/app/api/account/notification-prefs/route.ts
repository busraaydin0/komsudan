import { fail, ok } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/middleware";
import { parseBody } from "@/lib/validation/parse";
import { notificationPrefsSchema } from "@/lib/validation/userControls.schema";
import { getNotificationPrefs, updateNotificationPrefs } from "@/lib/services/notificationPrefsService";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    return ok({ prefs: getNotificationPrefs(user.id) });
  } catch (e) {
    return fail(e);
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireAuth(req);
    const body = await parseBody(req, notificationPrefsSchema);
    return ok({ prefs: updateNotificationPrefs(user, body) });
  } catch (e) {
    return fail(e);
  }
}
