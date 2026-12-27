import { addCalendarDaysIso, isoDateInIstanbul } from "@/lib/capacity/istanbul";
import { PILOT_AREA } from "@/lib/laundry/pilot";
import { insertAppointment } from "./appointments";
import { updateUserPreferences } from "./auth";
import { db } from "./client";
import { upsertHandoffCode } from "./handoffCodes";
import { insertOrderItem } from "./orderItems";
import { getOrderRow, insertOrderRow, updateOrderCancelReason } from "./orders";
import { insertPayment } from "./payments";
import { DEMO_SERVICE_ADMIN_PHONE, DEMO_SUPER_ADMIN_PHONE } from "./seed";
import { addBalance, ensureWalletRow, getWalletRow, insertLedger } from "./wallets";
import { expressBumpPortion, quoteLaundry } from "@/lib/pricing";
import { SIZE_MACHINE_UNITS, type StoredLaundrySize } from "@/lib/laundryModel";
import type { PackageId } from "@/lib/types";
import { getSizePrice } from "./providerPrices";
import { topupWallet } from "@/lib/services/walletService";
import { generatePublicCode } from "@/lib/handoff/codegen";
import { listSlots } from "./providers";
import { acceptTermsForSeedUsers } from "./terms";
import { getCapacitySettings, parseWorkingDays } from "./providerCapacity";
import { pickDeliveryDay, slotWindowsOn, deliveryCalendarFromSlots } from "@/lib/scheduling/deliveryDay";
import { capRespondBy, EXPRESS_TODAY_LEAD_MS } from "@/lib/scheduling/leadTimes";
import { pickupInstantIso, type TimeWindow } from "@/lib/scheduling/windows";

type SlotRow = { day_of_week: number; start_time: string; end_time: string };
type DemoWindow = { date: string; start: string; end: string };

/** Bekleyen demo talebi sunum boyunca düşmesin: cevap süresi +6 sa. */
export const DEMO_PENDING_RESPOND_MS = 6 * 3_600_000;

/**
 * Acil demo siparişi: bugün başlangıcı ≥ now + acil ön süre olan ilk pencere ve
 * bitişi ≤ alım + 24 sa olan teslim penceresi. Uygun değilse null (acil seed edilmez).
 */
export function pickExpressDemoWindows(
  slots: SlotRow[],
  workingDays: number[],
  now: Date,
): { pickup: DemoWindow; delivery: DemoWindow } | null {
  const today = isoDateInIstanbul(now);
  const pickup = slotWindowsOn(today, slots, workingDays, now).find(
    (w) => pickupInstantIso(today, w.start).getTime() >= now.getTime() + EXPRESS_TODAY_LEAD_MS,
  );
  if (!pickup) return null;
  const pick = pickDeliveryDay({
    baseDate: today,
    days: deliveryCalendarFromSlots(slots, workingDays, today, 2, now),
    express: { pickupDate: today, pickupStart: pickup.start, pickupEnd: pickup.end },
  });
  const delivery = pick?.windows[0];
  if (!pick || !delivery) return null;
  return {
    pickup: { date: today, start: pickup.start, end: pickup.end },
    delivery: { date: pick.date, start: delivery.start, end: delivery.end },
  };
}

/** Normal demo penceresi: o günün ilk slot penceresi, yoksa 10:00–12:00. */
function firstWindowOn(date: string, slots: SlotRow[], workingDays: number[]): TimeWindow {
  const w = slotWindowsOn(date, slots, workingDays, new Date(0))[0];
  return w ?? { start: "10:00", end: "12:00" };
}

/** `date` veya sonrasındaki ilk çalışma günü (pazar gibi kapalı güne randevu düşmesin). */
function workingDayFrom(date: string, slots: SlotRow[], workingDays: number[]): string {
  for (let i = 0; i < 7; i++) {
    const d = addCalendarDaysIso(date, i);
    if (slotWindowsOn(d, slots, workingDays, new Date(0)).length > 0) return d;
  }
  return date;
}

export const DEMO_CUSTOMER_PHONE = "5321100090";
export const DEMO_CUSTOMER_ID = "demo-musteri";

