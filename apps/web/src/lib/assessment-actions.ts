"use server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { configureAssessmentAction, saveAssessmentGridAction } from "@campus-msot/core/assessments";
import { FreshAuthRequiredError } from "@campus-msot/core/auth";
import { ForbiddenError, NotFoundError, ValidationError } from "@campus-msot/core/authz";
import { RuleViolationError } from "@campus-msot/core/dal";
import {
  confirmAssessmentImportAction,
  uploadAssessmentImportAction,
  ImportFileRejectionError,
  MAX_IMPORT_BYTES,
} from "@campus-msot/core/imports";

async function respond<T>(
  run: () => Promise<T>,
): Promise<{ ok: true; data: T } | { ok: false; message: string; reauth: boolean }> {
  try {
    const data = await run();
    revalidatePath("/admin", "layout");
    revalidatePath("/hq", "layout");
    return { ok: true, data };
  } catch (error) {
    if (
      error instanceof FreshAuthRequiredError ||
      error instanceof ForbiddenError ||
      error instanceof NotFoundError ||
      error instanceof ValidationError ||
      error instanceof RuleViolationError ||
      error instanceof ImportFileRejectionError
    )
      return { ok: false, message: error.message, reauth: error instanceof FreshAuthRequiredError };
    throw error;
  }
}
export async function saveAssessmentGrid(input: unknown) {
  return respond(async () => saveAssessmentGridAction(input, { headers: await headers() }));
}
export async function configureAssessment(input: unknown) {
  return respond(async () => configureAssessmentAction(input, { headers: await headers() }));
}
export async function uploadAssessmentImport(form: FormData) {
  return respond(async () => {
    const file = form.get("file");
    if (
      !(file instanceof File) ||
      !/\.csv$/i.test(file.name) ||
      !file.size ||
      file.size > MAX_IMPORT_BYTES
    )
      throw new ValidationError("Choose a UTF-8 CSV file up to 2 MB.");
    return uploadAssessmentImportAction(
      {
        campusId: form.get("campusId"),
        options: { batchId: form.get("batchId") },
        fileName: file.name,
        bytes: new Uint8Array(await file.arrayBuffer()),
      },
      { headers: await headers() },
    );
  });
}
export async function confirmAssessmentImport(jobId: string) {
  return respond(async () =>
    confirmAssessmentImportAction({ jobId }, { headers: await headers() }),
  );
}
