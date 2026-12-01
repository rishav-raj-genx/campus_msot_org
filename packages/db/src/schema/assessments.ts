import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  numeric,
  pgTable,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { idColumn, timestamps } from "./columns";
import { student } from "./students";

export const assessmentType = pgTable(
  "assessment_type",
  {
    id: idColumn(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    maxScore: numeric("max_score", { precision: 10, scale: 2 }).notNull(),
    scoreArea: text("score_area").notNull(),
    active: boolean("active").notNull().default(true),
    ...timestamps(),
  },
  (t) => [check("assessment_type_max_positive", sql`${t.maxScore} > 0`)],
);

export const assessmentScore = pgTable(
  "assessment_score",
  {
    id: idColumn(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => student.id),
    assessmentTypeId: uuid("assessment_type_id")
      .notNull()
      .references(() => assessmentType.id),
    assessedOn: date("assessed_on").notNull(),
    score: numeric("score", { precision: 10, scale: 2 }).notNull(),
    maxScoreAtEntry: numeric("max_score_at_entry", { precision: 10, scale: 2 }).notNull(),
    evaluatorUserId: uuid("evaluator_user_id")
      .notNull()
      .references(() => user.id),
    source: text("source").notNull().default("manual"),
    testAttemptId: uuid("test_attempt_id"),
    notes: text("notes"),
    ...timestamps(),
  },
  (t) => [
    unique("assessment_score_day_key").on(t.studentId, t.assessmentTypeId, t.assessedOn),
    index("assessment_score_latest_idx").on(
      t.studentId,
      t.assessmentTypeId,
      t.assessedOn.desc(),
      t.updatedAt.desc(),
    ),
    check(
      "assessment_score_range",
      sql`${t.maxScoreAtEntry} > 0 AND ${t.score} >= 0 AND ${t.score} <= ${t.maxScoreAtEntry}`,
    ),
    check("assessment_score_source", sql`${t.source} IN ('manual', 'online_test')`),
  ],
);
