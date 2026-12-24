"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Map as MaplibreMap } from "maplibre-gl";
import { acquireLocation } from "@/lib/permissions";
import { fetchDoorRoute } from "@/lib/api";
import { formatDistance, formatDuration, type DoorRoute } from "@/lib/laundry/routeGuide";
import { useBackClose } from "@/lib/useBackClose";

const STYLE = "https://tiles.openfreemap.org/styles/liberty";

export function DoorRouteSheet({
  orderId,
  title,
  onClose,
}: {
  orderId: string;
  title: string;
  onClose: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MaplibreMap | null>(null);
  const [route, setRoute] = useState<DoorRoute | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(true);
  useBackClose(true, onClose);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const loc = await acquireLocation();
      if (cancelled) return;
      if (loc.status !== "ok") {
        setErr("Konum izni olmadan yol tarifi açılamaz. İzni Hesap’tan aç.");
        setBusy(false);
        return;
      }
      try {
        const next = await fetchDoorRoute(orderId, loc.loc);
        if (!cancelled) setRoute(next);
      } catch (e) {
        if (!cancelled) setErr(e instanceof Error ? e.message : "Yol tarifi alınamadı.");
      } finally {
        if (!cancelled) setBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [orderId]);

  useEffect(() => {
    if (!route || !root.current) return;
    let cancelled = false;
    void import("maplibre-gl").then((ml) => {
      if (cancelled || !root.current) return;
      ml.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
      const map = new ml.Map({
        container: root.current,
        style: STYLE,
        center: route.coordinates[0],
        zoom: 15,
        attributionControl: { compact: true },
      });
      mapRef.current = map;
      map.on("load", () => {
        map.addSource("door-route", {
          type: "geojson",
          data: {
            type: "Feature",
            properties: {},
            geometry: { type: "LineString", coordinates: route.coordinates },
          },
        });
        map.addLayer({
          id: "door-route",
          type: "line",
          source: "door-route",
          paint: { "line-color": "#1a6b63", "line-width": 5 },
        });
        const bounds = route.coordinates.reduce(
          (acc, point) => acc.extend(point),
          new ml.LngLatBounds(route.coordinates[0], route.coordinates[0]),
        );
        map.fitBounds(bounds, { padding: 36, maxZoom: 16 });
      });
    });
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [route]);

  return createPortal(
    <div className="fixed inset-0 z-[60] bg-[var(--paper)]">
      <div className="mx-auto flex h-full max-w-lg flex-col">
        <div className="flex items-center justify-between px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-2">
          <div>
            <p className="text-[11px] font-medium tracking-[0.14em] text-[var(--teal)] uppercase">Yol tarifi</p>
            <h2 className="font-[family-name:var(--font-display)] text-2xl">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="-mr-2 min-h-11 shrink-0 rounded-full px-3 text-sm text-[var(--muted)]"
          >
            Kapat
          </button>
        </div>
        {busy && <p className="px-4 text-sm text-[var(--muted)]">Konum isteniyor…</p>}
        {err && <p className="px-4 text-sm text-[var(--clay)]">{err}</p>}
        {route && (
          <>
            <p className="px-4 text-sm">
              {formatDistance(route.distanceM)} · {formatDuration(route.durationS)}
              {route.fallback ? " · kuş uçuşu" : ""}
            </p>
            <div ref={root} className="mt-2 h-56 w-full" />
            <ol className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 py-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {route.steps.map((step, i) => (
                <li key={`${step.text}-${i}`} className="rounded-2xl bg-[var(--card)] px-3 py-2 text-sm ring-1 ring-[var(--line)]">
                  <p>{step.text}</p>
                  {step.distanceM > 0 && <p className="text-xs text-[var(--muted)]">{formatDistance(step.distanceM)}</p>}
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
