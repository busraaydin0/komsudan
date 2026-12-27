import { createHash, randomUUID } from "node:crypto";
import { db } from "./client";

export type UserRole = "customer" | "provider" | "admin" | "service_admin";

export type UserRow = {
  id: string;
  phone: string;
  name: string;
  full_name: string;
  role: UserRole;
  identity_verified: number;
  passkey_id: string | null;
  avatar_url: string | null;
  preferred_category_ids: string | null;
  preferred_intent: string | null;
  onboarding_completed_at: string | null;
  home_lat: number | null;
  home_lng: number | null;
  home_neighborhood: string | null;
  super_admin?: number;
  deleted_at?: string | null;
  /** Bu andan önce imzalanmış access JWT'ler geçersiz (çıkış / numara değişikliği). */
  tokens_revoked_at?: string | null;
  created_at: string;
  updated_at: string;
};

export type OtpRow = {
  id: string;
  phone: string;
  code_hash: string;
  attempts: number;
  expires_at: string;
  created_at: string;
};

export type RefreshRow = {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
};

const USER_COLS =
  "id, phone, name, full_name, role, identity_verified, passkey_id, avatar_url, preferred_category_ids, preferred_intent, onboarding_completed_at, home_lat, home_lng, home_neighborhood, super_admin, deleted_at, tokens_revoked_at, created_at, updated_at";
const USER_SELECT = USER_COLS;
const USER_SELECT_U = USER_COLS.split(", ")
  .map((c) => `u.${c}`)
  .join(", ");

