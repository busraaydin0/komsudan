import { describe, expect, it } from "vitest";
import { capitalizeNameTr, normalizePersonName, personNameError, publicPersonName } from "./personName";

describe("ad soyad doğrulama", () => {
  it("Türkçe adları kabul eder", () => {
    for (const ok of ["Ayşe Yılmaz", "Çağrı Öztürk", "Şebnem İnce-Gül", "Ali Er", "Hacı O'Neil", "  Gülşen   Rüzgâr "]) {
      expect(personNameError(ok)).toBeNull();
    }
  });

  it("rakam, tek kelime, tek harf ve uzun adları reddeder", () => {
    expect(personNameError("12 34")).toMatch(/rakam/);
    expect(personNameError("Ayşe")).toMatch(/soyad/);
    expect(personNameError("A B")).toMatch(/2 harf/);
    expect(personNameError("Ayşe K.")).toMatch(/harf/);
    expect(personNameError("Ayşe @@@")).toMatch(/harf/);
    expect(personNameError(`${"a".repeat(40)} ${"b".repeat(40)}`)).toMatch(/en fazla/);
    expect(personNameError("   ")).toMatch(/gerekli/);
  });

  it("boşlukları sadeleştirir ve herkese açık kısa adı üretir", () => {
    expect(normalizePersonName("  Ayşe   Yılmaz ")).toBe("Ayşe Yılmaz");
    expect(publicPersonName("Ayşegül Şebnem kaya")).toBe("Ayşegül Şebnem K.");
    expect(publicPersonName("Elif Y.")).toBe("Elif Y.");
    expect(publicPersonName("Deniz İnce")).toBe("Deniz İ.");
    expect(publicPersonName("Mehmet")).toBe("Mehmet");
    // Y-N8: Türkçe baş harf (i → İ, ı → I), tamamı büyük ad düzelir.
    expect(publicPersonName("ayşe yılmaz")).toBe("Ayşe Y.");
    expect(publicPersonName("ismail ılgaz")).toBe("İsmail I.");
    expect(capitalizeNameTr("AYŞE NUR KAYA")).toBe("Ayşe Nur Kaya");
    expect(capitalizeNameTr("zeynep ince-öztürk")).toBe("Zeynep İnce-Öztürk");
    expect(capitalizeNameTr("Elif McDonald")).toBe("Elif McDonald");
  });
});
