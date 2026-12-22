import { fail, ok } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/middleware";
import { parseBody } from "@/lib/validation/parse";
import { providerIdSchema } from "@/lib/validation/userControls.schema";
import { blockProvider, listMyBlocks, unblockProvider } from "@/lib/services/blockService";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    return ok({ blocks: listMyBlocks(user) });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const body = await parseBody(req, providerIdSchema);
    return ok({ blocks: blockProvider(user, body.providerId) });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await requireAuth(req);
    const body = await parseBody(req, providerIdSchema);
    return ok({ blocks: unblockProvider(user, body.providerId) });
  } catch (e) {
    return fail(e);
  }
}
