import { fail, ok } from "@/lib/http/response";
import { requireStaffAdmin } from "@/lib/auth/staff";
import { readJson } from "@/lib/validation/parse";
import { respondToSupportRequest } from "@/lib/services/supportService";

export const dynamic = "force-dynamic";

/** Yönetim: destek talebine yanıt ver ve/veya kapat. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireStaffAdmin(req);
    const { id } = await ctx.params;
    const raw = await readJson(req);
    return ok({ request: respondToSupportRequest(user, id, raw) });
  } catch (e) {
    return fail(e);
  }
}
