import { getProfile } from "@/lib/db/providers";
import { ApiError } from "@/lib/errors";
import type { AuthUser } from "@/lib/auth/types";
import type { Provider } from "@/lib/types";
import { getProvider } from "@/lib/services/catalogService";
import { getProviderPublic } from "@/lib/services/providerService";

export type MyProviderSuspension = {
  suspended: boolean;
  suspendedReason: string | null;
  suspendedAt: string | null;
};

/**
 * Verenin kendi kartı. Katalog (`/api/catalog`) oturumdaki kullanıcının kartını K-011 gereği
 * listeden çıkarır; masa kendi kartını buradan alır (fiyat ızgarası + kapasite dahil).
 */
export function getMyProviderView(user: AuthUser): {
  provider: ReturnType<typeof getProviderPublic>;
  card: Provider | null;
} & MyProviderSuspension {
  const provider = getProviderPublic(user.id);
  const row = getProfile(user.id);
  if (!row) throw new ApiError(404, "Hizmet veren bulunamadı.", "NOT_FOUND");
  return {
    provider,
    card: getProvider(user.id) ?? null,
    suspended: Boolean(row.suspended),
    suspendedReason: row.suspended ? row.suspended_reason : null,
    suspendedAt: row.suspended ? row.suspended_at : null,
  };
}
