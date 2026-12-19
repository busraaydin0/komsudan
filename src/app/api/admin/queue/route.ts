import { fail, ok } from "@/lib/http/response";
import { requireStaffAdmin } from "@/lib/auth/staff";
import { getAdminDecisionQueue } from "@/lib/services/adminService";

export const dynamic = "force-dynamic";

/** Süper admin: bekleyen kodsuz teslim talepleri + açık itirazlar (service_admin → 403). */
export async function GET(req: Request) {
  try {
    const user = await requireStaffAdmin(req);
    return ok(getAdminDecisionQueue(user));
  } catch (e) {
    return fail(e);
  }
}
