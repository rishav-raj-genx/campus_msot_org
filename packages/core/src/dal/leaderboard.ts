import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";

import { assertCampusScope, getDb, type Executor } from "@campus-msot/db";

import { ForbiddenError, type Scope } from "../authz";
import { defineList, type SearchParamsInput } from "../list";

export const PROGRAMMING_PLATFORMS = ["leetcode", "codeforces", "codechef"] as const;
export type ProgrammingPlatform = (typeof PROGRAMMING_PLATFORMS)[number];

export const PROGRAMMING_SORT_KEYS = [
  "problemPoints",
  "contestRating",
  "solvedTotal",
  "solvedHard",
  "rating",
  "maxRating",
  "stars",
  "contestsCount",
] as const;
export type ProgrammingSortKey = (typeof PROGRAMMING_SORT_KEYS)[number];

export const PROGRAMMING_FILTERS = {
  name: z.string().trim().max(100),
  section: z.uuid(),
  linked: z.enum(["all", "only"]),
  excludeStale: z.stringbool(),
  minRating: z.coerce.number().int().min(0).max(100_000),
  minSolved: z.coerce.number().int().min(0).max(10_000_000),
  badge: z.string().trim().max(100),
  rankTitle: z.string().trim().max(100),
  stars: z.coerce.number().int().min(0).max(7),
} as const;

export const PROGRAMMING_LIST = defineList({
  sortKeys: PROGRAMMING_SORT_KEYS,
  defaultSort: { key: "problemPoints", dir: "desc" },
  defaultPageSize: 50,
  pageSizeOptions: [50],
  filters: PROGRAMMING_FILTERS,
});

export type ProgrammingListQuery = ReturnType<typeof PROGRAMMING_LIST.defaults>;

export const RANKING_FILTERS = {
  ...PROGRAMMING_FILTERS,
  campusId: z.uuid(),
  batchId: z.uuid(),
} as const;

export const RANKINGS_LIST = defineList({
  sortKeys: PROGRAMMING_SORT_KEYS,
  defaultSort: { key: "problemPoints", dir: "desc" },
  defaultPageSize: 50,
  pageSizeOptions: [50],
  filters: RANKING_FILTERS,
});

export type RankingsListQuery = ReturnType<typeof RANKINGS_LIST.defaults>;

const PLATFORM_SORTS: Readonly<Record<ProgrammingPlatform, readonly ProgrammingSortKey[]>> = {
  leetcode: ["problemPoints", "contestRating", "solvedTotal", "solvedHard"],
  codeforces: ["rating", "maxRating", "solvedTotal", "contestsCount"],
  codechef: ["rating", "maxRating", "stars", "solvedTotal"],
};

const DEFAULT_SORT: Readonly<Record<ProgrammingPlatform, ProgrammingSortKey>> = {
  leetcode: "problemPoints",
  codeforces: "rating",
  codechef: "rating",
};

export function programmingQuery(
  platform: ProgrammingPlatform,
  params: SearchParamsInput,
): ProgrammingListQuery {
  const parsed = PROGRAMMING_LIST.fromSearchParams(params);
  const sort = PLATFORM_SORTS[platform].includes(parsed.sort.key)
    ? parsed.sort.key
    : DEFAULT_SORT[platform];
  return { ...parsed, pageSize: 50, sort: { key: sort, dir: "desc" } };
}

export function rankingsQuery(
  platform: ProgrammingPlatform,
  params: SearchParamsInput,
): RankingsListQuery {
  const parsed = RANKINGS_LIST.fromSearchParams(params);
  const sort = PLATFORM_SORTS[platform].includes(parsed.sort.key)
    ? parsed.sort.key
    : DEFAULT_SORT[platform];
  return { ...parsed, pageSize: 50, sort: { key: sort, dir: "desc" } };
}

export interface LeaderboardSectionOption {
  readonly id: string;
  readonly label: string;
}

