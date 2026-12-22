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