function putUser() {
  const now = new Date().toISOString();
  // Demo hizmet veren (Elif) jüri turunda cihaz kilidi adımında takılmasın.
  db()
    .prepare(
      `UPDATE users SET passkey_id = COALESCE(passkey_id, 'demo-provider-passkey'),
         onboarding_completed_at = COALESCE(onboarding_completed_at, ?)
       WHERE id = 'elif'`,
    )
    .run(now);
  db()
    .prepare(
      `INSERT INTO users (
         id, phone, name, full_name, role, identity_verified, passkey_id,
         onboarding_completed_at, preferred_intent, preferred_category_ids,
         home_lat, home_lng, home_neighborhood, super_admin, created_at, updated_at
       ) VALUES (
         @id, @phone, 'Deniz Kaya', 'Deniz Kaya', 'customer', 1, 'demo-customer-passkey',
         @now, 'seek', '["camasir"]', @lat, @lng, 'Çukurambar', 0, @now, @now
       )
       ON CONFLICT(id) DO UPDATE SET
         identity_verified = 1,
         passkey_id = COALESCE(users.passkey_id, excluded.passkey_id),
         onboarding_completed_at = COALESCE(users.onboarding_completed_at, excluded.onboarding_completed_at)`,
    )
    .run({
      id: DEMO_CUSTOMER_ID,
      phone: DEMO_CUSTOMER_PHONE,
      now,
      lat: PILOT_AREA.center.lat,
      lng: PILOT_AREA.center.lng,
    });
  acceptTermsForSeedUsers([DEMO_CUSTOMER_ID, "elif"], now);
  updateUserPreferences(DEMO_CUSTOMER_ID, {
    preferredCategoryIds: ["camasir"],
    preferredIntent: "seek",
    onboardingCompletedAt: now,
    homeLat: PILOT_AREA.center.lat,
    homeLng: PILOT_AREA.center.lng,
    homeNeighborhood: "Çukurambar",
  });
}

const DEMO_DOOR_ADDRESS = "Cevizlidere Cad. 12/5, B blok, Çukurambar";

function istanbulHour(now: Date): number {
  return Number(
    now.toLocaleTimeString("en-GB", { timeZone: "Europe/Istanbul", hour: "2-digit", hour12: false }).slice(0, 2),
  );
}

/**
 * O15: kapı kontrolü alım penceresi başlamadan yapılamaz. Demo'daki kabul edilmiş sipariş
 * hemen denenebilsin diye 2 saatlik penceresi içinde bulunulan saatte başlar.
 */
function windowAroundNow(now: Date): TimeWindow {
  const start = istanbulHour(now);
  const end = start + 2;
  const pad = (h: number) => `${String(h).padStart(2, "0")}:00`;
  return { start: pad(start), end: end >= 24 ? "23:59" : pad(end) };
}

/** Elif'in fiyat ızgarasından tutar: seed siparişleri vitrindeki fiyatla aynı görünsün. */
function elifTotal(packageId: PackageId, size: StoredLaundrySize, express = false): number {
  const sizePrice = getSizePrice("elif", packageId, size) ?? 150;
  return quoteLaundry({ packageId, size, addons: [], express, sizePrice, addonUnitPrices: {} }).total;
}