export interface ProgrammingLeaderboardRow {
  readonly studentId: string;
  readonly name: string;
  readonly campusId: string;
  readonly campusName: string;
  readonly batchId: string;
  readonly batchLabel: string;
  readonly sectionId: string | null;
  readonly sectionLabel: string | null;
  readonly accountId: string | null;
  readonly handle: string | null;
  readonly profileUrl: string | null;
  readonly state:
    | "not_linked"
    | "pending_first_sync"
    | "ok"
    | "stale"
    | "fetch_failed"
    | "not_found"
    | "private"
    | "not_available"
    | "manual_pending"
    | "manual_verified";
  readonly failureReason: string | null;
  readonly lastSuccessAt: Date | null;
  readonly rating: number | null;
  readonly maxRating: number | null;
  readonly rankTitle: string | null;
  readonly lastContestDelta: number | null;
  readonly stars: number | null;
  readonly solvedTotal: number | null;
  readonly solvedEasy: number | null;
  readonly solvedMedium: number | null;
  readonly solvedHard: number | null;
  readonly contestsCount: number | null;
  readonly globalRank: number | null;
  readonly streakCurrent: number | null;
  readonly problemPoints: number | null;
  readonly asOf: Date | null;
  readonly rank: number | null;
  readonly own: boolean;
}

export interface ProgrammingLeaderboard {
  readonly platform: ProgrammingPlatform;
  readonly query: ProgrammingListQuery;
  readonly rows: readonly ProgrammingLeaderboardRow[];
  readonly ownRow: ProgrammingLeaderboardRow;
  readonly scopeCount: number;
  readonly filteredCount: number;
  readonly latestAt: Date | null;
  readonly sections: readonly LeaderboardSectionOption[];
  readonly scopeKind: "cohort" | "campus" | "all";
}

export interface AdministrativeLeaderboard {
  readonly platform: ProgrammingPlatform;
  readonly query: RankingsListQuery;
  readonly rows: readonly ProgrammingLeaderboardRow[];
  readonly scopeCount: number;
  readonly filteredCount: number;
  readonly latestAt: Date | null;
  readonly sections: readonly LeaderboardSectionOption[];
  readonly scopeKind: "campus" | "all";
}

interface SqlRow
  extends
    Record<string, unknown>,
    Omit<ProgrammingLeaderboardRow, "state" | "own" | "lastSuccessAt" | "asOf"> {
  readonly state: ProgrammingLeaderboardRow["state"];
  readonly lastSuccessAt: Date | string | null;
  readonly asOf: Date | string | null;
  readonly scopeCount: number;
  readonly filteredCount: number;
  readonly latestAt: Date | string | null;
  readonly own: boolean;
  readonly sections: unknown;
}

const SORT_SQL: Readonly<Record<ProgrammingSortKey, SQL>> = {
  problemPoints: sql.raw("problem_points"),
  contestRating: sql.raw("rating"),
  solvedTotal: sql.raw("solved_total"),
  solvedHard: sql.raw("solved_hard"),
  rating: sql.raw("rating"),
  maxRating: sql.raw("max_rating"),
  stars: sql.raw("stars"),
  contestsCount: sql.raw("contests_count"),
};

function secondarySort(platform: ProgrammingPlatform, primary: ProgrammingSortKey): SQL {
  const defaultSecondary = platform === "leetcode" ? "rating" : "max_rating";
  const fallback =
    platform === "leetcode" ? "problem_points" : platform === "codeforces" ? "rating" : "rating";
  return sql.raw(
    primary === "contestRating" || primary === "maxRating" ? fallback : defaultSecondary,
  );
}

function list(values: readonly string[]): SQL {
  return sql.join(
    values.map((value) => sql`${value}`),
    sql`, `,
  );
}

function parseSections(value: unknown): LeaderboardSectionOption[] {
  return z.array(z.strictObject({ id: z.uuid(), label: z.string() })).parse(value ?? []);
}

function parseTimestamp(value: Date | string | null): Date | null {
  if (value === null) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new Error("Leaderboard query returned an invalid date");
  return parsed;
}

