import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";

import { campusCondition, getDb, schema, type Executor } from "@campus-msot/db";

import {
  allowedKeysFor,
  ForbiddenError,
  NotFoundError,
  project,
  type FieldOverrides,
  type Scope,
} from "../authz";
import { assertValidScope } from "../dal";
import { getSetting } from "../settings";

export interface AcademicRecordView {
  readonly tenthPct?: string | null;
  readonly twelfthPct?: string | null;
  readonly cgpa?: string | null;
  readonly activeBacklogs?: number | null;
  readonly attendancePct?: string | null;
  readonly semesters?: readonly Partial<
    Pick<typeof schema.semesterResult.$inferSelect, "semesterNo" | "sgpa" | "publishedOn">
  >[];
  readonly internals?: readonly Partial<
    Pick<
      typeof schema.internalAssessment.$inferSelect,
      "semesterNo" | "kind" | "sequence" | "subject" | "score" | "maxScore" | "heldOn"
    >
  >[];
}

/** Scope and projection apply before this DTO can reach a page or a client component. */
export async function getAcademicRecord(
  scope: Scope,
  studentId: string,
  db: Executor = getDb(),
  overrides?: FieldOverrides,
): Promise<AcademicRecordView | null> {
  assertValidScope(scope);
  if (
    !["self", "super_admin", "campus_admin_staff", "campus_admin_student"].includes(scope.audience)
  )
    throw new ForbiddenError();
  if (
    !z.uuid().safeParse(studentId).success ||
    (scope.audience === "self" && scope.ownStudentId !== studentId)
  )
    throw new NotFoundError();
  const [student] = await db
    .select({ id: schema.student.id })
    .from(schema.student)
    .where(
      and(
        eq(schema.student.id, studentId),
        campusCondition(schema.student.campusId, scope.campusIds),
      ),
    );
  if (!student) throw new NotFoundError();
  const effectiveOverrides: FieldOverrides = {
    ...overrides,
    hqAudiences: overrides?.hqAudiences ?? (await getSetting(db, "privacy.fieldAudience")),
  };
  const keys = allowedKeysFor("academic_profile", scope.audience, effectiveOverrides);
  if (!keys.length) return null;
  const [raw] = await db
    .select({
      tenthPct: schema.academicProfile.tenthPct,
      twelfthPct: schema.academicProfile.twelfthPct,
      cgpa: schema.academicProfile.cgpa,
      activeBacklogs: schema.academicProfile.activeBacklogs,
      attendancePct: schema.academicProfile.attendancePct,
    })
    .from(schema.academicProfile)
    .where(eq(schema.academicProfile.studentId, studentId));
  const summary = project(
    raw ?? {
      tenthPct: null,
      twelfthPct: null,
      cgpa: null,
      activeBacklogs: null,
      attendancePct: null,
    },
    "academic_profile",
    scope.audience,
    effectiveOverrides,
  );
  const semesters = allowedKeysFor("semester_result", scope.audience, effectiveOverrides).length
    ? (
        await db
          .select({
            semesterNo: schema.semesterResult.semesterNo,
            sgpa: schema.semesterResult.sgpa,
            publishedOn: schema.semesterResult.publishedOn,
          })
          .from(schema.semesterResult)
          .where(eq(schema.semesterResult.studentId, studentId))
          .orderBy(asc(schema.semesterResult.semesterNo))
      ).map((row) => project(row, "semester_result", scope.audience, effectiveOverrides))
    : undefined;
  const internals = allowedKeysFor("internal_assessment", scope.audience, effectiveOverrides).length
    ? (
        await db
          .select({
            semesterNo: schema.internalAssessment.semesterNo,
            kind: schema.internalAssessment.kind,
            sequence: schema.internalAssessment.sequence,
            subject: schema.internalAssessment.subject,
            score: schema.internalAssessment.score,
            maxScore: schema.internalAssessment.maxScore,
            heldOn: schema.internalAssessment.heldOn,
          })
          .from(schema.internalAssessment)
          .where(eq(schema.internalAssessment.studentId, studentId))
          .orderBy(asc(schema.internalAssessment.semesterNo), asc(schema.internalAssessment.heldOn))
      ).map((row) => project(row, "internal_assessment", scope.audience, effectiveOverrides))
    : undefined;
  return { ...summary, ...(semesters ? { semesters } : {}), ...(internals ? { internals } : {}) };
}
