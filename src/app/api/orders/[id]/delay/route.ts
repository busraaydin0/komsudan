import { fail, ok } from "@/lib/http/response";
import { parseBody } from "@/lib/validation/parse";
import { requireAuth } from "@/lib/auth/middleware";
import { delayOrder } from "@/lib/services/delayOrderService";
import { z } from "zod";

export const dynamic = "force-dynamic";

const delaySchema = z.object({
  reason: z.string("Erteleme gerekçesi gerekli.").trim().min(3, "Erteleme gerekçesi en az 3 karakter.").max(500, "Erteleme gerekçesi en fazla 500 karakter."),
  extendHours: z.number().int().min(24, "Erteleme en az 24 saat.").max(72, "Erteleme en fazla 72 saat."),
});

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(req);
    const { id } = await ctx.params;
    const body = await parseBody(req, delaySchema);
    delayOrder(user, id, body.reason, body.extendHours);
    return ok({ orderId: id });
  } catch (e) {
    return fail(e);
  }
}
