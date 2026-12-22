import { ApiError } from "@/lib/errors";
import type { AuthUser } from "@/lib/auth/types";
import { db } from "@/lib/db/client";
import { getUserById } from "@/lib/db/auth";
import { countExportsSince, insertExportLog, listBlockRows } from "@/lib/db/userControls";
import { getNotificationPrefs } from "@/lib/services/notificationPrefsService";

export const EXPORT_PER_HOUR = 3;

type Row = Record<string, unknown>;

const ORDER_COLS = `o.id, o.public_code, o.provider_id, o.user_id, o.package_id, o.express, o.slot, o.note,
  o.total, o.commission, o.status, o.payment_status, o.paid_at, o.size, o.confirmed_size, o.machine_units,
  o.color_groups, o.price_change, o.cancel_reason, o.estimated_delivery_date, o.promised_delivery_date,
  o.delay_count, o.completed_at, o.created_at, o.updated_at`;

function all(sql: string, ...params: unknown[]): Row[] {
  return db().prepare(sql).all(...params) as Row[];
}

const nameExpr = (alias: string) => `COALESCE(NULLIF(${alias}.full_name, ''), NULLIF(${alias}.name, ''), '')`;

function ordersWithDetails(where: string, userId: string, counterpart: "customer" | "provider") {
  const join = counterpart === "provider" ? "o.provider_id" : "o.user_id";
  const orders = all(
    `SELECT ${ORDER_COLS}, ${nameExpr("cu")} AS counterpart_name
     FROM orders o LEFT JOIN users cu ON cu.id = ${join}
     WHERE ${where} ORDER BY o.created_at`,
    userId,
  );
  return orders.map((o) => {
    const id = o.id as string;
    const { user_id: _u, provider_id: _p, counterpart_name, ...rest } = o;
    void _u;
    void _p;
    return {
      ...rest,
      [counterpart === "provider" ? "providerName" : "customerName"]: counterpart_name,
      items: all(`SELECT kind, variant, qty, unit_price FROM order_items WHERE order_id = ?`, id),
      appointments: all(
        `SELECT kind, date, window_start, window_end, created_at FROM appointments WHERE order_id = ?`,
        id,
      ),
      statusHistory: all(
        `SELECT from_status, to_status, actor_role, note, created_at FROM order_status_history
         WHERE order_id = ? ORDER BY created_at`,
        id,
      ),
      photos: all(`SELECT id, kind, mime, created_at FROM order_photos WHERE order_id = ?`, id),
    };
  });
}

/**
 * KVKK md. 11 — kişinin kendi verisi. Karşı tarafın yalnız adı girer; telefon, kimlik
 * no ve oturum/şifre izleri (OTP, refresh, passkey) dışarıda kalır. Foto ikilisi yok, yalnız metadata.
 */
export function buildAccountExport(user: AuthUser) {
  const row = getUserById(user.id);
  if (!row) throw new ApiError(404, "Hesap bulunamadı.", "NOT_FOUND");
  const since = new Date(Date.now() - 3_600_000).toISOString();
  if (countExportsSince(user.id, since) >= EXPORT_PER_HOUR) {
    throw new ApiError(429, "Saatte en fazla 3 kez veri indirebilirsin. Biraz sonra yeniden dene.", "RATE_LIMIT");
  }
  insertExportLog(user.id);

  const wallet = db()
    .prepare(`SELECT balance, reserved, pending, updated_at FROM wallets WHERE user_id = ?`)
    .get(user.id) as Row | undefined;

  return {
    exportedAt: new Date().toISOString(),
    notice:
      "Komşudan hesabına ait kişisel verilerin (KVKK md. 11). Diğer kişilerin yalnız adı yer alır; telefon numaraları paylaşılmaz.",
    account: {
      id: row.id,
      phone: row.phone,
      name: row.full_name || row.name,
      role: row.role,
      identityVerified: Boolean(row.identity_verified),
      passkeyEnabled: Boolean(row.passkey_id),
      avatarUrl: row.avatar_url,
      preferredIntent: row.preferred_intent,
      homeNeighborhood: row.home_neighborhood,
      homeLat: row.home_lat,
      homeLng: row.home_lng,
      onboardingCompletedAt: row.onboarding_completed_at,
      notificationPrefs: getNotificationPrefs(user.id),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    },
    ordersAsCustomer: ordersWithDetails("o.user_id = ?", user.id, "provider"),
    ordersAsProvider: ordersWithDetails("o.provider_id = ?", user.id, "customer"),
    messagesSent: all(
      `SELECT m.id, c.order_id, m.body, m.moderation_status, m.read_at, m.deleted_at, m.created_at
       FROM messages m JOIN conversations c ON c.id = m.conversation_id
       WHERE m.sender_id = ? ORDER BY m.created_at`,
      user.id,
    ),
    reviewsWritten: all(
      `SELECT r.id, r.order_id, r.provider_id, r.rating, r.body, r.quality, r.timeliness, r.communication,
              r.would_repeat, r.created_at
       FROM reviews r JOIN orders o ON o.id = r.order_id WHERE o.user_id = ? ORDER BY r.created_at`,
      user.id,
    ),
    reviewsReceived: all(
      `SELECT id, order_id, rating, body, author, created_at FROM reviews WHERE provider_id = ? ORDER BY created_at`,
      user.id,
    ),
    disputesOpened: all(
      `SELECT id, order_id, reason, status, created_at, resolved_at FROM disputes WHERE opened_by = ?`,
      user.id,
    ),
    wallet: wallet ?? null,
    walletLedger: all(
      `SELECT id, amount, kind, method, order_id, created_at FROM wallet_ledger WHERE user_id = ? ORDER BY created_at`,
      user.id,
    ),
    notifications: all(
      `SELECT id, order_id, type, title, body, channel, read_at, created_at FROM notifications
       WHERE user_id = ? ORDER BY created_at`,
      user.id,
    ),
    galleryPhotos: all(
      `SELECT id, order_id, review_id, kind, mime, created_at FROM gallery_photos WHERE provider_id = ?`,
      user.id,
    ),
    blockedProviders: listBlockRows(user.id).map((b) => ({ name: b.name, blockedAt: b.created_at })),
    providerReports: all(
      `SELECT id, provider_id, reason, note, status, created_at FROM provider_reports WHERE reporter_id = ?`,
      user.id,
    ),
  };
}

export function exportFileName(now = new Date()) {
  const ymd = now.toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" }).replaceAll("-", "");
  return `komsudan-verilerim-${ymd}.json`;
}
