import { fail, ok } from "@/lib/http/response";
import { requireAuth } from "@/lib/auth/middleware";
import { setAuthCookies } from "@/lib/auth/cookies";
import { toAccount } from "@/lib/auth/types";
import { parseBody } from "@/lib/validation/parse";
import { phoneChangeVerifySchema } from "@/lib/validation/userControls.schema";
import { confirmPhoneChange } from "@/lib/services/authService";
import { assertOtpVerifyRate } from "@/lib/http/rateLimit";

export const dynamic = "force-dynamic";

/** Kod doğruysa numara değişir; diğer cihazlardaki oturumlar kapanır, bu cihaza yeni oturum. */
export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    assertOtpVerifyRate(req);
    const body = await parseBody(req, phoneChangeVerifySchema);
    const tokens = await confirmPhoneChange(user, body.phone, body.code);
    await setAuthCookies(tokens);
    return ok({ account: toAccount(tokens.user) });
  } catch (e) {
    return fail(e);
  }
}
