import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";

import { getDb, schema, type Executor } from "@campus-msot/db";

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
} from "../authz";
import { assertValidScope } from "../dal";
import {
  ACADEMIC_COLUMNS,
  academicContextSchema,
  canonicalAcademicValue,
  saveAcademicSchema,
  type AcademicContext,
  type AcademicGridRow,
  type AcademicValues,
} from "./input";

export * from "./input";

/** Phase 16 consumes this committed-change description; no recompute is scheduled in Phase 15. */
export interface AcademicChangeEvent {
  readonly studentIds: readonly string[];
  readonly source: "grid" | "import";
}
export interface AcademicSaveResult {
  readonly changedCells: number;
  readonly change: AcademicChangeEvent;
}
export function assertAcademicHqScope(scope: Scope): void {
  assertValidScope(scope);
  if (scope.audience !== "super_admin")
    throw new ForbiddenError("Academic management requires Super Admin.");
}
export async function getAcademicOptions(scope: Scope, db: Executor = getDb()) {
  assertAcademicHqScope(scope);
  const [campuses, batches, sessions] = await Promise.all([
    db
      .select({ id: schema.campus.id, name: schema.campus.name })
      .from(schema.campus)
      .where(eq(schema.campus.status, "active"))
      .orderBy(asc(schema.campus.name)),
    db
      .select({ id: schema.batch.id, name: schema.batch.label, campusId: schema.batch.campusId })
      .from(schema.batch)
      .orderBy(asc(schema.batch.label)),
    db
      .select({ id: schema.academicSession.id, name: schema.academicSession.label })
      .from(schema.academicSession)
      .orderBy(desc(schema.academicSession.startsOn)),
  ]);
  return { campuses, batches, sessions };
}
function internalWhere(context: AcademicContext) {
  const t = schema.internalAssessment;
  return and(
    eq(t.sessionId, context.sessionId),
    eq(t.semesterNo, context.semesterNo),
    eq(t.kind, context.kind),
    eq(t.sequence, context.sequence),
    context.subject ? eq(t.subject, context.subject) : isNull(t.subject),
  );
}
async function academicRecords(
  context: AcademicContext,
  ids: string[],
  db: Executor,
): Promise<Map<string, AcademicValues>> {
  if (!ids.length) return new Map();
  if (context.view === "summary") {
    const rows = await db
      .select()
      .from(schema.academicProfile)
      .where(inArray(schema.academicProfile.studentId, ids));
    return new Map(
      rows.map((r) => [
        r.studentId,
        {
          tenthPct: r.tenthPct ?? "",
          twelfthPct: r.twelfthPct ?? "",
          cgpa: r.cgpa ?? "",
          activeBacklogs: String(r.activeBacklogs),
          attendancePct: r.attendancePct ?? "",
        },
      ]),
    );
  }
  if (context.view === "semester") {
    const rows = await db
      .select()
      .from(schema.semesterResult)
      .where(
        and(
          inArray(schema.semesterResult.studentId, ids),
          eq(schema.semesterResult.semesterNo, context.semesterNo),
        ),
      );
    if (rows.some((r) => r.sessionId !== context.sessionId))
      throw new ValidationError(
        "This semester already has results in another session. Select that session.",
      );
    return new Map(rows.map((r) => [r.studentId, { sgpa: r.sgpa }]));
  }
  const rows = await db
    .select()
    .from(schema.internalAssessment)
    .where(and(inArray(schema.internalAssessment.studentId, ids), internalWhere(context)));
  return new Map(
    rows.map((r) => [r.studentId, { score: r.score, maxScore: r.maxScore, heldOn: r.heldOn }]),
  );
}
export async function getAcademicGrid(
  scope: Scope,
  rawContext: AcademicContext,
  db: Executor = getDb(),
): Promise<AcademicGridRow[]> {
  assertAcademicHqScope(scope);
  const context = academicContextSchema.parse(rawContext);
  const [batch] = await db
    .select({ id: schema.batch.id })
    .from(schema.batch)
    .where(and(eq(schema.batch.id, context.batchId), eq(schema.batch.campusId, context.campusId)));
  const [session] = await db
    .select({ id: schema.academicSession.id })
    .from(schema.academicSession)
    .where(eq(schema.academicSession.id, context.sessionId));
  if (!batch || !session) throw new NotFoundError("Batch or academic session not found.");
  const rows = await db
    .select({
      studentId: schema.student.id,
      rollNo: schema.student.rollNo,
      name: schema.student.fullName,
    })
    .from(schema.student)
    .innerJoin(
      schema.enrolment,
      and(
        eq(schema.enrolment.studentId, schema.student.id),
        eq(schema.enrolment.isActive, true),
        eq(schema.enrolment.batchId, context.batchId),
      ),
    )
    .where(eq(schema.student.campusId, context.campusId))
    .orderBy(asc(schema.student.rollNo));
  const values = await academicRecords(
    context,
    rows.map((r) => r.studentId),
    db,
  );
  return rows.map((r) => ({
    ...r,
    values: Object.fromEntries(
      ACADEMIC_COLUMNS[context.view].map(({ key }) => [
        key,
        canonicalAcademicValue(
          key,
          values.get(r.studentId)?.[key] ?? (key === "activeBacklogs" ? "0" : ""),
        ),
      ]),
    ),
  }));
}
export async function getAcademicHistory(scope: Scope, studentId: string, db: Executor = getDb()) {
  assertAcademicHqScope(scope);
  return db
    .select({
      id: schema.auditLog.id,
      action: schema.auditLog.action,
      before: schema.auditLog.before,
      after: schema.auditLog.after,
      meta: schema.auditLog.meta,
      at: schema.auditLog.at,
      editor: schema.user.name,
    })
    .from(schema.auditLog)
    .leftJoin(schema.user, eq(schema.user.id, schema.auditLog.actorUserId))
    .where(
      and(eq(schema.auditLog.entityType, "academic_cell"), eq(schema.auditLog.entityId, studentId)),
    )
    .orderBy(desc(schema.auditLog.at));
}
export const saveAcademicGridAction = action<typeof saveAcademicSchema, Scope, AcademicSaveResult>(
  {
    key: "academic.grid.save",
    module: "academics",
    policy: async (viewer, _input, ctx) => {
      if (!viewer.authenticated) throw new UnauthenticatedError();
      const decision = can(viewer, "academics:mutate", {});
      if (!decision.allowed) throw new ForbiddenError(decision.message, decision.reason);
      requireFreshAuth(viewer.session, 15);
      return ctx.scopeFor("academics", "write");
    },
    audit: {
      action: "academic.grid.save",
      entityType: "academic_grid",
      campusId: ({ input }) => input.context.campusId,
      meta: ({ result }) => ({ changedCells: result.changedCells }),
    },
  },
  saveAcademicSchema,
  async ({input,policy,tx,viewer}) => { if(!viewer.authenticated) throw new UnauthenticatedError(); return applyAcademicChanges(policy,input,viewer.userId,"grid",tx); }
);

