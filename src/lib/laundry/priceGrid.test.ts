import { describe, expect, it } from "vitest";
import {
  defaultSizePricesFromOrta,
  packageOrderWarning,
  parsePriceText,
  selectedOfferPriceIssue,
  sizePriceRangeLabel,
} from "./priceGrid";

describe("priceGrid", () => {
  it("eski parça fiyatını ×12 ile, orta ₺ fiyatını olduğu gibi çevirir", () => {
    expect(defaultSizePricesFromOrta("tam", 18)).toEqual({ kucuk: 156, orta: 216, buyuk: 335 });
    expect(defaultSizePricesFromOrta("tam", 216)).toEqual({ kucuk: 156, orta: 216, buyuk: 335 });
    expect(defaultSizePricesFromOrta("tam", 520).buyuk).toBe(780);
  });

  it("ham metin: boş → null (1'e atlamaz)", () => {
    expect(parsePriceText("")).toBeNull();
    expect(parsePriceText("2a16")).toBe(216);
  });

  it("aralık etiketi PLATFORM_SIZE_PRICE'tan", () => {
    expect(sizePriceRangeLabel("katlama", "orta")).toBe("120–420 ₺");
  });

  it("yikama ≤ katlama ≤ tam değilse uyarır (engellemez)", () => {
    expect(packageOrderWarning({ yikama: 108, katlama: 156, tam: 216 })).toBeNull();
    expect(packageOrderWarning({ yikama: 200, tam: 180 })).toContain("Sadece yıkama");
    expect(packageOrderWarning({ katlama: 156, tam: null })).toBeNull();
  });

  it("yalnız seçili paketin fiyatı zorunlu", () => {
    expect(selectedOfferPriceIssue([], { tam: "216" })).toBe("En az bir paket seç.");
    expect(selectedOfferPriceIssue(["tam"], { yikama: "", katlama: "", tam: "216" })).toBeNull();
    expect(selectedOfferPriceIssue(["katlama", "tam"], { katlama: "", tam: "216" })).toContain(
      "Yıkama + katlama",
    );
  });
});
