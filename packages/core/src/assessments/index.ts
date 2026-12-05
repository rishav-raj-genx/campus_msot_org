import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { getDb, schema, campusCondition, type Executor } from "@campus-msot/db";

import { writeAudit } from "../audit";
import { requireFreshAuth } from "../auth";
import {
  action,
  can,
  ForbiddenError,
  NotFoundError,
  UnauthenticatedError,
  ValidationError,
  type Scope,
  type Viewer,
  type PolicyEvalContext,
} from "../authz";
import { assertValidScope } from "../dal";
import { enqueueStudentRecompute } from "../scoring/recompute";
import { getSetting, setSetting } from "../settings";
import {
  assessmentContextSchema,
  saveAssessmentSchema,
  scoreValue,
  type AssessmentContext,
  type AssessmentGridRow,
} from "./input";

export * from "./input";

export async function assertAssessmentScope(scope: Scope, db: Executor) {
  assertValidScope(scope);
  if (scope.audience === "super_admin") return;
  if (
    !["campus_admin_staff", "campus_admin_student"].includes(scope.audience) ||
    !(await getSetting(db, "assessments.campusAdminEntry"))
  )
    throw new NotFoundError("Assessments unavailable.");
}
export async function assessmentPolicy(viewer: Viewer, ctx: PolicyEvalContext, hq = false) {
  if (!viewer.authenticated) throw new UnauthenticatedError();
  const decision = can(viewer, hq ? "settings:configure" : "assessments:mutate", {});
  if (!decision.allowed) throw new ForbiddenError(decision.message, decision.reason);
  requireFreshAuth(viewer.session, 15);
  return ctx.scopeFor("assessments", "write");
}
export async function getAssessmentOptions(scope: Scope, db: Executor = getDb()) {
  await assertAssessmentScope(scope, db);
  const [campuses, batches, types] = await Promise.all([
    db
      .select({ id: schema.campus.id, name: schema.campus.name })
      .from(schema.campus)
      .where(campusCondition(schema.campus.id, scope.campusIds))
      .orderBy(asc(schema.campus.name)),
    db
      .select({ id: schema.batch.id, name: schema.batch.label, campusId: schema.batch.campusId })
      .from(schema.batch)
      .where(campusCondition(schema.batch.campusId, scope.campusIds))
      .orderBy(asc(schema.batch.label)),
    db
      .select()
      .from(schema.assessmentType)
      .where(eq(schema.assessmentType.active, true))
      .orderBy(asc(schema.assessmentType.name)),
  ]);
  return { campuses, batches, types };
}
export async function getAssessmentGrid(
  scope: Scope,
  raw: AssessmentContext,
  db: Executor = getDb(),
): Promise<AssessmentGridRow[]> {
  await assertAssessmentScope(scope, db);
  const context = assessmentContextSchema.parse(raw);
  const [batch] = await db
    .select()
    .from(schema.batch)
    .where(
      and(
        eq(schema.batch.id, context.batchId),
        eq(schema.batch.campusId, context.campusId),
        campusCondition(schema.batch.campusId, scope.campusIds),
      ),
    );
  const [type] = await db
    .select()
    .from(schema.assessmentType)
    .where(
      and(
        eq(schema.assessmentType.id, context.assessmentTypeId),
        eq(schema.assessmentType.active, true),
      ),
    );
  if (!batch || !type) throw new NotFoundError("Batch or assessment type not found.");
  const s = schema.student,
    e = schema.enrolment,
    a = schema.assessmentScore;
  return db
    .select({
      studentId: s.id,
      rollNo: s.rollNo,
      name: s.fullName,
      score: a.score,
      maximum: a.maxScoreAtEntry,
    })
    .from(s)
    .innerJoin(e, and(eq(e.studentId, s.id), eq(e.isActive, true), eq(e.batchId, batch.id)))
    .leftJoin(
      a,
      and(
        eq(a.studentId, s.id),
        eq(a.assessmentTypeId, type.id),
        eq(a.assessedOn, context.assessedOn),
      ),
    )
    .where(eq(s.campusId, context.campusId))
    .orderBy(asc(s.rollNo))
    .then((rows) => rows.map((r) => ({ ...r, maximum: r.maximum ?? type.maxScore })));
}
export async function getAssessmentHistory(
  scope: Scope,
  studentId: string,
  db: Executor = getDb(),
) {
  await assertAssessmentScope(scope, db);
  const [student] = await db
    .select()
    .from(schema.student)
    .where(
      and(
        eq(schema.student.id, studentId),
        campusCondition(schema.student.campusId, scope.campusIds),
      ),
    );
  if (!student) throw new NotFoundError();
  return db
    .select()
    .from(schema.assessmentScore)
    .where(eq(schema.assessmentScore.studentId, studentId))
    .orderBy(desc(schema.assessmentScore.assessedOn), desc(schema.assessmentScore.updatedAt));
}
export async function getLatestAssessment(
  scope: Scope,
  studentId: string,
  typeId: string,
  db: Executor = getDb(),
) {
  return (
    (await getAssessmentHistory(scope, studentId, db)).find((r) => r.assessmentTypeId === typeId) ??
    null
  );
}
export async function applyAssessmentChanges(
  scope: Scope,
  raw: unknown,
  actorUserId: string,
  source: "grid" | "import",
  tx: Executor,
) {
  await assertAssessmentScope(scope, tx);
  const parsed = saveAssessmentSchema.safeParse(raw);
  if (!parsed.success) throw new ValidationError(parsed.error.message);
  const { context, rows } = parsed.data;
  // Serialize each type's edits with HQ maximum changes, and student transfers with score saves.
  await tx
    .select()
    .from(schema.assessmentType)
    .where(eq(schema.assessmentType.id, context.assessmentTypeId))
    .for("update");
  await tx
    .select({ id: schema.student.id })
    .from(schema.student)
    .where(
      and(
        inArray(
          schema.student.id,
          rows.map((r) => r.studentId),
        ),
        campusCondition(schema.student.campusId, scope.campusIds),
      ),
    )
    .orderBy(asc(schema.student.id))
    .for("update");
  const grid = await getAssessmentGrid(scope, context, tx);
  let changed = 0;
  for (const row of rows) {
    const current = grid.find((r) => r.studentId === row.studentId);
    if (!current) throw new NotFoundError("Student not found in selected batch.");
    if (row.score !== null && row.score > Number(current.maximum))
      throw new ValidationError(
        `Score for ${current.rollNo} must be between 0 and ${current.maximum}.`,
      );
    if (row.score === (current.score === null ? null : Number(current.score))) continue;
    const t = schema.assessmentScore;
    const where = and(
      eq(t.studentId, row.studentId),
      eq(t.assessmentTypeId, context.assessmentTypeId),
      eq(t.assessedOn, context.assessedOn),
    );
    if (row.score === null) await tx.delete(t).where(where);
    else {
      const values = {
        studentId: row.studentId,
        assessmentTypeId: context.assessmentTypeId,
        assessedOn: context.assessedOn,
        score: row.score.toFixed(2),
        maxScoreAtEntry: current.maximum,
        evaluatorUserId: actorUserId,
        source: "manual",
      };
      await tx
        .insert(t)
        .values(values)
        .onConflictDoUpdate({
          target: [t.studentId, t.assessmentTypeId, t.assessedOn],
          set: { score: values.score, evaluatorUserId: actorUserId, updatedAt: new Date() },
        });
    }
    await writeAudit(
      {
        actor: { kind: "user", userId: actorUserId },
        action: row.score === null ? "assessment.delete" : "assessment.upsert",
        entityType: "assessment_score",
        entityId: row.studentId,
        campusId: context.campusId,
        before: { score: current.score, maxScoreAtEntry: current.maximum },
        after:
          row.score === null
            ? null
            : { score: row.score.toFixed(2), maxScoreAtEntry: current.maximum },
        meta: { context, source },
      },
      tx,
    );
    await enqueueStudentRecompute(row.studentId, tx);
    changed++;
  }
  return { changed };
}
export const saveAssessmentGridAction = action(
  {
    key: "assessment.grid.save",
    module: "assessments",
    policy: (viewer, _input, ctx) => assessmentPolicy(viewer, ctx),
    audit: {
      action: "assessment.grid.save",
      entityType: "assessment_grid",
      entityId: ({ input }) => input.context.batchId,
      campusId: ({ input }) => input.context.campusId,
      meta: ({ input }) => ({ context: input.context, submittedRows: input.rows.length }),
    },
  },
  saveAssessmentSchema,
  async ({ input, policy, tx, viewer }) => {
    if (!viewer.authenticated) throw new UnauthenticatedError();
    return applyAssessmentChanges(policy, input, viewer.userId, "grid", tx);
  },
);
const configureAssessmentSchema = z.strictObject({
  assessmentTypeId: z.uuid(),
  maxScore: scoreValue.refine((v) => v > 0),
  campusAdminEntry: z.boolean(),
});
interface AssessmentConfigurationResult {
  readonly saved: true;
  readonly before: { readonly maxScore: string; readonly campusAdminEntry: boolean };
  readonly after: { readonly maxScore: string; readonly campusAdminEntry: boolean };
}
export const configureAssessmentAction = action<
  typeof configureAssessmentSchema,
  Scope,
  AssessmentConfigurationResult