export function hashToken(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function getUserById(id: string): UserRow | undefined {
  return db().prepare(`SELECT ${USER_SELECT} FROM users WHERE id = ?`).get(id) as UserRow | undefined;
}

export function getUserByPhone(phone: string): UserRow | undefined {
  return db().prepare(`SELECT ${USER_SELECT} FROM users WHERE phone = ?`).get(phone) as
    | UserRow
    | undefined;
}

export function insertUser(phone: string, role: UserRole = "customer"): UserRow {
  const now = new Date().toISOString();
  const id = `u-${randomUUID().slice(0, 8)}`;
  db()
    .prepare(
      `INSERT INTO users (id, phone, name, full_name, role, identity_verified, passkey_id, created_at, updated_at)
       VALUES (?, ?, '', '', ?, 0, NULL, ?, ?)`,
    )
    .run(id, phone, role, now, now);
  return getUserById(id)!;
}

/** Ad değişikliği; kimlik rozeti korunur (pilotta kimlik = ad beyanı, yeni ad aynı beyanı yeniler). */
export function updateUserName(id: string, name: string) {
  const now = new Date().toISOString();
  db()
    .prepare(
      `UPDATE users SET
         name = @name, full_name = @name, updated_at = @now
       WHERE id = @id`,
    )
    .run({ id, name, now });
  return getUserById(id)!;
}

export function markIdentityVerified(id: string, name: string) {
  const now = new Date().toISOString();
  db()
    .prepare(
      "UPDATE users SET name = ?, full_name = ?, identity_verified = 1, updated_at = ? WHERE id = ?",
    )
    .run(name, name, now, id);
  return getUserById(id)!;
}

export function setPasskey(id: string, credentialId: string) {
  const now = new Date().toISOString();
  db().prepare("UPDATE users SET passkey_id = ?, updated_at = ? WHERE id = ?").run(credentialId, now, id);
  return getUserById(id)!;
}

export function setUserSuperAdmin(id: string, on: boolean) {
  db().prepare(`UPDATE users SET super_admin = ?, updated_at = ? WHERE id = ?`).run(
    on ? 1 : 0,
    new Date().toISOString(),
    id,
  );
}

export function setUserRole(id: string, role: UserRole) {
  const now = new Date().toISOString();
  db().prepare("UPDATE users SET role = ?, updated_at = ? WHERE id = ?").run(role, now, id);
  return getUserById(id)!;
}

export function setUserAvatar(id: string, url: string | null) {
  const now = new Date().toISOString();
  db().prepare("UPDATE users SET avatar_url = ?, updated_at = ? WHERE id = ?").run(url, now, id);
  db().prepare("UPDATE provider_profiles SET avatar_url = ?, updated_at = ? WHERE user_id = ?").run(url, now, id);
  return getUserById(id)!;
}

export function updateUserPreferences(
  id: string,
  patch: {
    preferredCategoryIds: string[] | null;
    preferredIntent: string | null;
    onboardingCompletedAt: string | null;
    homeLat: number | null;
    homeLng: number | null;
    homeNeighborhood: string | null;
  },
) {
  const now = new Date().toISOString();
  db()
    .prepare(
      `UPDATE users SET
         preferred_category_ids = ?,
         preferred_intent = ?,
         onboarding_completed_at = ?,
         home_lat = ?,
         home_lng = ?,
         home_neighborhood = ?,
         updated_at = ?
       WHERE id = ?`,
    )
    .run(
      patch.preferredCategoryIds ? JSON.stringify(patch.preferredCategoryIds) : null,
      patch.preferredIntent,
      patch.onboardingCompletedAt,
      patch.homeLat,
      patch.homeLng,
      patch.homeNeighborhood,
      now,
      id,
    );
  return getUserById(id)!;
}

export function countOtpSince(phone: string, sinceIso: string) {
  const row = db()
    .prepare("SELECT COUNT(*) AS n FROM otp_codes WHERE phone = ? AND created_at >= ?")
    .get(phone, sinceIso) as { n: number };
  return row.n;
}

export function insertOtp(phone: string, codeHash: string, expiresAt: string): OtpRow {
  const id = randomUUID();
  const created = new Date().toISOString();
  db()
    .prepare(
      `INSERT INTO otp_codes (id, phone, code_hash, attempts, expires_at, created_at)
       VALUES (?, ?, ?, 0, ?, ?)`,
    )
    .run(id, phone, codeHash, expiresAt, created);
  return {
    id,
    phone,
    code_hash: codeHash,
    attempts: 0,
    expires_at: expiresAt,
    created_at: created,
  };
}

export function latestOtp(phone: string): OtpRow | undefined {
  return db()
    .prepare(
      `SELECT id, phone, code_hash, attempts, expires_at, created_at
       FROM otp_codes WHERE phone = ? AND consumed_at IS NULL
       ORDER BY created_at DESC LIMIT 1`,
    )
    .get(phone) as OtpRow | undefined;
}

/** Numaraya gelen en son kullanılmış (doğrulanmış) kodun zamanı. */
export function latestConsumedOtpAt(phone: string): string | null {
  const row = db()
    .prepare("SELECT MAX(consumed_at) AS at FROM otp_codes WHERE phone = ? AND consumed_at IS NOT NULL")
    .get(phone) as { at: string | null } | undefined;
  return row?.at ?? null;
}

/** Numaraya gönderilen en son kodun oluşturulma zamanı. */
export function latestOtpCreatedAt(phone: string): string | null {
  const row = db().prepare("SELECT MAX(created_at) AS at FROM otp_codes WHERE phone = ?").get(phone) as
    | { at: string | null }
    | undefined;
  return row?.at ?? null;
}

/** Eski OTP satırlarını siler (limitler en fazla 1 saate, cihaz onayı 10 dakikaya bakar). */
export function purgeOtpsBefore(cutoffIso: string) {
  db().prepare("DELETE FROM otp_codes WHERE created_at < ?").run(cutoffIso);
}

export function consumeOtp(id: string) {
  db().prepare("UPDATE otp_codes SET consumed_at = ? WHERE id = ?").run(new Date().toISOString(), id);
}

export function bumpOtpAttempts(id: string) {
  db().prepare("UPDATE otp_codes SET attempts = attempts + 1 WHERE id = ?").run(id);
}

export function insertRefresh(userId: string, rawToken: string, expiresAt: string) {
  const id = randomUUID();
  db()
    .prepare(
      `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, revoked_at, created_at)
       VALUES (?, ?, ?, ?, NULL, ?)`,
    )
    .run(id, userId, hashToken(rawToken), expiresAt, new Date().toISOString());
  return id;
}

export function findRefresh(rawToken: string): RefreshRow | undefined {
  return db()
    .prepare(
      `SELECT id, user_id, token_hash, expires_at, revoked_at, created_at
       FROM refresh_tokens WHERE token_hash = ?`,
    )
    .get(hashToken(rawToken)) as RefreshRow | undefined;
}

export function revokeRefresh(id: string) {
  db()
    .prepare("UPDATE refresh_tokens SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL")
    .run(new Date().toISOString(), id);
}

export function revokeUserRefresh(userId: string) {
  db()
    .prepare("UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL")
    .run(new Date().toISOString(), userId);
}

/**
 * Oturum çerezi veritabanında yalnız SHA-256 özetiyle tutulur (refresh token gibi): DB sızsa da
 * çerez değeri elde edilemez. Eski (düz metin) satırlar süreleri dolana kadar okunabilir kalır.
 */
export function insertSession(token: string, userId: string, expiresAt: string) {
  db()
    .prepare("INSERT INTO sessions (token, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .run(hashToken(token), userId, new Date().toISOString(), expiresAt);
}

export function getUserBySession(token: string): UserRow | undefined {
  return db()
    .prepare(
      `SELECT ${USER_SELECT_U}
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token IN (?, ?) AND s.expires_at > ?`,
    )
    .get(hashToken(token), token, new Date().toISOString()) as UserRow | undefined;
}

export function deleteSession(token: string) {
  db().prepare("DELETE FROM sessions WHERE token IN (?, ?)").run(hashToken(token), token);
}

/** Bu kullanıcının şu ana kadar imzalanmış tüm access JWT'lerini geçersiz kılar. */
export function revokeAccessTokens(userId: string) {
  db().prepare("UPDATE users SET tokens_revoked_at = ? WHERE id = ?").run(new Date().toISOString(), userId);
}

export function deleteUserSessions(userId: string) {
  db().prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
}

export function deleteRefreshTokens(userId: string) {
  db().prepare("DELETE FROM refresh_tokens WHERE user_id = ?").run(userId);
}

export function deleteOtpsForPhone(phone: string) {
  db().prepare("DELETE FROM otp_codes WHERE phone = ?").run(phone);
  const tables = db().prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'otps'").get() as
    | { name: string }
    | undefined;
  if (tables) db().prepare("DELETE FROM otps WHERE phone = ?").run(phone);
}

export function anonymizeReviewsForUser(userId: string) {
  db()
    .prepare(
      `UPDATE reviews SET author = 'Silinmiş hesap'
       WHERE order_id IN (SELECT id FROM orders WHERE user_id = ?)`,
    )
    .run(userId);
}

/** Hesap silme: satır kalır (FK'ler), kişisel alanlar boşalır, telefon serbest kalır. */
export function anonymizeUserRow(userId: string) {
  const now = new Date().toISOString();
  db()
    .prepare(
      `UPDATE users SET
         phone = 'deleted:' || id,
         name = '', full_name = '',
         passkey_id = NULL, avatar_url = NULL, identity_verified = 0,
         preferred_category_ids = NULL, preferred_intent = NULL, onboarding_completed_at = NULL,
         home_lat = NULL, home_lng = NULL, home_neighborhood = NULL,
         deleted_at = @now, updated_at = @now
       WHERE id = @id`,
    )
    .run({ id: userId, now });
}

/** Açık sipariş (müşteri veya hizmet veren olarak), rezerv/bekleyen ve kullanılabilir bakiye. */
export function countDeletionBlockers(userId: string) {
  const open = db()
    .prepare(
      `SELECT COUNT(*) AS n FROM orders
       WHERE (user_id = @id OR provider_id = @id) AND status NOT IN ('completed', 'cancelled', 'rejected')`,
    )
    .get({ id: userId }) as { n: number };
  const wallet = db()
    .prepare(
      `SELECT COALESCE(balance, 0) AS balance, COALESCE(reserved, 0) AS reserved, COALESCE(pending, 0) AS pending
       FROM wallets WHERE user_id = ?`,
    )
    .get(userId) as { balance: number; reserved: number; pending: number } | undefined;
  return {
    openOrders: open.n,
    balance: wallet?.balance ?? 0,
    reserved: wallet?.reserved ?? 0,
    pending: wallet?.pending ?? 0,
  };
}
