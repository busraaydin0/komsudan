import { fail, ok } from "@/lib/http/response";
import { requireStaffAdmin } from "@/lib/auth/staff";
import { parseBody } from "@/lib/validation/parse";
import { reportStatusSchema } from "@/lib/validation/userControls.schema";
import { listProviderReports, updateProviderReport } from "@/lib/services/blockService";

export const dynamic = "force-dynamic";

/** Yönetim: hizmet veren şikâyetleri (açıklar önce). */
export async function GET(req: Request) {
  try {
    const user = await requireStaffAdmin(req);
    return ok({ reports: listProviderReports(user) });
  } catch (e) {
    return fail(e);
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireStaffAdmin(req);
    const body = await parseBody(req, reportStatusSchema);
    return ok({ reports: updateProviderReport(user, body.id, body.status) });
  } catch (e) {
    return fail(e);
  }
}
