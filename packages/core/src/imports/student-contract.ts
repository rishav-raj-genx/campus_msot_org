import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";

import { schema } from "@campus-msot/db";

import {
  extractEmailDomain,
  matchesAllowedEmailDomain,
  normalizeEmail,
  normalizeRollNo,
} from "../auth";
import { RuleViolationError } from "../dal/rules";
import {
  CLEAR_TOKEN,
  type ImportContract,
  type ImportFieldCell,
  type ImportFieldDiff,
  type ImportPipelineContext,
  type ImportRowError,
  type PlannedImportRow,
  type ValidatedCsvRow,
} from "./types";

const {
  academicSession,
  allowedEmailDomain,
  batch,
  batchSessionYear,
  campus,
  enrolment,
  section,
  student,
  studentProfile,
  user,
} = schema;

export const STUDENT_ROSTER_REQUIRED_COLUMNS = ["roll_no"] as const;
export const STUDENT_ROSTER_ALLOWED_COLUMNS = [
  "roll_no",
  "name",
  "email",
  "year",
  "section",
  "phone",
  "track",
] as const;

export const ACADEMIC_IMPORT_COLUMNS = [
  "tenth_pct",
  "twelfth_pct",
  "cgpa",
  "active_backlogs",
  "attendance_pct",
  "semester_no",
  "sgpa",
  "kind",
  "sequence",
  "subject",
  "score",
  "max_score",
  "held_on",
] as const;

export const HANDLE_IMPORT_COLUMNS = [
  "github",
  "linkedin",
  "leetcode",
  "codeforces",
  "codechef",
  "gfg",
  "hackerrank",
] as const;

const ALLOWED_ROSTER_SET = new Set<string>(STUDENT_ROSTER_ALLOWED_COLUMNS);
const ACADEMIC_SET = new Set<string>(ACADEMIC_IMPORT_COLUMNS);
const HANDLE_SET = new Set<string>(HANDLE_IMPORT_COLUMNS);

const E164_RE = /^\+[1-9]\d{6,14}$/;
const INDIAN_MOBILE_RE = /^[6-9]\d{9}$/;
const INTEGER_STRING_RE = /^\d+$/;
const EMAIL_CHECK = z.email("Enter a valid email address.");

export const studentImportHeaderSchema = z.array(z.string()).superRefine((headers, ctx) => {
  if (headers.length === 0) {
    ctx.addIssue({ code: "custom", message: "The CSV header row is empty." });
    return;
  }

  const seen = new Set<string>();
  const duplicates = new Set<string>();
  let hasEmptyHeader = false;
  for (const col of headers) {
    if (col === "") {
      hasEmptyHeader = true;
      continue;
    }
    if (seen.has(col)) duplicates.add(col);
    seen.add(col);
  }

  if (hasEmptyHeader) {
    ctx.addIssue({
      code: "custom",
      message: "CSV header contains an empty column name. Remove trailing or blank columns.",
    });
  }
  if (duplicates.size > 0) {
    ctx.addIssue({
      code: "custom",
      message: `Duplicate column(s) in CSV header: ${Array.from(duplicates).join(", ")}.`,
    });
  }

  const academicFound = headers.filter((h) => ACADEMIC_SET.has(h));
  if (academicFound.length > 0) {
    ctx.addIssue({
      code: "custom",
      message: `Academic columns are Super-Admin-only and become available in Phase 15 (${academicFound.join(", ")}).`,
    });
  }

  const handleFound = headers.filter((h) => HANDLE_SET.has(h));
  if (handleFound.length > 0) {
    ctx.addIssue({
      code: "custom",
      message: `Handle columns (${handleFound.join(", ")}) are available after Phase 10. Remove them to import roster fields.`,
    });
  }

  for (const req of STUDENT_ROSTER_REQUIRED_COLUMNS) {
    if (!seen.has(req)) {
      ctx.addIssue({
        code: "custom",
        message: `Missing required column: ${req}.`,
      });
    }
  }

  const unknown = headers.filter(
    (h) => h !== "" && !ALLOWED_ROSTER_SET.has(h) && !ACADEMIC_SET.has(h) && !HANDLE_SET.has(h),
  );
  if (unknown.length > 0) {
    ctx.addIssue({
      code: "custom",
      message: `Unknown column(s): ${unknown.join(", ")}. Allowed roster columns: ${STUDENT_ROSTER_ALLOWED_COLUMNS.join(", ")}.`,
    });
  }
});

