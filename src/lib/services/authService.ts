import { randomBytes, randomInt } from "node:crypto";
import { ApiError } from "@/lib/errors";
import { db } from "@/lib/db/client";
import { patchCatalogPayload, retireProviderListing } from "@/lib/db/providers";
import { PROVIDERS } from "@/lib/db/seedCatalogData";
import { getWallet } from "@/lib/services/walletService";
import { normalizePersonName, personNameError, publicPersonName } from "@/lib/validation/personName";
import { clearDoorAddressesForCustomer } from "@/lib/db/orders";
import {
  anonymizeUserRow,
  bumpOtpAttempts,
  countDeletionBlockers,
  countOtpSince,
  consumeOtp,
  deleteOtpsForPhone,
  deleteRefreshTokens,
  deleteSession,
  deleteUserSessions,
  findRefresh,
  getUserById,
  getUserByPhone,
  getUserBySession,
  insertOtp,
  insertRefresh,
  insertSession,
  insertUser,
  latestConsumedOtpAt,
  latestOtp,
  latestOtpCreatedAt,
  markIdentityVerified,
  purgeOtpsBefore,
  anonymizeReviewsForUser,
  revokeAccessTokens,
  revokeRefresh,
  revokeUserRefresh,
  setPasskey,
  updateUserName,
  type UserRow,
} from "@/lib/db/auth";
import { deleteNotificationsForUser } from "@/lib/db/notifications";
import { updateUserPhone } from "@/lib/db/userControls";
import { recordTermsAcceptance } from "@/lib/db/terms";
import { deletePushSubscriptionsForUser } from "@/lib/db/pushSubscriptions";
import { removeGalleryRowsForUser } from "@/lib/services/photoService";
import { echoOtp, hashOtp, OTP_MAX_ATTEMPTS, OTP_PER_HOUR, OTP_PER_MINUTE, OTP_TTL_MS } from "@/lib/auth/otp";
import { ACCESS_TTL_SEC, REFRESH_TTL_SEC, signAccess } from "@/lib/auth/jwt";
import { toAuthUser, type AuthUser } from "@/lib/auth/types";
import { maskPhone, normalizePhone } from "@/lib/phone";
import { safeEqual } from "@/lib/auth/safeEqual";
import { logger } from "@/lib/logger";

export { normalizePhone };

const SESSION_DAYS = 30;
/** OTP satırları 24 saat tutulur; saatlik limit ve cihaz onayı (10 dk) için yeterli. */
const OTP_RETENTION_MS = 24 * 3_600_000;

function assertName(raw: string) {
  const error = personNameError(raw);
  if (error) throw new ApiError(400, error, "VALIDATION_ERROR");
  return normalizePersonName(raw);
}

export function requestOtp(rawPhone: string) {
  let phone: string;
  try {
    phone = normalizePhone(rawPhone);
  } catch (e) {
    throw new ApiError(400, e instanceof Error ? e.message : "Geçersiz telefon.", "VALIDATION_ERROR");
  }
  const now = Date.now();
  // Süresi çoktan geçmiş kod özetleri birikmesin (veri minimizasyonu, KVKK).
  purgeOtpsBefore(new Date(now - OTP_RETENTION_MS).toISOString());
  if (countOtpSince(phone, new Date(now - 60_000).toISOString()) >= OTP_PER_MINUTE) {
    logger.warn({ phone: maskPhone(phone) }, "OTP dakika limiti.");
    throw new ApiError(429, "Aynı numaraya dakikada bir kod.", "OTP_RATE_LIMIT");
  }
  if (countOtpSince(phone, new Date(now - 3_600_000).toISOString()) >= OTP_PER_HOUR) {
    logger.warn({ phone: maskPhone(phone) }, "OTP saatlik limiti.");
    throw new ApiError(429, "Bu numara için saatlik kod limiti doldu.", "OTP_RATE_LIMIT");
  }
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  const expiresAt = new Date(now + OTP_TTL_MS).toISOString();
  insertOtp(phone, hashOtp(phone, code), expiresAt);
  // Kod yalnız echo açıkken (dev/test veya OTP_ECHO=1) yanıta girer; aksi halde hiçbir alanda yok.
  const echo = echoOtp();
  return {
    phone,
    expiresAt,
    sms: echo ? `Komşudan giriş kodu: ${code} (SMS simülasyonu, gerçek SMS yok.)` : "Kod telefonuna gönderildi.",
    demoCode: echo ? code : undefined,
  };
}