>(
  {
    key: "assessment.configure",
    module: "assessments",
    policy: (viewer, _input, ctx) => assessmentPolicy(viewer, ctx, true),
    audit: {
      action: "assessment.configure",
      entityType: "assessment_type",
      entityId: ({ input }) => input.assessmentTypeId,
      before: ({ result }) => result.before,
      after: ({ result }) => result.after,
    },
  },
  configureAssessmentSchema,
  async ({ input, tx, viewer }) => {
    if (!viewer.authenticated) throw new UnauthenticatedError();
    const [before] = await tx
      .select({ maxScore: schema.assessmentType.maxScore })
      .from(schema.assessmentType)
      .where(eq(schema.assessmentType.id, input.assessmentTypeId))
      .for("update");
    if (!before) throw new NotFoundError();
    const campusAdminEntry = await getSetting(tx, "assessments.campusAdminEntry");
    const updated = await tx
      .update(schema.assessmentType)
      .set({ maxScore: String(input.maxScore), updatedAt: new Date() })
      .where(eq(schema.assessmentType.id, input.assessmentTypeId))
      .returning();
    await setSetting(tx, "assessments.campusAdminEntry", input.campusAdminEntry, {
      updatedBy: viewer.userId,
    });
    return {
      saved: true,
      before: { maxScore: before.maxScore, campusAdminEntry },
      after: { maxScore: updated[0]!.maxScore, campusAdminEntry: input.campusAdminEntry },
    };
  },
);
