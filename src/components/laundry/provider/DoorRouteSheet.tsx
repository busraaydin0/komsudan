"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Map as MaplibreMap, Marker as MaplibreMarker } from "maplibre-gl";
import { acquireLocation, watchLocation } from "@/lib/permissions";
import { fetchDoorRoute } from "@/lib/api";
import { formatDistance, formatDuration, shouldRefreshRoute, type DoorRoute } from "@/lib/laundry/routeGuide";
import type { LngLat } from "@/lib/types";
import { useBackClose } from "@/lib/useBackClose";
import { doorPanelMaxRatio, visualViewportBox } from "@/lib/ui/visualViewportBox";

const STYLE = "https://tiles.openfreemap.org/styles/liberty";

export function DoorRouteSheet({
  orderId,
  title,
  onClose,
  doorWork,
  doorWorkLabel = "Fotoğraf ve kod",
  error,
}: {
  orderId: string;
  title: string;
  onClose: () => void;
  /** Kapıda yapılacak iş (fotoğraf, boy, kod, teslim): tarifi kapatmadan alttan açılır; konuma varış beklenmez. */
  doorWork?: ReactNode;
  doorWorkLabel?: string;
  error?: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MaplibreMap | null>(null);
  const markerRef = useRef<MaplibreMarker | null>(null);
  // Varış noktası (kapı): rota çizgisinin sonu işaretlensin, nereye gidildiği görünsün.
  const destRef = useRef<MaplibreMarker | null>(null);
  const followRef = useRef(true);
  const lastRouteAt = useRef<LngLat | null>(null);
  const routeRef = useRef<DoorRoute | null>(null);
  const [route, setRoute] = useState<DoorRoute | null>(null);
  const [here, setHere] = useState<LngLat | null>(null);
  const [following, setFollowing] = useState(true);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(true);
  const [workOpen, setWorkOpen] = useState(true);
  /** iOS klavye / Safari çubuğu: sayfa tam boy kalır, kod paneli görünen alanın altında kalmasın. */
  const [viewport, setViewport] = useState({ top: 0, height: 0 });
  /** Alttaki panelin kapladığı yükseklik (px): rota ve konum bunun üstüne sığdırılır. */
  const panelPx = useRef(0);
  useBackClose(true, onClose);

  useEffect(() => {
    const sync = () => {
      setViewport(
        visualViewportBox({
          innerHeight: window.innerHeight,
          visualHeight: window.visualViewport?.height,
          offsetTop: window.visualViewport?.offsetTop,
        }),
      );
    };
    sync();
    window.visualViewport?.addEventListener("resize", sync);
    window.visualViewport?.addEventListener("scroll", sync);
    window.addEventListener("resize", sync);
    return () => {
      window.visualViewport?.removeEventListener("resize", sync);
      window.visualViewport?.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, []);

  followRef.current = following;

  async function loadRoute(loc: LngLat) {
    const next = await fetchDoorRoute(orderId, loc);
    lastRouteAt.current = loc;
    routeRef.current = next;
    setRoute(next);
  }

  useEffect(() => {
    let cancelled = false;
    let stopWatch = () => {};
    void (async () => {
      const loc = await acquireLocation();
      if (cancelled) return;
      if (loc.status !== "ok") {
        setErr("Konum yok; yol çizilemez. Kod ve teslim aşağıdaki panelden yapılır.");
        setBusy(false);
        return;
      }
      setHere(loc.loc);
      try {
        await loadRoute(loc.loc);
      } catch (e) {
        if (!cancelled) setErr(e instanceof Error ? e.message : "Yol tarifi alınamadı.");
      } finally {
        if (!cancelled) setBusy(false);
      }
      if (cancelled) return;
      stopWatch = watchLocation((next) => {
        setHere(next);
        if (!shouldRefreshRoute(next, lastRouteAt.current)) return;
        void loadRoute(next).catch(() => {});
      });
    })();
    return () => {
      cancelled = true;
      stopWatch();
    };
    // loadRoute sipariş kimliğine bağlı; ilk konumdan sonra izleme başlar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  useEffect(() => {
    if (!root.current || mapRef.current) return;
    let cancelled = false;
    void import("maplibre-gl").then((ml) => {
      if (cancelled || !root.current || mapRef.current) return;
      ml.setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");
      const map = new ml.Map({
        container: root.current,
        style: STYLE,
        center: [32.80286, 39.90313],
        zoom: 15,
        attributionControl: { compact: true },
      });
      mapRef.current = map;
      map.on("dragstart", () => setFollowing(false));
        map.on("load", () => {
        map.addSource("door-route", {
          type: "geojson",
          data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [] } },
        });
        map.addLayer({
          id: "door-route",
          type: "line",
          source: "door-route",
          paint: { "line-color": "#1a6b63", "line-width": 6 },
        });
        const el = document.createElement("div");
        el.className = "katla-me";
        el.innerHTML = "<span></span>";
        markerRef.current = new ml.Marker({ element: el }).setLngLat([32.80286, 39.90313]).addTo(map);
        destRef.current = new ml.Marker({ color: "#c45a24" });
        map.setPadding({ top: 140, bottom: panelPx.current, left: 24, right: 24 });
        map.resize();
        const ready = routeRef.current;
        if (ready) {
          const end = ready.coordinates.at(-1);
          if (end) destRef.current.setLngLat(end).addTo(map);
          const source = map.getSource("door-route") as { setData?: (data: unknown) => void } | undefined;
          source?.setData?.({
            type: "Feature",
            properties: {},
            geometry: { type: "LineString", coordinates: ready.coordinates },
          });
          const bounds = ready.coordinates.reduce(
            (acc, point) => acc.extend(point),
            new ml.LngLatBounds(ready.coordinates[0], ready.coordinates[0]),
          );
          map.fitBounds(bounds, { padding: { top: 150, bottom: panelPx.current + 40, left: 40, right: 40 }, maxZoom: 16 });
        }
      });
    });
    return () => {
      cancelled = true;
      markerRef.current?.remove();
      markerRef.current = null;
      destRef.current?.remove();
      destRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !route || !map.getSource("door-route")) return;
    const source = map.getSource("door-route") as { setData?: (data: unknown) => void } | undefined;
    source?.setData?.({
      type: "Feature",
      properties: {},
      geometry: { type: "LineString", coordinates: route.coordinates },
    });
    const end = route.coordinates.at(-1);
    if (end) destRef.current?.setLngLat(end).addTo(map);
  }, [route]);

  useEffect(() => {
    if (!here) return;
    markerRef.current?.setLngLat([here.lng, here.lat]);
    if (following) mapRef.current?.easeTo({ center: [here.lng, here.lat], duration: 450 });
  }, [here, following]);

  // Panel açıkken haritanın görünür alanı yukarıda kalır: konum ve rota panelin altına düşmesin.
  const visibleH = viewport.height || (typeof window === "undefined" ? 800 : window.innerHeight);
  const panelRatio = doorPanelMaxRatio(visibleH);
  panelPx.current = doorWork && workOpen ? Math.round(visibleH * panelRatio) : doorWork ? 80 : 24;

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setPadding({ top: 140, bottom: panelPx.current, left: 24, right: 24 });
    if (followRef.current && here) map.easeTo({ center: [here.lng, here.lat], duration: 300 });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yalnız panel durumu değişince
  }, [workOpen, Boolean(doorWork), visibleH, panelRatio]);

  function recenter() {
    setFollowing(true);
    if (here) mapRef.current?.easeTo({ center: [here.lng, here.lat], zoom: 16, duration: 400 });
  }

  const nextStep = route?.steps.find((step) => step.distanceM > 0) ?? route?.steps[0];

  return createPortal(
    <div
      className="fixed inset-x-0 z-[60] bg-[var(--paper)]"
      style={viewport.height ? { top: viewport.top, height: viewport.height } : { top: 0, bottom: 0 }}
    >
      <div ref={root} className="h-full w-full" />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="pointer-events-auto mx-auto flex max-w-lg items-start justify-between gap-3 rounded-2xl bg-[var(--card)] px-3 py-2.5 shadow-[var(--shadow-card)] ring-1 ring-[var(--line)]">
          <div className="min-w-0">
            <p className="text-[11px] font-medium tracking-[0.14em] text-[var(--teal)] uppercase">Navigasyon</p>
            <h2 className="truncate font-[family-name:var(--font-display)] text-xl">{title}</h2>
            {nextStep && <p className="mt-0.5 text-sm">{nextStep.text}</p>}
            {route && (
              <p className="text-xs text-[var(--muted)]">
                {formatDistance(route.distanceM)} · {formatDuration(route.durationS)}
                {route.fallback ? " · kuş uçuşu" : ""}
              </p>
            )}
            {busy && <p className="text-sm text-[var(--muted)]">Konum isteniyor…</p>}
            {err && <p className="text-sm text-[var(--clay)]">{err}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="-mr-2 min-h-11 shrink-0 rounded-full px-3 text-sm text-[var(--muted)]"
          >
            Kapat
          </button>
        </div>
      </div>
      {/* Tarif her zaman görünür kalır: panel en fazla ekranın ~%40'ı; Ortala panelin hemen üstünde. */}
      <button
        type="button"
        onClick={recenter}
        className={`absolute right-3 z-30 rounded-full bg-[var(--card)] px-4 py-2 text-sm font-medium shadow-[var(--shadow-card)] ring-1 ring-[var(--line)] ${
          doorWork && workOpen
            ? ""
            : doorWork
              ? "bottom-[calc(max(1rem,env(safe-area-inset-bottom))+4rem)]"
              : "bottom-[max(1rem,env(safe-area-inset-bottom))]"
        }`}
        style={doorWork && workOpen ? { bottom: `calc(${Math.round(panelRatio * 100)}% + 0.75rem)` } : undefined}
      >
        Ortala
      </button>
      {doorWork && !workOpen && (
        <div className="absolute inset-x-0 bottom-0 z-10 px-3 pb-[max(1.25rem,calc(env(safe-area-inset-bottom,0px)+0.75rem))]">
          <button
            type="button"
            onClick={() => setWorkOpen(true)}
            className="k-press k-cta mx-auto block min-h-12 w-full max-w-lg rounded-full bg-[var(--clay)] px-5 text-sm font-medium text-white shadow-[var(--shadow-card)]"
          >
            {doorWorkLabel}
          </button>
        </div>
      )}
      {doorWork && workOpen && (
        <div
          className="absolute inset-x-0 bottom-0 z-20 overflow-y-auto overscroll-contain rounded-t-3xl bg-[var(--card)] px-4 pt-3 pb-[max(1.25rem,calc(env(safe-area-inset-bottom,0px)+0.75rem))] shadow-[var(--shadow-card)] ring-1 ring-[var(--line)]"
          style={{ maxHeight: `${Math.round(panelRatio * 100)}%` }}
          onFocusCapture={(e) => {
            const target = e.target;
            if (target instanceof HTMLElement) target.scrollIntoView({ block: "nearest", behavior: "smooth" });
          }}
        >
          <div className="mx-auto max-w-lg">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium">{doorWorkLabel}</p>
              <button
                type="button"
                onClick={() => setWorkOpen(false)}
                className="-mr-2 min-h-11 rounded-full px-3 text-sm text-[var(--muted)]"
              >
                Küçült
              </button>
            </div>
            {error && <p className="mt-1 text-sm text-[var(--clay)]">{error}</p>}
            <div className="mt-2 flex flex-wrap gap-2">{doorWork}</div>
          </div>
        </div>
      )}
    </div>,
    document.body,
  );
}
