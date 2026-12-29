import { afterEach, describe, expect, it, vi } from "vitest";
import { getHandoffCode } from "@/lib/db/handoffCodes";
import { getOrderRow } from "@/lib/db/orders";
import { listNotificationsForUser } from "@/lib/db/notifications";
import { ApiError } from "@/lib/errors";
import { addPhoto } from "@/lib/services/photoService";
import { openPickupWindowNow } from "@/lib/testing/pickupWindow";
import { buildProviderCalendar } from "./calendarService";
import { loadUser, requestOtp, verifyOtp } from "./authService";
import { addOrderPhoto, applyOrderAction, createOrder, getOrderFor, listOrdersFor } from "./orderService";
import { confirmPickupAtDoor, respondPriceChange } from "./pickupConfirmService";
import { notifyOrderMessage } from "./notificationService";
import { topupWallet } from "./walletService";
import { delayOrder } from "./delayOrderService";
import { assertDeliveryDayReached } from "./pickupTimingService";

const MINI_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const ADDRESS = "Cevizlidere Cad. 12/5, B blok";

async function login(phone: string) {
  const sent = requestOtp(phone);
  return (await verifyOtp(phone, sent.demoCode!, true)).user;
}

function windows() {
  const cal = buildProviderCalendar("elif", new Date(), false).filter((w) => w.selectable);
  const pickup = cal[0]!;
  const delivery = cal[cal.length - 1]!;
  return {
    pickup: { date: pickup.date, windowStart: pickup.start, windowEnd: pickup.end },
    delivery: { date: delivery.date, windowStart: delivery.start, windowEnd: delivery.end },
  };
}

async function accepted(phone: string) {
  const customer = await login(phone);
  topupWallet(customer.id, "kart", 2000);
  const order = createOrder(
    {
      providerId: "elif",
      packageId: "katlama",
      size: "kucuk",
      addons: [],
      drop: "kapi",
      note: "",
      address: ADDRESS,
      ...windows(),
    },
    customer.id,
  );
  const provider = loadUser("elif")!;
  applyOrderAction(order.id, "accept", provider);
  return { customer, provider, id: order.id };
}

function codeOf(e: unknown) {
  return e instanceof ApiError ? e.code : null;
}

afterEach(() => vi.useRealTimers());

