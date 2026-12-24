"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { PILOT_AREA } from "@/lib/laundry/pilot";
import { kmBetween } from "@/lib/geo";
import { isInsecureGeoContext, LOCATION_COPY, locationFeedback, rankByDistance } from "@/lib/geo/locationOrigin";
import { machineUnitsFor, type LaundrySize, type OrderAddonLine } from "@/lib/laundryModel";
import { isoDateInIstanbul } from "@/lib/capacity/istanbul";
import {
  postOrder,
  fetchWallet,
  isInsufficientBalance,
  useCatalog,
  useNotifications,
  useOrders,
} from "@/lib/api";
import {
  canListForExpress,
  expressBlockReason,
  expressEmptyCopy,
  helloBlurb,
  placeBlockReason,
  placeOrderInput,
  quoteForProvider,
  welcomeHeadline,
} from "@/lib/laundry/customerUi";
import { acquireLocation, readLocationIfGranted, subscribeLocation } from "@/lib/permissions";
import { pickTrackedOrderId, sortOrdersForChips } from "@/lib/orders/pickTrackedOrder";
import { sheetSnapAfterDrag, type SheetSnap } from "@/lib/laundry/sheetSnap";
import { statusMeta } from "@/lib/status";
import { KomsudanLogo } from "@/components/KomsudanLogo";
import { CustomerNearbyList } from "@/components/laundry/customer/CustomerNearbyList";
import { CustomerProviderSheet } from "@/components/laundry/customer/CustomerProviderSheet";
import { CustomerCheckoutSheet } from "@/components/laundry/customer/CustomerCheckoutSheet";
import { CustomerOrderTrack } from "@/components/laundry/customer/CustomerOrderTrack";
import { deliveryWindowStillOpen, pickupWindowStillOpen } from "@/components/AppointmentCalendar";
import type { LngLat, MapMode, AppointmentWindow, Order, PackageId } from "@/lib/types";

const MapCanvas = dynamic(() => import("./MapCanvas").then((m) => m.MapCanvas), {
  ssr: false,
  loading: () => (
    <div className="absolute inset-0 bg-[var(--paper)]">
      <div className="k-skel absolute inset-0 opacity-40" />
    </div>
  ),
});

type Sheet = "list" | "provider" | "checkout" | "track";

type Props = {
  pane?: "map" | "orders";
  mapActive?: boolean;
  homeTick?: number;
  meAvatar?: string | null;
  viewerId?: string | null;
  homeLat?: number | null;
  homeLng?: number | null;
  onOpenOrders?: () => void;
  onPlacedOrder?: () => void;
  onBackToMap?: () => void;
  onEditDiscovery?: () => void;
  onOpenMessages?: (orderId: string) => void;
  /** Bakiye yükle → Hesap/cüzdan; CustomerApp gizli kalır, checkout state korunur. */
  onOpenWallet?: () => void;
  /** Bildirimden gelen sipariş (focusTick her tıklamada artar). */
  focusOrderId?: string | null;
  focusTick?: number;
};