async function issueTokens(row: UserRow, withSession: boolean) {
  const user = toAuthUser(row);
  const accessToken = await signAccess(user.id, user.role);
  const refreshToken = randomBytes(32).toString("hex");
  const refreshExp = new Date(Date.now() + REFRESH_TTL_SEC * 1000).toISOString();
  insertRefresh(user.id, refreshToken, refreshExp);
  let sessionToken: string | undefined;
  if (withSession) {
    sessionToken = randomBytes(24).toString("hex");
    const sessionExp = new Date(Date.now() + SESSION_DAYS * 86400 * 1000).toISOString();
    insertSession(sessionToken, user.id, sessionExp);
  }
  return {
    user,
    accessToken,
    refreshToken,
    sessionToken,
    accessExpiresIn: ACCESS_TTL_SEC,
  };
}

function parsePhone(rawPhone: string) {
  try {
    return normalizePhone(rawPhone);
  } catch (e) {
    throw new ApiError(400, e instanceof Error ? e.message : "Geçersiz telefon.", "VALIDATION_ERROR");
  }
}

/** Son kodu doğrular (tüketmez); hata mesajları giriş ve numara değişikliğinde ortak. Dönen: OTP id. */
function checkOtp(phone: string, rawCode: string) {
  const digits = rawCode.replace(/\D/g, "");
  const otp = latestOtp(phone);
  if (!otp || otp.expires_at < new Date().toISOString()) {
    throw new ApiError(400, "Kodun süresi doldu. Yeniden gönder.", "OTP_EXPIRED");
  }
  if (otp.attempts >= OTP_MAX_ATTEMPTS) {
    throw new ApiError(429, "Çok fazla deneme. Yeni kod iste.", "OTP_RATE_LIMIT");
  }
  if (!safeEqual(otp.code_hash, hashOtp(phone, digits))) {
    bumpOtpAttempts(otp.id);
    throw new ApiError(400, "SMS kodu uyuşmadı.", "INVALID_OTP");
  }
  return otp.id;
}

export async function verifyOtp(rawPhone: string, rawCode: string, acceptTerms = false) {
  const phone = parsePhone(rawPhone);
  const otpId = checkOtp(phone, rawCode);
  const existing = getUserByPhone(phone);
  // Kod tüketilmeden önce: onaysız deneme aynı kodla tekrar edilebilir.
  if (!existing && !acceptTerms) {
    throw new ApiError(
      400,
      "Hesap açmak için KVKK Aydınlatma Metni'ni okuyup Kullanım Koşulları'nı kabul etmelisin.",
      "TERMS_REQUIRED",
    );
  }
  consumeOtp(otpId);

  const row = existing ?? insertUser(phone);
  if (acceptTerms) recordTermsAcceptance(row.id);
  return issueTokens(row, true);
}

function assertNewPhoneFree(user: AuthUser, phone: string) {
  if (phone === user.phone) throw new ApiError(400, "Bu zaten kayıtlı numaran.", "VALIDATION_ERROR");
  if (getUserByPhone(phone)) {
    throw new ApiError(409, "Bu numara başka bir hesapta kayıtlı.", "PHONE_TAKEN");
  }
}

/** Numara değişikliği 1/2: kod YENİ numaraya gider (OTP limitleri aynı). */
export function requestPhoneChange(user: AuthUser, rawPhone: string) {
  const phone = parsePhone(rawPhone);
  assertNewPhoneFree(user, phone);
  const sent = requestOtp(phone);
  return {
    phone,
    sms: sent.demoCode
      ? `Komşudan numara doğrulama kodu: ${sent.demoCode} (SMS simülasyonu, gerçek SMS yok.)`
      : "Kod yeni numarana gönderildi.",
    demoCode: sent.demoCode,
  };
}

/** Numara değişikliği 2/2: kod doğruysa numara güncellenir, diğer tüm oturumlar kapanır. */
export async function confirmPhoneChange(user: AuthUser, rawPhone: string, rawCode: string) {
  const phone = parsePhone(rawPhone);
  assertNewPhoneFree(user, phone);
  consumeOtp(checkOtp(phone, rawCode));
  const row = db().transaction(() => {
    updateUserPhone(user.id, phone);
    revokeUserRefresh(user.id);
    revokeAccessTokens(user.id);
    deleteUserSessions(user.id);
    deleteOtpsForPhone(user.phone);
    return getUserById(user.id)!;
  })();
  logger.info({ userId: user.id, phone: maskPhone(phone) }, "Telefon numarası değişti.");
  return issueTokens(row, true);
}

export async function rotateRefresh(rawToken: string) {
  const row = findRefresh(rawToken);
  const now = new Date().toISOString();
  if (!row || row.revoked_at || row.expires_at < now) {
    throw new ApiError(401, "Oturum yenilenemedi. Yeniden giriş yap.", "INVALID_REFRESH");
  }
  revokeRefresh(row.id);
  const user = getUserById(row.user_id);
  if (!user || user.deleted_at) throw new ApiError(401, "Oturum yenilenemedi. Yeniden giriş yap.", "INVALID_REFRESH");
  return issueTokens(user, false);
}

