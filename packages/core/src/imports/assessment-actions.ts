import { z } from "zod";

import { assessmentPolicy, assertAssessmentScope } from "../assessments";
import { action, NotFoundError, UnauthenticatedError, type Scope } from "../authz";
import {
  createAssessmentImportContract,
  assessmentImportOptionsSchema,
} from "./assessment-contract";
import { confirmImportJob, getImportJob, type ConfirmImportResult } from "./jobs";
import { runDryRunImport } from "./pipeline";

const uploadSchema = z.strictObject({
  campusId: z.uuid(),
  options: assessmentImportOptionsSchema,
  fileName: z.string().min(1).max(255),
  bytes: z.instanceof(Uint8Array),
});
export const uploadAssessmentImportAction = action<typeof uploadSchema, Scope, { jobId: string }>(
  {
    key: "import.assessment.preview",
    module: "assessments",
    policy: (viewer, _input, ctx) => assessmentPolicy(viewer, ctx),
    audit: {
      action: "import.dry_run",
      entityType: "import_job",
      entityId: ({ result }) => result.jobId,
    },
  },
  uploadSchema,
  async ({ input, policy, tx, viewer }) => {
    if (!viewer.authenticated) throw new UnauthenticatedError();
    await assertAssessmentScope(policy, tx);
    if (policy.campusIds !== "all" && !policy.campusIds.includes(input.campusId))
      throw new NotFoundError();
    const result = await runDryRunImport(
      policy,
      createAssessmentImportContract(input.options),
      { ...input, actorUserId: viewer.userId },
      tx,
    );
    return { jobId: result.job.id };
  },
);
const confirmSchema = z.strictObject({ jobId: z.uuid() });
export const confirmAssessmentImportAction = action<
  typeof confirmSchema,
  Scope,
  ConfirmImportResult
>(
  {
    key: "import.assessment.apply",
    module: "assessments",
    policy: (viewer, _input, ctx) => assessmentPolicy(viewer, ctx),
    audit: {
      action: "import.apply",
      entityType: "import_job",
      entityId: ({ input }) => input.jobId,
    },
  },
  confirmSchema,
  async ({ input, policy, tx, viewer }) => {
    if (!viewer.authenticated) throw new UnauthenticatedError();
    await assertAssessmentScope(policy, tx);
    const job = await getImportJob(policy, input.jobId, tx);
    return confirmImportJob(
      policy,
      createAssessmentImportContract(assessmentImportOptionsSchema.parse(job.context)),
      { jobId: job.id, actorUserId: viewer.userId },
      tx,
    );
  },
);