export const academicHistoryAction = action(
  {
    key: "academic.history",
    module: "academics",
    policy: async (viewer, _input, ctx) => {
      const decision = can(viewer, "academics:mutate", {});
      if (!decision.allowed) throw new ForbiddenError(decision.message, decision.reason);
      return ctx.scopeFor("academics", "read");
    },
  },
  z.strictObject({ studentId: z.uuid() }),
  async ({ policy, input, tx }) => getAcademicHistory(policy, input.studentId, tx),
);

export async function applyAcademicChanges(policy: Scope, rawInput: unknown, actorUserId: string, source: "grid" | "import", tx: Executor): Promise<AcademicSaveResult> {
 const input = saveAcademicSchema.parse(rawInput);
    assertAcademicHqScope(policy);

    const ids = input.rows.map((r) => r.studentId).sort();
    await tx
      .select({ id: schema.student.id })
      .from(schema.student)
      .where(inArray(schema.student.id, ids))
      .orderBy(asc(schema.student.id))
      .for("update");
    const current = new Map(
      (await getAcademicGrid(policy, input.context, tx)).map((r) => [r.studentId, r]),
    );
    const changedStudents: string[] = [];
    let changedCells = 0;
    for (const row of input.rows) {
      const existing = current.get(row.studentId);
      if (!existing)
        throw new NotFoundError("Student is no longer in the selected campus and batch.");
      const fields = ACADEMIC_COLUMNS[input.context.view];
      if (
        fields.some(
          ({ key }) => canonicalAcademicValue(key, row.before[key] ?? "") !== existing.values[key],
        )
      )
        throw new ValidationError(
          `Marks changed for ${existing.rollNo}. Reload and review before saving.`,
        );
      const changes = fields.filter(
        ({ key }) => canonicalAcademicValue(key, row.values[key] ?? "") !== existing.values[key],
      );
      if (!changes.length) continue;
      const v = row.values;
      const common = { studentId: row.studentId, updatedBy: actorUserId, updatedAt: new Date() };
      if (input.context.view === "summary") {
        const values = {
          ...common,
          tenthPct: v.tenthPct || null,
          twelfthPct: v.twelfthPct || null,
          cgpa: v.cgpa || null,
          activeBacklogs: Number(v.activeBacklogs),
          attendancePct: v.attendancePct || null,
          asOf: new Date(),
        };
        await tx
          .insert(schema.academicProfile)
          .values(values)
          .onConflictDoUpdate({ target: schema.academicProfile.studentId, set: values });
      } else if (input.context.view === "semester") {
        const values = {
          ...common,
          semesterNo: input.context.semesterNo,
          sessionId: input.context.sessionId,
          sgpa: v.sgpa!,
        };
        await tx
          .insert(schema.semesterResult)
          .values(values)
          .onConflictDoUpdate({
            target: [schema.semesterResult.studentId, schema.semesterResult.semesterNo],
            set: values,
          });
      } else {
        const t = schema.internalAssessment;
        const values = {
          ...common,
          sessionId: input.context.sessionId,
          semesterNo: input.context.semesterNo,
          kind: input.context.kind,
          sequence: input.context.sequence,
          subject: input.context.subject || null,
          score: v.score!,
          maxScore: v.maxScore!,
          heldOn: v.heldOn!,
        };
        await tx
          .insert(t)
          .values(values)
          .onConflictDoUpdate({
            target: [t.studentId, t.sessionId, t.semesterNo, t.kind, t.sequence, t.subject],
            set: values,
          });
      }
      for (const { key } of changes) {
        await writeAudit(
          {
            actor: { kind: "user", userId: actorUserId },
            action: `academic.${input.context.view}.${key}`,
            entityType: "academic_cell",
            entityId: row.studentId,
            campusId: input.context.campusId,
            before: { value: existing.values[key] || null },
            after: { value: canonicalAcademicValue(key, v[key] ?? "") || null },
            meta: {
              student: row.studentId,
              field: key,
              editor: actorUserId,
              at: new Date().toISOString(),
              source,
              context: input.context,
            },
          },
          tx,
        );
        changedCells++;
      }
      changedStudents.push(row.studentId);
    }
    return { changedCells, change: { studentIds: changedStudents, source } };
}
