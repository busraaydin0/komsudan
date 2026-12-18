import { describe, expect, it } from "vitest";
import { insertUser } from "@/lib/db/auth";
import { getSizePrice, listSizePrices } from "@/lib/db/providerPrices";
import { listPackages } from "@/lib/db/providers";
import { listPrice, listPricedTag, packagePriceLabel, quoteForProvider } from "@/lib/laundry/customerUi";
import { quoteForProviderOrder } from "@/lib/pricingServer";
import { tl } from "@/lib/pricing";
import { laundryOfferSchema, profilePatchSchema } from "@/lib/validation/provider.schema";
import { loadUser } from "./authService";
import { getProvider } from "./catalogService";
import { ensureLaundryOffer, patchMyProfile } from "./providerService";

const BASE = { size: "orta" as const, addons: [], pickupDate: "2026-12-20" };

describe("fiyat tek kaynak (provider_prices ızgarası)", () => {
  it("seed: Elif tam/orta 216 ₺, liste etiketi = sunucu teklifi", () => {
    const elif = getProvider("elif")!;
    expect(elif.laundryPrices?.sizes.tam?.orta).toBe(216);
    expect(listPrice(elif)).toBe(216);
    expect(listPricedTag(216)).toBe(`${tl(216)} / orta boy`);
    const server = quoteForProviderOrder("elif", "tam", "orta", [], false);
    expect(server.total).toBe(listPrice(elif));
    // Geriye uyum: eski price_per_kg orta boy fiyatıyla aynı.
    expect(listPackages("elif").find((r) => r.id === "elif:tam")?.price_per_kg).toBe(216);
  });

  it("veren orta fiyatı değiştirince teklif toplamı ve katalog etiketi aynı değeri verir", () => {
    const elif = loadUser("elif")!;
    patchMyProfile(elif, {
      packages: [
        { id: "yikama", kucuk: 90, orta: 120, buyuk: 180 },
        { id: "katlama", kucuk: 120, orta: 170, buyuk: 260 },
        { id: "tam", kucuk: 180, orta: 250, buyuk: 390 },
      ],
    });
    const p = getProvider("elif")!;
    expect(p.laundryPrices?.sizes.tam).toMatchObject({ kucuk: 180, orta: 250, buyuk: 390, makine3: 750 });
    expect(listPrice(p)).toBe(250);
    expect(packagePriceLabel(p, "katlama")).toBe(`${tl(170)} / orta boy`);

    const server = quoteForProviderOrder("elif", "tam", "orta", [], false);
    const client = quoteForProvider(p, { ...BASE, pkg: "tam" });
    expect(server.total).toBe(250);
    expect(client.total).toBe(server.total);
    expect(getSizePrice("elif", "katlama", "buyuk")).toBe(260);
    expect(listPackages("elif").find((r) => r.id === "elif:tam")?.price_per_kg).toBe(250);
    expect(p.packages.find((x) => x.id === "tam")?.pricePerPiece).toBe(250);
  });

  it("tam paket kapalıysa etiket açık paketlerin en düşük orta fiyatı", () => {
    const elif = loadUser("elif")!;
    patchMyProfile(elif, {
      packages: [
        { id: "yikama", orta: 140 },
        { id: "katlama", orta: 130 },
      ],
    });
    const p = getProvider("elif")!;
    expect(p.packages.map((x) => x.id).sort()).toEqual(["katlama", "yikama"]);
    expect(listPrice(p)).toBe(130);
    // Küçük/büyük gelmeyince ortadan türetilir.
    expect(listSizePrices("elif", "yikama").find((r) => r.size === "kucuk")?.price).toBe(101);
  });

  it("onboarding orta boy ₺ fiyatını ızgaraya yazar (×12 yok)", () => {
    const user = loadUser(insertUser("5550007711").id)!;
    ensureLaundryOffer(user, {
      dryingType: "makine",
      packages: [{ id: "katlama", orta: 180 }],
      lat: 39.9,
      lng: 32.8,
      neighborhood: "Çukurambar",
    });
    expect(getSizePrice(user.id, "katlama", "orta")).toBe(180);
    expect(quoteForProviderOrder(user.id, "katlama", "orta", [], false).total).toBe(180);
    expect(listPackages(user.id)[0]?.price_per_kg).toBe(180);
  });
});

describe("fiyat doğrulama (PLATFORM_SIZE_PRICE)", () => {
  const ok = (packages: unknown) => profilePatchSchema.safeParse({ packages });
  const firstMessage = (r: ReturnType<typeof ok>) => (r.success ? null : r.error.issues[0]?.message);

  it("aralık içindeki ızgarayı kabul eder", () => {
    expect(ok([{ id: "tam", kucuk: 110, orta: 160, buyuk: 240 }]).success).toBe(true);
    expect(ok([{ id: "tam", kucuk: 380, orta: 520, buyuk: 780 }]).success).toBe(true);
  });

  it("aralık dışını Türkçe mesajla reddeder", () => {
    expect(firstMessage(ok([{ id: "tam", orta: 159 }]))).toBe(
      "Yıkama + ütü + katlama · orta boy fiyatı 160–520 ₺ arasında olmalı.",
    );
    expect(firstMessage(ok([{ id: "yikama", orta: 321 }]))).toContain("90–320 ₺");
    expect(firstMessage(ok([{ id: "katlama", orta: 150, buyuk: 700 }]))).toContain("180–620 ₺");
  });

  it("eski parça fiyatı (18) artık geçmez; küçük > orta reddedilir", () => {
    expect(ok([{ id: "tam", orta: 18 }]).success).toBe(false);
    expect(ok([{ id: "tam", pricePerPiece: 18 }]).success).toBe(false);
    expect(firstMessage(ok([{ id: "tam", kucuk: 300, orta: 200 }]))).toContain("küçük boy orta boydan pahalı");
  });

  it("onboarding şeması da aynı sınırları kullanır", () => {
    const base = { dryingType: "makine", lat: 39.9, lng: 32.8, neighborhood: "Çukurambar" };
    expect(laundryOfferSchema.safeParse({ ...base, packages: [{ id: "tam", orta: 216 }] }).success).toBe(true);
    expect(laundryOfferSchema.safeParse({ ...base, packages: [{ id: "tam", orta: 99 }] }).success).toBe(false);
  });
});
