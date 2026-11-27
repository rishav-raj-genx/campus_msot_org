// plan.md §9.5: `external_account` only. Sync state and metrics tables arrive in Phase 11,
// GitHub and OSS tables in Phase 12.
import { sql } from "drizzle-orm";
import { boolean, check, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { citext, idColumn, timestamps, timestamptz } from "./columns";
import { externalPlatform } from "./enums";
import { student } from "./students";

export const externalAccount = pgTable(
  "external_account",
  {
    id: idColumn(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => student.id),
    platform: externalPlatform("platform").notNull(),
    /** As entered by the student. */
    handle: text("handle").notNull(),
    /** Normalised handle (plan.md §11.2 rules, applied app-side in Phase 10). */
    handleNormalized: citext("handle_normalized").notNull(),
    /** Canonical profile URL. */
    profileUrl: text("profile_url").notNull(),
    /** Platform's own user id, e.g. the GitHub numeric id from OAuth (Phase 12). */
    platformUserId: text("platform_user_id"),
    ownershipVerifiedAt: timestamptz("ownership_verified_at"),
    active: boolean("active").notNull().default(true),
    ...timestamps(),
  },
  (t) => [
    // A handle belongs to at most one active student; a student has one active handle per platform.
    uniqueIndex("external_account_platform_handle_active_idx")
      .on(t.platform, t.handleNormalized)
      .where(sql`${t.active}`),
    uniqueIndex("external_account_student_platform_active_idx")
      .on(t.studentId, t.platform)
      .where(sql`${t.active}`),
    index("external_account_student_id_idx").on(t.studentId),
    check(
      "external_account_handle_length_check",
      sql`char_length(${t.handle}) BETWEEN 1 AND 100 AND char_length(${t.handleNormalized}) BETWEEN 1 AND 100`,
    ),
    check(
      "external_account_profile_url_check",
      sql`${t.profileUrl} ~ '^https://' AND char_length(${t.profileUrl}) <= 2048`,
    ),
  ],
);
