"use client";

import type { ProgrammingLeaderboardRow, ProgrammingPlatform } from "@campus-msot/core/dal";
import type { ReactNode } from "react";

import { DataStateBadge } from "@/components/ui/data-state-badge";
import { Drawer } from "@/components/ui/modal";
import { SafeExternalLink } from "@/components/ui/safe-external-link";
import { formatAbsolute, formatRelative } from "@/lib/format-time";

interface LeaderboardTableProps {
  readonly platform: ProgrammingPlatform;
  readonly ownRow?: ProgrammingLeaderboardRow | null;
  readonly rows: readonly ProgrammingLeaderboardRow[];
  readonly now: Date;
}

const value = (metric: number | string | null): ReactNode =>
  metric === null ? "Not available" : metric;

function updated(row: ProgrammingLeaderboardRow, now: Date): ReactNode {
  if (!row.asOf) return "Not available";
  return (
    <time dateTime={row.asOf.toISOString()} title={formatAbsolute(row.asOf)}>
      {formatRelative(row.asOf, now)}
    </time>
  );
}

function solvedBreakdown(row: ProgrammingLeaderboardRow): ReactNode {
  if (row.solvedTotal === null) return "Not available";
  const detail = [row.solvedEasy, row.solvedMedium, row.solvedHard]
    .map((entry) => (entry === null ? "Not available" : String(entry)))
    .join(" / ");
  return (
    <span>
      {row.solvedTotal}{" "}
      <span className="whitespace-nowrap text-xs text-text-muted">({detail})</span>
    </span>
  );
}

function columns(platform: ProgrammingPlatform): readonly string[] {
  if (platform === "leetcode")
    return [
      "Rank",
      "Student",
      "Section",
      "Solved (E / M / H)",
      "Points",
      "Contest rating",
      "Contests",
      "Badge",
      "Streak",
      "State",
      "Updated",
    ];
  if (platform === "codeforces")
    return [
      "Rank",
      "Student",
      "Rating",
      "Max",
      "Rank title",
      "Solved",
      "Contests",
      "Last contest Δ",
      "State",
      "Updated",
    ];
  return [
    "Rank",
    "Student",
    "Rating",
    "Highest",
    "Stars",
    "Solved",
    "Contests",
    "State",
    "Updated",
  ];
}

function metricCells(platform: ProgrammingPlatform, row: ProgrammingLeaderboardRow): ReactNode {
  if (platform === "leetcode")
    return (
      <>
        <td className="px-3 py-3">{row.sectionLabel ?? "Not available"}</td>
        <td className="px-3 py-3 tabular-nums">{solvedBreakdown(row)}</td>
        <td className="px-3 py-3 tabular-nums">{value(row.problemPoints)}</td>
        <td className="px-3 py-3 tabular-nums">{value(row.rating)}</td>
        <td className="px-3 py-3 tabular-nums">{value(row.contestsCount)}</td>
        <td className="px-3 py-3">{value(row.rankTitle)}</td>
        <td className="px-3 py-3 tabular-nums">{value(row.streakCurrent)}</td>
      </>
    );
  if (platform === "codeforces")
    return (
      <>
        <td className="px-3 py-3 tabular-nums">{value(row.rating)}</td>
        <td className="px-3 py-3 tabular-nums">{value(row.maxRating)}</td>
        <td className="px-3 py-3">{value(row.rankTitle)}</td>
        <td className="px-3 py-3 tabular-nums">{value(row.solvedTotal)}</td>
        <td className="px-3 py-3 tabular-nums">{value(row.contestsCount)}</td>
        <td className="px-3 py-3 tabular-nums">{value(row.lastContestDelta)}</td>
      </>
    );
  return (
    <>
      <td className="px-3 py-3 tabular-nums">{value(row.rating)}</td>
      <td className="px-3 py-3 tabular-nums">{value(row.maxRating)}</td>
      <td className="px-3 py-3 whitespace-nowrap">
        {row.stars === null
          ? "Not available"
          : row.stars === 0
            ? "0 ★"
            : `${"★".repeat(row.stars)} (${row.stars})`}
      </td>
      <td className="px-3 py-3 tabular-nums">{value(row.solvedTotal)}</td>
      <td className="px-3 py-3 tabular-nums">{value(row.contestsCount)}</td>
    </>
  );
}

