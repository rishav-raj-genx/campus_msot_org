import { eq } from "drizzle-orm";

import { getDb, schema, type Executor } from "@campus-msot/db";

import {
  FIELD_REGISTRY,
  ForbiddenError,
  ValidationError,
  type FieldAudienceCeiling,
  type FieldOverrides,
  type NonAnonymousAudience,
  type Scope,
} from "../authz";
import { getSetting } from "../settings";
import { assertValidScope } from "./index";

export interface ProfileVisibilityChoice {
  readonly fieldKey: string;
  readonly audience: "members" | "campus_admin" | "super_admin";
}

const RANK: Readonly<Record<FieldAudienceCeiling, number>> = {
  anonymous: 0,
  members: 1,
  campus_admin_student: 2,
  campus_admin_staff: 3,
  super_admin: 4,
};

function audience(choice: ProfileVisibilityChoice["audience"]): FieldAudienceCeiling {
  return choice === "campus_admin" ? "campus_admin_student" : choice;
}

function ownId(scope: Scope): string {
  assertValidScope(scope);
  if (!scope.ownStudentId || scope.audience !== "self")
    throw new ForbiddenError("An own-profile scope is required.", "role_forbidden");
  return scope.ownStudentId;
}

export function validateProfileVisibility(choices: readonly ProfileVisibilityChoice[]): void {
  const seen = new Set<string>();
  for (const choice of choices) {
    const def = Object.values(FIELD_REGISTRY)
      .flat()
      .find(
        (entry) => `${entry.entity}.${entry.key}` === choice.fieldKey && entry.entity !== "campus",
      );
    const requested = audience(choice.audience);
    if (
      !def ||
      seen.has(choice.fieldKey) ||
      RANK[requested] < RANK[def.maxAudience] ||
      (RANK[requested] < RANK[def.defaultAudience] && requested !== def.studentOptInAudience)
    ) {
      throw new ValidationError("That sharing choice is not allowed.", [
        {
          path: "fieldVisibility",
          message: `The registry does not allow ${choice.fieldKey} to be shared with ${choice.audience}.`,
        },
      ]);
    }
    seen.add(choice.fieldKey);
  }
}

export async function getHqFieldAudiences(
  db: Executor = getDb(),
): Promise<Readonly<Record<string, NonAnonymousAudience>>> {
  return getSetting(db, "privacy.fieldAudience");
}

export async function getOwnFieldVisibility(scope: Scope, db: Executor): Promise<FieldOverrides> {
  const rows = await db
    .select()
    .from(schema.fieldVisibilityOverride)
    .where(eq(schema.fieldVisibilityOverride.studentId, ownId(scope)));
  const studentAudiences: Record<string, FieldAudienceCeiling> = {};
  for (const row of rows) studentAudiences[row.fieldKey] = audience(row.audience);
  return { studentAudiences };
}

export async function setOwnFieldVisibility(
  scope: Scope,
  tx: Executor,
  choices: readonly ProfileVisibilityChoice[],
): Promise<void> {
  const studentId = ownId(scope);
  validateProfileVisibility(choices);
  for (const choice of choices) {
    await tx
      .insert(schema.fieldVisibilityOverride)
      .values({ studentId, ...choice })
      .onConflictDoUpdate({
        target: [schema.fieldVisibilityOverride.studentId, schema.fieldVisibilityOverride.fieldKey],
        set: { audience: choice.audience },
      });
  }
}
