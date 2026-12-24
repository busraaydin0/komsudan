import { fail, ok } from "@/lib/http/response";
import { requireStaffAdmin } from "@/lib/auth/staff";
import { ApiError } from "@/lib/errors";
import { respondToSupportRequest } from "@/lib/services/supportService";

export const dynamic = "force-dynamic";

/** Yönetim: destek talebine yanıt ver ve/veya kapat. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireStaffAdmin(req);
    const { id } = await ctx.params;
    let raw: unknown;
    try {
      raw = await req.json();
    } catch {
      throw new ApiError(400, "JSON bekleniyor.", "VALIDATION_ERROR");
    }
    return ok({ request: respondToSupportRequest(user, id, raw) });
  } catch (e) {
    return fail(e);
  }
}
