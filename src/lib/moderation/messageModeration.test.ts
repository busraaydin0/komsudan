import { describe, expect, it } from "vitest";
import { blockedCopy, moderateMessage } from "./messageModeration";
import { normalizeForMatch } from "./normalize";
import { hasPersonalInfo, hasSpelledNumber } from "./personalInfo";
import { hasProfanity } from "./profanity";
import { hasContactHandle, isOffPlatform } from "./offPlatform";

const verdict = (s: string) => moderateMessage(s).decision;

describe("mesaj moderasyonu", () => {
  it("normalize harf tekrarı ve ayırıcıyı yok sayar", () => {
    expect(normalizeForMatch("Siiikkk t.i.r")).toContain("siktir");
  });

  it("küfür block, normal cümle allow", () => {
    expect(hasProfanity("siktir git")).toBe(true);
    expect(verdict("siktir git")).toBe("block");
    expect(verdict("Yarın 14:00 uygun mudur?")).toBe("allow");
    expect(verdict("3 adet gömlek bırakacağım")).toBe("allow");
  });

  it("noktalı, boşluklu, kısaltılmış küfür block (O14)", () => {
    for (const s of ["amk ya", "a.m.k", "A M K", "amkkk", "@mk", "aq", "a.q.", "s i k t i r", "sik tir git", "oç", "piç", "Orospu", "s1kt1r", "yavşak", "amına koyayım"]) {
      expect(hasProfanity(s), s).toBe(true);
      expect(blockedCopy(moderateMessage(s).reason)).toMatch(/küfür/);
    }
  });

  it("normal Türkçe kelimeler küfür sayılmaz", () => {
    for (const s of [
      "Yaşı Kerim Bey'in kapısına bırakırım",
      "Ama kapı kodu 12",
      "Amca evde mi?",
      "Sıkıntı yok, akşam alırım",
      "Kasım ayında da yıkatırım",
      "Ocak ayı boyunca",
      "Pikap gibi ses çıkarıyor makine",
    ]) {
      expect(hasProfanity(s), s).toBe(false);
    }
    expect(verdict("Ama yine de teşekkürler, emeğine sağlık")).toBe("allow");
    expect(verdict("Teslimde bir pic atar mısın?")).toBe("allow");
    expect(verdict("Sitenin arka kapısı, B blok 4. kat")).toBe("allow");
  });

  it("harfi düşmüş ve aralıklı hakaret türevleri block", () => {
    expect(hasProfanity("orospu")).toBe(true);
    expect(hasProfanity("orspu")).toBe(true);
    expect(hasProfanity("orosp")).toBe(true);
    expect(hasProfanity("o r s p u")).toBe(true);
    expect(hasProfanity("or$pu")).toBe(true);
    expect(hasProfanity("orspular")).toBe(true);
    expect(hasProfanity("sktr git")).toBe(true);
    expect(moderateMessage("orspu").decision).toBe("block");
    expect(moderateMessage("spor ayakkabı yıkansın").decision).toBe("allow");
    expect(moderateMessage("çarşafı serdim").decision).toBe("allow");
    expect(moderateMessage("Yarın 14:00 uygun mudur?").decision).toBe("allow");
  });

  it("telefon e-posta IBAN block, kısa sayı değil", () => {
    expect(hasPersonalInfo("0532 111 22 33 ara")).toBe(true);
    expect(hasPersonalInfo("5321112233")).toBe(true);
    expect(hasPersonalInfo("bana yaz: ali@posta.com")).toBe(true);
    expect(hasPersonalInfo("TR33 0006 1005 1978 6457 8413 26")).toBe(true);
    expect(hasPersonalInfo("3 adet gömlek")).toBe(false);
    expect(hasPersonalInfo("Yarın 14:00 uygun mudur?")).toBe(false);
    expect(verdict("Numaram 05321112233")).toBe("block");
  });

  it("yazıyla telefon block; kısa sayılar geçer", () => {
    expect(hasSpelledNumber("beş üç iki bir bir sıfır sıfır")).toBe(true);
    expect(hasSpelledNumber("sıfır beş yüz otuz iki yüz on")).toBe(true);
    expect(hasSpelledNumber("532 bir bir sıfır sıfır doksan")).toBe(true);
    expect(verdict("numaram beş üç iki bir bir sıfır sıfır dokuz sıfır")).toBe("block");
    expect(blockedCopy(moderateMessage("beş üç iki bir bir sıfır sıfır").reason)).toMatch(/telefon/);
    expect(hasSpelledNumber("on iki gömlek ve bir yorgan")).toBe(false);
    expect(hasSpelledNumber("saat on bir buçukta 3 poşet")).toBe(false);
    expect(hasSpelledNumber("21.12.2026 günü 10:00-12:00")).toBe(false);
  });

  it("sosyal medya hesabı paylaşımı block", () => {
    for (const s of ["ig: @elifyikar", "insta: elif.yikar", "instagram elifyikar34", "beni @elif_yikar diye bul", "t.me/elifyikar", "wa.me/905321100090", "telegram: elifyikar"]) {
      expect(hasContactHandle(s), s).toBe(true);
      expect(verdict(s), s).toBe("block");
    }
    expect(hasContactHandle("insta hesabım yok")).toBe(false);
    expect(hasContactHandle("ali@posta.com")).toBe(false);
  });

  it("başka uygulamaya davet block, yalnız anma warn", () => {
    expect(isOffPlatform("WhatsApp'tan yaz")).toBe(true);
    expect(verdict("WhatsApp'tan yaz")).toBe("block");
    expect(verdict("whatsapp yaz bana")).toBe("block");
    expect(verdict("vatsap yaz")).toBe("block");
    expect(verdict("vatsapp'tan ulaş")).toBe("block");
    expect(verdict("instagramdan ekle beni")).toBe("block");
    expect(verdict("wtsp den bak")).toBe("warn");
    expect(verdict("WhatsApp kullanmıyorum, burada konuşalım")).toBe("warn");
    expect(verdict("IBAN atayım")).toBe("block");
  });

  it("ayırıcılı telefon ve gizlenmiş e-posta block", () => {
    expect(verdict("532 110 0090")).toBe("block");
    expect(verdict("0 (532) 110 00 90")).toBe("block");
    expect(verdict("+90 532-110-00-90 ara")).toBe("block");
    expect(verdict("ali at gmail com")).toBe("block");
    expect(verdict("ali (at) hotmail nokta com")).toBe("block");
  });

  it("normal saat, adet ve tarih geçer", () => {
    expect(verdict("14:00")).toBe("allow");
    expect(verdict("2 yorgan")).toBe("allow");
    expect(verdict("21.12.2026 günü 10:00-12:00 arası gelirim")).toBe("allow");
    expect(verdict("Kapı no 12, 3. kat")).toBe("allow");
    expect(verdict("Saat ikide gelir misin, at gibi koştum")).toBe("allow");
    expect(verdict("Bir iki gün sürebilir, ararsan haber veririm")).toBe("allow");
  });

  it("uygulama dışı ödeme teklifi block (O14)", () => {
    for (const s of [
      "elden nakit öderim",
      "Parayı elden veririm",
      "Siparişi uygulama dışında nakit yapalım mı?",
      "Uygulamanın dışından halledelim",
      "Sana 50 lira fazladan vereyim",
      "fazladan vereyim, hızlı olsun",
      "20 tl bahşiş",
      "iban yolla",
      "IBAN'ını gönderir misin",
      "havale yaparım",
      "nakit vereyim",
    ]) {
      expect(moderateMessage(s), s).toEqual({ decision: "block", reason: "off_platform" });
      expect(blockedCopy(moderateMessage(s).reason)).toMatch(/ödeme/);
    }
  });

  it("iletişim bilgisi isteme ve yazıyla 05 önekli numara block (O14)", () => {
    for (const s of ["numaranı ver", "Telefonunu yazar mısın", "numaran ne", "Telefonum sıfır beş yüz otuz iki", "0 beş üç iki"]) {
      expect(moderateMessage(s), s).toEqual({ decision: "block", reason: "contact" });
    }
  });

  it("yaygın hakaretler block (O14)", () => {
    for (const s of ["salak", "Sen salaksın", "mal mısın", "MAL MISIN SEN", "malın teki", "aptal", "geri zekalı", "dangalak"]) {
      expect(hasProfanity(s), s).toBe(true);
    }
  });

  it("O14 yanlış pozitif yok: malzeme, kalem, elden teslim, kapı numarası", () => {
    for (const s of [
      "Malzeme listesi hazır, kalem de getir",
      "Mal teslim alındı, teşekkürler",
      "Normal yıkama yeter",
      "Çamaşırı elden teslim alırım, kapıda olurum",
      "Kapı numaranı yazar mısın?",
      "Daire numaranı ver lütfen",
      "Ekstra ücret var mı?",
      "Uygulamadan ödedim, bakiyem yeterli",
      "Sepetin üstüne atarım",
      "Fazladan bir yorgan da vereyim mi?",
      "Selam İsmail Bey, salı günü uygun",
      "Nakit yok, bakiye yükledim",
      "beş gün sonra, sıfır sorun",
    ]) {
      expect(verdict(s), s).toBe("allow");
    }
  });
});
