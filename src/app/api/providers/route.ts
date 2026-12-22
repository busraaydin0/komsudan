import type { NextRequest } from "next/server";
import { fail, ok } from "@/lib/http/response";
import { parseValue } from "@/lib/validation/parse";
import { nearbyQuerySchema } from "@/lib/validation/provider.schema";
import { listNearby } from "@/lib/services/providerService";
import { getAuth } from "@/lib/auth/middleware";

export const dynamic = "force-dynamic";

function nearbyQuery(req: NextRequest) {
  const latRaw = req.nextUrl.searchParams.get("lat");
  const lngRaw = req.nextUrl.searchParams.get("lng");
  const radiusRaw = req.nextUrl.searchParams.get("radius");
  const parsed = parseValue(
    {
      lat: latRaw == null || latRaw === "" ? undefined : Number(latRaw),
      lng: lngRaw == null || lngRaw === "" ? undefined : Number(lngRaw),
      radius: radiusRaw == null || radiusRaw === "" ? undefined : Number(radiusRaw),
    },
    nearbyQuerySchema,
  );
  return {
    lat: parsed.lat,
    lng: parsed.lng,
    radius: parsed.radius,
  };
}

export async function GET(req: NextRequest) {
  try {
    const viewer = await getAuth(req);
    return ok({ providers: listNearby(nearbyQuery(req), viewer?.id) });
  } catch (e) {
    return fail(e);
  }
}
