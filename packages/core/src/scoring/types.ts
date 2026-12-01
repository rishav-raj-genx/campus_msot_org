import type { ScoringConfig } from "./config";

export type AssessmentType = keyof ScoringConfig["assessmentMax"];
export type RatingPlatform = "leetcode" | "codeforces" | "codechef";
export type SourceState =
  "api_ok" | "api_stale" | "manual_verified" | "manual_pending" | "unlinked" | "failed";

export interface AssessmentInput {
  score: number;
  maxAtEntry: number;
}
export interface ProjectInput {
  mentorRating: number;
  liveLinkOk: boolean;
  realUsersConfirmed: boolean;
}
export interface HackathonInput {
  level: "college" | "state" | "national" | "international";
  result: "participant" | "finalist" | "winner";
}

export interface ScoringInputs {
  asOf: string;
  year: number;
  cgpa: number | null;
  mstUtRecords: readonly AssessmentInput[];
  activeBacklogs: number;
  leetcode: { easy: number; medium: number; hard: number; state: SourceState };
  gfg: { solved: number; state: SourceState };
  platformRatings: Partial<
    Record<RatingPlatform, { current: number; max: number; state: SourceState }>
  >;
  assessments: Partial<Record<AssessmentType, AssessmentInput>>;
  projects: readonly ProjectInput[];
  github: { state: SourceState };
  contributions365d: number;
  mergedExternalVerified: number;
  verifiedOssPrograms: readonly string[];
  verifiedHackathons: readonly HackathonInput[];
}

export type ReadinessArea =
  | "academics"
  | "dsa"
  | "projectsGithub"
  | "csFundamentals"
  | "openSource"
  | "hackathons"
  | "communicationAptitude";
export type ReadinessCategory = "Ready" | "Almost" | "Needs Work";

export interface ExplanationComponent {
  key: string;
  raw: number | string | null;
  normalised: number;
  marks: number;
  maxMarks: number;
  missingReason?: string;
}
export interface AreaExplanation {
  components: readonly ExplanationComponent[];
  missingReasons: readonly string[];
}
export interface NextStep {
  key: string;
  label: string;
  potentialGain: number;
  actionability: number;
  priority: number;
}
export interface AreaScore {
  tenths: number;
  display: number;
  max: number;
  explanation: AreaExplanation;
}
export interface ScoreResult {
  areas: Record<ReadinessArea, AreaScore>;
  totalTenths: number;
  total: number;
  category: ReadinessCategory;
  explanation: { areas: Record<ReadinessArea, AreaExplanation>; nextSteps: readonly NextStep[] };
}
