import { fail, ok } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/middleware";
import { parseBody } from "@/lib/validation/parse";
import { providerReportSchema } from "@/lib/validation/userControls.schema";
import { reportProvider } from "@/lib/services/blockService";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const body = await parseBody(req, providerReportSchema);
    return ok({ report: reportProvider(user, body.providerId, body) }, 201);
  } catch (e) {
    return fail(e);
  }
}
