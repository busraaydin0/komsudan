import { normalizeForMatch } from "./normalize";
import { matchKey } from "./tokens";

const APPS = [
  "whatsapp",
  "whatspp",
  "watsap",
  "vatsap",
  "vatsapp",
  "wtsp",
  "wpden",
  "telegram",
  "instagram",
  "insta",
  "snapchat",
  "facebook",
  "tiktok",
  "wame",
];

const IBAN_HINTS = ["ibanatayim", "ibanimi"];

/** Uygulama adıyla birlikte "yaz / ekle / ulaş / ara / at" → dışarıya davet (katlanmış metinde). */
const INVITE =
  /\b(?:yaz(?:in|sana|arsin|ar|abilirsin)?|ekle(?:yin|rsin|r|sene|yebilirsin)?|ulas(?:in|abilirsin|alim)?|ara(?:yin|rsin|sana|r)?|at(?:ayim|arim|arsin|ar|sana)?|gonder(?:in|ir|sene)?|takip|dm|numara(?:m|mi|ni)?)\b/;

function fold(raw: string): string {
  return raw
    .toLocaleLowerCase("tr-TR")
    .replace(/ı/g, "i")
    .replace(/ş/g, "s")
    .replace(/ğ/g, "g")
    .replace(/ü/g, "u")
    .replace(/ö/g, "o")
    .replace(/ç/g, "c")
    .replace(/[’'`]/g, " ");
}

const MATCH_APPS = APPS.map((h) => normalizeForMatch(h));

function mentionsApp(body: string): boolean {
  const n = normalizeForMatch(body);
  if (MATCH_APPS.some((h) => n.includes(h))) return true;
  return /whats\s*app|wp['’]?\s*den|\bwp\b|\big\b|\btg\b/i.test(body);
}

/**
 * Sosyal medya hesabı / bağlantı paylaşımı: "@elifyikar", "ig: elif.yikar", "insta elifyikar",
 * "t.me/elif", "wa.me/90532…". E-posta adresi personalInfo'da ayrıca yakalanır.
 */
export function hasContactHandle(body: string): boolean {
  if (/(^|[\s(:])@[a-z0-9._]{3,30}\b/i.test(body)) return true;
  if (/\b(?:t\.me|wa\.me|instagram\.com|ig\.me|tiktok\.com|facebook\.com|fb\.com)\s*\/\s*\S+/i.test(body)) return true;
  const handleAfterApp =
    /\b(?:instagramdan|instagram|instam|insta|ig|telegramdan|telegram|tg|snapchat|snap|tiktok|facebook|face)\b\s*[:=\-–]?\s*@?([a-z0-9._]{3,30})\b/i;
  const hit = fold(body).match(handleAfterApp);
  if (!hit) return false;
  // "insta: elif.yikar" / "ig elifyikar" → hesap; "insta hesabım yok" gibi normal kelimeleri ayır.
  const handle = hit[1];
  return /[._\d]/.test(handle) || /:|=|@/.test(hit[0]) || matchKey(handle).length >= 8;
}

/**
 * O14: uygulama dışı ödeme / iletişim teklifi (katlanmış metinde).
 * "elden teslim" normaldir (yüz yüze el değiştirme); yalnız para kelimesiyle birlikte engellenir.
 */
const MONEY = String.raw`(?:nakit|para|parayi|lira|tl|odeme|odemeyi|ode\w*|ucret\w*|\d+\s*(?:lira|tl|₺))`;
/** Tutar: "50 lira", "20 tl", "para" — "ekstra ücret var mı?" gibi soru geçsin diye "ücret" yok. */
const AMOUNT = String.raw`(?:para|parayi|lira|\d+\s*(?:lira|tl|₺))`;
const OFF_PLATFORM_PAYMENT: RegExp[] = [
  // "elden nakit öderim", "parayı elden veririm", "ücreti elden alayım"
  new RegExp(String.raw`\belden\b(?:\s+\S+)?\s+${MONEY}|${MONEY}(?:\s+\S+)?\s+\belden\b`),
  // "nakit vereyim / öderim / olsun"
  /\bnakit\s+(?:\S+\s+)?(?:ver\w*|ode\w*|al\w*|yap\w*|olsun|isterim|getir\w*)/,
  // "uygulama dışında", "uygulamanın dışından", "platform dışı", "app dışında"
  /\b(?:uygulama|uygulamanin|platform|platformun|app|komsudan)\s*(?:\S+\s+)?disin(?:da|dan)?\b|\b(?:uygulama|platform|app)\s*disi\b/,
  // "50 lira fazladan vereyim", "fazladan vereyim", "üstüne 20 tl atarım"
  /\b(?:fazladan|ekstradan|bahsis)\s+(?:ver\w*|ode\w*|gonder\w*)/,
  new RegExp(String.raw`${AMOUNT}\s+(?:fazladan|ekstradan|ustune|bahsis)\b|\b(?:fazladan|ekstradan|ustune|bahsis)\s+${AMOUNT}`),
  // "iban yolla", "ibanını at", "IBAN gönderir misin", "havale yaparım", "eft atayım"
  /\biban\w*\s+(?:\S+\s+)?(?:yolla\w*|at\w*|gonder\w*|ver\w*|paylas\w*|yaz\w*|ilet\w*)/,
  /\b(?:havale|eft)\s*(?:ile\s+)?(?:yap\w*|at\w*|gonder\w*|eder\w*|yolla\w*)/,
];

/** "numaranı ver", "telefonunu yazar mısın" — kapı/daire/sipariş numarası hariç. */
const CONTACT_REQUEST =
  /(?:^|[^a-z])(?<!kapi\s)(?<!daire\s)(?<!bina\s)(?<!blok\s)(?<!siparis\s)(?<!apartman\s)(?<!kat\s)(?:numarani|numarasini|numaranizi|telefonunu|telefonunuzu|cepini|cep\s+numarani|tel\s+no(?:nu)?)\s+(?:\S+\s+)?(?:ver\w*|yaz\w*|at\w*|yolla\w*|gonder\w*|alabilir\w*|soyle\w*|paylas\w*)|(?:^|[^a-z])(?<!kapi\s)(?<!daire\s)(?:numaran|telefonun|telefon\s+numaran)\s+(?:ne|kac)\b/;

/** Uygulama dışında ödeme teklifi (elden nakit, IBAN, fazladan para, "uygulama dışında"). */
export function offersOffPlatformPayment(body: string): boolean {
  const f = fold(body);
  return OFF_PLATFORM_PAYMENT.some((re) => re.test(f));
}

/** Kişisel iletişim bilgisi isteme ("numaranı ver"). */
export function asksForContact(body: string): boolean {
  return CONTACT_REQUEST.test(fold(body));
}

export type OffPlatformSignal = "invite" | "mention" | null;

/** Dışarıya yönlendirme sinyali: davet (engellenir) veya yalnız anma (uyarı). */
export function offPlatformSignal(body: string): OffPlatformSignal {
  const n = normalizeForMatch(body);
  const iban = IBAN_HINTS.some((h) => n.includes(h)) || /iban\s*at/i.test(body);
  const app = mentionsApp(body);
  if (app) return INVITE.test(fold(body)) ? "invite" : "mention";
  return iban ? "mention" : null;
}

export function isOffPlatform(body: string): boolean {
  return offPlatformSignal(body) !== null;
}