/** Normalize E.164 or 10-digit Indian mobile numbers to canonical E.164. */
export function normalizeImportPhone(
  raw: string,
):
  { readonly ok: true; readonly value: string } | { readonly ok: false; readonly message: string } {
  const compact = raw.replace(/[\s()-]/g, "");
  if (INDIAN_MOBILE_RE.test(compact)) {
    return { ok: true, value: `+91${compact}` };
  }
  if (E164_RE.test(compact)) {
    return { ok: true, value: compact };
  }
  return {
    ok: false,
    message:
      "Enter a valid E.164 phone number (e.g. +919876543210) or a 10-digit Indian mobile number.",
  };
}

function parseCellState(
  raw: string | undefined,
):
  | { readonly kind: "empty" }
  | { readonly kind: "clear" }
  | { readonly kind: "set"; readonly value: string } {
  if (raw === undefined) return { kind: "empty" };
  const trimmed = raw.trim();
  if (trimmed === "") return { kind: "empty" };
  if (trimmed === CLEAR_TOKEN) return { kind: "clear" };
  return { kind: "set", value: trimmed };
}

export interface StudentImportParsedRow {
  readonly rollNo: string;
  readonly name: ImportFieldCell<string>;
  readonly email: ImportFieldCell<string>;
  readonly year: ImportFieldCell<number>;
  readonly section: ImportFieldCell<string>;
  readonly phone: ImportFieldCell<string>;
  readonly track: ImportFieldCell<string>;
}

export const studentImportRowSchema: z.ZodType<StudentImportParsedRow> = z
  .record(z.string(), z.string())
  .transform((raw, ctx): StudentImportParsedRow => {
    const rollCell = parseCellState(raw.roll_no);
    let rollNo = "";
    if (rollCell.kind === "empty") {
      ctx.addIssue({ code: "custom", path: ["roll_no"], message: "roll_no is required." });
    } else if (rollCell.kind === "clear") {
      ctx.addIssue({
        code: "custom",
        path: ["roll_no"],
        message: "roll_no cannot be cleared with __CLEAR__.",
      });
    } else {
      rollNo = normalizeRollNo(rollCell.value);
      if (rollNo.length > 40) {
        ctx.addIssue({
          code: "custom",
          path: ["roll_no"],
          message: "roll_no must be at most 40 characters.",
        });
      }
    }

    const nameRaw = parseCellState(raw.name);
    let name: ImportFieldCell<string> = { kind: "empty" };
    if (nameRaw.kind === "clear") {
      ctx.addIssue({
        code: "custom",
        path: ["name"],
        message: "name cannot be cleared with __CLEAR__.",
      });
    } else if (nameRaw.kind === "set") {
      if (nameRaw.value.length < 2 || nameRaw.value.length > 120) {
        ctx.addIssue({
          code: "custom",
          path: ["name"],
          message: "name must be between 2 and 120 characters.",
        });
      } else {
        name = { kind: "set", value: nameRaw.value };
      }
    }

    const emailRaw = parseCellState(raw.email);
    let email: ImportFieldCell<string> = { kind: "empty" };
    if (emailRaw.kind === "clear") {
      ctx.addIssue({
        code: "custom",
        path: ["email"],
        message: "email cannot be cleared with __CLEAR__.",
      });
    } else if (emailRaw.kind === "set") {
      const normalized = normalizeEmail(emailRaw.value);
      const checked = EMAIL_CHECK.safeParse(normalized);
      if (!checked.success) {
        ctx.addIssue({
          code: "custom",
          path: ["email"],
          message: checked.error.issues[0]?.message ?? "Enter a valid email address.",
        });
      } else {
        email = { kind: "set", value: normalized };
      }
    }

    const yearRaw = parseCellState(raw.year);
    let year: ImportFieldCell<number> = { kind: "empty" };
    if (yearRaw.kind === "clear") {
      ctx.addIssue({
        code: "custom",
        path: ["year"],
        message: "year cannot be cleared with __CLEAR__.",
      });
    } else if (yearRaw.kind === "set") {
      if (!INTEGER_STRING_RE.test(yearRaw.value)) {
        ctx.addIssue({
          code: "custom",
          path: ["year"],
          message: "year must be a whole number between 1 and 6.",
        });
      } else {
        const num = Number.parseInt(yearRaw.value, 10);
        if (num < 1 || num > 6) {
          ctx.addIssue({
            code: "custom",
            path: ["year"],
            message: "year must be between 1 and 6.",
          });
        } else {
          year = { kind: "set", value: num };
        }
      }
    }

    const sectionRaw = parseCellState(raw.section);
    let sectionCell: ImportFieldCell<string> = { kind: "empty" };
    if (sectionRaw.kind === "clear") {
      sectionCell = { kind: "clear" };
    } else if (sectionRaw.kind === "set") {
      if (sectionRaw.value.length > 16) {
        ctx.addIssue({
          code: "custom",
          path: ["section"],
          message: "section must be at most 16 characters.",
        });
      } else {
        sectionCell = { kind: "set", value: sectionRaw.value };
      }
    }

    const phoneRaw = parseCellState(raw.phone);
    let phone: ImportFieldCell<string> = { kind: "empty" };
    if (phoneRaw.kind === "clear") {
      phone = { kind: "clear" };
    } else if (phoneRaw.kind === "set") {
      const phoneNormalized = normalizeImportPhone(phoneRaw.value);
      if (!phoneNormalized.ok) {
        ctx.addIssue({
          code: "custom",
          path: ["phone"],
          message: phoneNormalized.message,
        });
      } else {
        phone = { kind: "set", value: phoneNormalized.value };
      }
    }

    const trackRaw = parseCellState(raw.track);
    let track: ImportFieldCell<string> = { kind: "empty" };
    if (trackRaw.kind === "clear") {
      track = { kind: "clear" };
    } else if (trackRaw.kind === "set") {
      if (trackRaw.value.length > 80) {
        ctx.addIssue({
          code: "custom",
          path: ["track"],
          message: "track must be at most 80 characters.",
        });
      } else {
        track = { kind: "set", value: trackRaw.value };
      }
    }

    return {
      rollNo,
      name,
      email,
      year,
      section: sectionCell,
      phone,
      track,
    };
  });

