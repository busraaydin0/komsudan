import { beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db/client";
import { ApiError } from "@/lib/errors";
import { insertOrderItem } from "@/lib/db/orderItems";
import { insertOrderRow } from "@/lib/db/orders";
import { getProfile } from "@/lib/db/providers";
import {
  aggregateForProvider,
  insertReview,
  roundRating,
  writeProfileRating,
} from "@/lib/db/reviews";
import { requestOtp, verifyOtp } from "./authService";
import { createReview, ratingBreakdown, ratingForProvider, reviewSignalsForProvider } from "./reviewService";

describe("yorum ortalaması", () => {
  it("satır yoksa tohum puanı korur, karıştırmaz", () => {
    const seed = { rating: 4.9, reviews: 86 };
    expect(ratingForProvider("yorumsuz-veren", seed)).toEqual(seed);
    expect(ratingForProvider("yorumsuz-veren")).toEqual({ rating: 0, reviews: 0 });
  });

  it("yorum satırlarından AVG/COUNT üretir; sahte 86 karışmaz", () => {
    const { sum, count } = aggregateForProvider("elif");
    expect(count).toBe(8);
    expect(sum).toBe(39);
    expect(ratingForProvider("elif", { rating: 4.9, reviews: 86 })).toEqual({
      rating: 4.9,
      reviews: 8,
    });

    insertReview({
      id: "rev-test-agg-1",
      order_id: null,
      provider_id: "elif",
      rating: 1,
      body: "Test için düşük puan, ortalama düşsün.",
      author: "T.T.",
      created_at: "2026-08-29T12:00:00.000Z",
    });
    writeProfileRating("elif");

    const live = ratingForProvider("elif", { rating: 4.9, reviews: 86 });
    expect(live.reviews).toBe(9);
    expect(live.rating).toBe(roundRating(40, 9));
    expect(live.rating).toBe(4.4);

    const profile = getProfile("elif");
    expect(profile?.rating_avg).toBe(4.4);
    expect(profile?.rating_count).toBe(9);
  });
});

function seedOrder(id: string, userId: string, status: string, providerId = "elif") {
  const now = new Date().toISOString();
  insertOrderRow({
    id,
    provider_id: providerId,
    package_id: "yikama",
    express: 0,
    drop_method: "kapi",
    slot: "Bugün 18:00–19:00",
    note: "",
    total: 180,
    commission: 18,
    status: status as "completed",
    created_at: now,
    updated_at: now,
    user_id: userId,
    delivery_mode: "door",
    scheduled_window_start: now,
    size: "orta",
    machine_units: 2,
  });
  insertOrderItem({
    order_id: id,
    kind: "size",
    variant: "orta",
    qty: 1,
    unit_price: 180,
  });
}

async function customer(phone: string) {
  const sent = requestOtp(phone);
  return (await verifyOtp(phone, sent.demoCode!, true)).user;
}

describe("yorum kırılımı", () => {
  // Seed yorumlardan bağımsız: bu iki veren yorumsuz başlar.
  beforeAll(() => {
    db().prepare(`DELETE FROM reviews WHERE provider_id IN ('selin', 'leyla')`).run();
  });

  it("hiç yorum yoksa boyutlar ve tekrar oranı boştur", () => {
    expect(ratingBreakdown("selin")).toEqual({
      overall: 0,
      count: 0,
      quality: null,
      timeliness: null,
      communication: null,
      repeatRate: null,
    });
  });

  it("tek yorum genel puanı taşır; eksik alt puan ve tekrar null kalır", () => {
    insertReview({
      id: "rev-test-one",
      order_id: null,
      provider_id: "leyla",
      rating: 5,
      body: "Tek yorum, alt puan yok.",
      author: "A.A.",
      created_at: "2026-08-29T12:00:00.000Z",
    });
    expect(ratingBreakdown("leyla")).toEqual({
      overall: 5,
      count: 1,
      quality: null,
      timeliness: null,
      communication: null,
      repeatRate: null,
    });
  });

  it("alt puanlardan biri eksikse o boyut ortalamaya girmez", () => {
    insertReview({
      id: "rev-test-dim",
      order_id: null,
      provider_id: "burak",
      rating: 4,
      body: "Yalnızca kalite ve tekrar var.",
      author: "B.B.",
      created_at: "2026-08-29T12:00:00.000Z",
      quality: 5,
      would_repeat: 1,
    });
    const live = ratingBreakdown("burak");
    expect(live.quality).toBe(5);
    expect(live.timeliness).toBeNull();
    expect(live.communication).toBeNull();
    expect(live.repeatRate).toBe(1);
  });

  it("trust sinyali ham ortalama yanında rankScore üretir", () => {
    const signals = reviewSignalsForProvider("leyla");
    expect(signals.overall).toBe(5);
    expect(signals.count).toBe(1);
    expect(signals.rankScore).toBeLessThan(5);
    expect(signals.rankScore).toBeGreaterThan(4);
  });
});

describe("yorum yazma kuralları", () => {
  it("aynı siparişe ikinci yorumu, iptali ve tamamlanmamış siparişi reddeder", async () => {
    const user = await customer("5550000301");
    seedOrder("ord-rev-ok", user.id, "completed");
    seedOrder("ord-rev-cancel", user.id, "cancelled");
    seedOrder("ord-rev-open", user.id, "pending");

    const first = createReview(user, "ord-rev-ok", {
      rating: 5,
      body: "Teslim temizdi, tekrar bırakırım.",
      quality: 5,
      timeliness: 4,
      communication: 5,
      wouldRepeat: true,
    });
    expect(first.quality).toBe(5);
    expect(first.wouldRepeat).toBe(true);

    expect(() =>
      createReview(user, "ord-rev-ok", { rating: 4, body: "İkinci yorum olmamalıdır." }),
    ).toThrow(ApiError);
    expect(() =>
      createReview(user, "ord-rev-cancel", { rating: 2, body: "İptal siparişe yorum yok." }),
    ).toThrow(ApiError);
    expect(() =>
      createReview(user, "ord-rev-open", { rating: 3, body: "Bitmeyen siparişe yorum yok." }),
    ).toThrow(ApiError);
  });

  it("yalnız yıldız geçerli; kısa metin anlamlı uzunlukta olmalı (D14)", async () => {
    const user = await customer("5550000302");
    seedOrder("ord-rev-star", user.id, "completed");
    seedOrder("ord-rev-short", user.id, "completed");
    const starOnly = createReview(user, "ord-rev-star", { rating: 4, body: "" });
    expect(starOnly.rating).toBe(4);
    expect(starOnly.body).toBe("");
    expect(() => createReview(user, "ord-rev-short", { rating: 5, body: "iyi" })).toThrow(ApiError);
  });
});
