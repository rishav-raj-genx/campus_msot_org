import { sql } from "drizzle-orm";
import { check, date, numeric, pgTable, smallint, text, unique, uuid } from "drizzle-orm/pg-core";

import { user } from "./auth";
import { idColumn, timestamps, timestamptz } from "./columns";
import { student } from "./students";
import { academicSession } from "./tenancy";

export const academicProfile = pgTable(
  "academic_profile",
  {
    studentId: uuid("student_id")
      .primaryKey()
      .references(() => student.id),
    tenthPct: numeric("tenth_pct", { precision: 5, scale: 2 }),
    twelfthPct: numeric("twelfth_pct", { precision: 5, scale: 2 }),
    cgpa: numeric("cgpa", { precision: 4, scale: 2 }),
    activeBacklogs: smallint("active_backlogs").notNull().default(0),
    attendancePct: numeric("attendance_pct", { precision: 5, scale: 2 }),
    asOf: timestamptz("as_of").notNull().defaultNow(),
    updatedBy: uuid("updated_by")
      .notNull()
      .references(() => user.id),
    ...timestamps(),
  },
  (t) => [
    check("academic_tenth_range", sql`${t.tenthPct} BETWEEN 0 AND 100`),
    check("academic_twelfth_range", sql`${t.twelfthPct} BETWEEN 0 AND 100`),
    check("academic_cgpa_range", sql`${t.cgpa} BETWEEN 0 AND 10`),
    check("academic_attendance_range", sql`${t.attendancePct} BETWEEN 0 AND 100`),
    check("academic_backlogs_range", sql`${t.activeBacklogs} >= 0`),
  ],
);

export const semesterResult = pgTable(
  "semester_result",
  {
    id: idColumn(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => student.id),
    semesterNo: smallint("semester_no").notNull(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => academicSession.id),
    sgpa: numeric("sgpa", { precision: 4, scale: 2 }).notNull(),
    publishedOn: date("published_on"),
    updatedBy: uuid("updated_by")
      .notNull()
      .references(() => user.id),
    ...timestamps(),
  },
  (t) => [
    unique("semester_student_number_key").on(t.studentId, t.semesterNo),
    check("semester_number_range", sql`${t.semesterNo} BETWEEN 1 AND 12`),
    check("semester_sgpa_range", sql`${t.sgpa} BETWEEN 0 AND 10`),
  ],
);

export const internalAssessment = pgTable(
  "internal_assessment",
  {
    id: idColumn(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => student.id),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => academicSession.id),
    semesterNo: smallint("semester_no").notNull(),
    kind: text("kind").notNull(),
    sequence: smallint("sequence").notNull(),
    subject: text("subject"),
    score: numeric("score", { precision: 10, scale: 2 }).notNull(),
    maxScore: numeric("max_score", { precision: 10, scale: 2 }).notNull(),
    heldOn: date("held_on").notNull(),
    updatedBy: uuid("updated_by")
      .notNull()
      .references(() => user.id),
    ...timestamps(),
  },
  (t) => [
    unique("internal_assessment_identity_key")
      .on(t.studentId, t.sessionId, t.semesterNo, t.kind, t.sequence, t.subject)
      .nullsNotDistinct(),
    check("internal_semester_range", sql`${t.semesterNo} BETWEEN 1 AND 12`),
    check("internal_kind_check", sql`${t.kind} IN ('MST', 'UT')`),
    check("internal_sequence_range", sql`${t.sequence} BETWEEN 1 AND 32767`),
    check(
      "internal_subject_check",
      sql`${t.subject} IS NULL OR (length(trim(${t.subject})) BETWEEN 1 AND 120 AND ${t.subject} = trim(${t.subject}))`,
    ),
    check(
      "internal_score_range",
      sql`${t.score} >= 0 AND ${t.score} <= ${t.maxScore} AND ${t.maxScore} > 0`,
    ),
  ],
);