export interface StudentImportBatchRef {
  readonly id: string;
  readonly label: string;
  readonly yearOfStudy: number;
}

export interface StudentImportRefs {
  readonly campus: {
    readonly id: string;
    readonly name: string;
    readonly displayLabel: string | null;
    readonly rollNoPattern: RegExp | null;
    readonly configuredTracks: ReadonlyMap<string, string> | null;
  };
  readonly currentSession: {
    readonly id: string;
    readonly label: string;
  };
  readonly batchesByYear: ReadonlyMap<number, readonly StudentImportBatchRef[]>;
  readonly batchYearById: ReadonlyMap<string, number>;
  readonly sectionsByBatchId: ReadonlyMap<
    string,
    ReadonlyMap<string, { readonly id: string; readonly code: string }>
  >;
  readonly allowedStudentDomains: readonly string[];
}

export interface MatchedCampusStudent {
  readonly id: string;
  readonly campusId: string;
  readonly rollNo: string;
  readonly fullName: string;
  readonly officialEmail: string;
  readonly phone: string | null;
  readonly status: "invited" | "active" | "inactive" | "graduated" | "transferred";
  readonly userId: string | null;
  readonly batchId: string | null;
  readonly batchLabel: string | null;
  readonly sectionId: string | null;
  readonly sectionCode: string | null;
  readonly track: string | null;
}

export interface StudentImportExistingMatches {
  readonly sameCampusByRollNo: ReadonlyMap<string, MatchedCampusStudent>;
  readonly otherCampusByRollNo: ReadonlyMap<
    string,
    { readonly rollNo: string; readonly campusId: string; readonly campusName: string }
  >;
  readonly studentByEmail: ReadonlyMap<
    string,
    { readonly id: string; readonly campusId: string; readonly rollNo: string }
  >;
  readonly userByEmail: ReadonlyMap<string, { readonly id: string; readonly email: string }>;
}

export interface StudentCreatePayload extends Record<string, unknown> {
  readonly kind: "create";
  readonly rollNo: string;
  readonly fullName: string;
  readonly officialEmail: string;
  readonly batchId: string;
  readonly batchLabel: string;
  readonly yearOfStudy: number;
  readonly sectionId: string | null;
  readonly sectionCode: string | null;
  readonly phone: string | null;
  readonly track: string | null;
}

export interface StudentUpdatePayload extends Record<string, unknown> {
  readonly kind: "update";
  readonly studentId: string;
  readonly rollNo: string;
  readonly fullName?: string;
  readonly officialEmail?: string;
  readonly batchId?: string;
  readonly batchLabel?: string;
  readonly yearOfStudy?: number;
  readonly sectionId?: string | null;
  readonly sectionCode?: string | null;
  readonly phone?: string | null;
  readonly track?: string | null;
}

export interface StudentNoopPayload extends Record<string, unknown> {
  readonly kind: "unchanged" | "reject";
  readonly rollNo: string | null;
}

export type StudentImportPlannedPayload =
  StudentCreatePayload | StudentUpdatePayload | StudentNoopPayload;

function compileRollPattern(settings: Record<string, unknown>): RegExp | null {
  const raw = settings.rollNoPattern;
  if (typeof raw !== "string" || raw.trim().length === 0) return null;
  try {
    return new RegExp(raw);
  } catch {
    return null;
  }
}

