import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";

import { configureAssessmentAction, saveAssessmentGridAction } from "@campus-msot/core/assessments";
import { schema } from "@campus-msot/core/authz/testing";
import {
  uploadAssessmentImportAction,
  confirmAssessmentImportAction,
} from "@campus-msot/core/imports";

import { probeDeps, type Probe } from "./hq-probes";

async function input(ctx: Parameters<Probe>[0]) {
  const [type] = await ctx.tx
    .insert(schema.assessmentType)
    .values({
      code: `probe_${randomUUID()}`,
      name: "Probe",
      maxScore: "50",
      scoreArea: "communication_aptitude",
    })
    .returning();
  if (!type) throw new Error("Missing type");
  return {
    context: {
      campusId: ctx.fixtures.campuses.G.id,
      batchId: ctx.fixtures.batches.G1.id,
      assessmentTypeId: type.id,
      assessedOn: "2026-11-30",
    },
    rows: [{ studentId: ctx.fixtures.fixtures.stuG1.studentId!, score: 25 }],
  };
}
async function upload(ctx: Parameters<Probe>[0]) {
  const value = await input(ctx);
  const [type] = await ctx.tx
    .select()
    .from(schema.assessmentType)
    .where(eq(schema.assessmentType.id, value.context.assessmentTypeId));
  if (!type) throw new Error("Missing type");
  return {
    campusId: value.context.campusId,
    options: { batchId: value.context.batchId },
    fileName: "assessment.csv",
    bytes: new TextEncoder().encode(
      `roll_no,assessment_code,assessed_on,score\n${ctx.fixtures.fixtures.stuG1.viewer.student!.rollNo},${type.code},2026-11-30,25\n`,
    ),
  };
}
export const ASSESSMENT_ACTION_PROBES: Readonly<Record<string, Probe>> = {
  "assessment.grid.save": async (ctx) => saveAssessmentGridAction(await input(ctx), probeDeps(ctx)),
  "assessment.configure": async (ctx) =>
    configureAssessmentAction(
      {
        assessmentTypeId: (await input(ctx)).context.assessmentTypeId,
        maxScore: 100,
        campusAdminEntry: true,
      },
      probeDeps(ctx),
    ),
  "import.assessment.preview": async (ctx) =>
    uploadAssessmentImportAction(await upload(ctx), probeDeps(ctx)),
  "import.assessment.apply": async (ctx) => {
    const job = await uploadAssessmentImportAction(
      await upload(ctx),
      probeDeps({ ...ctx, viewer: ctx.fixtures.fixtures.sa.viewer }),
    );
    return confirmAssessmentImportAction(job, probeDeps(ctx));
  },
};