function putOrder(input: {
  id: string;
  status: "pending" | "accepted" | "washing" | "ready" | "completed" | "rejected";
  express?: boolean;
  expired?: boolean;
  pickupDate: string;
  deliveryDate: string;
  pickupWindow?: TimeWindow;
  deliveryWindow?: TimeWindow;
  packageId?: PackageId;
  size?: StoredLaundrySize;
  respondBy?: string;
  /** Kapı özeti yapıldı + müşteri onayladı → alım kodu müşteride görünür. */
  summaryApproved?: boolean;
  total: number;
  createdAt: string;
  commission?: number;
  paymentAmount?: number;
  expressRefund?: number;
  completedAt?: string;
}) {
  if (getOrderRow(input.id)) return;
  const commission = input.commission ?? Math.round(input.total * 0.1);
  const pw = input.pickupWindow ?? { start: "10:00", end: "12:00" };
  const packageId = input.packageId ?? "katlama";
  const size = input.size ?? "kucuk";
  const dw = input.deliveryWindow ?? { start: "10:00", end: "12:00" };
  insertOrderRow({
    id: input.id,
    provider_id: "elif",
    package_id: packageId,
    express: input.express ? 1 : 0,
    drop_method: "kapi",
    slot: `${input.pickupDate} ${pw.start}–${pw.end}`,
    note: "",
    total: input.total,
    commission,
    status: input.status,
    created_at: input.createdAt,
    updated_at: input.createdAt,
    user_id: DEMO_CUSTOMER_ID,
    delivery_mode: "door",
    scheduled_window_start: `${input.pickupDate}T${pw.start}:00+03:00`,
    size,
    machine_units: SIZE_MACHINE_UNITS[size],
    estimated_delivery_date: input.deliveryDate,
    respond_by:
      input.respondBy ?? new Date(Date.parse(input.createdAt) + DEMO_PENDING_RESPOND_MS).toISOString(),
    public_code: generatePublicCode(),
    door_address: DEMO_DOOR_ADDRESS,
  });
  insertOrderItem({
    order_id: input.id,
    kind: "size",
    variant: size,
    qty: 1,
    unit_price: input.total,
  });
  insertAppointment({
    orderId: input.id,
    kind: "pickup",
    date: input.pickupDate,
    windowStart: pw.start,
    windowEnd: pw.end,
    at: input.createdAt,
  });
  insertAppointment({
    orderId: input.id,
    kind: "delivery",
    date: input.deliveryDate,
    windowStart: dw.start,
    windowEnd: dw.end,
    at: input.createdAt,
  });
  if (input.expired) updateOrderCancelReason(input.id, "expired", input.createdAt);
  const payStatus =
    input.status === "completed" ? "captured" : input.status === "rejected" ? "voided" : "authorized";
  insertPayment({
    orderId: input.id,
    amount: input.paymentAmount ?? input.total,
    commission,
    status: payStatus,
    providerReference: `demo-${input.id}`,
    at: input.createdAt,
  });
  if (input.completedAt) {
    db()
      .prepare(`UPDATE orders SET completed_at = ?, updated_at = ? WHERE id = ?`)
      .run(input.completedAt, input.completedAt, input.id);
  }
  if (input.expressRefund && input.expressRefund > 0) {
    db()
      .prepare(`UPDATE orders SET express_refund = ? WHERE id = ?`)
      .run(input.expressRefund, input.id);
  }
  if (input.summaryApproved) {
    db()
      .prepare(
        `UPDATE orders SET pickup_confirmed_at = ?, pickup_summary_approved_at = ?, confirmed_size = size WHERE id = ?`,
      )
      .run(input.createdAt, input.createdAt, input.id);
  }
  if (input.status === "accepted" || input.status === "washing") {
    upsertHandoffCode({ orderId: input.id, kind: "pickup", code: "1234" });
  }
  if (input.status === "ready") {
    upsertHandoffCode({ orderId: input.id, kind: "return", code: "5678" });
  }
}

