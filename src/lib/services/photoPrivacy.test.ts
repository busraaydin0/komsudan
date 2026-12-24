import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));

import { GET as getPhotoRoute } from "@/app/api/photos/[id]/route";
import { insertOrderRow } from "@/lib/db/orders";
import { ensureProviderPriceGrid } from "@/lib/db/providerPrices";
import { addPhoto, addPortfolioPhoto, readPhoto, workPhotosForProvider } from "./photoService";
import { loadUser, requestOtp, verifyOtp } from "./authService";

const MINI_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function login(phone: string) {
  const sent = requestOtp(phone);
  return verifyOtp(phone, sent.demoCode!, true);
}

function seedWashing(id: string, userId: string) {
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
    status: "washing",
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

function get(id: string, token?: string) {
  return getPhotoRoute(
    new Request(`http://localhost/api/photos/${id}`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    }),
    { params: Promise.resolve({ id }) },
  );
}

describe("Y4 sipariş fotoğrafı gizliliği", () => {
  it("verenin herkese açık iş fotoğraflarında sipariş fotoğrafı yok, portföy var", async () => {
    const { user } = await login("5550006101");
    seedWashing("ord-photo-pub", user.id);
    const door = addPhoto("ord-photo-pub", MINI_PNG, "delivery");
    const portfolio = addPortfolioPhoto("elif", MINI_PNG);
    const ids = workPhotosForProvider("elif", 50).map((p) => p.id);
    expect(ids).toContain(portfolio.id);
    expect(ids).not.toContain(door.id);
  });

  it("sipariş fotoğrafı yalnız taraflara; oturumsuz ve yabancıya 404 zarfı", async () => {
    const owner = await login("5550006102");
    const stranger = await login("5550006103");
    seedWashing("ord-photo-priv", owner.user.id);
    const door = addPhoto("ord-photo-priv", MINI_PNG, "delivery");

    expect(readPhoto(door.id, null)).toBeUndefined();
    expect(readPhoto(door.id, stranger.user)).toBeUndefined();
    expect(readPhoto(door.id, loadUser("elif"))?.isPrivate).toBe(true);

    const anon = await get(door.id);
    expect(anon.status).toBe(404);
    expect(await anon.json()).toMatchObject({ error: { code: "NOT_FOUND" } });
    expect((await get(door.id, stranger.accessToken)).status).toBe(404);

    const mine = await get(door.id, owner.accessToken);
    expect(mine.status).toBe(200);
    expect(mine.headers.get("cache-control")).toBe("private, no-store");
  });

  it("portföy fotoğrafı herkese açık ve önbelleklenebilir", async () => {
    const photo = addPortfolioPhoto("elif", MINI_PNG);
    const res = await get(photo.id);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("public");
  });
});
