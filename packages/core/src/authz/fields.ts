import type { Audience } from "./types";

export type WorkEntityKey =
  | "work_item"
  | "project"
  | "achievement"
  | "certificate"
  | "hackathon_entry"
  | "oss_evidence"
  | "oss_program"
  | "work_review";
export type EntityKey =
  | "student"
  | "student_profile"
  | "external_account"
  | "campus"
  | "notification"
  | "academic_profile"
  | "semester_result"
  | "internal_assessment"
  | WorkEntityKey;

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
  readonly workStatus?: "draft" | "pending" | "verified" | "rejected" | "correction_pending";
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
const WORK_ENTITIES: ReadonlySet<EntityKey> = new Set([
  "work_item",
  "project",
  "achievement",
  "certificate",
  "hackathon_entry",
  "oss_evidence",
  "oss_program",
  "work_review",
]);

export const FIELD_REGISTRY: Readonly<Record<EntityKey, readonly FieldDefinition[]>> = {
  academic_profile: [
    ...["cgpa", "activeBacklogs", "attendancePct"].map((key) =>
      field("academic_profile", key, "campus_admin_staff", "campus_admin_staff", true),
    ),
    ...["tenthPct", "twelfthPct"].map((key) =>
      field("academic_profile", key, "super_admin", "super_admin", true),
    ),
    ...["studentId", "asOf", "updatedBy", "createdAt", "updatedAt"].map((key) =>
      field("academic_profile", key, "super_admin", "super_admin", true, false),
    ),
  ],
  semester_result: [
    ...["semesterNo", "sgpa", "publishedOn"].map((key) =>
      field("semester_result", key, "super_admin", "super_admin", true),
    ),
    ...["id", "studentId", "sessionId", "updatedBy", "createdAt", "updatedAt"].map((key) =>
      field("semester_result", key, "super_admin", "super_admin", true, false),
    ),
  ],
  internal_assessment: [
    ...["semesterNo", "kind", "sequence", "subject", "score", "maxScore", "heldOn"].map((key) =>
      field("internal_assessment", key, "super_admin", "super_admin", true),
    ),
    ...["id", "studentId", "sessionId", "updatedBy", "createdAt", "updatedAt"].map((key) =>
      field("internal_assessment", key, "super_admin", "super_admin", true, false),
    ),
  ],
  notification: [
    field("notification", "id", "super_admin", "super_admin", false),
    field("notification", "kind", "super_admin", "super_admin", false),
    field("notification", "payload", "super_admin", "super_admin", true),
    field("notification", "readAt", "super_admin", "super_admin", false),
    field("notification", "createdAt", "super_admin", "super_admin", false),
    field("notification", "userId", "super_admin", "super_admin", true, false),
    field("notification", "eventKey", "super_admin", "super_admin", true, false),
    field("notification", "emailSentAt", "super_admin", "super_admin", false, false),
  ],
  work_item: [
    field("work_item", "id", "members", "members", false, true),
    field("work_item", "studentId", "members", "members", false, true),
    field("work_item", "campusId", "members", "members", false, true),
    field("work_item", "kind", "members", "members", false, true),
    field("work_item", "status", "members", "members", false, true),
    field("work_item", "version", "members", "members", false, true),
    field("work_item", "title", "members", "members", false, true),
    field("work_item", "submittedAt", "members", "members", false, true),
    field("work_item", "verifiedAt", "members", "members", false, true),
    field("work_item", "supersedesId", "members", "members", false, true),
    field("work_item", "deletedAt", "members", "members", false, true),
    field("work_item", "archivedAt", "members", "members", false, true),
    field("work_item", "createdAt", "members", "members", false, true),
    field("work_item", "updatedAt", "members", "members", false, true),
  ],
  project: [
    field("project", "workItemId", "members", "members", false, true),
    field("project", "shortDesc", "members", "members", false, true),
    field("project", "longDesc", "members", "members", false, true),
    field("project", "category", "members", "members", false, true),
    field("project", "role", "members", "members", false, true),
    field("project", "techTags", "members", "members", false, true),
    field("project", "liveUrl", "members", "members", false, true),
    field("project", "repoUrl", "members", "members", false, true),
    field("project", "demoVideoUrl", "members", "members", false, true),
    field("project", "hasRealUsers", "members", "members", false, true),
    field("project", "realUsersEvidence", "members", "members", false, true),
    field("project", "team", "members", "members", false, true),
    field("project", "startedOn", "members", "members", false, true),
    field("project", "completedOn", "members", "members", false, true),
  ],
  achievement: [
    field("achievement", "workItemId", "members", "members", false, true),
    field("achievement", "description", "members", "members", false, true),
    field("achievement", "issuer", "members", "members", false, true),
    field("achievement", "eventName", "members", "members", false, true),
    field("achievement", "achievedOn", "members", "members", false, true),
    field("achievement", "resultRank", "members", "members", false, true),
    field("achievement", "category", "members", "members", false, true),
    field("achievement", "proofUrl", "members", "members", false, true),
    field("achievement", "relatedUrl", "members", "members", false, true),
  ],
  certificate: [
    field("certificate", "workItemId", "members", "members", false, true),
    field("certificate", "issuer", "members", "members", false, true),
    field("certificate", "area", "members", "members", false, true),
    field("certificate", "grade", "members", "members", false, true),
    field("certificate", "issuedOn", "members", "members", false, true),
    field("certificate", "credentialId", "members", "members", false, true),
    field("certificate", "verificationUrl", "members", "members", false, true),
  ],
  hackathon_entry: [
    field("hackathon_entry", "workItemId", "members", "members", false, true),
    field("hackathon_entry", "eventName", "members", "members", false, true),
    field("hackathon_entry", "organiser", "members", "members", false, true),
    field("hackathon_entry", "level", "members", "members", false, true),
    field("hackathon_entry", "result", "members", "members", false, true),
    field("hackathon_entry", "eventDate", "members", "members", false, true),
    field("hackathon_entry", "proofUrl", "members", "members", false, true),
    field("hackathon_entry", "projectWorkItemId", "members", "members", false, true),
  ],
  oss_evidence: [
    field("oss_evidence", "workItemId", "members", "members", false, true),
    field("oss_evidence", "prUrl", "members", "members", false, true),
    field("oss_evidence", "forge", "members", "members", false, true),
    field("oss_evidence", "ghPullRequestId", "members", "members", false, true),
  ],
  oss_program: [
    field("oss_program", "workItemId", "members", "members", false, true),
    field("oss_program", "program", "members", "members", false, true),
    field("oss_program", "year", "members", "members", false, true),
    field("oss_program", "org", "members", "members", false, true),
    field("oss_program", "proofUrl", "members", "members", false, true),
  ],
  work_review: [
    field("work_review", "id", "campus_admin_student", "campus_admin_student", false, true),
    field("work_review", "workItemId", "campus_admin_student", "campus_admin_student", false, true),
    field(
      "work_review",
      "itemVersion",
      "campus_admin_student",
      "campus_admin_student",
      false,
      true,
    ),
    field(
      "work_review",
      "reviewerUserId",
      "campus_admin_student",
      "campus_admin_student",
      false,
      false,
    ),
    field("work_review", "decision", "campus_admin_student", "campus_admin_student", false, true),
    field(
      "work_review",
      "mentorRating",
      "campus_admin_student",
      "campus_admin_student",
      true,
      true,
    ),
    field("work_review", "liveLinkOk", "campus_admin_student", "campus_admin_student", false, true),
    field(
      "work_review",
      "realUsersConfirmed",
      "campus_admin_student",
      "campus_admin_student",
      false,
      true,
    ),
    field(
      "work_review",
      "certificateChecked",
      "campus_admin_student",
      "campus_admin_student",
      false,
      true,
    ),
    field(
      "work_review",
      "studentReason",
      "campus_admin_student",
      "campus_admin_student",
      true,
      true,
    ),
    field(
      "work_review",
      "privateNote",
      "campus_admin_student",
      "campus_admin_student",
      true,
      false,
    ),
    field("work_review", "decidedAt", "campus_admin_student", "campus_admin_student", false, true),
  ],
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
  if (
    audience === "members" &&
    WORK_ENTITIES.has(def.entity) &&
    overrides?.workStatus !== "verified"
  )
    return false;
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