/** Geliştirme/demo: canlı siparişler + bakiyeli müşteri. Test ve production'da çağrılmaz. */
export function seedDemoScenario() {
  if (process.env.NODE_ENV === "production") return;
  putUser();
  ensureWalletRow(DEMO_CUSTOMER_ID, new Date().toISOString());
  const wallet = getWalletRow(DEMO_CUSTOMER_ID);
  if ((wallet?.balance ?? 0) < 2000) {
    topupWallet(DEMO_CUSTOMER_ID, "kart", 2500);
  }

  const nowDate = new Date();
  const today = isoDateInIstanbul(nowDate);
  const yesterday = addCalendarDaysIso(today, -1);
  const now = nowDate.toISOString();
  const ago = (hours: number) => new Date(nowDate.getTime() - hours * 3_600_000).toISOString();
  /** Geçmiş bir günde sabit yerel saat (gece yarısı oluşturulmuş sipariş gibi tuhaf saatler olmasın). */
  const at = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+03:00`).toISOString();
  const settings = getCapacitySettings("elif");
  const workingDays = settings ? parseWorkingDays(settings.working_days) : [];
  const slots = listSlots("elif", true);
  const win = (date: string) => firstWindowOn(date, slots, workingDays);
  const workday = (date: string) => workingDayFrom(date, slots, workingDays);
  // Gelecek randevular kapalı güne (pazar) düşmesin.
  const nextPickup = workday(addCalendarDaysIso(today, 1));
  const later = workday(addCalendarDaysIso(today, 3));

  putOrder({
    id: "demo-live-pending",
    status: "pending",
    packageId: "yikama",
    size: "buyuk",
    pickupDate: nextPickup,
    deliveryDate: workday(addCalendarDaysIso(nextPickup, 2)),
    pickupWindow: win(nextPickup),
    deliveryWindow: win(workday(addCalendarDaysIso(nextPickup, 2))),
    total: elifTotal("yikama", "buyuk"),
    createdAt: now,
    respondBy: new Date(nowDate.getTime() + DEMO_PENDING_RESPOND_MS).toISOString(),
  });
  putOrder({
    id: "demo-live-accepted",
    status: "accepted",
    packageId: "katlama",
    size: "kucuk",
    pickupDate: today,
    deliveryDate: later,
    pickupWindow: windowAroundNow(nowDate),
    deliveryWindow: win(later),
    total: elifTotal("katlama", "kucuk"),
    createdAt: ago(1),
    summaryApproved: true,
  });
  putOrder({
    id: "demo-live-washing",
    status: "washing",
    packageId: "yikama",
    size: "orta",
    pickupDate: yesterday,
    deliveryDate: later,
    pickupWindow: { start: "16:00", end: "18:00" },
    deliveryWindow: win(later),
    total: elifTotal("yikama", "orta"),
    createdAt: at(yesterday, "09:20"),
  });
  putOrder({
    id: "demo-live-ready",
    status: "ready",
    packageId: "katlama",
    size: "orta",
    // Teslim günü bugün: kodsuz teslim (O15: teslim gününden önce yok) demoda denenebilsin.
    pickupDate: addCalendarDaysIso(today, -2),
    deliveryDate: today,
    total: elifTotal("katlama", "orta"),
    createdAt: at(addCalendarDaysIso(today, -3), "19:45"),
  });
  putOrder({
    id: "demo-live-completed",
    status: "completed",
    packageId: "tam",
    size: "kucuk",
    pickupDate: addCalendarDaysIso(today, -3),
    deliveryDate: yesterday,
    total: elifTotal("tam", "kucuk"),
    createdAt: at(addCalendarDaysIso(today, -4), "21:10"),
    completedAt: at(yesterday, "11:05"),
  });
  putOrder({
    id: "demo-live-expired",
    status: "rejected",
    expired: true,
    packageId: "yikama",
    size: "kucuk",
    pickupDate: today,
    deliveryDate: later,
    total: elifTotal("yikama", "kucuk"),
    createdAt: at(yesterday, "13:30"),
  });
  // Acil: bugün hâlâ açık pencere varsa; yoksa seed edilmez (sunum saatine dayanıklı, 03-K5).
  const express = pickExpressDemoWindows(slots, workingDays, nowDate);
  if (express) {
    putOrder({
      id: "demo-live-express",
      status: "pending",
      express: true,
      packageId: "katlama",
      size: "orta",
      pickupDate: express.pickup.date,
      deliveryDate: express.delivery.date,
      pickupWindow: express.pickup,
      deliveryWindow: express.delivery,
      total: elifTotal("katlama", "orta", true),
      createdAt: now,
      respondBy: capRespondBy(
        new Date(nowDate.getTime() + 15 * 60_000).toISOString(),
        pickupInstantIso(express.pickup.date, express.pickup.start),
      ),
    });
  }

  const latePickup = addCalendarDaysIso(today, -2);
  const latePickupStart = `${latePickup}T10:00:00+03:00`;
  const lateCompletedAt = new Date(Date.parse(latePickupStart) + 25 * 3_600_000).toISOString();
  const lateTotal = elifTotal("yikama", "orta", true);
  const lateBump = expressBumpPortion(lateTotal);
  const lateNet = lateTotal - lateBump;
  putOrder({
    id: "demo-live-express-late",
    status: "completed",
    express: true,
    packageId: "yikama",
    size: "orta",
    pickupDate: latePickup,
    deliveryDate: addCalendarDaysIso(latePickup, 1),
    total: lateTotal,
    commission: Math.round(lateNet * 0.1),
    paymentAmount: lateNet,
    expressRefund: lateBump,
    completedAt: lateCompletedAt,
    createdAt: at(addCalendarDaysIso(latePickup, -1), "18:40"),
  });
  const alreadyRefunded = db()
    .prepare(
      `SELECT id FROM wallet_ledger WHERE order_id = 'demo-live-express-late' AND kind = 'express_refund' LIMIT 1`,
    )
    .get() as { id: string } | undefined;
  if (!alreadyRefunded && lateBump > 0) {
    addBalance(DEMO_CUSTOMER_ID, lateBump, lateCompletedAt);
    insertLedger({
      userId: DEMO_CUSTOMER_ID,
      amount: lateBump,
      kind: "express_refund",
      orderId: "demo-live-express-late",
      at: lateCompletedAt,
    });
  }
}

export const DEMO_PHONES = {
  customer: DEMO_CUSTOMER_PHONE,
  serviceAdmin: DEMO_SERVICE_ADMIN_PHONE,
  superAdmin: DEMO_SUPER_ADMIN_PHONE,
  elif: "5321100001",
} as const;
