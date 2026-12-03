"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import type { AssessmentContext, AssessmentGridRow } from "@campus-msot/core/assessments/input";

import {
  configureAssessment,
  saveAssessmentGrid,
  uploadAssessmentImport,
  confirmAssessmentImport,
} from "@/lib/assessment-actions";

interface GridProps {
  context: AssessmentContext;
  rows: AssessmentGridRow[];
  hq: boolean;
  maximum: string;
  campusAdminEntry: boolean;
}
export function AssessmentGrid({ context, rows, hq, maximum, campusAdminEntry }: GridProps) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState("");
  const [reauth, setReauth] = useState(false);
  const [scores, setScores] = useState<Record<string, string>>({});
  const path = hq ? "/hq/assessments" : "/admin/assessments";
  const feedback = (result: { ok: boolean; message?: string; reauth?: boolean }) => {
    setMessage(result.ok ? "Saved." : (result.message ?? "Save failed."));
    setReauth(result.reauth ?? false);
    if (result.ok) router.refresh();
  };
  return (
    <div className="space-y-6">
      <p>
        Same-day saves update the entry. Other dates remain in history. Clear a score to delete it.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const result = await saveAssessmentGrid({
              context,
              rows: rows
                .filter((r) => scores[r.studentId] !== undefined)
                .map((r) => ({
                  studentId: r.studentId,
                  score: scores[r.studentId] === "" ? null : Number(scores[r.studentId]),
                })),
            });
            feedback(result);
            if (result.ok) setScores({});
          });
        }}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr>
                <th>Roll number</th>
                <th>Name</th>
                <th>Score</th>
                <th>Entry maximum</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={row.studentId}>
                  <th className="p-2">{row.rollNo}</th>
                  <td className="p-2">{row.name}</td>
                  <td className="p-2">
                    <input
                      aria-label={`Score ${row.rollNo}`}
                      className="w-28 rounded border p-2"
                      type="number"
                      min="0"
                      max={row.maximum}
                      step="0.01"
                      disabled={pending}
                      value={scores[row.studentId] ?? row.score ?? ""}
                      onChange={(e) => setScores({ ...scores, [row.studentId]: e.target.value })}
                      onKeyDown={(e) => {
                        if (["ArrowDown", "ArrowUp", "Enter"].includes(e.key)) {
                          e.preventDefault();
                          const next =
                            e.currentTarget.form?.querySelectorAll<HTMLInputElement>(
                              'input[type="number"]',
                            )[index + (e.key === "ArrowUp" ? -1 : 1)];
                          next?.focus();
                        }
                      }}
                    />
                  </td>
                  <td>{row.maximum}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!rows.length && <p>No students in this batch.</p>}
        <button className="rounded border p-2" disabled={pending || !Object.keys(scores).length}>
          Save scores
        </button>
      </form>
      <form
        action={(form) =>
          start(async () => {
            const result = await uploadAssessmentImport(form);
            if (result.ok) router.push(`/${hq ? "hq" : "admin"}/imports/${result.data.jobId}`);
            else feedback(result);
          })
        }
        className="space-y-2"
      >
        <h2 className="text-xl font-semibold">Import assessments</h2>
        <p>
          CSV columns: roll_no, assessment_code, assessed_on, score. Uses the selected campus and
          batch.
        </p>
        <input type="hidden" name="campusId" value={context.campusId} />
        <input type="hidden" name="batchId" value={context.batchId} />
        <label className="block">
          Assessment CSV
          <input
            className="block"
            type="file"
            name="file"
            accept=".csv"
            required
            disabled={pending}
          />
        </label>
        <button className="rounded border p-2" disabled={pending}>
          Preview assessment import
        </button>
      </form>
      {hq && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            start(async () =>
              feedback(
                await configureAssessment({
                  assessmentTypeId: context.assessmentTypeId,
                  maxScore: Number(form.get("maxScore")),
                  campusAdminEntry: form.get("campusAdminEntry") === "on",
                }),
              ),
            );
          }}
        >
          <h2 className="text-xl font-semibold">Assessment settings</h2>
          <p>Maximum changes apply to new entries. Existing dates keep their entry maximum.</p>
          <label className="block">
            Maximum for future entries
            <input
              className="ml-2 w-28 rounded border p-2"
              type="number"
              name="maxScore"
              defaultValue={maximum}
              min="0.01"
              step="0.01"
              required
              disabled={pending}
            />
          </label>
          <label className="block">
            <input
              name="campusAdminEntry"
              type="checkbox"
              defaultChecked={campusAdminEntry}
              disabled={pending}
            />{" "}
            Allow campus-admin assessment entry
          </label>
          <button className="rounded border p-2" disabled={pending}>
            Save assessment settings
          </button>
        </form>
      )}
      <p role="status">{message}</p>
      {reauth && (
        <Link className="underline" href={`/reauth?next=${encodeURIComponent(path)}`}>
          Reauthenticate to continue
        </Link>
      )}
    </div>
  );
}
export function AssessmentImportConfirm({ jobId, zone }: { jobId: string; zone: "admin" | "hq" }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState("");
  const [reauth, setReauth] = useState(false);
  return (
    <div>
      <button
        className="rounded border p-2"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await confirmAssessmentImport(jobId);
            if (result.ok) router.push(`/${zone}/imports/${jobId}?saved=${result.data.outcome}`);
            else {
              setMessage(result.message);
              setReauth(result.reauth);
            }
          })
        }
      >
        Confirm assessment import
      </button>
      <p role="alert">{message}</p>
      {reauth && (
        <Link href={`/reauth?next=${encodeURIComponent(`/${zone}/imports/${jobId}`)}`}>
          Reauthenticate to continue
        </Link>
      )}
    </div>
  );
}
