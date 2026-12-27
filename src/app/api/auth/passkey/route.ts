import { fail } from "@/lib/http/response";
import { enablePasskey } from "@/lib/auth/routeAccount";
import { parseBody, passkeyBodySchema } from "@/lib/validation/auth.schema";

export const dynamic = "force-dynamic";

/**
 * Cihaz kilidi kaydı (onboarding adımı). Pilotta bu bir kimlik doğrulama faktörü DEĞİLDİR: sunucu
 * WebAuthn imzası doğrulamaz, yalnız kimlik bilgisinin kimliğini (credential id) kaydeder. Giriş OTP ile
 * yapılır. Eski "assert" dalı (kimlik eşitliğiyle sahte doğrulama) kaldırıldı; gerçek WebAuthn
 * (sunucu challenge + public key + imza doğrulaması) yol haritasında.
 */
export async function POST(req: Request) {
  try {
    const body = await parseBody(req, passkeyBodySchema);
    const account = await enablePasskey(body.credentialId ?? "");
    return Response.json({ account });
  } catch (e) {
    return fail(e);
  }
}
