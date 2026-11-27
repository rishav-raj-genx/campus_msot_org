// plan.md §9.11 & §10.1 item 8: `audit_log` and DB-backed fixed-window rate-limit buckets.
// Import, export and notification tables arrive with their phases.
import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgTable, primaryKey, text, uuid } from "drizzle-orm/pg-core";

import { idColumn, timestamptz } from "./columns";

/**
 * Append-only audit trail (SEC-04). The runtime role `campus_app` has INSERT and SELECT only;
 * UPDATE and DELETE are revoked in migration 0002.
 *
 * Deliberately without foreign keys: audit rows must outlive the rows they describe (users purged
 * by retention, plan.md §10.6). `at` is the creation time; there is no `updated_at` because rows
 * never change.
 */
export const auditLog = pgTable(
  "audit_log",
  {
    id: idColumn(),
    at: timestamptz("at").notNull().defaultNow(),
    actorUserId: uuid("actor_user_id"),
    actorRoles: text("actor_roles")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    campusId: uuid("campus_id"),
    /** e.g. "student.update", "authz.denied", "settings.update". */
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    /** Text, because not every entity has a uuid (e.g. a setting key). */
    entityId: text("entity_id"),
    before: jsonb("before"),
    after: jsonb("after"),
    /** Filters, row counts and other context. */
    meta: jsonb("meta"),
    ipHash: text("ip_hash"),
    userAgent: text("user_agent"),
    requestId: text("request_id"),
  },
  (t) => [
    index("audit_log_campus_id_at_idx").on(t.campusId, t.at.desc()),
    index("audit_log_entity_idx").on(t.entityType, t.entityId),
  ],
);

/**
 * Shared fixed-window rate-limit counters (plan.md §10.1 item 8). Keyed by `(key, window_start)`
 * so concurrent requests across multiple app instances increment atomically via ON CONFLICT.
 * Callers hash emails and IP addresses before building `key`.
 */
export const rateLimitBucket = pgTable(
  "rate_limit_bucket",
  {
    key: text("key").notNull(),
    windowStart: timestamptz("window_start").notNull(),
    count: integer("count").notNull(),
    expiresAt: timestamptz("expires_at").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.key, t.windowStart], name: "rate_limit_bucket_pkey" }),
    index("rate_limit_bucket_expires_at_idx").on(t.expiresAt),
    check("rate_limit_bucket_count_check", sql`${t.count} >= 1`),
    check("rate_limit_bucket_window_check", sql`${t.expiresAt} > ${t.windowStart}`),
    check("rate_limit_bucket_key_length_check", sql`char_length(${t.key}) BETWEEN 1 AND 256`),
  ],
);
