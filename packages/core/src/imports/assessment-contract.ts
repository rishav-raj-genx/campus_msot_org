import { asc } from "drizzle-orm";
import { z } from "zod";

import { schema } from "@campus-msot/db";

import {
  applyAssessmentChanges,
  assertAssessmentScope,
  getAssessmentGrid,
  getAssessmentOptions,
  type AssessmentContext,
} from "../assessments";
import { normalizeRollNo } from "../auth";

import type { ImportContract, ImportFieldDiff } from "./types";

interface AssessmentPlan extends Record<string, unknown> {
  rollNo: string;
  context: AssessmentContext;
  score: number;
}
export const assessmentImportOptionsSchema = z.strictObject({ batchId: z.uuid() });
export function createAssessmentImportContract(options: {
  batchId: string;
}): ImportContract<
  Record<string, string>,
  Awaited<ReturnType<typeof getAssessmentOptions>>,
  null,
  AssessmentPlan
> {
  assessmentImportOptionsSchema.parse(options);
  const columns = ["roll_no", "assessment_code", "assessed_on", "score"];
  return {
    kind: "assessments",
    context: { ...options },
    rejectInvalidRows: true,
    headerSchema: z
      .array(z.string())
      .refine(
        (h) =>
          h.length === columns.length &&
          new Set(h).size === columns.length &&
          columns.every((c) => h.includes(c)),
        "Required columns: roll_no, assessment_code, assessed_on, score.",
      ),
    rowSchema: z.record(z.string(), z.string()),
    resolveRefs: async (ctx) => {
      await assertAssessmentScope(ctx.scope, ctx.db);
      await ctx.db
        .select({ id: schema.assessmentType.id })
        .from(schema.assessmentType)
        .orderBy(asc(schema.assessmentType.id))
        .for("update");
      return getAssessmentOptions(ctx.scope, ctx.db);
    },
    matchExisting: () => Promise.resolve(null),
    diff: async (ctx, rows, refs) => {
      await assertAssessmentScope(ctx.scope, ctx.db);
      const keys = rows.map((r) =>
        JSON.stringify([
          normalizeRollNo(r.raw.roll_no ?? ""),
          r.raw.assessment_code,
          r.raw.assessed_on,
        ]),
      );
      const planned = [];
      for (const [i, row] of rows.entries()) {
        const errors = [...row.errors];
        const type = refs.types.find((t) => t.code === row.raw.assessment_code);
        const rollNo = normalizeRollNo(row.raw.roll_no ?? "");
        const context = {
          campusId: ctx.campusId,
          batchId: options.batchId,
          assessmentTypeId: type?.id ?? "",
          assessedOn: row.raw.assessed_on ?? "",
        };
        const score = Number(row.raw.score);
        if (
          !type ||
          !z.iso.date().safeParse(context.assessedOn).success ||
          !/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(row.raw.score ?? "")
        )
          errors.push({
            code: "invalid_assessment",
            message:
              "Use an active assessment_code, a valid YYYY-MM-DD date and a nonnegative score with at most two decimals.",
          });
        if (keys.indexOf(keys[i]!) !== keys.lastIndexOf(keys[i]!))
          errors.push({ code: "duplicate", message: "Duplicate student, assessment and date." });
        const target = errors.length
          ? undefined
          : (await getAssessmentGrid(ctx.scope, context, ctx.db)).find(
              (s) => normalizeRollNo(s.rollNo) === rollNo,
            );
        if (!target && !errors.length)
          errors.push({
            code: "student_not_in_batch",
            message: "Student not found in selected campus and batch.",
          });
        if (target && score > Number(target.maximum))
          errors.push({
            code: "score_range",
            message: `Score must be between 0 and ${target.maximum}.`,
          });
        const diff: ImportFieldDiff[] =
          !errors.length && target && (target.score === null || Number(target.score) !== score)
            ? [
                {
                  field: "score",
                  label: "Score",
                  kind: "change",
                  before: target.score,
                  after: score.toFixed(2),
                },
                {
                  field: "maxScoreAtEntry",
                  label: "Entry maximum",
                  kind: "set",
                  before: target.score === null ? null : target.maximum,
                  after: target.maximum,
                },
              ]
            : [];
        planned.push({
          rowNo: row.rowNo,
          targetStudentId: target?.studentId ?? null,
          action: errors.length
            ? ("reject" as const)
            : diff.length
              ? ("update" as const)
              : ("unchanged" as const),
          errors,
          diff,
          parsed: { rollNo, context, score },
        });
      }
      return planned;
    },
    apply: async (ctx, rows, hooks) => {
      for (const row of [...rows].sort(
        (a, b) =>
          a.parsed.context.assessmentTypeId.localeCompare(b.parsed.context.assessmentTypeId) ||
          (a.targetStudentId ?? "").localeCompare(b.targetStudentId ?? ""),
      )) {
        await hooks.beforeRow?.(row.rowNo);
        await applyAssessmentChanges(
          ctx.scope,
          {
            context: row.parsed.context,
            rows: [{ studentId: row.targetStudentId, score: row.parsed.score }],
          },
          ctx.actorUserId,
          "import",
          ctx.db,
        );
        await hooks.afterRow?.(row.rowNo);
      }
      return { createdByRowNo: new Map<number, string>(), appliedRows: rows.length };
    },
  };
}
