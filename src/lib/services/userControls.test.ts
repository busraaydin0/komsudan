import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/errors";
import { db } from "@/lib/db/client";
import { getUserById } from "@/lib/db/auth";
import { insertOrderRow, getOrderRow } from "@/lib/db/orders";
import { insertNotification, listNotificationsForUser } from "@/lib/db/notifications";
import type { CreateOrderInput } from "@/lib/types";
import { confirmPhoneChange, loadUser, requestOtp, requestPhoneChange, verifyOtp } from "./authService";
import { buildAccountExport, exportFileName } from "./accountExportService";
import { blockProvider, listMyBlocks, listProviderReports, reportProvider, unblockProvider } from "./blockService";
import { providersLive } from "./catalogService";
import { listNearby } from "./providerService";
import { createOrder } from "./orderService";
import { sendOrderMessage } from "./messageService";
import { notifyHandoffCodeRotated, notifyOrderMessage } from "./notificationService";
import { updateNotificationPrefs } from "./notificationPrefsService";

async function login(phone: string) {
  const sent = requestOtp(phone);
  return (await verifyOtp(phone, sent.demoCode!, true)).user;
}

function seedOrder(id: string, userId: string, providerId = "elif") {
  const now = new Date().toISOString();
  insertOrderRow({
    id,
    provider_id: providerId,
    package_id: "yikama",
    express: 0,
    drop_method: "kapi",
    slot: "Bugün 18:00–19:00",
    note: "gizli not",
    total: 180,
    commission: 18,
    status: "accepted",
    created_at: now,
    updated_at: now,
    user_id: userId,
    delivery_mode: "door",
    scheduled_window_start: now,
    size: "orta",
    machine_units: 2,
    public_code: `KL-${id.slice(-6)}`,
  });
}

function expectApi(fn: () => unknown, status: number, code: string) {
  try {
    fn();
    expect.fail(`${status} ${code} bekleniyordu`);
  } catch (e) {
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ status, code });
  }
}

async function expectApiAsync(p: Promise<unknown>, status: number, code: string) {
  await expect(p).rejects.toMatchObject({ status, code });
}

describe("KVKK veri dışa aktarma", () => {
  it("yalnız kendi verisi; karşı tarafın telefonu yok; saatte 3 sınırı", async () => {
    const a = await login("5550091001");
    const b = await login("5550091002");
    seedOrder("ord-exp-a-01", a.id);
    seedOrder("ord-exp-b-01", b.id);
    sendOrderMessage(a, "ord-exp-a-01", { body: "Merhaba, kapıdayım." });
    sendOrderMessage(b, "ord-exp-b-01", { body: "B'nin mesajı" });
    insertNotification({ userId: b.id, type: "order_ready", title: "B", body: "B'ye ait" });

    const out = buildAccountExport(a);
    const json = JSON.stringify(out);
    expect(out.account.phone).toBe(a.phone);
    expect(out.ordersAsCustomer.map((o) => o.id)).toEqual(["ord-exp-a-01"]);
    expect(out.ordersAsCustomer[0]).toHaveProperty("providerName");
    expect(out.messagesSent.map((m) => m.body)).toEqual(["Merhaba, kapıdayım."]);
    expect(json).not.toContain("ord-exp-b-01");
    expect(json).not.toContain("B'nin mesajı");
    expect(json).not.toContain(b.phone);
    const elifPhone = getUserById("elif")?.phone;
    if (elifPhone) expect(json).not.toContain(elifPhone);
    expect(json).not.toContain("code_hash");
    expect(exportFileName(new Date("2026-12-19T10:00:00Z"))).toBe("komsudan-verilerim-20261219.json");

    buildAccountExport(a);
    buildAccountExport(a);
    expectApi(() => buildAccountExport(a), 429, "RATE_LIMIT");
  });
});

