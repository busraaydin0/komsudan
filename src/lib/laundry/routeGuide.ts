export type RouteStep = {
  text: string;
  distanceM: number;
};

export type DoorRoute = {
  distanceM: number;
  durationS: number;
  coordinates: [number, number][];
  steps: RouteStep[];
  fallback: boolean;
};

type OsrmStep = {
  distance?: number;
  name?: string;
  maneuver?: { type?: string; modifier?: string };
};

const TURN: Record<string, string> = {
  left: "sola dön",
  right: "sağa dön",
  "slight left": "hafif sola dön",
  "slight right": "hafif sağa dön",
  "sharp left": "keskin sola dön",
  "sharp right": "keskin sağa dön",
  straight: "düz devam et",
  uturn: "geri dön",
};

export function stepText(step: OsrmStep): string {
  const road = step.name?.trim();
  const type = step.maneuver?.type ?? "";
  const modifier = step.maneuver?.modifier ?? "";
  if (type === "depart") return road ? `${road} üzerinden yola çık` : "Yola çık";
  if (type === "arrive") return "Kapıya vardın";
  if (type === "roundabout" || type === "rotary") return road ? `Dönel kavşaktan ${road} yönüne çık` : "Dönel kavşağa gir";
  const turn = TURN[modifier] ?? "devam et";
  return road ? `${turn}, ${road}` : turn;
}

export function stepsFromOsrm(steps: OsrmStep[]): RouteStep[] {
  return steps
    .map((step) => ({ text: stepText(step), distanceM: Math.round(step.distance ?? 0) }))
    .filter((step) => step.text);
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.max(1, Math.round(meters))} m`;
  return `${(meters / 1000).toFixed(1).replace(".", ",")} km`;
}

export function formatDuration(seconds: number): string {
  const min = Math.max(1, Math.round(seconds / 60));
  return `${min} dk`;
}

export function straightRoute(
  from: { lat: number; lng: number },
  to: { lat: number; lng: number },
): DoorRoute {
  const coordinates: [number, number][] = [
    [from.lng, from.lat],
    [to.lng, to.lat],
  ];
  const distanceM = haversineM(from, to);
  return {
    distanceM,
    durationS: Math.round(distanceM / 1.3),
    coordinates,
    steps: [
      { text: "Kapıya doğru yürü", distanceM },
      { text: "Kapıya vardın", distanceM: 0 },
    ],
    fallback: true,
  };
}

function haversineM(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * r * Math.asin(Math.min(1, Math.sqrt(h))));
}
