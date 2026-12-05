import { notFound } from "next/navigation";

import {
  assessmentContextSchema,
  getAssessmentOptions,
  getAssessmentGrid,
} from "@campus-msot/core/assessments";
import { NotFoundError, scopeFor } from "@campus-msot/core/authz";
import { getSetting } from "@campus-msot/core/settings";

import { AssessmentGrid } from "./assessment-grid";

import { ExportMenu } from "@/components/exports/export-menu";
import { checkAdminZoneAccess, checkHqZoneAccess } from "@/lib/zone-guards";

export interface AssessmentPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}
function handleNotFound(error: unknown): never {
  if (error instanceof NotFoundError) notFound();
  throw error;
}
export async function AssessmentPage({ searchParams, hq }: AssessmentPageProps & { hq: boolean }) {
  const access = hq ? await checkHqZoneAccess() : await checkAdminZoneAccess();
  if (!access.allowed) return null;
  const scope = await scopeFor(access.data.viewer, "assessments", "write");
  const options = await getAssessmentOptions(scope).catch(handleNotFound);
  const params = await searchParams;
  const campusId = typeof params.campusId === "string" ? params.campusId : options.campuses[0]?.id;
  if (!options.campuses.some((c) => c.id === campusId)) notFound();
  const batches = options.batches.filter((b) => b.campusId === campusId);
  const batchId = typeof params.batchId === "string" ? params.batchId : batches[0]?.id;
  const typeId =
    typeof params.assessmentTypeId === "string" ? params.assessmentTypeId : options.types[0]?.id;
  const date =
    typeof params.assessedOn === "string"
      ? params.assessedOn
      : new Date().toISOString().slice(0, 10);
  const context = assessmentContextSchema.safeParse({
    campusId,
    batchId,
    assessmentTypeId: typeId,
    assessedOn: date,
  });
  const type = options.types.find((t) => t.id === typeId);
  const rows = context.success
    ? await getAssessmentGrid(scope, context.data).catch(handleNotFound)
    : [];
  return (
    <div className="space-y-6 min-w-0">
      <h1 className="text-2xl font-semibold">Assessment scores</h1>
      {hq ? (
        <ExportMenu
          csvLabel="Export assessment types CSV"
          csvHref="/api/v1/exports/assessment.types.csv"
        />
      ) : null}
      {context.success ? (
        <ExportMenu
          csvHref={`/api/v1/exports/assessments.csv?${new URLSearchParams(Object.entries(context.data).map(([key, value]) => [key, String(value)]))}`}
        />
      ) : (
        <p>Select a valid assessment context to export.</p>
      )}
      <form className="flex flex-wrap items-end gap-3">
        <label>
          Campus
          <select className="block rounded border p-2" name="campusId" defaultValue={campusId}>
            {options.campuses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Batch
          <select className="block rounded border p-2" name="batchId" defaultValue={batchId}>
            {options.batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Assessment type
          <select
            className="block rounded border p-2"
            name="assessmentTypeId"
            defaultValue={typeId}
          >
            {options.types.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Date
          <input
            className="block rounded border p-2"
            type="date"
            name="assessedOn"
            defaultValue={date}
            required
          />
        </label>
        <button className="rounded border p-2">Load scores</button>
      </form>
      {context.success && type ? (
        <AssessmentGrid
          key={JSON.stringify([context.data, type.maxScore])}
          context={context.data}
          rows={rows}
          hq={hq}
          maximum={type.maxScore}
          campusAdminEntry={await getSetting(undefined, "assessments.campusAdminEntry")}
        />
      ) : (
        <p>Select a valid batch, assessment type and date.</p>
      )}
    </div>
  );
}
