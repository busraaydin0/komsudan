import { fail, ok } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/middleware";
import { parseBody } from "@/lib/validation/parse";
import { phoneChangeRequestSchema } from "@/lib/validation/userControls.schema";
import { requestPhoneChange } from "@/lib/services/authService";
import { assertOtpRequestRate, assertRateLimit } from "@/lib/http/rateLimit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    assertOtpRequestRate(req);
    // "Bu numara başka hesapta" yanıtı numara taramasına dönmesin: kullanıcı başına saatte 10.
    assertRateLimit(`phone-change:${user.id}`, 10, 3_600_000);
    const body = await parseBody(req, phoneChangeRequestSchema);
    const sent = requestPhoneChange(user, body.phone);
    return ok({ phone: sent.phone, sms: sent.sms, demoCode: sent.demoCode ?? "" });
  } catch (e) {
    return fail(e);
  }
}