function readConfiguredTracks(
  settings: Record<string, unknown>,
): ReadonlyMap<string, string> | null {
  const raw = settings.tracks;
  if (!Array.isArray(raw)) return null;
  const entries = raw.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
  if (entries.length === 0) return null;
  return new Map(entries.map((label) => [label.trim().toLowerCase(), label.trim()]));
}

export async function resolveStudentImportRefs(
  ctx: ImportPipelineContext,
): Promise<StudentImportRefs> {
  const [campusRow] = await ctx.db
    .select({
      id: campus.id,
      name: campus.name,
      displayLabel: campus.displayLabel,
      status: campus.status,
      settings: campus.settings,
    })
    .from(campus)
    .where(eq(campus.id, ctx.campusId))
    .limit(1);

  if (!campusRow) {
    throw new RuleViolationError("Target campus was not found.", "campusId", "campus_not_found");
  }
  if (campusRow.status !== "active") {
    throw new RuleViolationError(
      "Students can only be imported into an active campus.",
      "campusId",
      "campus_not_active",
    );
  }

  const [sessionRow] = await ctx.db
    .select({ id: academicSession.id, label: academicSession.label })
    .from(academicSession)
    .where(eq(academicSession.isCurrent, true))
    .limit(1);

  if (!sessionRow) {
    throw new RuleViolationError(
      "No current academic session is configured. Set a current session in HQ before importing students.",
      undefined,
      "no_current_session",
    );
  }

  const batchRows = await ctx.db
    .select({
      id: batch.id,
      label: batch.label,
      yearOfStudy: batchSessionYear.yearOfStudy,
    })
    .from(batch)
    .innerJoin(batchSessionYear, eq(batchSessionYear.batchId, batch.id))
    .where(
      and(
        eq(batch.campusId, ctx.campusId),
        eq(batch.status, "active"),
        eq(batchSessionYear.sessionId, sessionRow.id),
      ),
    );

  const batchesByYear = new Map<number, StudentImportBatchRef[]>();
  const batchYearById = new Map<string, number>();
  for (const b of batchRows) {
    const existing = batchesByYear.get(b.yearOfStudy) ?? [];
    existing.push({ id: b.id, label: b.label, yearOfStudy: b.yearOfStudy });
    batchesByYear.set(b.yearOfStudy, existing);
    batchYearById.set(b.id, b.yearOfStudy);
  }

  const allCampusBatches = await ctx.db
    .select({ id: batch.id })
    .from(batch)
    .where(eq(batch.campusId, ctx.campusId));
  const batchIds = allCampusBatches.map((b) => b.id);

  const sectionsByBatchId = new Map<
    string,
    Map<string, { readonly id: string; readonly code: string }>
  >();
  if (batchIds.length > 0) {
    const sectionRows = await ctx.db
      .select({ id: section.id, batchId: section.batchId, code: section.code })
      .from(section)
      .where(inArray(section.batchId, batchIds));
    for (const sec of sectionRows) {
      let map = sectionsByBatchId.get(sec.batchId);
      if (!map) {
        map = new Map();
        sectionsByBatchId.set(sec.batchId, map);
      }
      map.set(sec.code.trim().toLowerCase(), { id: sec.id, code: sec.code });
    }
  }

  const domainRows = await ctx.db
    .select({ domain: allowedEmailDomain.domain })
    .from(allowedEmailDomain)
    .where(and(eq(allowedEmailDomain.kind, "student"), eq(allowedEmailDomain.active, true)));

  return {
    campus: {
      id: campusRow.id,
      name: campusRow.name,
      displayLabel: campusRow.displayLabel,
      rollNoPattern: compileRollPattern(campusRow.settings),
      configuredTracks: readConfiguredTracks(campusRow.settings),
    },
    currentSession: sessionRow,
    batchesByYear,
    batchYearById,
    sectionsByBatchId,
    allowedStudentDomains: domainRows.map((d) => d.domain),
  };
}

