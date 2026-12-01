"use client";

import { useMemo, useState, useTransition } from "react";

import { scoringConfigSchema, type ScoringConfig } from "@campus-msot/core/scoring/config";

import type { ScoringConfigVersionRow } from "@campus-msot/core/scoring";

import {
  activateScoringConfig,
  duplicateScoringConfig,
  getScoringPreviewJob,
  previewScoringDraft,
  requestFullScoringPreview,
  saveScoringConfigDraft,
} from "@/lib/readiness-config-actions";

interface Props {
  versions: readonly ScoringConfigVersionRow[];
  readonlyMode?: boolean;
  assessmentTypes?: readonly { code: string; name: string; maxScore: string }[];
}
const areas = [
  "academics",
  "dsa",
  "projectsGithub",
  "csFundamentals",
  "openSource",
  "hackathons",
  "communicationAptitude",
] as const;

const editableNumbers = [
  ["academics.cgpaShare", "CGPA share"],
  ["academics.mstUtShare", "MST/UT share"],
  ["academics.cgpaMax", "CGPA maximum"],
  ["academics.backlogPenaltyPerBacklog", "Backlog penalty"],
  ["dsa.problemShare", "Problem share"],
  ["dsa.ratingShare", "Rating share"],
  ["dsa.mockShare", "Mock share"],
  ["dsa.points.easy", "Easy points"],
  ["dsa.points.medium", "Medium points"],
  ["dsa.points.hard", "Hard points"],
  ["dsa.points.gfg", "GFG points"],
  ["dsa.fullPoints", "Full problem points"],
  ["projectsGithub.projectsShare", "Projects share"],
  ["projectsGithub.githubShare", "GitHub share"],
  ["projectsGithub.perProject.mentorRating", "Mentor rating share"],
  ["projectsGithub.perProject.liveLink", "Live link share"],
  ["projectsGithub.perProject.realUsers", "Real users share"],
  ["projectsGithub.bestN", "Best projects"],
  ["projectsGithub.mentorRatingMax", "Mentor rating maximum"],
  ["projectsGithub.contributionsForFull", "Full contribution count"],
  ["csFundamentals.coreShare", "Core share"],
  ["csFundamentals.systemDesignShare", "System design share"],
  ["openSource.mergedExternalPrsForFull", "Full merged PR count"],
  ["hackathons.levels.college", "College hackathon points"],
  ["hackathons.levels.state", "State hackathon points"],
  ["hackathons.levels.national", "National hackathon points"],
  ["hackathons.levels.international", "International hackathon points"],
  ["hackathons.results.participant", "Participant multiplier"],
  ["hackathons.results.finalist", "Finalist multiplier"],
  ["hackathons.results.winner", "Winner multiplier"],
  ["hackathons.pointsForFull", "Full hackathon points"],
  ["communicationAptitude.aptitude", "Aptitude share"],
  ["communicationAptitude.mockInterview", "Mock interview share"],
  ["communicationAptitude.groupDiscussion", "Group discussion share"],
  ["thresholds.ready", "Ready threshold"],
  ["thresholds.almost", "Almost threshold"],
  ["staleness.apiHours", "API staleness hours"],
  ["staleness.manualDays", "Manual staleness days"],
] as const;
const bandPlatforms = ["leetcode", "codeforces", "codechef"] as const;
const assessmentCodes = [
  "aptitude",
  "mock_interview",
  "group_discussion",
  "dsa",
  "os",
  "dbms",
  "cn",
  "oop",
  "system_design",
] as const;

