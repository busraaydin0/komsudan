import { fail, ok } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/middleware";
import { parseBody } from "@/lib/validation/parse";
import { pushSubscribeSchema } from "@/lib/validation/push.schema";
import { savePushSubscription } from "@/lib/services/pushService";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const body = await parseBody(req, pushSubscribeSchema);
    return ok(savePushSubscription(user, body));
  } catch (e) {
    return fail(e);
  }
}