export async function matchExistingStudentsForImport(
  ctx: ImportPipelineContext,
  rows: readonly ValidatedCsvRow<StudentImportParsedRow>[],
): Promise<StudentImportExistingMatches> {
  const rollNosSet = new Set<string>();
  const emailsSet = new Set<string>();

  for (const row of rows) {
    const rawRoll = row.raw.roll_no?.trim();
    if (rawRoll && rawRoll !== CLEAR_TOKEN) {
      rollNosSet.add(normalizeRollNo(rawRoll));
    }
    if (row.parsed?.email.kind === "set") {
      emailsSet.add(row.parsed.email.value);
    }
  }

  const rollNos = Array.from(rollNosSet);
  const emails = Array.from(emailsSet);

  const sameCampusByRollNo = new Map<string, MatchedCampusStudent>();
  const otherCampusByRollNo = new Map<
    string,
    { readonly rollNo: string; readonly campusId: string; readonly campusName: string }
  >();

  if (rollNos.length > 0) {
    const matchedRows = await ctx.db
      .select({
        id: student.id,
        campusId: student.campusId,
        campusName: campus.name,
        campusDisplayLabel: campus.displayLabel,
        rollNo: student.rollNo,
        fullName: student.fullName,
        officialEmail: student.officialEmail,
        phone: student.phone,
        status: student.status,
        userId: student.userId,
        track: studentProfile.track,
        batchId: enrolment.batchId,
        batchLabel: batch.label,
        sectionId: enrolment.sectionId,
        sectionCode: section.code,
      })
      .from(student)
      .innerJoin(campus, eq(campus.id, student.campusId))
      .leftJoin(studentProfile, eq(studentProfile.studentId, student.id))
      .leftJoin(enrolment, and(eq(enrolment.studentId, student.id), eq(enrolment.isActive, true)))
      .leftJoin(batch, eq(batch.id, enrolment.batchId))
      .leftJoin(section, eq(section.id, enrolment.sectionId))
      .where(inArray(student.rollNo, rollNos));

    for (const r of matchedRows) {
      const normalizedRoll = normalizeRollNo(r.rollNo);
      if (r.campusId === ctx.campusId) {
        sameCampusByRollNo.set(normalizedRoll, {
          id: r.id,
          campusId: r.campusId,
          rollNo: r.rollNo,
          fullName: r.fullName,
          officialEmail: r.officialEmail,
          phone: r.phone,
          status: r.status,
          userId: r.userId,
          batchId: r.batchId ?? null,
          batchLabel: r.batchLabel ?? null,
          sectionId: r.sectionId ?? null,
          sectionCode: r.sectionCode ?? null,
          track: r.track ?? null,
        });
      } else {
        otherCampusByRollNo.set(normalizedRoll, {
          rollNo: r.rollNo,
          campusId: r.campusId,
          campusName: r.campusDisplayLabel ?? r.campusName,
        });
      }
    }
  }

  const studentByEmail = new Map<
    string,
    { readonly id: string; readonly campusId: string; readonly rollNo: string }
  >();
  const userByEmail = new Map<string, { readonly id: string; readonly email: string }>();

  if (emails.length > 0) {
    const existingStudentsByEmail = await ctx.db
      .select({
        id: student.id,
        campusId: student.campusId,
        rollNo: student.rollNo,
        officialEmail: student.officialEmail,
      })
      .from(student)
      .where(inArray(student.officialEmail, emails));

    for (const s of existingStudentsByEmail) {
      studentByEmail.set(normalizeEmail(s.officialEmail), {
        id: s.id,
        campusId: s.campusId,
        rollNo: s.rollNo,
      });
    }

    const existingUsersByEmail = await ctx.db
      .select({ id: user.id, email: user.email })
      .from(user)
      .where(inArray(user.email, emails));

    for (const u of existingUsersByEmail) {
      userByEmail.set(normalizeEmail(u.email), { id: u.id, email: u.email });
    }
  }

  return {
    sameCampusByRollNo,
    otherCampusByRollNo,
    studentByEmail,
    userByEmail,
  };
}

function isEmailDomainAllowed(email: string, allowedDomains: readonly string[]): boolean {
  const domain = extractEmailDomain(email);
  if (!domain) return false;
  return allowedDomains.some((pattern) => matchesAllowedEmailDomain(domain, pattern));
}

