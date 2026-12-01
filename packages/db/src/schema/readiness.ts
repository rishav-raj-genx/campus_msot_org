import { sql } from "drizzle-orm";
import {
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { idColumn, timestamptz, timestamps } from "./columns";
import { student } from "./students";

export const scoringConfigVersion = pgTable(
  "scoring_config_version",
  {
    id: idColumn(),
    version: integer("version").notNull(),
    status: text("status").notNull(),
    config: jsonb("config").$type<Record<string, unknown>>().notNull(),
    note: text("note"),
    createdBy: uuid("created_by").references(() => user.id),
    activatedBy: uuid("activated_by").references(() => user.id),
    activatedAt: timestamptz("activated_at"),
    ...timestamps(),
  },
  (t) => [
    uniqueIndex("scoring_config_version_version_key").on(t.version),
    uniqueIndex("scoring_config_one_active_key")
      .on(t.status)
      .where(sql`${t.status} = 'active'`),
    index("scoring_config_status_idx").on(t.status),
  ],
);

export const readinessScoreCurrent = pgTable(
  "readiness_score_current",
  {
    studentId: uuid("student_id")
      .primaryKey()
      .references(() => student.id),
    configVersionId: uuid("config_version_id")
      .notNull()
      .references(() => scoringConfigVersion.id),
    total: numeric("total", { precision: 5, scale: 1 }).notNull(),
    academics: numeric("academics", { precision: 4, scale: 1 }).notNull(),
    dsa: numeric("dsa", { precision: 4, scale: 1 }).notNull(),
    projectsGithub: numeric("projects_github", { precision: 4, scale: 1 }).notNull(),
    csFundamentals: numeric("cs_fundamentals", { precision: 4, scale: 1 }).notNull(),
    openSource: numeric("open_source", { precision: 4, scale: 1 }).notNull(),
    hackathons: numeric("hackathons", { precision: 4, scale: 1 }).notNull(),
    communicationAptitude: numeric("communication_aptitude", { precision: 4, scale: 1 }).notNull(),
    category: text("category").notNull(),
    explanation: jsonb("explanation").$type<Record<string, unknown>>().notNull(),
    batchRank: integer("batch_rank"),
    batchSize: integer("batch_size"),
    campusRank: integer("campus_rank"),
    campusSize: integer("campus_size"),
    msotRank: integer("msot_rank"),
    msotSize: integer("msot_size"),
    msotYearRank: integer("msot_year_rank"),
    inputHash: text("input_hash").notNull(),
    computedAt: timestamptz("computed_at").notNull().defaultNow(),
  },
  (t) => [
    index("readiness_score_category_idx").on(t.category),
    index("readiness_score_total_desc_idx").on(t.total.desc()),
  ],
);
