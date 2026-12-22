import { describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { getUserById } from "@/lib/db/auth";
import { insertOrderRow } from "@/lib/db/orders";
import { ensureProviderPriceGrid } from "@/lib/db/providerPrices";
import { ApiError } from "@/lib/errors";
import type { OrderStatusId } from "@/lib/status";
import { deleteAccount, deletionBlockReason, loadUser, requestOtp, updateProfile, verifyIdentity, verifyOtp } from "./authService";
import { listOrdersFor } from "./orderService";
import { getWallet, topupWallet } from "./walletService";
import { ensureLaundryOffer } from "./providerService";
import { getProvider, providersLive } from "./catalogService";

async function login(phone: string) {
  const sent = requestOtp(phone);
  return (await verifyOtp(phone, sent.demoCode!, true)).user;
}

function seedOrder(id: string, userId: string, status: OrderStatusId) {
  const now = new Date().toISOString();
  ensureProviderPriceGrid("elif");
  insertOrderRow({
    id,
    provider_id: "elif",
    package_id: "katlama",
    express: 0,
    drop_method: "kapi",
    slot: "2026-10-08 10:00–11:00",
    note: "",
    total: 150,
    commission: 15,
    status,
    created_at: now,
    updated_at: now,
    user_id: userId,
    delivery_mode: "door",
    scheduled_window_start: now,
    size: "kucuk",
    machine_units: 1,
    estimated_delivery_date: "2026-10-10",
    respond_by: now,
    public_code: `KL-${id.slice(-6)}`,
  });
}

function expectBusy(fn: () => unknown) {
  try {
    fn();
    expect.fail("409 ACCOUNT_BUSY bekleniyordu");
  } catch (e) {
    expect(e).toBeInstanceOf(ApiError);
    expect(e).toMatchObject({ status: 409, code: "ACCOUNT_BUSY" });
  }
}

describe("hesap silme = anonimleştirme", () => {
  it("A silinir → yeni kullanıcı B A'nın siparişlerini görmez; cüzdanlı hesap 500 vermeden silinir", async () => {
    const a = await login("5550007101");
    getWallet(a.id); // cüzdan satırı oluşur (eski hard delete'te FK hatası buradan çıkıyordu)
    seedOrder("ord-del-a-done", a.id, "completed");

    deleteAccount(a);

    const row = getUserById(a.id)!;
    expect(row.deleted_at).toBeTruthy();
    expect(row.phone).toBe(`deleted:${a.id}`);
    expect(row.name).toBe("");
    expect(row.passkey_id).toBeNull();
    expect(loadUser(a.id)).toBeNull();
    const order = db().prepare("SELECT user_id FROM orders WHERE id = ?").get("ord-del-a-done") as {
      user_id: string;
    };
    expect(order.user_id).toBe(a.id);

    const b = await login("5550007102");
    expect(listOrdersFor(b)).toEqual([]);

    const again = await login("5550007101");
    expect(again.id).not.toBe(a.id);
    expect(listOrdersFor(again)).toEqual([]);
  });

  it("açık sipariş varken 409 ACCOUNT_BUSY", async () => {
    const u = await login("5550007103");
    seedOrder("ord-del-open", u.id, "washing");
    expectBusy(() => deleteAccount(u));
    expect(loadUser(u.id)).not.toBeNull();
    // Y-N15: silme ekranı açılırken engel önceden söylenir.
    expect(deletionBlockReason(u)).toMatch(/Açık siparişin/);
  });

  it("rezerv veya bekleyen bakiye varken 409 ACCOUNT_BUSY", async () => {
    const u = await login("5550007104");
    getWallet(u.id);
    db().prepare("UPDATE wallets SET reserved = 50 WHERE user_id = ?").run(u.id);
    expectBusy(() => deleteAccount(u));
    db().prepare("UPDATE wallets SET reserved = 0, pending = 20 WHERE user_id = ?").run(u.id);
    expectBusy(() => deleteAccount(u));
    db().prepare("UPDATE wallets SET pending = 0 WHERE user_id = ?").run(u.id);
    deleteAccount(u);
    expect(loadUser(u.id)).toBeNull();
  });
});

describe("hesap silme: bakiye ve hizmet veren (Y8/Y9)", () => {
  it("kullanılabilir bakiye varsa açık onay ister; onayla silinir", async () => {
    const u = await login("5550007106");
    topupWallet(u.id, "kart", 250);
    try {
      deleteAccount(u);
      expect.fail("ACCOUNT_HAS_BALANCE bekleniyordu");
    } catch (e) {
      expect(e).toMatchObject({ status: 409, code: "ACCOUNT_HAS_BALANCE" });
      expect((e as Error).message).toContain("₺250");
    }
    expect(loadUser(u.id)).not.toBeNull();
    // Kullanılabilir bakiye engel değil (ekranda çek / vazgeç var).
    expect(deletionBlockReason(u)).toBeNull();
    deleteAccount(u, { forfeitBalance: true });
    expect(loadUser(u.id)).toBeNull();
  });

  it("davetli pilot veren silinemez; uygulamada kaydolan veren silinir ve haritadan düşer", async () => {
    expect(() => deleteAccount(loadUser("elif")!)).toThrow(expect.objectContaining({ code: "ACCOUNT_LOCKED" }));
    expect(deletionBlockReason(loadUser("elif")!)).toMatch(/pilot/);

    const u = await login("5550007107");
    ensureLaundryOffer(verifyIdentity(u, "Deniz Kaya"), {
      dryingType: "makine",
      packages: [{ id: "katlama", orta: 180 }],
      lat: 39.9,
      lng: 32.8,
      neighborhood: "Çukurambar",
    });
    const provider = loadUser(u.id)!;
    expect(provider.role).toBe("provider");

    seedOrder("ord-del-prov-open", "elif", "accepted");
    db().prepare("UPDATE orders SET provider_id = ? WHERE id = ?").run(provider.id, "ord-del-prov-open");
    expectBusy(() => deleteAccount(provider));
    db().prepare("UPDATE orders SET status = 'completed' WHERE id = ?").run("ord-del-prov-open");

    deleteAccount(provider);
    expect(loadUser(provider.id)).toBeNull();
    expect(providersLive(null).some((p) => p.id === provider.id)).toBe(false);
    expect(getProvider(provider.id)?.name).toBe("Silinmiş hesap");
  });
});

describe("kimlik rozeti", () => {
  it("ad değişince rozet düşmez (kullanıcı kimlik adımına atılmaz); geçersiz ad reddedilir", async () => {
    const u = await login("5550007105");
    const verified = verifyIdentity(u, "Ayşe Yılmaz");
    expect(verified.identityVerified).toBe(true);
    expect(updateProfile(verified, "Ayşe Yılmaz").identityVerified).toBe(true);
    const renamed = updateProfile(verified, "  Ayşegül   Şebnem Kaya ");
    expect(renamed.identityVerified).toBe(true);
    expect(renamed.name).toBe("Ayşegül Şebnem Kaya");
    expect(() => updateProfile(verified, "12 34")).toThrow(/rakam/);
    expect(() => verifyIdentity(u, "x".repeat(81))).toThrow(/en fazla/);
  });
});
