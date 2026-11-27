// @campus-msot/core/auth: authentication (plan.md §10.1). Authorization is separate (Phase 5).
export {
  AuthConfigError,
  createAuth,
  getAuth,
  hashIpAddress,
  type Auth,
  type CreateAuthOptions,
} from "./instance";
export {
  AUTH_APP_NAME,
  DISABLED_AUTH_PATHS,
  PASSWORD_POLICY,
  SESSION_POLICY,
} from "./policy";
export {
  enforceAdminSessionLimits,
  type AdminSessionCheck,
  type GrantState,
  type SessionTimes,
} from "./session-limits";
export { revokeAllSessionsForUser, revokeSession, touchSessionActivity } from "./sessions";
