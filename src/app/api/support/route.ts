import { fail, ok } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/middleware";
import { createSupportRequest, listMySupportRequests } from "@/lib/services/supportService";
import { ApiError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/** Kullanıcının kendi destek talepleri ve yönetim yanıtları. */
export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    return ok({ requests: listMySupportRequests(user) });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      throw new ApiError(400, "JSON bekleniyor.", "VALIDATION_ERROR");
    }
    return ok(createSupportRequest(user, raw), 201);
  } catch (e) {
    return fail(e);
  }
}
