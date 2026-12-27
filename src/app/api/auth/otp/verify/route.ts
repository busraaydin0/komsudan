import { fail, ok } from "@/lib/http/response";
import { parseBody, otpVerifySchema } from "@/lib/validation/auth.schema";
import { verifyOtp } from "@/lib/services/authService";
import { setAuthCookies } from "@/lib/auth/cookies";
import { publicUser } from "@/lib/auth/types";
import { assertOtpVerifyRate } from "@/lib/http/rateLimit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    assertOtpVerifyRate(req);
    const body = await parseBody(req, otpVerifySchema);
    const tokens = await verifyOtp(body.phone, body.code, body.acceptTerms === true);
    await setAuthCookies(tokens);
    return ok({
      user: publicUser(tokens.user),
      // Token'lar yalnız HttpOnly çerezde: JSON gövdesine yazılırsa sayfadaki bir XSS onları okuyabilirdi.
      accessExpiresIn: tokens.accessExpiresIn,
    });
  } catch (e) {
    return fail(e);
  }
}