export async function logoutUser(input: { sessionToken?: string; refreshToken?: string; userId?: string }) {
  if (input.sessionToken) deleteSession(input.sessionToken);
  if (input.refreshToken) {
    const row = findRefresh(input.refreshToken);
    if (row) revokeRefresh(row.id);
  }
  if (input.userId) {
    revokeUserRefresh(input.userId);
    deleteUserSessions(input.userId);
    revokeAccessTokens(input.userId);
  }
}

export function loadUser(id: string): AuthUser | null {
  const row = getUserById(id);
  return row && !row.deleted_at ? toAuthUser(row) : null;
}

/**
 * Access JWT'den kullanıcı. Silinmiş hesap veya çıkıştan önce imzalanmış token → null.
 * Karşılaştırma saniye hassasiyetinde: çıkışla aynı saniyede yeniden girişin token'ı geçerli kalır.
 */
export function loadUserForAccess(payload: { sub: string; iat: number }): AuthUser | null {
  const row = getUserById(payload.sub);
  if (!row || row.deleted_at) return null;
  if (row.tokens_revoked_at && payload.iat < Math.floor(Date.parse(row.tokens_revoked_at) / 1000)) return null;
  return toAuthUser(row);
}

export function loadUserBySession(token: string): AuthUser | null {
  const row = getUserBySession(token);
  return row && !row.deleted_at ? toAuthUser(row) : null;
}

/**
 * Ayarlardan ad değişikliği. Pilotta kimlik adımı ad beyanıdır; ayarlardan yeni ad yazmak aynı beyanı
 * yeniler, bu yüzden doğrulama düşmez (kullanıcı kimlik adımına geri atılmaz). Hizmet veren kartı
 * (katalog) kısa adla güncellenir.
 */
export function updateProfile(user: AuthUser, name: string): AuthUser {
  const next = updateUserName(user.id, assertName(name));
  patchCatalogPayload(user.id, { name: publicPersonName(next.full_name || next.name) });
  return toAuthUser(next);
}

export function verifyIdentity(user: AuthUser, name: string): AuthUser {
  return toAuthUser(markIdentityVerified(user.id, assertName(name)));
}

const SEED_PASSKEY_IDS = new Set(["demo-staff-passkey", "demo-customer-passkey"]);

export function enablePasskey(user: AuthUser, credentialId: string): AuthUser {
  if (!user.identityVerified) throw new ApiError(403, "Önce kimliği doğrula.", "FORBIDDEN");
  const id = credentialId.trim().slice(0, 512);
  if (id.length < 8) throw new ApiError(400, "Cihaz kilidi alınamadı.", "VALIDATION_ERROR");
  if (
    process.env.NODE_ENV === "production" &&
    (SEED_PASSKEY_IDS.has(id) || id.startsWith("pilot-device:"))
  ) {
    throw new ApiError(400, "Bu cihaz kilidi üretimde kullanılamaz.", "VALIDATION_ERROR");
  }
  return toAuthUser(setPasskey(user.id, id));
}

/** Girişte SMS kodu bu kadar yakın zamanda doğrulandıysa cihaz onayı için ikinci kod istenmez (O-N2). */
export const DEVICE_SMS_REUSE_MS = 10 * 60_000;

/** Aynı numaraya yeni kod için kalan bekleme (sn); 0 → hemen gönderilebilir. */
export function otpCooldownSec(phone: string, nowMs = Date.now()): number {
  const last = latestOtpCreatedAt(phone);
  if (!last) return 0;
  const left = Date.parse(last) + 60_000 - nowMs;
  return left > 0 ? Math.ceil(left / 1000) : 0;
}

export type DeviceLockSmsResult =
  | { confirmed: true; user: AuthUser }
  | { confirmed: false; sms: string; demoCode?: string; resendInSec: number };

/**
 * Yüz/parmak izi olmayan cihaz için yedek (O18).
 * O-N2: girişteki SMS kodu son 10 dakikada bu numarada doğrulandıysa telefon sahipliği zaten kanıtlı;
 * ikinci kod gönderilmez, cihaz doğrudan "SMS ile onaylı" olur (giriş kodunun dakika limitine takılmaz).
 * Aksi halde kayıtlı numaraya yeni kod gider; bekleme süresi saniyeyle söylenir.
 */
