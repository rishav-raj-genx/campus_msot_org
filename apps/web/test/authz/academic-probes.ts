import { randomUUID } from "node:crypto";

import { academicHistoryAction, saveAcademicGridAction } from "@campus-msot/core/academics";
import { schema } from "@campus-msot/core/authz/testing";
import { confirmAcademicImportAction, uploadAcademicImportAction } from "@campus-msot/core/imports";

import { probeDeps, type Probe } from "./hq-probes";

async function uploadInput(ctx: Parameters<Probe>[0]) {
  const [session] = await ctx.tx
    .insert(schema.academicSession)
    .values({
      label: `IMPORT PROBE ${randomUUID()}`,
      startsOn: "2026-01-01",
      endsOn: "2026-12-31",
    })
    .returning();
  if (!session) throw new Error("Missing session");
  const viewer = ctx.fixtures.fixtures.stuG1.viewer;
  if (!viewer.student) throw new Error("Missing student");
  return {
    campusId: ctx.fixtures.campuses.G.id,
    options: { batchId: ctx.fixtures.batches.G1.id, sessionId: session.id, variant: "summary" },
    fileName: "marks.csv",
    bytes: new TextEncoder().encode(
      `roll_no,tenth_pct,twelfth_pct,cgpa,active_backlogs,attendance_pct\n${viewer.student.rollNo},,,8,,\n`,
    ),
  };
}
export const ACADEMIC_ACTION_PROBES: Readonly<Record<string, Probe>> = {
  "import.academic.preview": async (ctx) =>
    uploadAcademicImportAction(await uploadInput(ctx), probeDeps(ctx)),
  "import.academic.apply": async (ctx) => {
    const job = await uploadAcademicImportAction(
      await uploadInput(ctx),
      probeDeps({ ...ctx, viewer: ctx.fixtures.fixtures.sa.viewer }),
    );
    return confirmAcademicImportAction(job, probeDeps(ctx));
  },
  "academic.grid.save": async (ctx) => {
    const [session] = await ctx.tx
      .insert(schema.academicSession)
      .values({
        label: `ACADEMIC PROBE ${randomUUID()}`,
        startsOn: "2026-01-01",
        endsOn: "2026-12-31",
      })
      .returning();
    if (!session) throw new Error("Session missing");
    const before = {
      tenthPct: "",
      twelfthPct: "",
      cgpa: "",
      activeBacklogs: "0",
      attendancePct: "",
    };
    return saveAcademicGridAction(
      {
        context: {
          campusId: ctx.fixtures.campuses.G.id,
          batchId: ctx.fixtures.batches.G1.id,
          sessionId: session.id,
          view: "summary",
          semesterNo: 1,
          kind: "MST",
          sequence: 1,
          subject: "",
        },
        rows: [
          {
            studentId: ctx.fixtures.fixtures.stuG1.studentId,
            before,
            values: { ...before, cgpa: "8" },
          },
        ],
      },
      probeDeps(ctx),
    );
  },
  "academic.history": (ctx) =>
    academicHistoryAction({ studentId: ctx.fixtures.fixtures.stuG1.studentId }, probeDeps(ctx)),
};
