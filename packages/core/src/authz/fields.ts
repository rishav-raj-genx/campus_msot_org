import type { Audience } from "./types";

export type EntityKey = "student" | "student_profile" | "external_account" | "campus";

/**
 * Non-self audience hierarchy from widest (`anonymous`) to narrowest (`super_admin`).
 * `self` is evaluated separately via `selfVisible` on student-owned entities (plan.md §4.5).
 */
export type FieldAudienceCeiling =
  "anonymous" | "members" | "campus_admin_student" | "campus_admin_staff" | "super_admin";

const AUDIENCE_RANK: Readonly<Record<FieldAudienceCeiling, number>> = {
  anonymous: 0,
  members: 1,
  campus_admin_student: 2,
  campus_admin_staff: 3,
  super_admin: 4,
};

export interface FieldDefinition<K extends string = string> {
  readonly key: K;
  readonly entity: EntityKey;
  /** Hard maximum audience: no setting or student opt-in can ever widen past this. */
  readonly maxAudience: FieldAudienceCeiling;
  readonly defaultAudience: FieldAudienceCeiling;
  readonly sensitive: boolean;
  /** Whether the owning student (`self`) may see this field. Ignored for `campus`. */
  readonly selfVisible: boolean;
  readonly studentOptInAudience?: FieldAudienceCeiling;
}

export interface FieldOverrides {
  /** Per-field audience overrides (e.g. from HQ settings or `field_visibility_override`). */
  readonly audiences?: Readonly<Record<string, FieldAudienceCeiling>>;
  /** Student opt-in (`student_profile.shareResumeWithMembers`) widening resume to `members`. */
  readonly shareResumeWithMembers?: boolean;
}

function field<K extends string>(
  entity: EntityKey,
  key: K,
  maxAudience: FieldAudienceCeiling,
  defaultAudience: FieldAudienceCeiling,
  sensitive: boolean,
  selfVisible = true,
  studentOptInAudience?: FieldAudienceCeiling,
): FieldDefinition<K> {
  return {
    entity,
    key,
    maxAudience,
    defaultAudience,
    sensitive,
    selfVisible,
    studentOptInAudience,
  };
}

/**
 * Field registry (plan.md §4.5, §10.4). Every column of the existing entities (`student`,
 * `student_profile`, `external_account`, `campus`) is registered with `maxAudience`,
 * `defaultAudience`, and `sensitive`. No field's maximum includes `anonymous`, except public
 * `campus` fields.
 */
export const FIELD_REGISTRY: Readonly<Record<EntityKey, readonly FieldDefinition[]>> = {
  campus: [
    field("campus", "id", "anonymous", "anonymous", false, true),
    field("campus", "slug", "anonymous", "anonymous", false, true),
    field("campus", "name", "anonymous", "anonymous", false, true),
    field("campus", "displayLabel", "anonymous", "anonymous", false, true),
    field("campus", "city", "anonymous", "anonymous", false, true),
    field("campus", "state", "anonymous", "anonymous", false, true),
    field("campus", "description", "anonymous", "anonymous", false, true),
    field("campus", "status", "members", "campus_admin_staff", false, false),
    field("campus", "settings", "super_admin", "super_admin", false, false),
    field("campus", "createdAt", "campus_admin_staff", "super_admin", false, false),
    field("campus", "updatedAt", "campus_admin_staff", "super_admin", false, false),
  ],
  student: [
    field("student", "id", "members", "members", false, true),
    field("student", "campusId", "members", "members", false, true),
    field("student", "fullName", "members", "members", false, true),
    field("student", "rollNo", "campus_admin_student", "campus_admin_student", true, true),
    field("student", "officialEmail", "campus_admin_student", "campus_admin_student", true, true),
    // Phone: staff campus admin sees by default; President/VP does not (plan.md §4.5).
    field("student", "phone", "campus_admin_student", "campus_admin_staff", true, true),
    field("student", "status", "campus_admin_student", "campus_admin_student", false, true),
    field("student", "activatedAt", "campus_admin_student", "campus_admin_student", false, true),
    field("student", "userId", "super_admin", "super_admin", false, false),
    field("student", "deactivatedAt", "campus_admin_staff", "campus_admin_staff", false, true),
    field("student", "deactivationReason", "campus_admin_staff", "campus_admin_staff", true, false),
    field("student", "createdAt", "campus_admin_staff", "campus_admin_staff", false, false),
    field("student", "updatedAt", "campus_admin_staff", "campus_admin_staff", false, false),
  ],
  student_profile: [
    field("student_profile", "studentId", "members", "members", false, true),
    field("student_profile", "bio", "members", "members", false, true),
    field("student_profile", "skills", "members", "members", false, true),
    field("student_profile", "interests", "members", "members", false, true),
    field("student_profile", "track", "members", "members", false, true),
    field("student_profile", "githubUrl", "members", "members", false, true),
    field("student_profile", "linkedinUrl", "members", "members", false, true),
    // Resume URL: default hidden from other members, student may opt in to `members` (plan.md §4.5).
    field("student_profile", "resumeUrl", "members", "campus_admin_student", true, true, "members"),
    field("student_profile", "portfolioUrl", "members", "members", false, true),
    field("student_profile", "otherLinks", "members", "members", false, true),
    field(
      "student_profile",
      "shareResumeWithMembers",
      "campus_admin_staff",
      "super_admin",
      false,
      true,
    ),
    field(
      "student_profile",
      "profileCompletedAt",
      "campus_admin_student",
      "campus_admin_student",
      false,
      true,
    ),
    field("student_profile", "createdAt", "campus_admin_staff", "campus_admin_staff", false, false),
    field("student_profile", "updatedAt", "campus_admin_staff", "campus_admin_staff", false, false),
  ],
  external_account: [
    field("external_account", "id", "members", "members", false, true),
    field("external_account", "studentId", "members", "members", false, true),
    field("external_account", "platform", "members", "members", false, true),
    field("external_account", "handle", "members", "members", false, true),
    field("external_account", "handleNormalized", "members", "members", false, true),
    field("external_account", "profileUrl", "members", "members", false, true),
    field(
      "external_account",
      "platformUserId",
      "campus_admin_staff",
      "campus_admin_staff",
      false,
      true,
    ),
    field("external_account", "ownershipVerifiedAt", "members", "members", false, true),
    field("external_account", "active", "members", "members", false, true),
    field(
      "external_account",
      "createdAt",
      "campus_admin_staff",
      "campus_admin_staff",
      false,
      false,
    ),
    field(
      "external_account",
      "updatedAt",
      "campus_admin_staff",
      "campus_admin_staff",
      false,
      false,
    ),
  ],
};

