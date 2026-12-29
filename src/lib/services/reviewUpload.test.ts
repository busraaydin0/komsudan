import { describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));

import { POST as postReview } from "@/app/api/orders/[id]/review/route";
import { insertOrderRow } from "@/lib/db/orders";
import { ensureProviderPriceGrid } from "@/lib/db/providerPrices";
import { ApiError } from "@/lib/errors";
import { requestOtp, verifyOtp } from "./authService";
import { parsePhotoUpload, PHOTO_BYTES } from "./photoService";
import { reviewForOrder } from "./reviewService";

async function login(phone: string) {
  const sent = requestOtp(phone);
  return verifyOtp(phone, sent.demoCode!, true);
}

function seedCompleted(id: string, userId: string) {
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
    status: "completed",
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

function post(id: string, token: string, body: BodyInit, headers: Record<string, string> = {}) {
  return postReview(
    new Request(`http://localhost/api/orders/${id}/review`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, ...headers },
      body,
    }),
    { params: Promise.resolve({ id }) },
  );
}

describe("D4 yorum girdisi", () => {
  it("puan sayı değilse 400 VALIDATION_ERROR (409 değil)", async () => {
    const s = await login("5550006301");
    seedCompleted("ord-rev-nan", s.user.id);
    const form = new FormData();
    form.set("rating", "abc");
    form.set("body", "Gayet temiz ve zamanında geldi.");
    const res = await post("ord-rev-nan", s.accessToken, form);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: { code: "VALIDATION_ERROR" } });
    expect(reviewForOrder("ord-rev-nan")).toBeNull();
  });

  it("multipart olmayan gövde 500 değil 400", async () => {
    const s = await login("5550006302");
    seedCompleted("ord-rev-json", s.user.id);
    const res = await post("ord-rev-json", s.accessToken, JSON.stringify({ rating: 5 }), {
      "content-type": "application/json",
    });
    expect(res.status).toBe(400);
  });

  it("geçersiz fotoğraf yorumdan önce reddedilir; yorum yarım kaydedilmez", async () => {
    const s = await login("5550006303");
    seedCompleted("ord-rev-photo", s.user.id);
    const form = new FormData();
    form.set("rating", "5");
    form.set("body", "Gayet temiz ve zamanında geldi.");
    form.append("file", new File([Buffer.from("not an image at all")], "x.txt"));
    const res = await post("ord-rev-photo", s.accessToken, form);
    expect(res.status).toBe(400);
    expect(reviewForOrder("ord-rev-photo")).toBeNull();
  });
});

describe("D5 yükleme boyutu", () => {
  it("Content-Length sınırı aşınca gövde okunmadan 413", async () => {
    const req = new Request("http://localhost/api/me/photos", {
      method: "POST",
      headers: { "content-length": String(PHOTO_BYTES * 2), "content-type": "image/png" },
      body: "x",
    });
    await expect(parsePhotoUpload(req)).rejects.toMatchObject({ status: 413, code: "PAYLOAD_TOO_LARGE" });
    await expect(parsePhotoUpload(req)).rejects.toBeInstanceOf(ApiError);
  });

  it("iOS filename* içeren multipart fotoğrafı okunur", async () => {
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
    const boundary = "----WebKitFormBoundaryIOS";
    const raw = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\n` +
          'Content-Disposition: form-data; name="file"; filename="IMG_0001.jpg"; filename*=UTF-8\'\'IMG_0001.jpg\r\n' +
          "Content-Type: image/jpeg\r\n\r\n",
      ),
      jpeg,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const req = new Request("http://localhost/api/orders/x/photos", {
      method: "POST",
      headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
      body: raw,
    });
    const parsed = await parsePhotoUpload(req);
    expect(parsed.buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))).toBe(true);
  });
});