interface LeaderboardRunOptions {
  readonly memberPin: boolean;
  readonly paginate: boolean;
}

interface LeaderboardRunResult {
  readonly query: RankingsListQuery;
  readonly rows: readonly ProgrammingLeaderboardRow[];
  readonly ownRow: ProgrammingLeaderboardRow | null;
  readonly scopeCount: number;
  readonly filteredCount: number;
  readonly latestAt: Date | null;
  readonly sections: readonly LeaderboardSectionOption[];
}

/** Shared scoped, indexed PostgreSQL query for member, administrator and export leaderboards. */
async function runLeaderboard(
  scope: Scope,
  platform: ProgrammingPlatform,
  query: RankingsListQuery,
  options: LeaderboardRunOptions,
  db: Executor,
): Promise<LeaderboardRunResult> {
  const ownStudentId = options.memberPin ? scope.ownStudentId : undefined;
  if (options.memberPin && !ownStudentId)
    throw new ForbiddenError("Student leaderboard scope is required.");
  const primary = SORT_SQL[query.sort.key];
  const secondary = secondarySort(platform, query.sort.key);
  const scopeConditions: SQL[] = [sql`s.status = 'active'`, sql`e.is_active = true`];
  if (scope.campusIds !== "all")
    scopeConditions.push(sql`s.campus_id IN (${list(scope.campusIds)})`);
  if (scope.batchIds) scopeConditions.push(sql`e.batch_id IN (${list(scope.batchIds)})`);
  if (query.filters.campusId) {
    if (scope.campusIds !== "all" && !scope.campusIds.includes(query.filters.campusId))
      throw new ForbiddenError("Campus scope mismatch.", "campus_scope_mismatch");
    scopeConditions.push(sql`s.campus_id = ${query.filters.campusId}`);
  }
  if (query.filters.batchId) scopeConditions.push(sql`e.batch_id = ${query.filters.batchId}`);
  const filters: SQL[] = [];
  if (query.filters.name) filters.push(sql`"name" ILIKE ${`%${query.filters.name}%`}`);
  if (query.filters.section) filters.push(sql`"sectionId" = ${query.filters.section}`);
  if (query.filters.linked === "only") filters.push(sql`"accountId" IS NOT NULL`);
  if (query.filters.excludeStale) filters.push(sql`data_state <> 'stale'`);
  if (query.filters.minRating !== undefined)
    filters.push(sql`rating >= ${query.filters.minRating}`);
  if (query.filters.minSolved !== undefined)
    filters.push(sql`solved_total >= ${query.filters.minSolved}`);
  if (query.filters.badge) filters.push(sql`lower("rankTitle") = lower(${query.filters.badge})`);
  if (query.filters.rankTitle)
    filters.push(sql`lower("rankTitle") = lower(${query.filters.rankTitle})`);
  if (query.filters.stars !== undefined) filters.push(sql`stars = ${query.filters.stars}`);
  const filterSql = filters.length ? sql`WHERE ${sql.join(filters, sql` AND `)}` : sql``;
  const offset = (query.page - 1) * query.pageSize;
  const pageSql = options.paginate ? sql`LIMIT ${query.pageSize} OFFSET ${offset}` : sql``;
  const result = await db.execute<SqlRow>(sql`
    WITH scoped AS (
      SELECT
        s.id AS "studentId", s.full_name AS "name", s.campus_id AS "campusId",
        c.name AS "campusName", e.batch_id AS "batchId", b.label AS "batchLabel",
        e.section_id AS "sectionId", sec.code AS "sectionLabel",
        a.id AS "accountId", a.handle, a.profile_url AS "profileUrl",
        CASE WHEN a.id IS NULL THEN 'not_linked'
             WHEN ps.external_account_id IS NULL THEN 'pending_first_sync'
             ELSE ps.status::text END AS data_state,
        ps.failure_reason AS "failureReason", ps.last_success_at AS "lastSuccessAt",
        m.rating, m.max_rating AS "maxRating", m.rank_title AS "rankTitle",
        m.last_contest_delta AS "lastContestDelta", m.stars, m.solved_total AS "solvedTotal",
        m.solved_easy AS "solvedEasy", m.solved_medium AS "solvedMedium",
        m.solved_hard AS "solvedHard", m.contests_count AS "contestsCount",
        m.global_rank AS "globalRank", m.streak_current AS "streakCurrent",
        m.problem_points AS "problemPoints", m.as_of AS "asOf",
        m.problem_points AS problem_points, m.solved_total AS solved_total,
        m.solved_hard AS solved_hard, m.max_rating AS max_rating,
        m.contests_count AS contests_count,
        count(*) OVER ()::int AS "scopeCount",
        max(m.as_of) OVER () AS "latestAt"
      FROM student s
      JOIN enrolment e ON e.student_id = s.id
      JOIN campus c ON c.id = s.campus_id
      JOIN batch b ON b.id = e.batch_id
      LEFT JOIN section sec ON sec.id = e.section_id
      LEFT JOIN external_account a
        ON a.student_id = s.id AND a.platform = ${platform} AND a.active = true
      LEFT JOIN platform_sync_state ps ON ps.external_account_id = a.id
      LEFT JOIN coding_metrics_current m ON m.student_id = s.id AND m.platform = ${platform}
      WHERE ${sql.join(scopeConditions, sql` AND `)}
    ), ranked AS (
      SELECT scoped.*,
        CASE WHEN ${primary} IS NULL THEN NULL
             ELSE rank() OVER (ORDER BY ${primary} DESC NULLS LAST, ${secondary} DESC NULLS LAST)::int
        END AS rank
      FROM scoped
    ), filtered AS (
      SELECT * FROM ranked ${filterSql}
    ), filtered_meta AS (
      SELECT count(*) FILTER (
        WHERE ${!options.memberPin} OR "studentId" <> ${ownStudentId ?? null}
      )::int AS count FROM filtered
    ), section_options AS (
      SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'label', label) ORDER BY label), '[]'::jsonb) AS sections
      FROM (SELECT DISTINCT "sectionId" AS id, "sectionLabel" AS label FROM scoped
            WHERE "sectionId" IS NOT NULL AND "sectionLabel" IS NOT NULL) available_sections
    ), page_rows AS (
      SELECT * FROM filtered
      WHERE ${!options.memberPin} OR "studentId" <> ${ownStudentId ?? null}
      ORDER BY ${primary} DESC NULLS LAST, ${secondary} DESC NULLS LAST,
               ("accountId" IS NULL), "studentId"
      ${pageSql}
    ), own_row AS (
      SELECT * FROM ranked
      WHERE ${options.memberPin} AND "studentId" = ${ownStudentId ?? null}
    )
    SELECT page_rows.*, page_rows.data_state AS state, false AS own,
           filtered_meta.count AS "filteredCount", section_options.sections
    FROM page_rows CROSS JOIN filtered_meta CROSS JOIN section_options
    UNION ALL
    SELECT own_row.*, own_row.data_state AS state, true AS own,
           filtered_meta.count AS "filteredCount", section_options.sections
    FROM own_row CROSS JOIN filtered_meta CROSS JOIN section_options
  `);
  const ownSqlRow = result.rows.find((row) => row.own);
  if (options.memberPin && !ownSqlRow)
    throw new ForbiddenError("Active student enrolment is required.");
  const rows = result.rows.filter((row) => !row.own);
  const mapRow = (row: SqlRow): ProgrammingLeaderboardRow => ({
    studentId: row.studentId,
    name: row.name,
    campusId: row.campusId,
    campusName: row.campusName,
    batchId: row.batchId,
    batchLabel: row.batchLabel,
    sectionId: row.sectionId,
    sectionLabel: row.sectionLabel,
    accountId: row.accountId,
    handle: row.handle,
    profileUrl: row.profileUrl,
    state: row.state,
    failureReason: row.failureReason,
    lastSuccessAt: parseTimestamp(row.lastSuccessAt),
    rating: row.rating,
    maxRating: row.maxRating,
    rankTitle: row.rankTitle,
    lastContestDelta: row.lastContestDelta,
    stars: row.stars,
    solvedTotal: row.solvedTotal,
    solvedEasy: row.solvedEasy,
    solvedMedium: row.solvedMedium,
    solvedHard: row.solvedHard,
    contestsCount: row.contestsCount,
    globalRank: row.globalRank,
    streakCurrent: row.streakCurrent,
    problemPoints: row.problemPoints,
    asOf: parseTimestamp(row.asOf),
    rank: row.rank,
    own: row.own,
  });
  const metadataRow = ownSqlRow ?? rows[0];
  return {
    query,
    rows: rows.map(mapRow),
    ownRow: ownSqlRow ? mapRow(ownSqlRow) : null,
    scopeCount: metadataRow?.scopeCount ?? 0,
    filteredCount: metadataRow?.filteredCount ?? 0,
    latestAt: parseTimestamp(metadataRow?.latestAt ?? null),
    sections: parseSections(metadataRow?.sections),
  };
}

