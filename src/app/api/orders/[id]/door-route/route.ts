import { fail, ok } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/middleware";
import { parseBody } from "@/lib/validation/parse";
import { doorRouteSchema } from "@/lib/validation/doorRoute.schema";
import { buildDoorRoute } from "@/lib/services/doorRouteService";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, ctx: Ctx) {
  try {
    const user = await requireAuth(req);
    const { id } = await ctx.params;
    const body = await parseBody(req, doorRouteSchema);
    const route = await buildDoorRoute(user, id, body);
    return ok({ route });
  } catch (e) {
    return fail(e);
  }
}
