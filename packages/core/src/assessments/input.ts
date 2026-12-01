import { z } from "zod";

export const scoreValue = z
  .number()
  .finite()
  .min(0)
  .max(99999999.99)
  .refine(
    (v) => Math.abs(v * 100 - Math.round(v * 100)) < 0.00001,
    "Use at most two decimal places.",
  );
export const assessmentContextSchema = z.strictObject({
  campusId: z.uuid(),
  batchId: z.uuid(),
  assessmentTypeId: z.uuid(),
  assessedOn: z.iso.date(),
});
export const saveAssessmentSchema = z
  .strictObject({
    context: assessmentContextSchema,
    rows: z
      .array(z.strictObject({ studentId: z.uuid(), score: scoreValue.nullable() }))
      .min(1)
      .max(5000),
  })
  .refine(
    (v) => new Set(v.rows.map((r) => r.studentId)).size === v.rows.length,
    "Duplicate student.",
  );
export type AssessmentContext = z.infer<typeof assessmentContextSchema>;
export interface AssessmentGridRow {
  studentId: string;
  rollNo: string;
  name: string;
  score: string | null;
  maximum: string;
}
export function normaliseAssessment(score: number, maxScoreAtEntry: number): number {
  if (
    !Number.isFinite(score) ||
    !Number.isFinite(maxScoreAtEntry) ||
    maxScoreAtEntry <= 0 ||
    score < 0 ||
    score > maxScoreAtEntry
  )
    throw new RangeError("Invalid assessment score or maximum.");
  return (score / maxScoreAtEntry) * 100;
}