export function CustomerApp({
  pane = "map",
  mapActive = true,
  homeTick = 0,
  meAvatar,
  viewerId,
  homeLat,
  homeLng,
  onOpenOrders,
  onPlacedOrder,
  onBackToMap,
  onEditDiscovery,
  onOpenMessages,
  onOpenWallet,
  focusOrderId = null,
  focusTick = 0,
}: Props) {
  const { providers, ready, err: catalogErr, reload: reloadCatalog } = useCatalog();
  const { orders, reload: reloadOrders } = useOrders();
  // D7: kabul/red bildirimi gelince sipariş kartı 12 sn'lik poll'u beklemeden tazelenir.
  const { notifications } = useNotifications();
  const newestNotice = notifications[0] ? `${notifications[0].id}:${notifications[0].createdAt}` : "";
  useEffect(() => {
    if (newestNotice) void reloadOrders();
  }, [newestNotice, reloadOrders]);
  const myOrders = useMemo(
    () => orders.filter((o) => !viewerId || o.customerId === viewerId),
    [orders, viewerId],
  );
  const [mode, setMode] = useState<MapMode>("3d");
  const [user, setUser] = useState<LngLat | null>(null);
  const [meLoc, setMeLoc] = useState<LngLat | null>(null);
  const [locateTick, setLocateTick] = useState(0);
  const [locateBusy, setLocateBusy] = useState(false);
  const [locateNote, setLocateNote] = useState("");
  const [far, setFar] = useState(false);
  const [insecureGeo, setInsecureGeo] = useState(false);
  const [hello, setHello] = useState(true);
  // Karşılama kartı cihaz başına bir kez (D1): görüldüyse açılışta gösterme, kapanınca işaretle.
  useEffect(() => {
    if (localStorage.getItem("komsu_hello_seen") === "1") setHello(false);
  }, []);
  useEffect(() => {
    if (!hello) localStorage.setItem("komsu_hello_seen", "1");
  }, [hello]);
  const [sheet, setSheet] = useState<Sheet>("list");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedIdRef = useRef<string | null>(null);
  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);
  const [pkg, setPkg] = useState<PackageId>("tam");
  const [size, setSize] = useState<LaundrySize>("orta");
  const [addons, setAddons] = useState<OrderAddonLine[]>([]);
  const [pickup, setPickup] = useState<AppointmentWindow | null>(null);
  const [delivery, setDelivery] = useState<AppointmentWindow | null>(null);
  const [scheduleStep, setScheduleStep] = useState<"pickup" | "delivery">("pickup");
  const [note, setNote] = useState("");
  const [address, setAddress] = useState("");
  const [handoff, setHandoff] = useState<"provider_picks" | "customer_drops">("provider_picks");
  /** O7: reddeden/düşen hizmet veren "başka hizmet veren seç" listesinde gösterilmez. */
  const [avoidProviderId, setAvoidProviderId] = useState<string | null>(null);
  const [dryerOnly, setDryerOnly] = useState(false);
  const [expressWanted, setExpressWanted] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [sheetSnap, setSheetSnap] = useState<SheetSnap>("mid");
  const [sheetDragH, setSheetDragH] = useState<number | null>(null);
  const listDrag = useRef<{ y: number; h: number } | null>(null);
  const [err, setErr] = useState("");
  const [placing, setPlacing] = useState(false);
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  /** Yeni verilen / bildirimden açılan sipariş: poll'da varsayılana yenilmez (03-K3). */
  const pendingFocus = useRef<string | null>(null);
  /** O7: "Başka hizmet veren seç" → önceki alım/teslim penceresi, yeni verende de açıksa korunur. */
  const carryWindows = useRef<{ pickup: AppointmentWindow; delivery: AppointmentWindow | null } | null>(null);

  const home = useMemo(
    () => (homeLat != null && homeLng != null ? { lat: homeLat, lng: homeLng } : null),
    [homeLat, homeLng],
  );
  const origin = user ?? home ?? PILOT_AREA.center;
  const units = machineUnitsFor(size, addons);
  const ranked = useMemo(() => {
    const filtered = providers
      .filter((p) => (dryerOnly ? p.hasDryer : true))
      .filter((p) => (expressWanted ? canListForExpress(p, units) : true))
      .filter((p) => !viewerId || p.id !== viewerId)
      .filter((p) => p.id !== avoidProviderId);
    return rankByDistance(filtered, origin).map(({ item, km }) => ({ p: item, km }));
  }, [origin, dryerOnly, expressWanted, providers, units, viewerId, avoidProviderId]);
  const available = ranked.filter(({ p }) => p.capacity?.configured && p.capacity.weekTone !== "full").length;

  // Açık kart filtreden bağımsız: "Kurutucu var" / acil filtresi sheet'i boşaltmaz (03-O7).
  const selected = selectedId && selectedId !== viewerId ? providers.find((p) => p.id === selectedId) : undefined;
  const active = myOrders.find((o) => o.id === activeId) ?? myOrders[0];
  const chipOrders = useMemo(() => sortOrdersForChips(myOrders), [myOrders]);
  const filtersActive = dryerOnly || expressWanted || Boolean(avoidProviderId);
  const pickupDate = pickup?.date ?? isoDateInIstanbul(new Date());
  const express = Boolean(expressWanted && selected?.express);
  const quote = quoteForProvider(selected, {
    size,
    addons,
    pkg,
    pickupDate,
    express,
  });
  const expressBlock = selected ? expressBlockReason(selected, units) : null;

  // Y1: bakiye Hesap'ta yüklenip haritaya dönülünce, sekme/pencere odağı gelince de tazelenir.
  useEffect(() => {
    if (!mapActive) return;
    let alive = true;
    const pull = () =>
      void fetchWallet(quote.total)
        .then((data) => {
          if (alive) setWalletBalance(data.wallet.balance);
        })
        .catch(() => {
          if (alive) setWalletBalance(null);
        });
    pull();
    const onVisible = () => {
      if (!document.hidden) pull();
    };
    window.addEventListener("focus", pull);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      window.removeEventListener("focus", pull);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [quote.total, sheet, placing, mapActive]);

  // Y10: kapı adresi son siparişten önerilir (müşteri değiştirebilir).
  const lastAddress = myOrders.find((o) => o.doorAddress)?.doorAddress ?? "";
  useEffect(() => {
    if (lastAddress) setAddress((cur) => cur || lastAddress);
  }, [lastAddress]);

  // D15: tarayıcı geri tuşu açık sheet'i kapatır (önce checkout → paket, sonra liste).
  const sheetHistory = useRef(false);
  const mapActiveRef = useRef(mapActive);
  useEffect(() => {
    mapActiveRef.current = mapActive;
  }, [mapActive]);
  useEffect(() => {
    const inSheet = pane === "map" && (sheet === "provider" || sheet === "checkout");
    if (inSheet && !sheetHistory.current) {
      window.history.pushState({ kSheet: true }, "", window.location.href);
      sheetHistory.current = true;
    } else if (!inSheet && sheetHistory.current) {
      sheetHistory.current = false;
      if ((window.history.state as { kSheet?: boolean } | null)?.kSheet) window.history.back();
    }
  }, [sheet, pane]);
  useEffect(() => {
    function onPop() {
      if (!sheetHistory.current || !mapActiveRef.current) return;
      sheetHistory.current = false;
      setErr("");
      setSheet((cur) => {
        if (cur === "checkout") return "provider";
        setSelectedId(null);
        return "list";
      });
    }
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    function apply(loc: LngLat | null) {
      if (!loc) {
        setUser((prev) => prev ?? home ?? PILOT_AREA.center);
        return;
      }
      const dist = kmBetween(loc, PILOT_AREA.center);
      setFar(dist > PILOT_AREA.radiusKm);
      setMeLoc(loc);
      setUser(dist > PILOT_AREA.radiusKm ? PILOT_AREA.center : loc);
    }

    if (typeof window !== "undefined") {
      setInsecureGeo(isInsecureGeoContext(window.isSecureContext));
    }
    apply(null);
    const unsub = subscribeLocation(apply);
    void readLocationIfGranted().then(apply);
    return unsub;
  }, [home]);

  useEffect(() => {
    if (pane === "map") {
      setSheet("list");
      setSelectedId(null);
      setSheetSnap("mid");
    }
  }, [pane]);

  useEffect(() => {
    if (homeTick === 0) return;
    setSheet("list");
    setSelectedId(null);
    setSheetSnap("mid");
    setHello(false);
  }, [homeTick]);

  useEffect(() => {
    if (pane !== "orders") return;
    setHello(false);
    const focus = pendingFocus.current;
    setActiveId((current) => pickTrackedOrderId(myOrders, current, focus));
    if (focus && myOrders.some((o) => o.id === focus)) pendingFocus.current = null;
    setSheet(myOrders.length ? "track" : "list");
  }, [pane, myOrders]);

  useEffect(() => {
    if (!focusOrderId || focusTick === 0) return;
    pendingFocus.current = focusOrderId;
    setActiveId(focusOrderId);
    setSheet("track");
  }, [focusOrderId, focusTick]);

  useEffect(() => {
    if (selected) {
      setPkg(selected.packages.some((x) => x.id === pkg) ? pkg : (selected.packages[0]?.id ?? "tam"));
      setPickup(null);
      setDelivery(null);
      setScheduleStep("pickup");
      const carry = carryWindows.current;
      if (carry && carry.pickup.date >= isoDateInIstanbul(new Date())) {
        const providerId = selected.id;
        const nextPkg = selected.packages.some((x) => x.id === pkg) ? pkg : (selected.packages[0]?.id ?? "tam");
        void (async () => {
          const pickupOk = await pickupWindowStillOpen(providerId, carry.pickup, { units, express: false });
          if (!pickupOk || selectedIdRef.current !== providerId) return;
          setPickup(carry.pickup);
          setScheduleStep("delivery");
          if (!carry.delivery) return;
          const deliveryOk = await deliveryWindowStillOpen(
            providerId,
            { pickup: carry.pickup, packageId: nextPkg, size, addons, express: false },
            carry.delivery,
          );
          if (deliveryOk && selectedIdRef.current === providerId) setDelivery(carry.delivery);
        })();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  /** D6: boy/ek değişince teslim seçimi, hâlâ açıksa korunur. */
  function recheckDelivery(nextSize: LaundrySize, nextAddons: OrderAddonLine[]) {
    if (!selected || !pickup || !delivery) return;
    const keep = delivery;
    void deliveryWindowStillOpen(
      selected.id,
      { pickup, packageId: pkg, size: nextSize, addons: nextAddons, express },
      keep,
    ).then((open) => {
      if (!open) setDelivery((cur) => (cur === keep ? null : cur));
    });
  }

  function openProvider(id: string) {
    setErr("");
    setSelectedId(id);
    setSheet("provider");
    setSheetSnap("tall");
    setHello(false);
  }

  function onListScroll(e: React.UIEvent<HTMLDivElement>) {
    if (pane !== "map") return;
    if (sheetSnap !== "tall" && e.currentTarget.scrollTop > 8) setSheetSnap("tall");
  }

  function sheetPeekPx() {
    return 72;
  }

  function sheetMaxPx() {
    if (typeof window === "undefined") return 640;
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    return Math.max(sheetPeekPx(), window.innerHeight - (3.65 + 5.5) * rem);
  }

  function onSheetPointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    if (pane !== "map") return;
    const section = e.currentTarget.closest("section");
    const fallback =
      sheetSnap === "tall" ? sheetMaxPx() : sheetSnap === "mid" ? window.innerHeight * 0.38 : sheetPeekPx();
    const h = section?.getBoundingClientRect().height ?? fallback;
    listDrag.current = { y: e.clientY, h };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* iOS / sentetik pointer */
    }
  }

  function onSheetPointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    if (!listDrag.current) return;
    const next = listDrag.current.h + (listDrag.current.y - e.clientY);
    setSheetDragH(Math.min(sheetMaxPx(), Math.max(sheetPeekPx(), next)));
  }

  function onSheetPointerUp(e: React.PointerEvent<HTMLButtonElement>) {
    if (!listDrag.current) return;
    const dy = listDrag.current.y - e.clientY;
    listDrag.current = null;
    setSheetDragH(null);
    setSheetSnap((current) => sheetSnapAfterDrag(current, dy));
  }

  function onSheetPointerCancel() {
    listDrag.current = null;
    setSheetDragH(null);
  }

  async function centerOnMe() {
    setLocateBusy(true);
    setLocateNote(locationFeedback("loading").message);
    try {
      const result = await acquireLocation();
      if (result.status !== "ok") {
        setLocateNote(locationFeedback(result.status).message);
        return;
      }
      const dist = kmBetween(result.loc, PILOT_AREA.center);
      setMeLoc(result.loc);
      setFar(dist > PILOT_AREA.radiusKm);
      setUser(dist > PILOT_AREA.radiusKm ? PILOT_AREA.center : result.loc);
      setLocateTick((n) => n + 1);
      setLocateNote(dist > PILOT_AREA.radiusKm ? locationFeedback("outside-pilot").message : "");
    } finally {
      setLocateBusy(false);
    }
  }

  function pickOther(order: Order) {
    // O7: paket/boy/ekler ve (yeni verende hâlâ açıksa) alım/teslim penceresi korunur; reddeden listede çıkmaz.
    carryWindows.current = order.pickup ? { pickup: order.pickup, delivery: order.delivery ?? null } : null;
    setPkg(order.packageId);
    setSize(order.confirmedSize ?? order.size);
    setAddons(order.addons);
    setExpressWanted(false);
    setAvoidProviderId(order.providerId);
    setSelectedId(null);
    setSheet("list");
    setSheetSnap("tall");
    setErr("");
    onBackToMap?.();
  }

  async function place() {
    if (!selected || placing) return;
    setErr("");
    setPlacing(true);
    try {
      const blocked = placeBlockReason(selected, quote.machineUnits);
      if (blocked) {
        setErr(blocked);
        setPlacing(false);
        return;
      }
      if (!pickup || !delivery) {
        setPlacing(false);
        return;
      }
      const order = await postOrder(
        placeOrderInput(selected, {
          note,
          pkg,
          size,
          addons,
          pickup,
          delivery,
          express,
          address,
          handoff,
        }),
      );
      await Promise.all([reloadOrders(), reloadCatalog()]);
      void fetchWallet().then((data) => setWalletBalance(data.wallet.balance)).catch(() => null);
      pendingFocus.current = order.id;
      setActiveId(order.id);
      setNote("");
      // Y2: checkout'taki acil anahtarı harita filtresini de açıyordu; sipariş sonrası liste filtresiz döner.
      setExpressWanted(false);
      setAvoidProviderId(null);
      carryWindows.current = null;
      setSheet("track");
      onPlacedOrder?.();
    } catch (e) {
      setErr(
        isInsufficientBalance(e)
          ? "Bakiye yetersiz; sipariş alınmadı. Bakiye yükleyip tekrar dene, seçimlerin korunur."
          : e instanceof Error
            ? e.message
            : "Sipariş alınamadı.",
      );
    } finally {
      setPlacing(false);
    }
  }

  return (
    <div className="relative h-dvh overflow-hidden bg-[var(--paper)]">
      <MapCanvas
        mode={mode}
        selectedId={selectedId}
        user={meLoc ?? user}
        locateAt={meLoc}
        locateTick={locateTick}
        meAvatar={meAvatar}
        providers={ranked.map(({ p }) => p)}
        visible={mapActive}
        onSelect={openProvider}
      />
      <div className="k-map-vignette pointer-events-none absolute inset-x-0 top-0 bottom-[var(--tabbar)] z-[1]" />

      <header className="pointer-events-none absolute inset-x-0 top-0 z-30 flex items-start justify-between px-3 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-4">
        <div className="flex flex-col items-start">
        <button
          type="button"
          aria-label={pane === "map" ? "Hizmet al veya ver" : "Ana sayfa"}
          onClick={() => {
            if (pane === "map" && onEditDiscovery) {
              onEditDiscovery();
              return;
            }
            setSheet("list");
            setSelectedId(null);
            setSheetSnap("mid");
            setHello(false);
            onBackToMap?.();
          }}
          className="k-glass k-press k-rise pointer-events-auto rounded-2xl px-3 py-2 text-left ring-1 ring-[var(--line)]"
        >
          <KomsudanLogo size="md" />
          <p className="mt-1 text-[11px] text-[var(--muted)]">{PILOT_AREA.label}</p>
        </button>
        {pane === "map" && sheet === "list" && sheetSnap !== "tall" && (
        <div className="pointer-events-none mt-2">
        <div className="k-rise pointer-events-auto flex flex-wrap gap-1.5" style={{ animationDelay: "90ms" }}>
          <button
            type="button"
            onClick={() => setDryerOnly((v) => !v)}
            className={`k-chip rounded-full px-3 py-1.5 text-xs ring-1 backdrop-blur ${
              dryerOnly
                ? "bg-[var(--teal)] text-white ring-[var(--teal)]"
                : "k-glass ring-[var(--line)]"
            }`}
          >
            Kurutucu var
          </button>
          <button
            type="button"
            onClick={() => {
              setExpressWanted((v) => !v);
              setErr("");
              setPickup(null);
              setDelivery(null);
              setScheduleStep("pickup");
            }}
            className={`k-chip rounded-full px-3 py-1.5 text-xs ring-1 backdrop-blur ${
              expressWanted
                ? "bg-[var(--teal)] text-white ring-[var(--teal)]"
                : "k-glass ring-[var(--line)]"
            }`}
          >
            Acil teslim
          </button>
          <button
            type="button"
            disabled={locateBusy}
            onClick={() => void centerOnMe()}
            className="k-chip k-glass rounded-full px-3 py-1.5 text-xs ring-1 ring-[var(--line)] backdrop-blur disabled:opacity-60"
          >
            {locateBusy ? "Konum alınıyor…" : "Konumum"}
          </button>
        </div>
        {locateNote && (
          <p className="k-glass k-rise pointer-events-auto mt-2 max-w-[16rem] rounded-xl px-3 py-2 text-xs text-[var(--muted)] ring-1 ring-[var(--line)]">
            {locateNote}
          </p>
        )}
        {far && (
          <p className="k-glass k-rise pointer-events-auto mt-2 max-w-[16rem] rounded-xl px-3 py-2 text-xs text-[var(--muted)] ring-1 ring-[var(--line)]">
            {LOCATION_COPY["outside-pilot"]}
          </p>
        )}
        {insecureGeo && !far && (
          <p className="k-glass k-rise pointer-events-auto mt-2 max-w-[16rem] rounded-xl px-3 py-2 text-xs text-[var(--muted)] ring-1 ring-[var(--line)]">
            {LOCATION_COPY.insecure}
          </p>
        )}
      </div>
      )}
        </div>
        <div className="k-rise pointer-events-auto mr-12 flex items-center gap-2" style={{ animationDelay: "60ms" }}>
          <div
            className="k-glass relative grid grid-cols-2 rounded-full p-1 ring-1 ring-[var(--line)]"
            role="group"
            aria-label="Harita görünümü"
          >
            <span
              aria-hidden
              className="pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-[var(--ink)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                transform: mode === "3d" ? "translateX(calc(100% + 4px))" : "translateX(0)",
              }}
            />
            {(["2d", "3d"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                onClick={() => setMode(m)}
                className={`relative z-10 rounded-full px-3 py-1.5 text-xs font-medium uppercase transition-colors duration-200 ${
                  mode === m ? "text-[var(--paper)]" : "text-[var(--muted)]"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
      </header>

      {hello && sheet === "list" && pane === "map" && (
        <>
          <button
            type="button"
            aria-label="Karşılamayı kapat"
            onClick={() => setHello(false)}
            className="k-welcome-dim absolute inset-0 z-[15] bg-[rgba(28,23,18,0.18)]"
          />
          <div className="absolute inset-x-0 top-[26%] z-20 mx-auto max-w-md px-4">
            <div className="k-welcome k-glass rounded-3xl p-5 shadow-[var(--shadow-pop)] ring-1 ring-[var(--line)]">
              <p className="text-[11px] font-medium tracking-[0.14em] text-[var(--teal)] uppercase">
                Kapında ver · yıkansın · kapında al
              </p>
              <h1 className="mt-1.5 font-[family-name:var(--font-display)] text-3xl leading-tight">
                {ready ? welcomeHeadline(available) : "Çevrendeki hizmet verenler yükleniyor…"}
              </h1>
              <p className="mt-2 text-sm text-[var(--muted)]">
                {helloBlurb()}
              </p>
              <button
                type="button"
                onClick={() => setHello(false)}
                className="k-press k-cta mt-4 rounded-full bg-[var(--clay)] px-5 py-2.5 text-sm font-medium text-white shadow-[0_8px_20px_rgba(196,92,38,0.28)]"
              >
                Haritayı aç
              </button>
            </div>
          </div>
        </>
      )}

      <section
        style={
          sheetDragH != null && pane === "map"
            ? { height: sheetDragH, maxHeight: sheetDragH }
            : undefined
        }
        className={`absolute inset-x-0 z-10 mx-auto max-w-lg min-h-0 overflow-hidden px-3 ${
          sheetDragH != null && pane === "map"
            ? "bottom-[var(--tabbar)]"
            : `transition-[height,max-height,top] duration-300 ease-[var(--ease-out)] ${
                pane === "orders"
                  ? "top-[calc(env(safe-area-inset-top)+4.25rem)] bottom-[var(--tabbar)]"
                  : `bottom-[var(--tabbar)] ${
                      sheetSnap === "low"
                        ? "h-[72px] max-h-[72px]"
                        : sheetSnap === "mid"
                          ? "h-[38vh] max-h-[38vh]"
                          : "h-[calc(100dvh-var(--tabbar)-5.5rem)] max-h-[calc(100dvh-var(--tabbar)-5.5rem)]"
                    }`
              }`
        }`}
      >
        <div
          className="h-full min-h-0 overflow-y-auto overscroll-contain rounded-t-3xl bg-[var(--card)] shadow-[var(--shadow-sheet)] ring-1 ring-[var(--line)]"
          onScroll={onListScroll}
        >
          <div className="sticky top-0 z-10 flex justify-center bg-[var(--card)] pt-2 pb-1">
            <button
              type="button"
              aria-label={sheetSnap === "tall" ? "Listeyi küçült" : "Listeyi aç"}
              aria-expanded={sheetSnap === "tall"}
              className="flex h-7 w-full touch-none items-center justify-center"
              onPointerDown={onSheetPointerDown}
              onPointerMove={onSheetPointerMove}
              onPointerUp={onSheetPointerUp}
              onPointerCancel={onSheetPointerCancel}
            >
              <span className="h-1 w-10 rounded-full bg-[var(--line)]" />
            </button>
          </div>
          <div key={sheet} className={`k-sheet ${pane === "map" && sheetSnap === "low" ? "hidden" : ""}`}>
            {sheet === "list" && pane === "map" && (
              <CustomerNearbyList
                ranked={ranked}
                ready={ready}
                onPick={openProvider}
                onSortChange={() => setSheetSnap("tall")}
                onEditDiscovery={onEditDiscovery}
                err={catalogErr}
                onRetry={() => void reloadCatalog()}
                emptyText={
                  expressWanted
                    ? expressEmptyCopy()
                    : filtersActive
                      ? "Bu filtrelerle uygun hizmet veren yok."
                      : undefined
                }
                onClearFilters={
                  filtersActive
                    ? () => {
                        setDryerOnly(false);
                        setExpressWanted(false);
                        setAvoidProviderId(null);
                      }
                    : undefined
                }
                activeFilters={[
                  ...(dryerOnly ? ["Kurutucu var"] : []),
                  ...(expressWanted ? ["Acil teslim"] : []),
                  ...(avoidProviderId
                    ? [`${providers.find((p) => p.id === avoidProviderId)?.name ?? "Önceki hizmet veren"} hariç`]
                    : []),
                ]}
                onTrack={
                  myOrders[0]
                    ? () => {
                        setActiveId((current) => pickTrackedOrderId(myOrders, current));
                        setSheet("track");
                        onOpenOrders?.();
                      }
                    : undefined
                }
              />
            )}
            {sheet === "provider" && selected && (
              <CustomerProviderSheet
                p={selected}
                km={kmBetween(origin, selected.loc)}
                pkg={pkg}
                onPkg={setPkg}
                onBack={() => {
                  setErr("");
                  setSheet("list");
                  setSelectedId(null);
                  setSheetSnap("mid");
                }}
                onBlocked={() => {
                  setSheet("list");
                  setSelectedId(null);
                  void reloadCatalog();
                }}
                onNext={() => {
                  setErr("");
                  setSheet("checkout");
                  setSheetSnap("tall");
                }}
              />
            )}
            {sheet === "checkout" && selected && (
              <CustomerCheckoutSheet
                p={selected}
                pkg={pkg}
                size={size}
                onSize={(s) => {
                  setErr("");
                  setSize(s);
                  recheckDelivery(s, addons);
                }}
                addons={addons}
                onAddons={(a) => {
                  setErr("");
                  setAddons(a);
                  recheckDelivery(size, a);
                }}
                express={express}
                expressBlock={expressBlock}
                onExpress={(v) => {
                  // Uygun değilse düğme disabled; seçimler silinmez, listeye atılmaz (03-O5).
                  if (v && expressBlock) return;
                  setErr("");
                  setExpressWanted(v);
                  setPickup(null);
                  setDelivery(null);
                  setScheduleStep("pickup");
                }}
                scheduleStep={scheduleStep}
                onScheduleStep={setScheduleStep}
                pickup={pickup}
                onPickup={(w) => {
                  setErr("");
                  setPickup(w);
                  setDelivery(null);
                  setScheduleStep("delivery");
                }}
                delivery={delivery}
                onDelivery={(w) => {
                  setErr("");
                  setDelivery(w);
                }}
                maxPickupDate={express ? isoDateInIstanbul(new Date()) : undefined}
                note={note}
                onNote={setNote}
                address={address}
                onAddress={setAddress}
                handoff={handoff}
                onHandoff={setHandoff}
                quote={quote}
                walletBalance={walletBalance}
                err={err}
                placing={placing}
                onBack={() => {
                  setErr("");
                  setSheet("provider");
                  setSheetSnap("tall");
                }}
                onPlace={() => void place()}
                onTopUp={onOpenWallet}
              />
            )}
            {sheet === "track" && active && (
              <>
                {pane === "orders" && myOrders.length > 1 && (
                  <div className="flex gap-1.5 overflow-x-auto px-4 pb-1">
                    {chipOrders.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => setActiveId(o.id)}
                        className={`k-chip shrink-0 rounded-full px-2.5 py-1 text-[11px] ring-1 ${
                          o.id === active.id
                            ? "bg-[var(--ink)] text-[var(--paper)] ring-[var(--ink)]"
                            : "ring-[var(--line)]"
                        }`}
                      >
                        {o.publicCode ?? "Sipariş"} ·{" "}
                        {!o.review && o.status === "completed" ? "Yorum bekliyor" : statusMeta(o.status).label}
                      </button>
                    ))}
                  </div>
                )}
                <CustomerOrderTrack
                key={active.id}
                order={active}
                provider={providers.find((p) => p.id === active.providerId)}
                viewerId={viewerId}
                backLabel={pane === "orders" ? "Harita" : "Liste"}
                onBack={() => {
                  if (pane === "orders") onBackToMap?.();
                  else setSheet("list");
                }}
                onReload={() => void Promise.all([reloadOrders(), reloadCatalog()])}
                onOpenMessages={onOpenMessages}
                onOpenWallet={onOpenWallet}
                onPickOther={pickOther}
              />
              </>
            )}
            {pane === "orders" && !active && (
              <div className="p-6 pt-2">
                <h2 className="font-[family-name:var(--font-display)] text-2xl">Siparişin</h2>
                <p className="mt-2 text-sm text-[var(--muted)]">
                  {orders.some((o) => o.providerId === viewerId)
                    ? "Gelen onaylar Hizmet sekmesinde. Kabul veya red oradan."
                    : "Henüz sipariş yok. Haritadan bir hizmet veren seç; kapına gelip çamaşırını yüz yüze alır."}
                </p>
                <button
                  type="button"
                  onClick={() => onBackToMap?.()}
                  className="k-press k-cta mt-4 rounded-full bg-[var(--clay)] px-5 py-2.5 text-sm font-medium text-white"
                >
                  Haritaya dön
                </button>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
