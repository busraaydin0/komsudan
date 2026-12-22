import { hasPersonalInfo } from "./personalInfo";
import { hasProfanity } from "./profanity";
import { asksForContact, hasContactHandle, offersOffPlatformPayment, offPlatformSignal } from "./offPlatform";
import { looksLikeSpam } from "./spam";

export type ModerationDecision = "allow" | "warn" | "block";

export type ModerationReason = "profanity" | "contact" | "spam" | "off_platform";

export type ModerationResult = {
  decision: ModerationDecision;
  reason: ModerationReason | null;
};

export function moderateMessage(body: string): ModerationResult {
  if (hasProfanity(body)) return { decision: "block", reason: "profanity" };
  if (hasPersonalInfo(body) || hasContactHandle(body) || asksForContact(body)) {
    return { decision: "block", reason: "contact" };
  }
  if (offersOffPlatformPayment(body)) return { decision: "block", reason: "off_platform" };
  if (looksLikeSpam(body)) return { decision: "block", reason: "spam" };
  const off = offPlatformSignal(body);
  if (off === "invite") return { decision: "block", reason: "off_platform" };
  if (off === "mention") return { decision: "warn", reason: "off_platform" };
  return { decision: "allow", reason: null };
}

/** Engellenen mesajda kullanıcıya nedeni söyleyen kısa metin. */
export function blockedCopy(reason: string | null): string {
  switch (reason) {
    case "profanity":
      return "Bu mesaj gönderilemedi: hakaret veya küfür içeriyor. Lütfen saygılı yaz.";
    case "contact":
      return "Bu mesaj gönderilemedi: telefon, e-posta, IBAN veya sosyal medya hesabı paylaşılamaz ve istenemez. Adres ve kapı tarifini yazabilirsin.";
    case "off_platform":
      return "Bu mesaj gönderilemedi: yazışma ve ödeme Komşudan içinde kalmalı; elden, IBAN'la veya fazladan ödeme ve başka uygulamaya davet teklif edilemez.";
    case "spam":
      return "Bu mesaj gönderilemedi: tekrar eden içerik.";
    default:
      return "Bu mesaj gönderilemedi. Lütfen Komşudan üzerinden güvenli ve saygılı iletişim kur.";
  }
}