/** Member leaderboard with the student's own row pinned above the 50-row page. */
export async function leaderboard(
  scope: Scope,
  platform: ProgrammingPlatform,
  rawQuery: ProgrammingListQuery,
  db: Executor = getDb(),
): Promise<ProgrammingLeaderboard> {
  assertCampusScope(scope.campusIds);
  if (scope.audience !== "members")
    throw new ForbiddenError("Student leaderboard scope is required.");
  const query = rankingsQuery(platform, PROGRAMMING_LIST.toSearchParams(rawQuery));
  const result = await runLeaderboard(
    scope,
    platform,
    query,
    { memberPin: true, paginate: true },
    db,
  );
  if (!result.ownRow) throw new ForbiddenError("Active student enrolment is required.");
  return {
    platform,
    query,
    rows: result.rows,
    ownRow: result.ownRow,
    scopeCount: result.scopeCount,
    filteredCount: result.filteredCount,
    latestAt: result.latestAt,
    sections: result.sections,
    scopeKind: scope.batchIds ? "cohort" : scope.campusIds === "all" ? "all" : "campus",
  };
}

function assertAdministrativeAudience(scope: Scope): void {
  if (!["campus_admin_student", "campus_admin_staff", "super_admin"].includes(scope.audience))
    throw new ForbiddenError("Administrator leaderboard scope is required.");
}

