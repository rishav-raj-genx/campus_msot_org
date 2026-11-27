import type { Scope } from "../authz";
import type { Executor } from "@campus-msot/db";
import type { z } from "zod";

export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 5_000;
export const IMPORT_CONFIRM_WINDOW_MS = 24 * 60 * 60 * 1000;
export const IMPORT_RETENTION_DAYS = 30;
export const CLEAR_TOKEN = "__CLEAR__" as const;

export type ImportKind = "students" | "academics" | "assessments";
export type ImportJobStatus =
  "validated" | "confirmed" | "applied" | "failed" | "expired" | "cancelled";
export type ImportRowAction = "create" | "update" | "unchanged" | "reject";

export interface ImportRowError {
  readonly field?: string;
  readonly code: string;
  readonly message: string;
}

export interface ImportFieldDiff {
  readonly field: string;
  readonly label: string;
  readonly kind: "set" | "change" | "clear";
  readonly before: string | null;
  readonly after: string | null;
}

export interface ImportJobSummary {
  readonly totalRows: number;
  readonly createCount: number;
  readonly updateCount: number;
  readonly unchangedCount: number;
  readonly rejectCount: number;
  readonly headers: readonly string[];
}

export type ImportFieldCell<T> =
  | { readonly kind: "empty" }
  | { readonly kind: "clear" }
  | { readonly kind: "set"; readonly value: T };

export interface ImportPipelineContext {
  readonly scope: Scope;
  readonly db: Executor;
  readonly campusId: string;
  readonly actorUserId: string;
  readonly now: Date;
}

export interface ValidatedCsvRow<TParsed> {
  readonly rowNo: number;
  readonly raw: Readonly<Record<string, string>>;
  readonly parsed: TParsed | null;
  readonly errors: readonly ImportRowError[];
}

export interface PlannedImportRow<
  TPayload extends Record<string, unknown> = Record<string, unknown>,
> {
  readonly rowNo: number;
  readonly action: ImportRowAction;
  readonly targetStudentId: string | null;
  readonly errors: readonly ImportRowError[];
  readonly parsed: TPayload;
  readonly diff: readonly ImportFieldDiff[];
}

export interface ImportContract<
  TParsed,
  TRefs,
  TExisting,
  TPayload extends Record<string, unknown> = Record<string, unknown>,
> {
  readonly kind: ImportKind;
  readonly headerSchema: z.ZodType<readonly string[]>;
  readonly rowSchema: z.ZodType<TParsed>;
  readonly resolveRefs: (ctx: ImportPipelineContext) => Promise<TRefs>;
  readonly matchExisting: (
    ctx: ImportPipelineContext,
    rows: readonly ValidatedCsvRow<TParsed>[],
    refs: TRefs,
  ) => Promise<TExisting>;
  readonly diff: (
    ctx: ImportPipelineContext,
    rows: readonly ValidatedCsvRow<TParsed>[],
    refs: TRefs,
    existing: TExisting,
  ) => Promise<readonly PlannedImportRow<TPayload>[]> | readonly PlannedImportRow<TPayload>[];
}

export class ImportFileRejectionError extends Error {
  override name = "ImportFileRejectionError";
  readonly status = 422;

  constructor(
    readonly code: string,
    message: string,
    readonly details: readonly string[] = [],
  ) {
    super(message);
  }
}
