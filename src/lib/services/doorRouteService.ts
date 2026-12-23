import { ApiError } from "@/lib/errors";
import type { AuthUser } from "@/lib/auth/types";
import { customerDoorForProvider } from "@/lib/services/orderService";
import {
  stepsFromOsrm,
  straightRoute,
  type DoorRoute,
} from "@/lib/laundry/routeGuide";
import type { LngLat } from "@/lib/types";

type OsrmResponse = {
  code?: string;
  routes?: {
    distance?: number;
    duration?: number;
    geometry?: { coordinates?: [number, number][] };
    legs?: { steps?: { distance?: number; name?: string; maneuver?: { type?: string; modifier?: string } }[] }[];
  }[];
};

export async function buildDoorRoute(user: AuthUser, orderId: string, from: LngLat): Promise<DoorRoute> {
  if (!Number.isFinite(from.lat) || !Number.isFinite(from.lng)) {
    throw new ApiError(400, "Konum alınamadı.", "VALIDATION_ERROR");
  }
  const to = customerDoorForProvider(user, orderId);
  const url =
    `https://router.project-osrm.org/route/v1/foot/` +
    `${from.lng},${from.lat};${to.lng},${to.lat}` +
    `?overview=full&geometries=geojson&steps=true`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return straightRoute(from, to);
    const body = (await res.json()) as OsrmResponse;
    const route = body.routes?.[0];
    const coordinates = route?.geometry?.coordinates;
    if (body.code !== "Ok" || !route || !coordinates?.length) return straightRoute(from, to);
    const steps = stepsFromOsrm(route.legs?.flatMap((leg) => leg.steps ?? []) ?? []);
    return {
      distanceM: Math.round(route.distance ?? 0),
      durationS: Math.round(route.duration ?? 0),
      coordinates,
      steps: steps.length ? steps : straightRoute(from, to).steps,
      fallback: false,
    };
  } catch {
    return straightRoute(from, to);
  }
}
