import { fail, ok } from "@/lib/http/response";
import { parseBody, phoneSchema } from "@/lib/validation/auth.schema";
import { requestOtp } from "@/lib/services/authService";
import { assertOtpRequestRate } from "@/lib/http/rateLimit";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    assertOtpRequestRate(req);
    const body = await parseBody(req, phoneSchema);
    const result = requestOtp(body.phone);
    return ok({
      expiresAt: result.expiresAt,
      sms: result.sms,
      ...(result.demoCode ? { demoCode: result.demoCode } : {}),
    });
  } catch (e) {
    return fail(e);
  }
}