export function ReadinessConfigEditor({
  versions,
  readonlyMode = false,
  assessmentTypes = [],
}: Props) {
  const [selected, setSelected] = useState(
    versions.find((value) => value.status === "draft") ??
      versions.find((value) => value.status === "active"),
  );
  const [config, setConfig] = useState<ScoringConfig | null>(selected?.config ?? null);
  const [message, setMessage] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    sampleSize: number;
    distribution: Record<string, number>;
    movements: Record<string, number>;
  } | null>(null);
  const [pending, startTransition] = useTransition();
  const [note, setNote] = useState(selected?.note ?? "");
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});
  const [fullPreviewJobId, setFullPreviewJobId] = useState<string | null>(null);
  const weightTotal = useMemo(
    () =>
      config === null
        ? 0
        : Object.values(config.weights).reduce((total, value) => total + value, 0),
    [config],
  );
  if (selected === undefined || config === null)
    return <p>No scoring configuration is available.</p>;
  const setNumber = (path: string, next: number) => {
    const keys = path.split(".");
    const copy = structuredClone(config) as unknown as Record<string, unknown>;
    let target = copy;
    for (const key of keys.slice(0, -1)) target = target[key] as Record<string, unknown>;
    target[keys[keys.length - 1]!] = next;
    setConfig(copy as unknown as ScoringConfig);
    setErrors({});
  };
  const validate = (): ScoringConfig | null => {
    const parsed = scoringConfigSchema.safeParse(config);
    if (parsed.success) {
      setErrors({});
      return parsed.data;
    }
    setErrors(
      Object.fromEntries(parsed.error.issues.map((issue) => [issue.path.join("."), issue.message])),
    );
    return null;
  };
  const select = (id: string) => {
    const next = versions.find((value) => value.id === id);
    if (next) {
      setSelected(next);
      setConfig(next.config);
      setNote(next.note ?? "");
      setMessage(null);
    }
  };
  const save = () =>
    startTransition(async () => {
      const valid = validate();
      if (!valid) return;
      const result = await saveScoringConfigDraft({ id: selected.id, note, config: valid });
      setMessage(result.ok ? "Draft saved." : result.message);
    });
  const duplicate = () =>
    startTransition(async () => {
      const result = await duplicateScoringConfig({
        sourceId: selected.id,
        note: `Copy of v${selected.version}`,
      });
      if (result.ok) window.location.reload();
      else setMessage(result.message);
    });
  const activate = () =>
    startTransition(async () => {
      const valid = validate();
      if (!valid) return;
      const saved = await saveScoringConfigDraft({ id: selected.id, note, config: valid });
      if (!saved.ok) {
        setMessage(saved.message);
        return;
      }
      const result = await activateScoringConfig({ id: selected.id });
      if (result.ok) window.location.reload();
      else setMessage(result.message);
    });
  const runPreview = () =>
    startTransition(async () => {
      const valid = validate();
      if (!valid) return;
      const result = await previewScoringDraft({ config: valid });
      if (result.ok) {
        setPreview(result.data);
        setMessage(null);
      } else setMessage(result.message);
    });
  const runFullPreview = () =>
    startTransition(async () => {
      const valid = validate();
      if (!valid) return;
      const saved = await saveScoringConfigDraft({ id: selected.id, note, config: valid });
      if (!saved.ok) {
        setMessage(saved.message);
        return;
      }
      const result = await requestFullScoringPreview({ id: selected.id });
      if (result.ok) {
        setFullPreviewJobId(result.data.jobId);
        setMessage("Full preview queued. Refresh its result after the worker completes.");
      } else setMessage(result.message);
    });
  const refreshFullPreview = () =>
    startTransition(async () => {
      if (!fullPreviewJobId) return;
      const result = await getScoringPreviewJob({ jobId: fullPreviewJobId });
      if (result.ok) {
        if (result.data.result) setPreview(result.data.result);
        setMessage(`Full preview: ${result.data.state}.`);
      } else setMessage(result.message);
    });
  return (
    <div className="space-y-5" data-testid="readiness-config-editor">
      <label className="block max-w-sm text-sm font-medium">
        Configuration version
        <select
          className="mt-1 block w-full rounded border p-2"
          value={selected.id}
          onChange={(event) => select(event.target.value)}
        >
          {versions.map((value) => (
            <option key={value.id} value={value.id}>
              v{value.version} · {value.status}
              {value.note ? ` · ${value.note}` : ""}
            </option>
          ))}
        </select>
      </label>
      <p className="text-sm text-text-muted">
        Status: {selected.status} · activated {selected.activatedAt?.toLocaleString() ?? "not yet"}{" "}
        · author {selected.createdBy ?? "bootstrap"}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[38rem] text-left text-sm">
          <caption className="mb-2 text-left font-semibold">Version history</caption>
          <thead>
            <tr>
              <th scope="col">Version</th>
              <th scope="col">Status</th>
              <th scope="col">Author</th>
              <th scope="col">Activated at</th>
              <th scope="col">Note</th>
            </tr>
          </thead>
          <tbody>
            {versions.map((version) => (
              <tr key={version.id} className="border-t border-border-subtle">
                <td>v{version.version}</td>
                <td>{version.status}</td>
                <td>{version.createdBy ?? "bootstrap"}</td>
                <td>{version.activatedAt?.toLocaleString() ?? "—"}</td>
                <td>{version.note ?? "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <section className="rounded-card border border-border-subtle p-4">
        <h2 className="font-semibold">Area weights</h2>
        <p className={weightTotal === 100 ? "text-sm text-text-muted" : "text-sm text-danger"}>
          Running total: <output data-testid="weight-total">{weightTotal}</output> / 100
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {areas.map((area) => (
            <label key={area} className="text-sm">
              {area}
              <input
                disabled={readonlyMode || selected.status !== "draft"}
                className="mt-1 block w-full rounded border p-2"
                type="number"
                min="0"
                max="100"
                step="0.1"
                value={config.weights[area]}
                onChange={(event) => setNumber(`weights.${area}`, Number(event.target.value))}
              />
            </label>
          ))}
        </div>
        {errors.weights ? (
          <p role="alert" className="text-sm text-danger">
            {errors.weights}
          </p>
        ) : null}
      </section>
      <details className="rounded-card border border-border-subtle p-4">
        <summary className="cursor-pointer font-semibold">Rules and maxima</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {editableNumbers.map(([path, label]) => {
            const value = path
              .split(".")
              .reduce<unknown>((current, key) => (current as Record<string, unknown>)[key], config);
            return (
              <label key={path} className="text-sm">
                {label}
                <input
                  aria-label={label}
                  className="mt-1 block w-full rounded border p-2"
                  disabled={readonlyMode || selected.status !== "draft"}
                  type="number"
                  step="any"
                  value={String(value)}
                  onChange={(event) => setNumber(path, Number(event.target.value))}
                />
                {errors[path] ? (
                  <span role="alert" className="text-danger">
                    {errors[path]}
                  </span>
                ) : null}
              </label>
            );
          })}
        </div>
        <h3 className="mt-4 font-medium">Rating bands</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {bandPlatforms.flatMap((platform) =>
            ([0, 1] as const).map((bound) => {
              const path = `dsa.ratingBands.${platform}.${bound}`;
              return (
                <label key={path} className="text-sm">
                  {platform} {bound === 0 ? "low" : "high"}
                  <input
                    className="mt-1 block w-full rounded border p-2"
                    type="number"
                    disabled={readonlyMode || selected.status !== "draft"}
                    value={config.dsa.ratingBands[platform][bound]}
                    onChange={(event) => setNumber(path, Number(event.target.value))}
                  />
                </label>
              );
            }),
          )}
        </div>
        <h3 className="mt-4 font-medium">Assessment maxima</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          {assessmentCodes.map((code) => {
            const actual = assessmentTypes.find((type) => type.code === code);
            return (
              <label key={code} className="text-sm">
                {actual?.name ?? code} (current type maximum {actual?.maxScore ?? "unavailable"})
                <input
                  aria-label={`${code} scoring maximum`}
                  className="mt-1 block w-full rounded border p-2"
                  type="number"
                  min="0.01"
                  step="0.01"
                  disabled={readonlyMode || selected.status !== "draft"}
                  value={config.assessmentMax[code]}
                  onChange={(event) =>
                    setNumber(`assessmentMax.${code}`, Number(event.target.value))
                  }
                />
                {errors[`assessmentMax.${code}`] ? (
                  <span role="alert">{errors[`assessmentMax.${code}`]}</span>
                ) : null}
              </label>
            );
          })}
        </div>
        <label className="mt-4 block text-sm">
          Rating field
          <select
            className="mt-1 block rounded border p-2"
            disabled={readonlyMode || selected.status !== "draft"}
            value={config.dsa.ratingField}
            onChange={(event) =>
              setConfig({
                ...config,
                dsa: { ...config.dsa, ratingField: event.target.value as "current" | "max" },
              })
            }
          >
            <option value="current">Current</option>
            <option value="max">Maximum</option>
          </select>
        </label>
        <label className="mt-4 block text-sm">
          <input
            type="checkbox"
            disabled={readonlyMode || selected.status !== "draft"}
            checked={config.academics.year1NoCgpaUsesMstUtFully}
            onChange={(event) =>
              setConfig({
                ...config,
                academics: { ...config.academics, year1NoCgpaUsesMstUtFully: event.target.checked },
              })
            }
          />{" "}
          Year 1 without CGPA uses MST/UT fully
        </label>
        <p className="mt-4 text-sm">MST/UT window: {config.academics.mstUtWindow}</p>
        <p className="mt-2 text-sm">
          GitHub contribution window: {config.projectsGithub.contributionsWindowDays} days
        </p>
        <label className="mt-4 block text-sm">
          Full-mark OSS programs (comma separated)
          <input
            className="mt-1 block w-full rounded border p-2"
            disabled={readonlyMode || selected.status !== "draft"}
            value={config.openSource.programFullMarks.join(", ")}
            onChange={(event) =>
              setConfig({
                ...config,
                openSource: {
                  ...config.openSource,
                  programFullMarks: event.target.value.split(",").map((value) => value.trim()),
                },
              })
            }
          />
        </label>
        {Object.entries(errors)
          .filter(
            ([path]) =>
              !path.startsWith("weights") &&
              !editableNumbers.some(([key]) => key === path) &&
              !path.startsWith("assessmentMax."),
          )
          .map(([path, error]) => (
            <p key={path} role="alert" className="text-sm text-danger">
              {path}: {error}
            </p>
          ))}
      </details>
      {!readonlyMode && selected.status === "draft" ? (
        <label className="block text-sm">
          Version note
          <input
            className="mt-1 block w-full rounded border p-2"
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>
      ) : null}
      {readonlyMode ? (
        <p className="text-sm text-text-muted">
          Campus administrators can view only the active configuration.
        </p>
      ) : (
        <div className="flex flex-wrap gap-3">
          <button
            className="rounded border px-3 py-2"
            type="button"
            disabled={pending}
            onClick={duplicate}
          >
            Duplicate as draft
          </button>
          {selected.status === "draft" ? (
            <>
              <button
                className="rounded bg-accent px-3 py-2 text-white disabled:opacity-50"
                type="button"
                disabled={pending || weightTotal !== 100}
                onClick={save}
              >
                Save draft
              </button>
              <button
                className="rounded border px-3 py-2"
                type="button"
                disabled={pending || weightTotal !== 100}
                onClick={activate}
              >
                Activate
              </button>
            </>
          ) : null}
        </div>
      )}
      <section className="rounded-card border border-border-subtle p-4">
        <h2 className="font-semibold">Preview</h2>
        {!readonlyMode ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="mt-2 rounded border px-3 py-2"
              disabled={pending}
              onClick={runPreview}
            >
              Preview 25 active students
            </button>
            {selected.status === "draft" ? (
              <button
                type="button"
                className="mt-2 rounded border px-3 py-2"
                disabled={pending}
                onClick={runFullPreview}
              >
                Preview all active students
              </button>
            ) : null}
            {fullPreviewJobId ? (
              <button
                type="button"
                className="mt-2 rounded border px-3 py-2"
                disabled={pending}
                onClick={refreshFullPreview}
              >
                Refresh full preview result
              </button>
            ) : null}
          </div>
        ) : null}
        {preview ? (
          <div className="mt-3 text-sm">
            <p>Sample: {preview.sampleSize} active students</p>
            <h3 className="font-medium">Distribution</h3>
            <ul>
              {Object.entries(preview.distribution).map(([category, count]) => (
                <li key={category}>
                  {category}: {count}
                </li>
              ))}
            </ul>
            <h3 className="mt-2 font-medium">Category changes</h3>
            <ul>
              {Object.entries(preview.movements).map(([movement, count]) => (
                <li key={movement}>
                  {movement}: {count}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>
      {message ? (
        <p role="status" className="text-sm">
          {message}
        </p>
      ) : null}
    </div>
  );
}
