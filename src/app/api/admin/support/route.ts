import { fail, ok } from "@/lib/http/response";
import { requireStaffAdmin } from "@/lib/auth/staff";
import { listSupportRequestsForStaff } from "@/lib/services/supportService";

export const dynamic = "force-dynamic";

/** Yönetim: son destek talepleri (yalnız staff). */
export async function GET(req: Request) {
  try {
    const user = await requireStaffAdmin(req);
    return ok({ requests: listSupportRequestsForStaff(user) });
  } catch (e) {
    return fail(e);
  }
}