describe("müşteri sipariş görünümü (K1–K3, Y10, O15)", () => {
  it("müşterinin listesi foto, randevu ve itiraz durumunu taşır; verenin listesi hafif kalır", async () => {
    vi.useFakeTimers({ now: new Date("2026-06-15T10:00:00+03:00") });
    const { customer, provider, id } = await accepted("5550009101");
    openPickupWindowNow(id);
    addPhoto(id, MINI_PNG, "dropoff");
    confirmPickupAtDoor(provider, id, { confirmedSize: "buyuk", addons: [], colorGroups: 2 });

    const mine = listOrdersFor(customer).find((o) => o.id === id)!;
    expect(mine.photos.some((p) => p.kind === "dropoff")).toBe(true);
    expect(mine.pickup).not.toBeNull();
    expect(mine.dispute).not.toBeNull();
    expect(mine.priceChange).toBe("pending");
    expect(mine.doorAddress).toBe(ADDRESS);

    const theirs = listOrdersFor(provider).find((o) => o.id === id)!;
    expect(theirs.photos).toEqual([]);
  });

  it("adres verene yalnız kabulden sonra ve iş sürerken görünür", async () => {
    vi.useFakeTimers({ now: new Date("2026-06-15T10:00:00+03:00") });
    const customer = await login("5550009102");
    topupWallet(customer.id, "kart", 2000);
    const order = createOrder(
      { providerId: "elif", packageId: "katlama", size: "kucuk", addons: [], drop: "kapi", note: "", address: ADDRESS, ...windows() },
      customer.id,
    );
    const provider = loadUser("elif")!;
    expect(getOrderFor(provider, order.id).doorAddress).toBeUndefined();
    applyOrderAction(order.id, "accept", provider);
    expect(getOrderFor(provider, order.id).doorAddress).toBe(ADDRESS);
    applyOrderAction(order.id, "cancel", customer);
    expect(getOrderFor(provider, order.id).doorAddress).toBeNull();
  });

  it("kapı kontrolü kabul edilir edilmez yapılabilir; kodsuz teslim teslim gününü bekler", async () => {
    vi.useFakeTimers({ now: new Date("2026-06-15T10:00:00+03:00") });
    const { provider, id } = await accepted("5550009103");
    const pickupStart = getOrderFor(provider, id).pickup!;
    expect(`${pickupStart.date}T${pickupStart.windowStart}`).not.toBe("2026-06-15T10:00");

    // Alım saati gelmeden de kapı fotoğrafı ve boy kaydı yapılabilir (hizmet veren kapıya erken varabilir).
    addOrderPhoto(provider, id, MINI_PNG, "dropoff");
    confirmPickupAtDoor(provider, id, { confirmedSize: "kucuk", addons: [], colorGroups: 1 });
    expect(getOrderRow(id)!.pickup_confirmed_at).not.toBeNull();

    // Kodsuz teslim teslim gününden önce bildirilemez.
    let early: unknown;
    try {
      assertDeliveryDayReached(getOrderRow(id)!);
    } catch (e) {
      early = e;
    }
    expect(codeOf(early)).toBe("DELIVERY_TOO_EARLY");
    const day = getOrderFor(provider, id).delivery!.date;
    expect(() => assertDeliveryDayReached(getOrderRow(id)!, Date.parse(`${day}T09:00:00+03:00`))).not.toThrow();
  });

  it("fiyat onayı kapı özetini de onaylar, alım kodu açılır; müşteriye bildirim gider (O2, O4)", async () => {
    vi.useFakeTimers({ now: new Date("2026-06-15T10:00:00+03:00") });
    const { customer, provider, id } = await accepted("5550009104");
    openPickupWindowNow(id);
    addPhoto(id, MINI_PNG, "dropoff");
    confirmPickupAtDoor(provider, id, { confirmedSize: "buyuk", addons: [], colorGroups: 1 });
    const notes = listNotificationsForUser(customer.id).filter((n) => n.order_id === id);
    expect(notes.some((n) => n.type === "order_pickup_summary" && /onayın gerekiyor/.test(n.title))).toBe(true);

    respondPriceChange(customer, id, "approve");
    const row = getOrderRow(id)!;
    expect(row.pickup_summary_approved_at).not.toBeNull();
    expect(getOrderFor(customer, id).pickupHandoffCode).toBe(getHandoffCode(id, "pickup")!.code);
  });

  it("alım kodu kabul edilir edilmez görünür, özet onayında değişmez; kapı kontrolünden önce girilemez", async () => {
    vi.useFakeTimers({ now: new Date("2026-06-15T10:00:00+03:00") });
    const { customer, provider, id } = await accepted("5550009131");
    const early = getOrderFor(customer, id).pickupHandoffCode;
    expect(early).toMatch(/^\d{4}$/);
    expect(() => applyOrderAction(id, "advance", provider, early!)).toThrow();
    expect(getHandoffCode(id, "pickup")!.used_at).toBeNull();
    expect(getHandoffCode(id, "pickup")!.attempts).toBe(0);
    addPhoto(id, MINI_PNG, "dropoff");
    confirmPickupAtDoor(provider, id, { confirmedSize: "buyuk", addons: [], colorGroups: 1 });
    respondPriceChange(customer, id, "approve");
    expect(getOrderFor(customer, id).pickupHandoffCode).toBe(early);
    applyOrderAction(id, "advance", provider, early!);
    expect(getOrderFor(customer, id).status).toBe("dropped_off");
  });

  it("iptal edilen siparişte alım kodu gösterilmez (O8)", async () => {
    vi.useFakeTimers({ now: new Date("2026-06-15T10:00:00+03:00") });
    const { customer, provider, id } = await accepted("5550009105");
    openPickupWindowNow(id);
    addPhoto(id, MINI_PNG, "dropoff");
    confirmPickupAtDoor(provider, id, { confirmedSize: "buyuk", addons: [], colorGroups: 1 });
    respondPriceChange(customer, id, "approve");
    expect(getOrderFor(customer, id).pickupHandoffCode).not.toBeNull();
    delayOrder(provider, id, "Makine arızalandı", 24);
    applyOrderAction(id, "cancel", customer);
    expect(getOrderFor(customer, id).status).toBe("cancelled");
    expect(getOrderFor(customer, id).pickupHandoffCode).toBeNull();
  });
});

describe("mesaj bildirimi gruplanır (O3)", () => {
  it("okunmamış bildirim varken yeni satır açılmaz, sayı artar", async () => {
    vi.useFakeTimers({ now: new Date("2026-06-15T10:00:00+03:00") });
    const { customer: user, id } = await accepted("5550009106");
    notifyOrderMessage(user.id, id, "KL-GRUP");
    notifyOrderMessage(user.id, id, "KL-GRUP");
    notifyOrderMessage(user.id, id, "KL-GRUP");
    const rows = listNotificationsForUser(user.id).filter((n) => n.type === "order_message" && n.order_id === id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.body).toBe("KL-GRUP siparişinde 3 yeni mesaj var.");
  });
});
