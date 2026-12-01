import { z } from "zod";

export const academicContextSchema = z.strictObject({
  campusId: z.uuid(),
  batchId: z.uuid(),
  view: z.enum(["summary", "semester", "internal"]),
  semesterNo: z.number().int().min(1).max(12),
  sessionId: z.uuid(),
  kind: z.enum(["MST", "UT"]),
  sequence: z.number().int().min(1).max(32767),
  subject: z.string().trim().max(120),
});
export type AcademicContext = z.infer<typeof academicContextSchema>;
export interface AcademicColumn {
  readonly key: string;
  readonly label: string;
}
export const ACADEMIC_COLUMNS: Readonly<
  Record<AcademicContext["view"], readonly AcademicColumn[]>
> = {
  summary: [
    { key: "tenthPct", label: "10th %" },
    { key: "twelfthPct", label: "12th %" },
    { key: "cgpa", label: "CGPA" },
    { key: "activeBacklogs", label: "Active backlogs" },
    { key: "attendancePct", label: "Attendance %" },
  ],
  semester: [{ key: "sgpa", label: "SGPA" }],
  internal: [
    { key: "score", label: "Score" },
    { key: "maxScore", label: "Maximum score" },
    { key: "heldOn", label: "Held on" },
  ],
};
export type AcademicValues = Readonly<Record<string, string>>;
export interface AcademicGridRow {
  readonly studentId: string;
  readonly rollNo: string;
  readonly name: string;
  readonly values: AcademicValues;
}
export const saveAcademicSchema = z
  .strictObject({
    context: academicContextSchema,
    rows: z
      .array(
        z.strictObject({
          studentId: z.uuid(),
          before: z.record(z.string(), z.string()),
          values: z.record(z.string(), z.string()),
        }),
      )
      .min(1)
      .max(5000),
  })
  .superRefine((input, ctx) => {
    const ids = new Set<string>();
    input.rows.forEach((row, index) => {
      if (ids.has(row.studentId))
        ctx.addIssue({ code: "custom", path: ["rows", index], message: "Duplicate student." });
      ids.add(row.studentId);
      for (const values of [row.before, row.values]) {
        const keys = ACADEMIC_COLUMNS[input.context.view].map((c) => c.key);
        if (Object.keys(values).length !== keys.length || keys.some((k) => !(k in values)))
          ctx.addIssue({
            code: "custom",
            path: ["rows", index],
            message: "Unexpected or missing academic columns.",
          });
      }
      for (const [field, message] of Object.entries(
        validateAcademicValues(input.context.view, row.values),
      ))
        ctx.addIssue({ code: "custom", path: ["rows", index, "values", field], message });
    });
  });
export type SaveAcademicInput = z.infer<typeof saveAcademicSchema>;
export function validateAcademicValues(
  view: AcademicContext["view"],
  values: AcademicValues,
): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const { key, label } of ACADEMIC_COLUMNS[view]) {
    const value = values[key] ?? "";
    if (view === "summary" && key !== "activeBacklogs" && value === "") continue;
    if (key === "heldOn") {
      if (!z.iso.date().safeParse(value).success) errors[key] = "Use a valid YYYY-MM-DD date.";
      continue;
    }
    const maximum =
      key === "activeBacklogs"
        ? 32767
        : ["cgpa", "sgpa"].includes(key)
          ? 10
          : ["score", "maxScore"].includes(key)
            ? 99999999.99
            : 100;
    if (
      !/^\d+(\.\d{1,2})?$/.test(value) ||
      Number(value) > maximum ||
      (key === "activeBacklogs" && !/^\d+$/.test(value)) ||
      (key === "maxScore" && Number(value) <= 0)
    )
      errors[key] =
        `${label}: enter ${key === "maxScore" ? "more than 0" : "0"} to ${maximum}${key === "activeBacklogs" ? " (whole number)" : " (up to 2 decimals)"}.`;
  }
  if (
    view === "internal" &&
    !errors.score &&
    !errors.maxScore &&
    Number(values.score) > Number(values.maxScore)
  )
    errors.score = "Score must not exceed maximum score.";
  return errors;
}
export function canonicalAcademicValue(key: string, value: string): string {
  return value === "" || key === "heldOn" ? value : String(Number(value));
}