function detailFields(
  platform: ProgrammingPlatform,
  row: ProgrammingLeaderboardRow,
): readonly (readonly [string, ReactNode])[] {
  if (platform === "leetcode")
    return [
      ["Total solved", value(row.solvedTotal)],
      ["Easy", value(row.solvedEasy)],
      ["Medium", value(row.solvedMedium)],
      ["Hard", value(row.solvedHard)],
      ["Problem points", value(row.problemPoints)],
      ["Contest rating", value(row.rating)],
      ["Contests", value(row.contestsCount)],
      ["Badge", value(row.rankTitle)],
      ["Streak", value(row.streakCurrent)],
    ];
  if (platform === "codeforces")
    return [
      ["Rating", value(row.rating)],
      ["Max rating", value(row.maxRating)],
      ["Rank title", value(row.rankTitle)],
      ["Solved", value(row.solvedTotal)],
      ["Contests", value(row.contestsCount)],
      ["Last contest Δ", value(row.lastContestDelta)],
    ];
  return [
    ["Rating", value(row.rating)],
    ["Highest rating", value(row.maxRating)],
    ["Stars", row.stars === null ? "Not available" : `${row.stars} ★`],
    ["Solved", value(row.solvedTotal)],
    ["Contests", value(row.contestsCount)],
  ];
}

function StudentDrawer({
  platform,
  row,
  own,
}: {
  readonly platform: ProgrammingPlatform;
  readonly row: ProgrammingLeaderboardRow;
  readonly own: boolean;
}) {
  return (
    <Drawer
      title={`${row.name} · ${platform === "codechef" ? "CodeChef" : platform === "codeforces" ? "Codeforces" : "LeetCode"}`}
      description="Platform statistics. The full member profile view arrives in Phase 20."
      trigger={
        <button type="button" className="text-left font-medium text-accent-text underline">
          {row.name}
        </button>
      }
    >
      <div className="space-y-5" data-testid={`programming-drawer-${row.studentId}`}>
        <DataStateBadge
          state={row.state}
          at={row.lastSuccessAt ?? row.asOf}
          reason={row.failureReason ?? undefined}
        />
        <dl className="grid gap-3 sm:grid-cols-2">
          {detailFields(platform, row).map(([label, entry]) => (
            <div key={label}>
              <dt className="text-sm text-text-muted">{label}</dt>
              <dd className="font-medium">{entry}</dd>
            </div>
          ))}
        </dl>
        {row.profileUrl ? (
          <SafeExternalLink href={row.profileUrl}>
            Open {own ? "your" : `${row.name}'s`} public profile
          </SafeExternalLink>
        ) : (
          <p className="text-sm text-text-muted">Not linked</p>
        )}
      </div>
    </Drawer>
  );
}

function LeaderboardRow({
  platform,
  row,
  pinned,
  now,
}: {
  readonly platform: ProgrammingPlatform;
  readonly row: ProgrammingLeaderboardRow;
  readonly pinned: boolean;
  readonly now: Date;
}) {
  return (
    <tr
      className={
        pinned ? "border-y border-accent-border bg-accent-soft" : "border-t border-border-subtle"
      }
      data-testid={pinned ? "programming-own-row" : `programming-row-${row.studentId}`}
    >
      <td className="px-3 py-3 tabular-nums">{row.rank === null ? "Unranked" : `#${row.rank}`}</td>
      <th scope="row" className="min-w-44 px-3 py-3 text-left">
        <StudentDrawer platform={platform} row={row} own={row.own} />
        {pinned ? <span className="ml-2 text-xs text-text-muted">You · pinned</span> : null}
        <p className="text-xs text-text-muted">{row.handle ?? "Not linked"}</p>
      </th>
      {metricCells(platform, row)}
      <td className="px-3 py-3">
        <DataStateBadge
          state={row.state}
          at={row.lastSuccessAt ?? row.asOf}
          reason={row.failureReason ?? undefined}
          now={now}
          size="sm"
        />
      </td>
      <td className="px-3 py-3 whitespace-nowrap">{updated(row, now)}</td>
    </tr>
  );
}

export function LeaderboardTable({ platform, ownRow, rows, now }: LeaderboardTableProps) {
  return (
    <section className="rounded-card border border-border-subtle bg-card-bg p-4 sm:p-5">
      <h2 className="text-lg font-semibold">Leaderboard</h2>
      <p className="mt-1 text-sm text-text-muted">
        Competition ranking; documented secondary metrics break primary ties. Student ID keeps exact
        ties stable.
      </p>
      <div
        className="mt-4 overflow-x-auto"
        data-testid="programming-table-scroll"
        role="region"
        aria-label="Student programming leaderboard table"
        tabIndex={0}
      >
        <table className="w-full text-sm">
          <caption className="sr-only">Student programming leaderboard</caption>
          <thead>
            <tr>
              {columns(platform).map((heading) => (
                <th key={heading} scope="col" className="px-3 py-2 text-left whitespace-nowrap">
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ownRow ? <LeaderboardRow platform={platform} row={ownRow} pinned now={now} /> : null}
            {rows.map((row) => (
              <LeaderboardRow
                key={row.studentId}
                platform={platform}
                row={row}
                pinned={false}
                now={now}
              />
            ))}
          </tbody>
        </table>
      </div>
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-text-muted">
          {ownRow ? "No other students match these filters." : "No students match these filters."}
        </p>
      ) : null}
    </section>
  );
}