export function diffStudentImportRows(
  ctx: ImportPipelineContext,
  rows: readonly ValidatedCsvRow<StudentImportParsedRow>[],
  refs: StudentImportRefs,
  existing: StudentImportExistingMatches,
): PlannedImportRow<StudentImportPlannedPayload>[] {
  const canSeePhone =
    ctx.scope.audience === "campus_admin_staff" || ctx.scope.audience === "super_admin";

  const seenRollNos = new Map<string, number>();
  const seenEmails = new Map<string, number>();

  return rows.map((row): PlannedImportRow<StudentImportPlannedPayload> => {
    const rawRoll = row.raw.roll_no?.trim();
    const normalizedRollForDup =
      rawRoll && rawRoll !== CLEAR_TOKEN ? normalizeRollNo(rawRoll) : null;

    const errors: ImportRowError[] = [...row.errors];

    if (normalizedRollForDup) {
      const firstRollRow = seenRollNos.get(normalizedRollForDup);
      if (firstRollRow !== undefined) {
        errors.push({
          field: "roll_no",
          code: "duplicate_roll_no_in_file",
          message: `Duplicate roll_no "${normalizedRollForDup}" in file (first seen at row ${firstRollRow}).`,
        });
      } else {
        seenRollNos.set(normalizedRollForDup, row.rowNo);
      }
    }

    if (row.parsed?.email.kind === "set") {
      const firstEmailRow = seenEmails.get(row.parsed.email.value);
      if (firstEmailRow !== undefined) {
        errors.push({
          field: "email",
          code: "duplicate_email_in_file",
          message: `Duplicate email "${row.parsed.email.value}" in file (first seen at row ${firstEmailRow}).`,
        });
      } else {
        seenEmails.set(row.parsed.email.value, row.rowNo);
      }
    }

    if (!row.parsed) {
      return {
        rowNo: row.rowNo,
        action: "reject",
        targetStudentId: null,
        errors,
        parsed: { kind: "reject", rollNo: normalizedRollForDup },
        diff: [],
      };
    }

    const parsed = row.parsed;
    const rollNo = parsed.rollNo;

    const otherCampusMatch = existing.otherCampusByRollNo.get(rollNo);
    if (otherCampusMatch) {
      errors.push({
        field: "roll_no",
        code: "cross_campus_roll_no",
        message: `roll_no ${rollNo} belongs to campus ${otherCampusMatch.campusName}.`,
      });
      return {
        rowNo: row.rowNo,
        action: "reject",
        targetStudentId: null,
        errors,
        parsed: { kind: "reject", rollNo },
        diff: [],
      };
    }

    if (refs.campus.rollNoPattern && !refs.campus.rollNoPattern.test(rollNo)) {
      errors.push({
        field: "roll_no",
        code: "student_roll_pattern",
        message: `Roll number "${rollNo}" does not match this campus's roll pattern.`,
      });
    }

    let resolvedTrackCell = parsed.track;
    if (parsed.track.kind === "set" && refs.campus.configuredTracks) {
      const canonical = refs.campus.configuredTracks.get(parsed.track.value.toLowerCase());
      if (!canonical) {
        errors.push({
          field: "track",
          code: "invalid_track",
          message: `Track "${parsed.track.value}" is not in the configured campus tracks (${Array.from(refs.campus.configuredTracks.values()).join(", ")}).`,
        });
      } else {
        resolvedTrackCell = { kind: "set", value: canonical };
      }
    }

    const matched = existing.sameCampusByRollNo.get(rollNo);

    if (parsed.email.kind === "set") {
      const email = parsed.email.value;
      const emailChanged = !matched || email !== matched.officialEmail.toLowerCase();
      if (emailChanged && !isEmailDomainAllowed(email, refs.allowedStudentDomains)) {
        errors.push({
          field: "email",
          code: "disallowed_email_domain",
          message: `email "${email}" is not on an allowed student domain.`,
        });
      }

      const takenStudent = existing.studentByEmail.get(email);
      if (takenStudent && (!matched || takenStudent.id !== matched.id)) {
        errors.push({
          field: "email",
          code: "duplicate_email",
          message: `email "${email}" already belongs to another student (${takenStudent.rollNo}).`,
        });
      }

      const takenUser = existing.userByEmail.get(email);
      if (takenUser && (!matched || takenUser.id !== matched.userId)) {
        errors.push({
          field: "email",
          code: "duplicate_email",
          message: `email "${email}" is already used by another account.`,
        });
      }
    }

    // ── Create path ─────────────────────────────────────────────────────────────────────────────
    if (!matched) {
      if (parsed.name.kind !== "set") {
        errors.push({
          field: "name",
          code: "required_for_new_student",
          message: "name is required for new students.",
        });
      }
      if (parsed.email.kind !== "set") {
        errors.push({
          field: "email",
          code: "required_for_new_student",
          message: "email is required for new students.",
        });
      }
      if (parsed.year.kind !== "set") {
        errors.push({
          field: "year",
          code: "required_for_new_student",
          message: "year is required for new students.",
        });
      }

      let resolvedBatch: StudentImportBatchRef | null = null;
      if (parsed.year.kind === "set") {
        const candidates = refs.batchesByYear.get(parsed.year.value) ?? [];
        if (candidates.length === 0) {
          errors.push({
            field: "year",
            code: "batch_year_not_found",
            message: `No active batch is mapped to year ${parsed.year.value} in session ${refs.currentSession.label}.`,
          });
        } else if (candidates.length > 1) {
          errors.push({
            field: "year",
            code: "ambiguous_batch_year",
            message: `Multiple active batches map to year ${parsed.year.value} in session ${refs.currentSession.label}.`,
          });
        } else {
          resolvedBatch = candidates[0]!;
        }
      }

      let resolvedSection: { readonly id: string; readonly code: string } | null = null;
      if (parsed.section.kind === "set" && resolvedBatch) {
        const batchSections = refs.sectionsByBatchId.get(resolvedBatch.id);
        const foundSection = batchSections?.get(parsed.section.value.toLowerCase()) ?? null;
        if (!foundSection) {
          errors.push({
            field: "section",
            code: "section_not_found",
            message: `Section "${parsed.section.value}" does not exist in batch ${resolvedBatch.label}.`,
          });
        } else {
          resolvedSection = foundSection;
        }
      }

      if (
        errors.length > 0 ||
        !resolvedBatch ||
        parsed.name.kind !== "set" ||
        parsed.email.kind !== "set" ||
        parsed.year.kind !== "set"
      ) {
        return {
          rowNo: row.rowNo,
          action: "reject",
          targetStudentId: null,
          errors,
          parsed: { kind: "reject", rollNo },
          diff: [],
        };
      }

      const phoneVal = canSeePhone && parsed.phone.kind === "set" ? parsed.phone.value : null;
      const trackVal = resolvedTrackCell.kind === "set" ? resolvedTrackCell.value : null;

      const diff: ImportFieldDiff[] = [
        { field: "roll_no", label: "Roll number", kind: "set", before: null, after: rollNo },
        { field: "name", label: "Full name", kind: "set", before: null, after: parsed.name.value },
        {
          field: "email",
          label: "Official email",
          kind: "set",
          before: null,
          after: parsed.email.value,
        },
        {
          field: "year",
          label: "Year / Batch",
          kind: "set",
          before: null,
          after: `Year ${parsed.year.value} (${resolvedBatch.label})`,
        },
      ];
      if (resolvedSection) {
        diff.push({
          field: "section",
          label: "Section",
          kind: "set",
          before: null,
          after: resolvedSection.code,
        });
      }
      if (phoneVal) {
        diff.push({ field: "phone", label: "Phone", kind: "set", before: null, after: phoneVal });
      }
      if (trackVal) {
        diff.push({ field: "track", label: "Track", kind: "set", before: null, after: trackVal });
      }

      return {
        rowNo: row.rowNo,
        action: "create",
        targetStudentId: null,
        errors: [],
        parsed: {
          kind: "create",
          rollNo,
          fullName: parsed.name.value,
          officialEmail: parsed.email.value,
          batchId: resolvedBatch.id,
          batchLabel: resolvedBatch.label,
          yearOfStudy: parsed.year.value,
          sectionId: resolvedSection?.id ?? null,
          sectionCode: resolvedSection?.code ?? null,
          phone: phoneVal,
          track: trackVal,
        },
        diff,
      };
    }

    // ── Update / Unchanged path ─────────────────────────────────────────────────────────────────
    let targetBatchId = matched.batchId;
    let targetBatchLabel = matched.batchLabel;
    let targetYearOfStudy: number | undefined;
    let batchChanged = false;

    if (parsed.year.kind === "set") {
      const candidates = refs.batchesByYear.get(parsed.year.value) ?? [];
      if (candidates.length === 0) {
        errors.push({
          field: "year",
          code: "batch_year_not_found",
          message: `No active batch is mapped to year ${parsed.year.value} in session ${refs.currentSession.label}.`,
        });
      } else if (candidates.length > 1) {
        errors.push({
          field: "year",
          code: "ambiguous_batch_year",
          message: `Multiple active batches map to year ${parsed.year.value} in session ${refs.currentSession.label}.`,
        });
      } else {
        const resolvedBatch = candidates[0]!;
        targetYearOfStudy = parsed.year.value;
        if (resolvedBatch.id !== matched.batchId) {
          targetBatchId = resolvedBatch.id;
          targetBatchLabel = resolvedBatch.label;
          batchChanged = true;
        }
      }
    } else if (!targetBatchId && parsed.section.kind === "set") {
      errors.push({
        field: "year",
        code: "year_required_no_active_enrolment",
        message: "Student has no active batch enrolment; provide year alongside section.",
      });
    }

    let resolvedSection: { readonly id: string; readonly code: string } | null = null;
    if (parsed.section.kind === "set" && targetBatchId) {
      const batchSections = refs.sectionsByBatchId.get(targetBatchId);
      const foundSection = batchSections?.get(parsed.section.value.toLowerCase()) ?? null;
      if (!foundSection) {
        errors.push({
          field: "section",
          code: "section_not_found",
          message: `Section "${parsed.section.value}" does not exist in batch ${targetBatchLabel ?? targetBatchId}.`,
        });
      } else {
        resolvedSection = foundSection;
      }
    }

    if (errors.length > 0) {
      return {
        rowNo: row.rowNo,
        action: "reject",
        targetStudentId: matched.id,
        errors,
        parsed: { kind: "reject", rollNo },
        diff: [],
      };
    }

    const diff: ImportFieldDiff[] = [];
    const updates: {
      fullName?: string;
      officialEmail?: string;
      batchId?: string;
      batchLabel?: string;
      yearOfStudy?: number;
      sectionId?: string | null;
      sectionCode?: string | null;
      phone?: string | null;
      track?: string | null;
    } = {};

    if (parsed.name.kind === "set" && parsed.name.value !== matched.fullName) {
      updates.fullName = parsed.name.value;
      diff.push({
        field: "name",
        label: "Full name",
        kind: "change",
        before: matched.fullName,
        after: parsed.name.value,
      });
    }

    if (parsed.email.kind === "set" && parsed.email.value !== matched.officialEmail.toLowerCase()) {
      updates.officialEmail = parsed.email.value;
      diff.push({
        field: "email",
        label: "Official email",
        kind: "change",
        before: matched.officialEmail,
        after: parsed.email.value,
      });
    }

    if (batchChanged && targetBatchId && targetBatchLabel && targetYearOfStudy !== undefined) {
      updates.batchId = targetBatchId;
      updates.batchLabel = targetBatchLabel;
      updates.yearOfStudy = targetYearOfStudy;
      const oldYear = matched.batchId ? refs.batchYearById.get(matched.batchId) : undefined;
      diff.push({
        field: "year",
        label: "Year / Batch",
        kind: matched.batchId ? "change" : "set",
        before: matched.batchLabel
          ? oldYear !== undefined
            ? `Year ${oldYear} (${matched.batchLabel})`
            : matched.batchLabel
          : null,
        after: `Year ${targetYearOfStudy} (${targetBatchLabel})`,
      });
    }

    if (parsed.section.kind === "clear") {
      if (matched.sectionId !== null) {
        updates.sectionId = null;
        updates.sectionCode = null;
        diff.push({
          field: "section",
          label: "Section",
          kind: "clear",
          before: matched.sectionCode,
          after: null,
        });
      }
    } else if (parsed.section.kind === "set" && resolvedSection) {
      if (resolvedSection.id !== matched.sectionId) {
        updates.sectionId = resolvedSection.id;
        updates.sectionCode = resolvedSection.code;
        diff.push({
          field: "section",
          label: "Section",
          kind: matched.sectionId ? "change" : "set",
          before: matched.sectionCode,
          after: resolvedSection.code,
        });
      }
    } else if (batchChanged && matched.sectionId !== null) {
      // Changing batch without specifying a section clears the previous batch's section.
      updates.sectionId = null;
      updates.sectionCode = null;
      diff.push({
        field: "section",
        label: "Section",
        kind: "clear",
        before: matched.sectionCode,
        after: null,
      });
    }

    if (canSeePhone) {
      if (parsed.phone.kind === "clear") {
        if (matched.phone !== null) {
          updates.phone = null;
          diff.push({
            field: "phone",
            label: "Phone",
            kind: "clear",
            before: matched.phone,
            after: null,
          });
        }
      } else if (parsed.phone.kind === "set" && parsed.phone.value !== matched.phone) {
        updates.phone = parsed.phone.value;
        diff.push({
          field: "phone",
          label: "Phone",
          kind: matched.phone ? "change" : "set",
          before: matched.phone,
          after: parsed.phone.value,
        });
      }
    }

    if (resolvedTrackCell.kind === "clear") {
      if (matched.track !== null) {
        updates.track = null;
        diff.push({
          field: "track",
          label: "Track",
          kind: "clear",
          before: matched.track,
          after: null,
        });
      }
    } else if (resolvedTrackCell.kind === "set" && resolvedTrackCell.value !== matched.track) {
      updates.track = resolvedTrackCell.value;
      diff.push({
        field: "track",
        label: "Track",
        kind: matched.track ? "change" : "set",
        before: matched.track,
        after: resolvedTrackCell.value,
      });
    }

    if (diff.length === 0) {
      return {
        rowNo: row.rowNo,
        action: "unchanged",
        targetStudentId: matched.id,
        errors: [],
        parsed: { kind: "unchanged", rollNo },
        diff: [],
      };
    }

    return {
      rowNo: row.rowNo,
      action: "update",
      targetStudentId: matched.id,
      errors: [],
      parsed: {
        kind: "update",
        studentId: matched.id,
        rollNo,
        ...updates,
      },
      diff,
    };
  });
}

export const STUDENT_IMPORT_CONTRACT: ImportContract<
  StudentImportParsedRow,
  StudentImportRefs,
  StudentImportExistingMatches,
  StudentImportPlannedPayload
> = {
  kind: "students",
  headerSchema: studentImportHeaderSchema,
  rowSchema: studentImportRowSchema,
  resolveRefs: resolveStudentImportRefs,
  matchExisting: (ctx, rows) => matchExistingStudentsForImport(ctx, rows),
  diff: diffStudentImportRows,
};
