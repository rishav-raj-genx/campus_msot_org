"use server";

// HQ global settings (Prompt 7.4; plan.md §11.12 "Global controls", §20, §10.1 item 3). Super Admin
// only (can("settings:configure")), fresh re-authentication for every change (domain, privacy and
// security settings), Zod-validated, and audited as `settings.update` with before and after.
import { z } from "zod";

import { FreshAuthRequiredError, isFreshAuth } from "@campus-msot/core/auth";
import {
  addEmailDomain,
  parseEmailDomainInput,
  setEmailDomainActive,
  updateHqSettings,
  type SettingsPatch,
} from "@campus-msot/core/dal";

import type { FormState } from "@/lib/form-state";
import type { ActionHandlerArgs, PolicyEvalContext, Viewer } from "@campus-msot/core/authz";

import { webAction } from "@/lib/action";
import { checkbox, intField, optionalUuid } from "@/lib/form-schemas";
import { submitForm } from "@/lib/hq-form";
import { requireHqPolicy, type HqPolicyContext } from "@/lib/hq-policy";

const SETTINGS_PATH = "/hq/settings";
const FRESH_AUTH_MINUTES = 15;

type SettingsArgs<S extends z.ZodType> = ActionHandlerArgs<z.output<S>, HqPolicyContext>;

async function settingsPolicy(
  viewer: Viewer,
  _input: unknown,
  ctx: PolicyEvalContext,
): Promise<HqPolicyContext> {
  const policy = await requireHqPolicy(viewer, ctx, {
    action: "settings:configure",
    module: "settings",
  });
  if (!viewer.authenticated || !isFreshAuth(viewer.session, FRESH_AUTH_MINUTES)) {
    throw new FreshAuthRequiredError(FRESH_AUTH_MINUTES);
  }
  return policy;
}

const formOptions = (section: string) => ({
  successPath: () => `${SETTINGS_PATH}?saved=${section}#${section}`,
  reauthNext: SETTINGS_PATH,
});

// ── Email domains ───────────────────────────────────────────────────────────────────────────────

const addDomainSchema = z.object({
  domain: z
    .string({ error: "Enter a domain." })
    .trim()
    .toLowerCase()
    .max(260, "Use at most 253 characters.")
    .superRefine((value, ctx) => {
      const parsed = parseEmailDomainInput(value);
      if (!parsed.ok) ctx.addIssue({ code: "custom", message: parsed.message });
    }),
  kind: z.enum(["student", "staff"], { error: "Choose student or staff." }),
  campusHintId: optionalUuid("Choose a campus from the list."),
});

export const addEmailDomainAction = webAction(
  {
    key: "settings.domain_add",
    module: "settings",
    policy: settingsPolicy,
    audit: {
      action: "settings.update",
      entityType: "allowed_email_domain",
      entityId: ({ result }) => result.id,
      campusId: () => null,
      before: () => null,
      after: ({ result }) => result,
      meta: () => ({ change: "domain_add" }),
    },
  },
  addDomainSchema,
  ({ input, tx }: SettingsArgs<typeof addDomainSchema>) => addEmailDomain(tx, input),
);

export async function addEmailDomainFormAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return submitForm(
    addDomainSchema,
    formData,
    (data) => addEmailDomainAction(data),
    formOptions("domains"),
  );
}

const domainActiveSchema = z.object({
  domainId: z.uuid(),
  active: z.preprocess((v) => v === true || v === "true", z.boolean()),
});

export const setEmailDomainActiveAction = webAction(
  {
    key: "settings.domain_set_active",
    module: "settings",
    policy: settingsPolicy,
    audit: {
      action: "settings.update",
      entityType: "allowed_email_domain",
      entityId: ({ input }) => input.domainId,
      campusId: () => null,
      before: ({ result }) => result.before,
      after: ({ result }) => result.after,
      meta: ({ input }) => ({ change: input.active ? "domain_reactivate" : "domain_deactivate" }),
    },
  },
  domainActiveSchema,
  ({ input, tx }: SettingsArgs<typeof domainActiveSchema>) => setEmailDomainActive(tx, input),
);

export async function setEmailDomainActiveFormAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return submitForm(
    domainActiveSchema,
    formData,
    (data) => setEmailDomainActiveAction(data),
    formOptions("domains"),
  );
}