function clampToMax(
  requested: FieldAudienceCeiling,
  maxAudience: FieldAudienceCeiling,
): FieldAudienceCeiling {
  return AUDIENCE_RANK[requested] < AUDIENCE_RANK[maxAudience] ? maxAudience : requested;
}

function effectiveThreshold(
  def: FieldDefinition,
  overrides?: FieldOverrides,
): FieldAudienceCeiling {
  let threshold = def.defaultAudience;
  const fullKey = `${def.entity}.${def.key}`;
  const override = overrides?.audiences?.[fullKey] ?? overrides?.audiences?.[def.key];
  if (override) {
    threshold = clampToMax(override, def.maxAudience);
  }
  if (
    def.entity === "student_profile" &&
    def.key === "resumeUrl" &&
    !override &&
    overrides?.shareResumeWithMembers === true
  ) {
    threshold = clampToMax("members", def.maxAudience);
  }
  return clampToMax(threshold, def.maxAudience);
}

/** Check whether a single registered field is visible to `audience`. */
export function isFieldAllowed(
  def: FieldDefinition,
  audience: Audience,
  overrides?: FieldOverrides,
): boolean {
  if (audience === "anonymous") {
    return def.maxAudience === "anonymous" && effectiveThreshold(def, overrides) === "anonymous";
  }
  if (audience === "self") {
    if (def.entity === "campus") {
      return AUDIENCE_RANK.members >= AUDIENCE_RANK[effectiveThreshold(def, overrides)];
    }
    return def.selfVisible;
  }
  const threshold = effectiveThreshold(def, overrides);
  return AUDIENCE_RANK[audience] >= AUDIENCE_RANK[threshold];
}

/** Return the allowlisted field keys for `(entity, audience)`. */
export function allowedKeysFor(
  entity: EntityKey,
  audience: Audience,
  overrides?: FieldOverrides,
): readonly string[] {
  return FIELD_REGISTRY[entity]
    .filter((def) => isFieldAllowed(def, audience, overrides))
    .map((def) => def.key);
}

/**
 * Project a row onto the explicit allowlist for `(entity, audience)`. Any key not registered and
 * permitted for `audience` is omitted.
 */
export function project<T extends Record<string, unknown>>(
  row: T,
  entity: EntityKey,
  audience: Audience,
  overrides?: FieldOverrides,
): Partial<T> {
  const allowed = allowedKeysFor(entity, audience, overrides);
  const projected: Record<string, unknown> = {};
  for (const key of allowed) {
    if (Object.hasOwn(row, key) && row[key] !== undefined) {
      projected[key] = row[key];
    }
  }
  return projected as Partial<T>;
}
