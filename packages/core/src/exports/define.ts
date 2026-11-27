import {
  ValidationError,
  type Audience,
  type FieldAudienceCeiling,
  type Module,
  type Scope,
} from "../authz";
import { type FilterShape, type ListDefinition, type ListQuery } from "../list";
import { createCsvStream, MAX_SYNC_EXPORT_ROWS, type CsvCellInput } from "./csv";

import type { Executor } from "@campus-msot/db";

const AUDIENCE_RANK: Readonly<Record<FieldAudienceCeiling, number>> = {
  anonymous: 0,
  members: 1,
  campus_admin_student: 2,
  campus_admin_staff: 3,
  super_admin: 4,
};

export interface ExportListColumn<Row> {
  readonly key: string;
  readonly header: string;
  readonly audience: FieldAudienceCeiling;
  readonly sensitive?: boolean;
  readonly value: (row: Row) => CsvCellInput;
}

export interface ExportListDefinition<
  Row,
  S extends string = string,
  F extends FilterShape = FilterShape,
> {
  readonly key: string;
  readonly module: Module;
  readonly list: ListDefinition<S, F>;
  readonly filters: F;
  readonly query: (
    scope: Scope,
    listQuery: ListQuery<S, F>,
    db: Executor,
  ) => Promise<readonly Row[]>;
  readonly columns: readonly ExportListColumn<Row>[];
  readonly maxRows?: number;
}

export interface ParsedExportParams<
  S extends string = string,
  F extends FilterShape = FilterShape,
> {
  readonly listQuery: ListQuery<S, F>;
  readonly filters: Readonly<Record<string, unknown>>;
  readonly requestedCampusId: string | undefined;
  readonly humanHeaders: boolean;
}

export interface PreparedCsvExport {
  readonly listKey: string;
  readonly filename: string;
  readonly filters: Readonly<Record<string, unknown>>;
  readonly rowCount: number;
  readonly columns: readonly string[];
  readonly containsSensitive: boolean;
  readonly stream: ReadableStream<Uint8Array>;
}

export interface RegisteredExportList {
  readonly key: string;
  readonly module: Module;
  readonly parseParams: (searchParams: URLSearchParams) => ParsedExportParams;
  readonly runCsvExport: (
    scope: Scope,
    parsed: ParsedExportParams,
    db: Executor,
  ) => Promise<PreparedCsvExport>;
}

const EXPORT_REGISTRY = new Map<string, RegisteredExportList>();

/** Filter export columns by the requester's audience ceiling (`AUDIENCE_RANK`). */
export function filterExportColumnsByAudience<Row>(
  columns: readonly ExportListColumn<Row>[],
  audience: Audience,
): readonly ExportListColumn<Row>[] {
  if (audience === "self" || audience === "anonymous") {
    return [];
  }
  const callerRank = AUDIENCE_RANK[audience];
  return columns.filter((col) => callerRank >= AUDIENCE_RANK[col.audience]);
}

function parseHumanHeadersFlag(raw: string | null): boolean {
  if (raw === null) return false;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "true" || normalized === "1") return true;
  if (normalized === "false" || normalized === "0" || normalized === "") return false;
  throw new ValidationError("Invalid humanHeaders flag.", [
    { path: "humanHeaders", message: "Expected true, false, 1, or 0." },
  ]);
}

function serializeAuditFilters(
  filters: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(filters)) {
    if (v === undefined) continue;
    out[k] = v;
  }
  return out;
}

/** Validate URLSearchParams against a `ListDefinition` (strict) plus `humanHeaders`. */
export function parseExportSearchParams<S extends string, F extends FilterShape>(
  list: ListDefinition<S, F>,
  searchParams: URLSearchParams,
): ParsedExportParams<S, F> {
  const humanHeaders = parseHumanHeadersFlag(searchParams.get("humanHeaders"));
  const listParams = new URLSearchParams(searchParams);
  listParams.delete("humanHeaders");

  const parsed = list.parseStrict(listParams);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => ({
      path: issue.path.join(".") || "(query)",
      message: issue.message,
    }));
    throw new ValidationError("Invalid export filter parameters.", issues);
  }

  const rawCampusId = (parsed.data.filters as Readonly<Record<string, unknown>>).campusId;
  const requestedCampusId = typeof rawCampusId === "string" ? rawCampusId : undefined;

  return {
    listQuery: parsed.data,
    filters: serializeAuditFilters(parsed.data.filters),
    requestedCampusId,
    humanHeaders,
  };
}

/** Run an export `ListDefinition` with no pagination and build a streaming UTF-8 BOM CSV response payload. */
export async function executeCsvExport<Row, S extends string, F extends FilterShape>(
  def: ExportListDefinition<Row, S, F>,
  scope: Scope,
  parsed: ParsedExportParams<S, F>,
  db: Executor,
): Promise<PreparedCsvExport> {
  const visibleColumns = filterExportColumnsByAudience(def.columns, scope.audience);
  const rows = await def.query(scope, parsed.listQuery, db);
  const maxRows = def.maxRows ?? MAX_SYNC_EXPORT_ROWS;
  if (rows.length > maxRows) {
    throw new ValidationError(
      `This export matches ${rows.length} rows, exceeding the ${maxRows.toLocaleString("en-US")}-row synchronous CSV limit. Narrow your filters and retry.`,
      [{ path: "rows", message: "Exceeds synchronous CSV row limit." }],
    );
  }

  const dateTag = new Date().toISOString().slice(0, 10);
  const stream = createCsvStream({
    columns: visibleColumns,
    rows,
    includeHumanHeaders: parsed.humanHeaders,
  });

  return {
    listKey: def.key,
    filename: `${def.key.replaceAll(".", "-")}-${dateTag}.csv`,
    filters: parsed.filters,
    rowCount: rows.length,
    columns: visibleColumns.map((c) => c.key),
    containsSensitive: visibleColumns.some((c) => Boolean(c.sensitive)),
    stream,
  };
}

/**
 * Define and register an exportable list (`plan.md §14.2 ListDefinition<Row>`).
 * Registration is idempotent so hot-reloading Next modules never throws on the same key.
 */
export function registerExportList<Row, S extends string, F extends FilterShape>(
  def: ExportListDefinition<Row, S, F>,
): ExportListDefinition<Row, S, F> {
  if (def.columns.length === 0) {
    throw new Error(`Export list "${def.key}" must define at least one column.`);
  }
  const seenKeys = new Set<string>();
  for (const col of def.columns) {
    if (seenKeys.has(col.key)) {
      throw new Error(`Duplicate export column key "${col.key}" in "${def.key}".`);
    }
    seenKeys.add(col.key);
  }

  EXPORT_REGISTRY.set(def.key, {
    key: def.key,
    module: def.module,
    parseParams: (searchParams) => parseExportSearchParams(def.list, searchParams),
    runCsvExport: (scope, parsed, db) =>
      executeCsvExport(def, scope, parsed as ParsedExportParams<S, F>, db),
  });
  return def;
}

export function getExportList(key: string): RegisteredExportList | undefined {
  return EXPORT_REGISTRY.get(key);
}

export function getRegisteredExportLists(): readonly RegisteredExportList[] {
  return [...EXPORT_REGISTRY.values()];
}