// ── Typed settings (system_setting) ─────────────────────────────────────────────────────────────

function settingsAction<S extends z.ZodType>(
  key: string,
  schema: S,
  toPatch: (input: z.output<S>) => SettingsPatch,
) {
  return webAction(
    {
      key,
      module: "settings",
      policy: settingsPolicy,
      audit: {
        action: "settings.update",
        entityType: "system_setting",
        entityId: ({ result }) => result.keys.join(","),
        campusId: () => null,
        before: ({ result }) => result.before,
        after: ({ result }) => result.after,
      },
    },
    schema,
    ({ input, tx, policy }: SettingsArgs<S>) =>
      updateHqSettings(tx, { actorUserId: policy.actorUserId, patch: toPatch(input) }),
  );
}

const accessSchema = z.object({
  crossCampus: checkbox,
  studentScope: z.enum(["cohort", "campus", "all"], {
    error: "Choose cohort, campus or all.",
  }),
});

export const updateAccessSettingsAction = settingsAction(
  "settings.update_access",
  accessSchema,
  (input) => ({
    "directory.crossCampus": input.crossCampus,
    "leaderboard.studentScope": input.studentScope,
  }),
);

export async function updateAccessSettingsFormAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return submitForm(
    accessSchema,
    formData,
    (data) => updateAccessSettingsAction(data),
    formOptions("access"),
  );
}

const stalenessSchema = z.object({
  apiHours: intField(1, 24 * 365, "Enter whole hours between 1 and 8760."),
  manualDays: intField(1, 365, "Enter whole days between 1 and 365."),
});

export const updateStalenessSettingsAction = settingsAction(
  "settings.update_staleness",
  stalenessSchema,
  (input) => ({ "sync.stalenessThresholds": input }),
);

export async function updateStalenessSettingsFormAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return submitForm(
    stalenessSchema,
    formData,
    (data) => updateStalenessSettingsAction(data),
    formOptions("staleness"),
  );
}

const limit = intField(1, 10_000, "Enter a whole number between 1 and 10000.");
const minutes = intField(1, 24 * 60, "Enter whole minutes between 1 and 1440.");

const rateLimitsSchema = z.object({
  loginPerEmailLimit: limit,
  loginPerEmailMinutes: minutes,
  loginPerIpLimit: limit,
  loginPerIpMinutes: minutes,
  activationPerEmailLimit: limit,
  activationPerEmailMinutes: minutes,
  activationPerIpLimit: limit,
  activationPerIpMinutes: minutes,
  resetPerEmailLimit: limit,
  resetPerEmailMinutes: minutes,
  rollNumberAttemptsPerToken: intField(1, 100, "Enter a whole number between 1 and 100."),
});

export const updateRateLimitSettingsAction = settingsAction(
  "settings.update_rate_limits",
  rateLimitsSchema,
  (i) => ({
    "rateLimits.auth": {
      loginPerEmail: { limit: i.loginPerEmailLimit, windowMinutes: i.loginPerEmailMinutes },
      loginPerIp: { limit: i.loginPerIpLimit, windowMinutes: i.loginPerIpMinutes },
      activationPerEmail: {
        limit: i.activationPerEmailLimit,
        windowMinutes: i.activationPerEmailMinutes,
      },
      activationPerIp: { limit: i.activationPerIpLimit, windowMinutes: i.activationPerIpMinutes },
      resetPerEmail: { limit: i.resetPerEmailLimit, windowMinutes: i.resetPerEmailMinutes },
      rollNumberAttemptsPerToken: i.rollNumberAttemptsPerToken,
    },
  }),
);

export async function updateRateLimitSettingsFormAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return submitForm(
    rateLimitsSchema,
    formData,
    (data) => updateRateLimitSettingsAction(data),
    formOptions("rate-limits"),
  );
}

const securitySchema = z.object({ requireMfaForCampusAdmins: checkbox });

export const updateSecuritySettingsAction = settingsAction(
  "settings.update_security",
  securitySchema,
  (input) => ({ "security.requireMfaForCampusAdmins": input.requireMfaForCampusAdmins }),
);

export async function updateSecuritySettingsFormAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return submitForm(
    securitySchema,
    formData,
    (data) => updateSecuritySettingsAction(data),
    formOptions("security"),
  );
}