export function requestDeviceLockSms(user: AuthUser, nowMs = Date.now()): DeviceLockSmsResult {
  if (!user.identityVerified) throw new ApiError(403, "Önce kimliği doğrula.", "FORBIDDEN");
  const verifiedAt = latestConsumedOtpAt(user.phone);
  if (verifiedAt && nowMs - Date.parse(verifiedAt) < DEVICE_SMS_REUSE_MS) {
    return { confirmed: true, user: toAuthUser(setPasskey(user.id, `sms-confirmed:${user.id}`)) };
  }
  const wait = otpCooldownSec(user.phone, nowMs);
  if (wait > 0) {
    throw new ApiError(429, `Yeni kod için ${wait} sn bekle.`, "OTP_RATE_LIMIT");
  }
  const sent = requestOtp(user.phone);
  return {
    confirmed: false,
    sms: sent.demoCode
      ? `Komşudan cihaz onay kodu: ${sent.demoCode} (SMS simülasyonu, gerçek SMS yok.)`
      : `Kod ${maskPhone(user.phone)} numarana gönderildi.`,
    demoCode: sent.demoCode,
    resendInSec: 60,
  };
}

/** SMS koduyla cihaz onayı: biyometri yerine telefona bağlı "SMS ile onaylı cihaz" kaydı. */
export function enableSmsDeviceLock(user: AuthUser, rawCode: string): AuthUser {
  if (!user.identityVerified) throw new ApiError(403, "Önce kimliği doğrula.", "FORBIDDEN");
  consumeOtp(checkOtp(user.phone, rawCode));
  return toAuthUser(setPasskey(user.id, `sms-confirmed:${user.id}`));
}

/** Davetli pilot hizmet verenler (seed) uygulamadan silinmez; uygulamada kendi kaydolan veren silebilir. */
const PILOT_PROVIDER_IDS = new Set(PROVIDERS.map((p) => p.id));

export function assertDeletable(user: AuthUser, opts: { forfeitBalance?: boolean } = {}) {
  if (user.role === "admin" || user.role === "service_admin") {
    throw new ApiError(409, "Yönetim hesabı uygulamadan silinmez.", "ACCOUNT_LOCKED");
  }
  if (PILOT_PROVIDER_IDS.has(user.id)) {
    throw new ApiError(
      409,
      "Davetli pilot hizmet veren hesabı uygulamadan silinmez; Yardım › Destek’e yaz.",
      "ACCOUNT_LOCKED",
    );
  }
  const b = countDeletionBlockers(user.id);
  if (b.openOrders > 0 || b.reserved > 0 || b.pending > 0) {
    throw new ApiError(
      409,
      "Açık siparişin veya bekleyen bakiyen varken hesap silinemez. Siparişler kapanıp bekleyen tutar bakiyeye geçince tekrar dene.",
      "ACCOUNT_BUSY",
    );
  }
  if (b.balance > 0 && !opts.forfeitBalance) {
    throw new ApiError(
      409,
      `Cüzdanında ₺${b.balance} kullanılabilir bakiye var. Önce Cüzdan › Para çek ile çek; ya da silerken bu tutardan vazgeçtiğini onayla.`,
      "ACCOUNT_HAS_BALANCE",
    );
  }
}

/**
 * Y-N15: silme ekranı açılırken "sil" butonundan önce gösterilecek engel (pilot veren, açık iş, bekleyen tutar).
 * Kullanılabilir bakiye engel sayılmaz; o ekranda çek / vazgeç seçeneği var.
 */
export function deletionBlockReason(user: AuthUser): string | null {
  getWallet(user.id);
  try {
    assertDeletable(user, { forfeitBalance: true });
    return null;
  } catch (e) {
    return e instanceof ApiError ? e.message : null;
  }
}

/**
 * Hesap silme = anonimleştirme (tek transaction). Siparişler user_id ile kalır;
 * telefon `deleted:<id>` olur, aynı numarayla gelen kişi yeni ve boş bir hesap açar.
 * Kendi kaydolan hizmet verenin kartı haritadan kalkar (profil duraklatılır, ad silinir).
 */
export function deleteAccount(user: AuthUser, opts: { forfeitBalance?: boolean } = {}) {
  getWallet(user.id); // vadesi gelen bekleyen kazanç bakiyeye geçsin; engel sayımı güncel olsun
  const unlinkFiles = db().transaction(() => {
    assertDeletable(user, opts);
    anonymizeReviewsForUser(user.id);
    clearDoorAddressesForCustomer(user.id);
    deleteNotificationsForUser(user.id);
    deletePushSubscriptionsForUser(user.id);
    const cleanup = removeGalleryRowsForUser(user.id);
    deleteUserSessions(user.id);
    deleteRefreshTokens(user.id);
    deleteOtpsForPhone(user.phone);
    retireProviderListing(user.id);
    anonymizeUserRow(user.id);
    return cleanup;
  })();
  // Dosyalar yalnız commit sonrası silinir; transaction geri dönerse foto kaybolmaz.
  unlinkFiles();
}
