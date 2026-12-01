import Link from "next/link";

import type { AcademicRecordView } from "@campus-msot/core/academics";

export function AcademicRecord({
  record,
  own = false,
  hq = false,
}: {
  readonly record: AcademicRecordView;
  readonly own?: boolean;
  readonly hq?: boolean;
}) {
  const values = [
    ["cgpa", "CGPA", " / 10"],
    ["activeBacklogs", "Active backlogs", ""],
    ["attendancePct", "Attendance", "%"],
    ["tenthPct", "10th percentage", "%"],
    ["twelfthPct", "12th percentage", "%"],
  ] as const;
  return (
    <section
      aria-label={own ? "Academic record (managed by Mirai HQ)" : "Academic summary"}
      className="space-y-4 rounded border p-4"
    >
      <h2 className="text-xl font-semibold">
        {own ? "Academic record (managed by Mirai HQ)" : "Academic summary"}
      </h2>
      <p className="text-text-muted">Read-only. Contact Mirai HQ to correct an academic record.</p>
      <dl className="grid gap-3 sm:grid-cols-3">
        {values
          .filter(([key]) => key in record)
          .map(([key, label, suffix]) => (
            <div key={key}>
              <dt className="text-text-muted">{label}</dt>
              <dd>{record[key] == null ? "Not recorded" : `${record[key]}${suffix}`}</dd>
            </div>
          ))}
      </dl>
      {record.semesters && (
        <div>
          <h3 className="font-semibold">Semester results</h3>
          {record.semesters.length ? (
            <ul>
              {record.semesters.map((row, index) => (
                <li key={index}>
                  Semester {row.semesterNo}: SGPA {row.sgpa ?? "Not recorded"}
                  {row.publishedOn ? ` · Published ${row.publishedOn}` : ""}
                </li>
              ))}
            </ul>
          ) : (
            <p>No semester results recorded.</p>
          )}
        </div>
      )}
      {record.internals && (
        <div>
          <h3 className="font-semibold">MST / UT results</h3>
          {record.internals.length ? (
            <ul>
              {record.internals.map((row, index) => (
                <li key={index}>
                  Semester {row.semesterNo} · {row.kind} {row.sequence}
                  {row.subject ? ` · ${row.subject}` : ""}: {row.score ?? "Not recorded"} /{" "}
                  {row.maxScore ?? "Not recorded"} · {row.heldOn}
                </li>
              ))}
            </ul>
          ) : (
            <p>No MST / UT results recorded.</p>
          )}
        </div>
      )}
      {hq && (
        <Link className="underline" href="/hq/academics">
          Open academic marks grid
        </Link>
      )}
    </section>
  );
}
