import { fail, ok } from "@/lib/http/response";
import { enableSmsDeviceLock, requestDeviceLockSms } from "@/lib/auth/routeAccount";
import { deviceSmsSchema, parseBody } from "@/lib/validation/auth.schema";

export const dynamic = "force-dynamic";

/** Yüz/parmak izi olmayan cihaz: `{}` → kayıtlı numaraya kod; `{ code }` → cihazı SMS ile onayla. */
export async function POST(req: Request) {
  try {
    const body = await parseBody(req, deviceSmsSchema);
    if (body.code) return ok({ account: await enableSmsDeviceLock(body.code) });
    const sent = await requestDeviceLockSms();
    return ok({ sms: sent.sms, ...(sent.demoCode ? { demoCode: sent.demoCode } : {}) });
  } catch (e) {
    return fail(e);
  }
}
