// plan.md §9.11: `audit_log` only. Import, export and notification tables arrive with their phases.
import { sql } from "drizzle-orm";
import { index, jsonb, pgTable, text, uuid } from "drizzle-orm/pg-core";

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
