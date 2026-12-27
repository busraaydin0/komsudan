import { fail, ok } from "@/lib/http/response";
import { enableSmsDeviceLock, requestDeviceLockSms } from "@/lib/auth/routeAccount";
import { deviceSmsSchema, parseBody } from "@/lib/validation/auth.schema";
import { assertOtpRequestRate, assertOtpVerifyRate } from "@/lib/http/rateLimit";

export const dynamic = "force-dynamic";

/**
 * Yüz/parmak izi olmayan cihaz: `{}` → girişte yeni doğrulandıysa `{ account }` (cihaz onaylandı),
 * değilse kayıtlı numaraya kod (`{ sms, resendInSec }`); `{ code }` → cihazı SMS ile onayla.
 */
export async function POST(req: Request) {
  try {
    const body = await parseBody(req, deviceSmsSchema);
    if (body.code) assertOtpVerifyRate(req);
    else assertOtpRequestRate(req);
    if (body.code) return ok({ account: await enableSmsDeviceLock(body.code) });
    return ok(await requestDeviceLockSms());
  } catch (e) {
    return fail(e);
  }
}
