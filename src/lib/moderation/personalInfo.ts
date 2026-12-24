/** Cep / e-posta / IBAN. "3 adet" ve "14:00" gibi normal sayılar geçsin. */

const EMAIL = /\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/i;
const MAIL_HOSTS = "gmail|hotmail|outlook|yahoo|icloud|yandex";
/** "ali at gmail com", "ali (at) hotmail", "gmail nokta com" gibi gizlenmiş adresler. */
const EMAIL_SPELLED = new RegExp(
  `(?:\\b(?:at|et)\\b[\\s\\])]*(?:${MAIL_HOSTS})\\b)|(?:\\b(?:${MAIL_HOSTS})\\s*(?:\\.|\\bnokta\\b|\\bdot\\b)?\\s*com\\b)`,
  "i",
);
const IBAN = /\bTR\s?\d{2}(?:\s?\d{4}){5}\s?\d{2}\b/i;
/** Ayırıcılar silindikten sonra rakam koşusunun tamamı bir TR cep numarası mı? */
const MOBILE_RUN = /^(?:0090|90)?0?5\d{9}$/;
const SEPARATORS = /[\s().\-/]+/g;

export function hasMobileNumber(body: string): boolean {
  const compact = body.replace(SEPARATORS, "");
  const runs = compact.match(/\d+/g) ?? [];
  return runs.some((run) => MOBILE_RUN.test(run));
}

export function hasPersonalInfo(body: string): boolean {
  if (EMAIL.test(body) || EMAIL_SPELLED.test(body) || IBAN.test(body)) return true;
  return hasMobileNumber(body) || hasSpelledNumber(body);
}

/** Yazıyla rakamlar → kaç basamak tuttuğu ("beş" 1, "otuz" 2, "yüz" 1). */
const NUMBER_WORDS: Record<string, number> = {
  sifir: 1,
  bir: 1,
  iki: 1,
  uc: 1,
  dort: 1,
  bes: 1,
  alti: 1,
  yedi: 1,
  sekiz: 1,
  dokuz: 1,
  on: 2,
  yirmi: 2,
  otuz: 2,
  kirk: 2,
  elli: 2,
  altmis: 2,
  yetmis: 2,
  seksen: 2,
  doksan: 2,
  yuz: 1,
};

function foldWord(w: string): string {
  return w
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/[^a-z0-9]/g, "");
}

/**
 * Yazıyla (veya rakam karışık) yazılmış telefon: "beş üç iki bir bir sıfır sıfır…".
 * Art arda en az 7 basamak tutan ve en az bir kelime içeren sayı dizisi engellenir;
 * "on iki gömlek", "bir iki gün" gibi kısa sayılar geçer.
 */
export function hasSpelledNumber(body: string): boolean {
  let digits = 0;
  let words = 0;
  let head = "";
  for (const raw of body.split(/[\s,.;:/-]+/)) {
    const w = foldWord(raw);
    if (!w) continue;
    const asWord = NUMBER_WORDS[w];
    if (asWord) {
      digits += asWord;
      words += 1;
    } else if (/^\d+$/.test(w)) {
      digits += w.length;
    } else {
      digits = 0;
      words = 0;
      head = "";
      continue;
    }
    if (head.length < 12) head += `${w} `;
    if (digits >= 7 && words >= 1) return true;
    // O14: "sıfır beş yüz otuz iki…" — TR cep öneki (05…) yazıyla başlıyorsa kısa parça da numaradır.
    if (words >= 3 && /^(?:sifir|0) (?:bes|5)/.test(head)) return true;
  }
  return false;
}
