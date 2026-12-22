import { db } from "./client";
import { TERMS_VERSION } from "@/lib/legal/terms";

export function recordTermsAcceptance(userId: string, at = new Date().toISOString()) {
  db()
    .prepare(`UPDATE users SET terms_accepted_at = ?, terms_version = ? WHERE id = ?`)
    .run(at, TERMS_VERSION, userId);
}

export function getTermsAcceptance(userId: string) {
  return db()
    .prepare(`SELECT terms_accepted_at, terms_version FROM users WHERE id = ?`)
    .get(userId) as { terms_accepted_at: string | null; terms_version: string | null } | undefined;
}

/** Demo/seed kullanıcıları: onay yoksa şimdi kabul etmiş say. */
export function acceptTermsForSeedUsers(ids: readonly string[], at = new Date().toISOString()) {
  const stmt = db().prepare(
    `UPDATE users SET terms_accepted_at = ?, terms_version = ? WHERE id = ? AND terms_accepted_at IS NULL`,
  );
  for (const id of ids) stmt.run(at, TERMS_VERSION, id);
}
