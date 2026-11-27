// @campus-msot/core/auth: authentication (plan.md §10.1). Authorization is separate (Phase 5).
export {
  ActivationRateLimitError,
  constantTimeEqualNormalized,
  extractEmailDomain,
  isAllowedStudentEmailDomain,
  isStudentActivationTokenValid,
  matchesAllowedEmailDomain,
  normalizeEmail,
  normalizeRollNo,
  requestStudentActivation,
  verifyStudentActivation,
  type RequestStudentActivationInput,
  type RequestStudentActivationResult,
  type VerifyStudentActivationInput,
  type VerifyStudentActivationResult,
} from "./activation";
export {
  BootstrapError,
  bootstrapSuperAdmin,
  completeSetPasswordToken,
  hashOneTimeToken,
  InvalidSetPasswordTokenError,
  isSetPasswordTokenValid,
  type BootstrapSuperAdminOptions,
  type BootstrapSuperAdminResult,
  type CompleteSetPasswordOptions,
} from "./bootstrap";
export {
  consumeReauthAttempt,
  FreshAuthRequiredError,
  isFreshAuth,
  recordSessionReauth,
  requireFreshAuth,
  type FreshAuthTimes,
} from "./fresh-auth";
export {
  AuthConfigError,
  createAuth,
  extractClientIp,
  getAuth,
  hashIpAddress,
  isAuthRateLimitError,
  isInvalidResetTokenError,
  readAuthErrorCode,
  type Auth,
  type CreateAuthOptions,
} from "./instance";
export {
  getActiveGrantsForUser,
  isMfaSatisfied,
  MfaRequiredError,
  recordMfaEnrolled,
  requireMfaSatisfied,
  type ActiveGrant,
  type MfaSubject,
} from "./mfa";
export {
  ACTIVATION_POLICY,
  AUTH_APP_NAME,
  AUTH_RATE_LIMITS,
  DISABLED_AUTH_PATHS,
  FRESH_AUTH_DEFAULT_MIN,
  PASSWORD_POLICY,
  PASSWORD_RESET_POLICY,
  SESSION_COOKIE_NAMES,
  SESSION_POLICY,
  SET_PASSWORD_POLICY,
  TWO_FACTOR_COOKIE_NAMES,
} from "./policy";
export {
  enforceAdminSessionLimits,
  type AdminSessionCheck,
  type GrantState,
  type SessionTimes,
} from "./session-limits";
export {
  getActiveSession,
  listOwnSessions,
  revokeAllSessionsForUser,
  revokeOwnSession,
  revokeSession,
  touchSessionActivity,
  type ActiveSession,
  type OwnSessionSummary,
} from "./sessions";
export { summarizeUserAgent, type UserAgentSummary } from "./user-agent";