describe("engelleme ve şikâyet", () => {
  it("engellenen veren katalogda/yakında görünmez, yeni sipariş 409 BLOCKED; engel kalkınca döner", async () => {
    const c = await login("5550091011");
    const visible = providersLive(c.id).map((p) => p.id);
    const target = visible[0];
    expect(target).toBeTruthy();

    blockProvider(c, target);
    expect(listMyBlocks(c).map((b) => b.providerId)).toEqual([target]);
    expect(providersLive(c.id).map((p) => p.id)).not.toContain(target);
    expect(providersLive(null).map((p) => p.id)).toContain(target);
    expect(listNearby({}, c.id).map((p) => p.id)).not.toContain(target);
    expectApi(
      () => createOrder({ providerId: target } as CreateOrderInput, c.id),
      409,
      "BLOCKED",
    );

    unblockProvider(c, target);
    expect(providersLive(c.id).map((p) => p.id)).toContain(target);
  });

  it("engelden önceki siparişin yazışması sürer, sonra açılan (ör. eski kayıt) siparişte reddedilir", async () => {
    const c = await login("5550091012");
    seedOrder("ord-blk-old-1", c.id, "elif");
    blockProvider(c, "elif");
    expect(() => sendOrderMessage(c, "ord-blk-old-1", { body: "Teslim saat kaçta?" })).not.toThrow();
    const elif = loadUser("elif")!;
    expect(() => sendOrderMessage(elif, "ord-blk-old-1", { body: "18:00 gibi." })).not.toThrow();

    seedOrder("ord-blk-new-1", c.id, "elif");
    const later = new Date(Date.now() + 1000).toISOString();
    db().prepare("UPDATE orders SET created_at = ? WHERE id = ?").run(later, "ord-blk-new-1");
    expect(getOrderRow("ord-blk-new-1")?.created_at).toBe(later);
    expectApi(() => sendOrderMessage(c, "ord-blk-new-1", { body: "Selam" }), 409, "BLOCKED");
  });

  it("şikâyet kaydolur, günde bir; yalnız yönetim listeler", async () => {
    const c = await login("5550091013");
    reportProvider(c, "elif", { reason: "kotu_hizmet", note: "Geç geldi." });
    expectApi(() => reportProvider(c, "elif", { reason: "diger" }), 429, "RATE_LIMIT");
    expectApi(() => listProviderReports(c), 403, "FORBIDDEN");

    db().prepare("UPDATE users SET super_admin = 1 WHERE id = ?").run(c.id);
    const staff = loadUser(c.id)!;
    const reports = listProviderReports(staff);
    expect(reports[0]).toMatchObject({ providerId: "elif", reason: "kotu_hizmet", status: "open", note: "Geç geldi." });
  });
});

describe("bildirim tercihleri", () => {
  it("kapatılan mesaj bildirimi gitmez; teslim kodu her zaman gider", async () => {
    const c = await login("5550091021");
    seedOrder("ord-pref-01", c.id);
    updateNotificationPrefs(c, { messages: false, orderUpdates: false, reminders: false, marketing: false });

    notifyOrderMessage(c.id, "ord-pref-01", "KL-PREF01");
    notifyHandoffCodeRotated(getOrderRow("ord-pref-01")!, "return", "123456");

    const types = listNotificationsForUser(c.id).map((n) => n.type);
    expect(types).toContain("handoff_code");
    expect(types).not.toContain("order_message");

    updateNotificationPrefs(c, { messages: true });
    notifyOrderMessage(c.id, "ord-pref-01", "KL-PREF01");
    expect(listNotificationsForUser(c.id).map((n) => n.type)).toContain("order_message");
  });
});

describe("telefon numarası değiştirme", () => {
  it("alınmış numara 409, yanlış kod 400; doğru kodla numara değişir ve eski oturumlar kapanır", async () => {
    const a = await login("5550091031");
    await login("5550091032");

    expectApi(() => requestPhoneChange(a, "5550091032"), 409, "PHONE_TAKEN");
    expectApi(() => requestPhoneChange(a, "5550091031"), 400, "VALIDATION_ERROR");

    const sent = requestPhoneChange(a, "5550091033");
    expect(sent.demoCode).toMatch(/^\d{6}$/);
    const wrong = sent.demoCode === "000000" ? "111111" : "000000";
    await expectApiAsync(confirmPhoneChange(a, "5550091033", wrong), 400, "INVALID_OTP");

    const before = (db().prepare("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?").get(a.id) as { n: number }).n;
    expect(before).toBeGreaterThan(0);
    const tokens = await confirmPhoneChange(a, "5550091033", sent.demoCode!);
    expect(tokens.user.phone).toBe(sent.phone);
    const sessions = db().prepare("SELECT token FROM sessions WHERE user_id = ?").all(a.id) as unknown[];
    expect(sessions).toHaveLength(1);
    const liveRefresh = db()
      .prepare("SELECT COUNT(*) AS n FROM refresh_tokens WHERE user_id = ? AND revoked_at IS NULL")
      .get(a.id) as { n: number };
    expect(liveRefresh.n).toBe(1);

    // Eski numarayla giriş artık yeni ve boş bir hesap açar.
    const fresh = await login("5550091031");
    expect(fresh.id).not.toBe(a.id);
  });
});
