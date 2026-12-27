import Database from "better-sqlite3";
import { describe, expect, it } from "vitest";
import { migrate } from "./migrate";
import { seedCatalog } from "./seed";

function freshDb() {
  const d = new Database(":memory:");
  d.pragma("foreign_keys = ON");
  migrate(d);
  seedCatalog(d);
  return d;
}

describe("çamaşır DB ayağa kalkışı", () => {
  it("boş DB: tek migration, seed, çekirdek tablolar", () => {
    const d = freshDb();

    const migrations = d
      .prepare("SELECT id FROM schema_migrations ORDER BY id")
      .all() as { id: string }[];
    expect(migrations.map((r) => r.id)).toEqual([
      "0001_schema.sql",
      "0002_larger_order_sizes.sql",
      "0003_laundry_legacy_category_cleanup.sql",
      "0004_wallet_tiers.sql",
      "0005_service_admin.sql",
      "0006_express_quota.sql",
      "0007_user_deleted_at.sql",
      "0008_order_exit_dispute.sql",
      "0009_terms_acceptance.sql",
      "0010_user_controls.sql",
      "0011_order_door_address.sql",
      "0012_support_replies.sql",
      "0013_order_delay_reason.sql",
      "0014_push_subscriptions.sql",
      "0015_order_handoff.sql",
      "0016_auth_tokens_revoked.sql",
    ]);

    const providers = d.prepare("SELECT id FROM providers ORDER BY id").all() as { id: string }[];
    expect(providers.map((p) => p.id)).toEqual([
      "ayse",
      "burak",
      "elif",
      "gulsen",
      "leyla",
      "merve",
      "selin",
      "zeynep",
    ]);

    const tables = d
      .prepare(
        `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'
         ORDER BY name`,
      )
      .all() as { name: string }[];
    expect(tables.map((t) => t.name)).toContain("appointments");
    expect(tables.map((t) => t.name)).toContain("handoff_codes");
    expect(tables.map((t) => t.name)).toContain("admin_audit");
    expect(tables.map((t) => t.name)).not.toContain("order_events");
    expect(tables.map((t) => t.name)).not.toContain("drop_points");
    expect(tables.map((t) => t.name)).not.toContain("service_categories");

    const settingCols = (
      d.prepare(`PRAGMA table_info(provider_capacity_settings)`).all() as { name: string }[]
    ).map((c) => c.name);
    const dayCols = (
      d.prepare(`PRAGMA table_info(provider_capacity_days)`).all() as { name: string }[]
    ).map((c) => c.name);
    const orderCols = (d.prepare(`PRAGMA table_info(orders)`).all() as { name: string }[]).map((c) => c.name);
    expect(settingCols).toContain("express_quota");
    expect(dayCols).toContain("used_express_units");
    expect(orderCols).toContain("completed_at");
    expect(orderCols).toContain("express_refund");
  });
});
