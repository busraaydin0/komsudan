import { fail, ok } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/middleware";
import { pushPublicKey } from "@/lib/services/pushService";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    await requireAuth(req);
    return ok(pushPublicKey());
  } catch (e) {
    return fail(e);
  }
}