/** Campus/HQ paginated ranking view over the same query used by the member leaderboard. */
export async function administrativeLeaderboard(
  scope: Scope,
  platform: ProgrammingPlatform,
  rawQuery: RankingsListQuery,
  db: Executor = getDb(),
): Promise<AdministrativeLeaderboard> {
  assertCampusScope(scope.campusIds);
  assertAdministrativeAudience(scope);
  const query = rankingsQuery(platform, RANKINGS_LIST.toSearchParams(rawQuery));
  const result = await runLeaderboard(
    scope,
    platform,
    query,
    { memberPin: false, paginate: true },
    db,
  );
  return {
    platform,
    query,
    rows: result.rows,
    scopeCount: result.scopeCount,
    filteredCount: result.filteredCount,
    latestAt: result.latestAt,
    sections: result.sections,
    scopeKind: scope.campusIds === "all" ? "all" : "campus",
  };
}

/** Full filtered ranking set for CSV exports; pagination parameters are deliberately ignored. */
export async function listRankingRows(
  scope: Scope,
  platform: ProgrammingPlatform,
  rawQuery: RankingsListQuery,
  db: Executor = getDb(),
): Promise<readonly ProgrammingLeaderboardRow[]> {
  assertCampusScope(scope.campusIds);
  assertAdministrativeAudience(scope);
  const query = rankingsQuery(platform, RANKINGS_LIST.toSearchParams(rawQuery));
  const result = await runLeaderboard(
    scope,
    platform,
    query,
    { memberPin: false, paginate: false },
    db,
  );
  return result.rows;
}
