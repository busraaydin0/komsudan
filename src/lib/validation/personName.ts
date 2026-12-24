/** Ad soyad kuralları (istemci + sunucu ortak). Türkçe harfler, boşluk, kesme ve tire. */

export const PERSON_NAME_MAX = 60;

const WORD = /^[\p{L}]+(?:['’-][\p{L}]+)*$/u;

/** Boşlukları sadeleştirir. */
export function normalizePersonName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

/** Geçerliyse null, değilse Türkçe hata mesajı. */
export function personNameError(raw: string): string | null {
  const name = normalizePersonName(raw);
  if (!name) return "Ad soyad gerekli.";
  if (name.length > PERSON_NAME_MAX) return `Ad soyad en fazla ${PERSON_NAME_MAX} karakter olabilir.`;
  if (/\d/.test(name)) return "Ad soyadda rakam olamaz.";
  const words = name.split(" ");
  if (!words.every((w) => WORD.test(w))) return "Ad soyad yalnız harf içerebilir (kesme ve tire olabilir).";
  if (words.length < 2) return "Adını ve soyadını birlikte yaz.";
  if (words.some((w) => w.replace(/['’-]/g, "").length < 2)) return "Ad ve soyadın her biri en az 2 harf olmalı.";
  return null;
}

/**
 * Y-N8: Türkçe kurallarıyla baş harf büyütme ("ayşe yılmaz" → "Ayşe Yılmaz", "ismail" → "İsmail",
 * "ılgaz" → "Ilgaz"). Tamamı büyük yazılmış kelime ("AYŞE") de düzelir; "McDonald" gibi karışık yazıma dokunmaz.
 */
export function capitalizeNameTr(raw: string): string {
  return normalizePersonName(raw)
    .split(" ")
    .map((word) =>
      word
        .split("-")
        .map((part) => {
          if (!part) return part;
          const allUpper = part === part.toLocaleUpperCase("tr-TR") && part !== part.toLocaleLowerCase("tr-TR");
          const body = allUpper && part.length > 1 ? part.toLocaleLowerCase("tr-TR") : part;
          return body.charAt(0).toLocaleUpperCase("tr-TR") + body.slice(1);
        })
        .join("-"),
    )
    .join(" ");
}

/**
 * Müşterinin gördüğü kısa ad: "Ayşegül Şebnem Kaya" → "Ayşegül Şebnem K.".
 * Tek kelimeyse olduğu gibi; zaten kısaltılmışsa ("Elif Y.") dokunmaz.
 */
export function publicPersonName(raw: string): string {
  const name = capitalizeNameTr(raw);
  const words = name.split(" ").filter(Boolean);
  if (words.length < 2) return name || "Komşu";
  const last = words[words.length - 1];
  if (/^\p{L}\.$/u.test(last)) return name;
  const initial = last.charAt(0).toLocaleUpperCase("tr-TR");
  return `${words.slice(0, -1).join(" ")} ${initial}.`;
}
