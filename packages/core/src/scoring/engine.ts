import type { ScoringConfig } from "./config";
import type {
  AreaExplanation,
  AreaScore,
  AssessmentInput,
  AssessmentType,
  ExplanationComponent,
  NextStep,
  ReadinessArea,
  ScoreResult,
  ScoringInputs,
  SourceState,
} from "./types";

const AREAS: readonly ReadinessArea[] = [
  "academics",
  "dsa",
  "projectsGithub",
  "csFundamentals",
  "openSource",
  "hackathons",
  "communicationAptitude",
];

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}
function nonNegative(value: number): number {
  return Number.isFinite(value) ? Math.max(0, value) : 0;
}
function roundTenthsHalfUp(value: number): number {
  return Math.floor(value * 10 + 0.5000000001);
}
function display(tenths: number): number {
  return tenths / 10;
}
function trusted(state: SourceState): boolean {
  return state === "api_ok" || state === "api_stale" || state === "manual_verified";
}
function normalise(record: AssessmentInput | undefined): number {
  return record === undefined
    ? 0
    : clamp01(nonNegative(record.score) / nonNegative(record.maxAtEntry));
}

function component(
  key: string,
  raw: number | string | null,
  normalised: number,
  marks: number,
  maxMarks: number,
  missingReason?: string,
): ExplanationComponent {
  return {
    key,
    raw,
    normalised,
    marks,
    maxMarks,
    ...(missingReason === undefined ? {} : { missingReason }),
  };
}
function area(
  raw: number,
  maximum: number,
  components: readonly ExplanationComponent[],
): AreaScore {
  const tenths = roundTenthsHalfUp(Math.min(maximum, Math.max(0, raw)));
  const missingReasons = components.flatMap((value) =>
    value.missingReason === undefined ? [] : [value.missingReason],
  );
  return {
    tenths,
    display: display(tenths),
    max: maximum,
    explanation: { components, missingReasons },
  };
}

function assessment(
  config: ScoringConfig,
  inputs: ScoringInputs,
  type: AssessmentType,
  maxMarks: number,
  missingLabel: string,
): ExplanationComponent {
  const record = inputs.assessments[type];
  const ratio = normalise(record);
  return component(
    type,
    record === undefined ? null : record.score,
    ratio,
    ratio * maxMarks,
    maxMarks,
    record === undefined ? missingLabel : undefined,
  );
}

function nextSteps(
  config: ScoringConfig,
  scores: Record<ReadinessArea, AreaScore>,
  inputs: ScoringInputs,
): readonly NextStep[] {
  const projectScores = inputs.projects
    .map((project) =>
      clamp01(
        config.projectsGithub.perProject.mentorRating *
          (nonNegative(project.mentorRating) / config.projectsGithub.mentorRatingMax) +
          config.projectsGithub.perProject.liveLink * Number(project.liveLinkOk) +
          config.projectsGithub.perProject.realUsers * Number(project.realUsersConfirmed),
      ),
    )
    .sort((left, right) => right - left)
    .slice(0, config.projectsGithub.bestN);
  const lowestTopProject =
    projectScores.length < config.projectsGithub.bestN
      ? 0
      : projectScores[projectScores.length - 1]!;
  const rules: readonly {
    key: string;
    area: ReadinessArea;
    label: string;
    actionability: number;
    gain: number;
  }[] = [
    {
      key: "dsa-assessment",
      area: "dsa",
      label: "Take the DSA assessment",
      actionability: 1,
      gain:
        config.weights.dsa *
        config.dsa.mockShare *
        (1 - normalise(inputs.assessments[config.dsa.mockAssessment])),
    },
    {
      key: "dbms-assessment",
      area: "csFundamentals",
      label: "Take the DBMS assessment",
      actionability: 0.95,
      gain:
        (config.weights.csFundamentals *
          config.csFundamentals.coreShare *
          (1 - normalise(inputs.assessments.dbms))) /
        config.csFundamentals.core.length,
    },
    {
      key: "project",
      area: "projectsGithub",
      label: "Submit a deployed project for review",
      actionability: 0.9,
      gain:
        (config.weights.projectsGithub *
          config.projectsGithub.projectsShare *
          (1 - lowestTopProject)) /
        config.projectsGithub.bestN,
    },
    {
      key: "github",
      area: "openSource",
      label: "Link GitHub and merge qualifying external PRs",
      actionability: 0.85,
      gain: config.weights.openSource - scores.openSource.display,
    },
    {
      key: "communication",
      area: "communicationAptitude",
      label: "Take the aptitude assessment",
      actionability: 0.8,
      gain:
        config.weights.communicationAptitude *
        config.communicationAptitude.aptitude *
        (1 - normalise(inputs.assessments.aptitude)),
    },
    {
      key: "hackathon",
      area: "hackathons",
      label: "Verify an international hackathon win",
      actionability: 0.7,
      gain:
        (config.weights.hackathons *
          config.hackathons.levels.international *
          config.hackathons.results.winner) /
        config.hackathons.pointsForFull,
    },
    {
      key: "academics",
      area: "academics",
      label: "Update CGPA and MST/UT records and clear backlogs",
      actionability: 0.65,
      gain: config.weights.academics - scores.academics.display,
    },
  ];
  return rules
    .map((rule) => {
      const score = scores[rule.area];
      const potentialGain = Math.max(
        0,
        Math.min(score.max - score.display, roundTenthsHalfUp(rule.gain) / 10),
      );
      const { gain: _gain, ...step } = rule;
      return {
        ...step,
        potentialGain,
        priority: (score.max - score.display) * rule.actionability,
      };
    })
    .filter((value) => value.potentialGain > 0)
    .sort((left, right) => right.priority - left.priority || left.key.localeCompare(right.key))
    .slice(0, 3);
}

export function computeReadiness(inputs: ScoringInputs, config: ScoringConfig): ScoreResult {
  const academicsWeight = config.weights.academics;
  const cgpaRatio =
    inputs.cgpa === null ? 0 : clamp01(nonNegative(inputs.cgpa) / config.academics.cgpaMax);
  const mstRatio =
    inputs.mstUtRecords.length === 0
      ? 0
      : inputs.mstUtRecords.reduce((total, record) => total + normalise(record), 0) /
        inputs.mstUtRecords.length;
  const useMstFully =
    inputs.year === 1 && inputs.cgpa === null && config.academics.year1NoCgpaUsesMstUtFully;
  const academicRaw =
    academicsWeight *
      (useMstFully
        ? mstRatio
        : config.academics.cgpaShare * cgpaRatio + config.academics.mstUtShare * mstRatio) -
    config.academics.backlogPenaltyPerBacklog * nonNegative(inputs.activeBacklogs);
  const academics = area(academicRaw, academicsWeight, [
    component(
      "cgpa",
      inputs.cgpa,
      cgpaRatio,
      academicsWeight * config.academics.cgpaShare * cgpaRatio,
      academicsWeight * config.academics.cgpaShare,
      inputs.cgpa === null && !useMstFully ? "CGPA not entered" : undefined,
    ),
    component(
      "mst_ut",
      inputs.mstUtRecords.length === 0 ? null : "mean",
      mstRatio,
      academicsWeight * (useMstFully ? 1 : config.academics.mstUtShare) * mstRatio,
      academicsWeight * (useMstFully ? 1 : config.academics.mstUtShare),
      inputs.mstUtRecords.length === 0 ? "No MST/UT records" : undefined,
    ),
    component(
      "active_backlogs",
      inputs.activeBacklogs,
      0,
      -config.academics.backlogPenaltyPerBacklog * nonNegative(inputs.activeBacklogs),
      0,
    ),
  ]);

  const verifiedLeetcode = trusted(inputs.leetcode.state);
  const verifiedGfg = trusted(inputs.gfg.state);
  const points =
    (verifiedLeetcode
      ? config.dsa.points.easy * nonNegative(inputs.leetcode.easy) +
        config.dsa.points.medium * nonNegative(inputs.leetcode.medium) +
        config.dsa.points.hard * nonNegative(inputs.leetcode.hard)
      : 0) + (verifiedGfg ? config.dsa.points.gfg * nonNegative(inputs.gfg.solved) : 0);
  const problemRatio = clamp01(points / config.dsa.fullPoints);
  const ratingRatios = (
    Object.entries(inputs.platformRatings) as [
      keyof ScoringConfig["dsa"]["ratingBands"],
      ScoringInputs["platformRatings"]["leetcode"],
    ][]
  ).flatMap(([platform, rating]) => {
    if (rating === undefined || !trusted(rating.state)) return [];
    const [low, high] = config.dsa.ratingBands[platform];
    return [clamp01((nonNegative(rating[config.dsa.ratingField]) - low) / (high - low))];
  });
  const ratingRatio = ratingRatios.length === 0 ? 0 : Math.max(...ratingRatios);
  const mock = assessment(
    config,
    inputs,
    config.dsa.mockAssessment,
    config.weights.dsa * config.dsa.mockShare,
    "Take the DSA assessment",
  );
  const dsa = area(
    config.weights.dsa *
      (config.dsa.problemShare * problemRatio +
        config.dsa.ratingShare * ratingRatio +
        config.dsa.mockShare * mock.normalised),
    config.weights.dsa,
    [
      component(
        "problems",
        points,
        problemRatio,
        config.weights.dsa * config.dsa.problemShare * problemRatio,
        config.weights.dsa * config.dsa.problemShare,
        verifiedLeetcode || verifiedGfg ? undefined : "No verified coding-platform statistics",
      ),
      component(
        "rating",
        ratingRatios.length === 0 ? null : "best",
        ratingRatio,
        config.weights.dsa * config.dsa.ratingShare * ratingRatio,
        config.weights.dsa * config.dsa.ratingShare,
        ratingRatios.length === 0 ? "No verified platform rating" : undefined,
      ),
      mock,
    ],
  );

  const projects = inputs.projects
    .map((project) =>
      clamp01(
        config.projectsGithub.perProject.mentorRating *
          (nonNegative(project.mentorRating) / config.projectsGithub.mentorRatingMax) +
          config.projectsGithub.perProject.liveLink * Number(project.liveLinkOk) +
          config.projectsGithub.perProject.realUsers * Number(project.realUsersConfirmed),
      ),
    )
    .sort((left, right) => right - left)
    .slice(0, config.projectsGithub.bestN);
  const projectRatio =
    projects.reduce((total, value) => total + value, 0) / config.projectsGithub.bestN;
  const contributionInput = trusted(inputs.github.state) ? inputs.contributions365d : 0;
  const contributionRatio = clamp01(
    nonNegative(contributionInput) / config.projectsGithub.contributionsForFull,
  );
  const projectsGithub = area(
    config.weights.projectsGithub *
      (config.projectsGithub.projectsShare * projectRatio +
        config.projectsGithub.githubShare * contributionRatio),
    config.weights.projectsGithub,
    [
      component(
        "projects",
        inputs.projects.length,
        projectRatio,
        config.weights.projectsGithub * config.projectsGithub.projectsShare * projectRatio,
        config.weights.projectsGithub * config.projectsGithub.projectsShare,
        inputs.projects.length < config.projectsGithub.bestN
          ? `Fewer than ${config.projectsGithub.bestN} verified projects`
          : undefined,
      ),
      component(
        "github_contributions",
        trusted(inputs.github.state) ? inputs.contributions365d : null,
        contributionRatio,
        config.weights.projectsGithub * config.projectsGithub.githubShare * contributionRatio,
        config.weights.projectsGithub * config.projectsGithub.githubShare,
        trusted(inputs.github.state) ? undefined : "GitHub not linked or verified",
      ),
    ],
  );

  const coreComponents = config.csFundamentals.core.map((type) =>
    assessment(
      config,
      inputs,
      type,
      (config.weights.csFundamentals * config.csFundamentals.coreShare) /
        config.csFundamentals.core.length,
      `No ${type.toUpperCase()} test yet`,
    ),
  );
  const coreRatio =
    coreComponents.reduce((total, value) => total + value.normalised, 0) / coreComponents.length;
  const systemDesign = assessment(
    config,
    inputs,
    config.csFundamentals.systemDesign,
    config.weights.csFundamentals * config.csFundamentals.systemDesignShare,
    "No System Design test yet",
  );
  const csFundamentals = area(
    config.weights.csFundamentals *
      (config.csFundamentals.coreShare * coreRatio +
        config.csFundamentals.systemDesignShare * systemDesign.normalised),
    config.weights.csFundamentals,
    [...coreComponents, systemDesign],
  );

  const hasProgram = inputs.verifiedOssPrograms.some((program) =>
    config.openSource.programFullMarks.includes(program),
  );
  const ossRatio = hasProgram
    ? 1
    : clamp01(
        nonNegative(inputs.mergedExternalVerified) / config.openSource.mergedExternalPrsForFull,
      );
  const openSource = area(config.weights.openSource * ossRatio, config.weights.openSource, [
    component(
      "oss_program",
      hasProgram ? "full" : null,
      hasProgram ? 1 : 0,
      hasProgram ? config.weights.openSource : 0,
      config.weights.openSource,
    ),
    component(
      "merged_external_verified",
      inputs.mergedExternalVerified,
      hasProgram ? 1 : ossRatio,
      hasProgram ? config.weights.openSource : config.weights.openSource * ossRatio,
      config.weights.openSource,
      hasProgram || inputs.mergedExternalVerified > 0 ? undefined : "Link GitHub",
    ),
  ]);

  const hackathonPoints = inputs.verifiedHackathons.reduce(
    (total, item) =>
      total + config.hackathons.levels[item.level] * config.hackathons.results[item.result],
    0,
  );
  const hackathonRatio = clamp01(hackathonPoints / config.hackathons.pointsForFull);
  const hackathons = area(config.weights.hackathons * hackathonRatio, config.weights.hackathons, [
    component(
      "hackathons",
      hackathonPoints,
      hackathonRatio,
      config.weights.hackathons * hackathonRatio,
      config.weights.hackathons,
      inputs.verifiedHackathons.length === 0 ? "No verified hackathons" : undefined,
    ),
  ]);

  const aptitude = assessment(
    config,
    inputs,
    "aptitude",
    config.weights.communicationAptitude * config.communicationAptitude.aptitude,
    "No Aptitude test yet",
  );
  const mockInterview = assessment(
    config,
    inputs,
    "mock_interview",
    config.weights.communicationAptitude * config.communicationAptitude.mockInterview,
    "No Mock Interview test yet",
  );
  const groupDiscussion = assessment(
    config,
    inputs,
    "group_discussion",
    config.weights.communicationAptitude * config.communicationAptitude.groupDiscussion,
    "No Group Discussion test yet",
  );
  const communicationAptitude = area(
    config.weights.communicationAptitude *
      (config.communicationAptitude.aptitude * aptitude.normalised +
        config.communicationAptitude.mockInterview * mockInterview.normalised +
        config.communicationAptitude.groupDiscussion * groupDiscussion.normalised),
    config.weights.communicationAptitude,
    [aptitude, mockInterview, groupDiscussion],
  );

  const areas = {
    academics,
    dsa,
    projectsGithub,
    csFundamentals,
    openSource,
    hackathons,
    communicationAptitude,
  };
  const totalTenths = AREAS.reduce((total, key) => total + areas[key].tenths, 0);
  const total = display(totalTenths);
  const category =
    total >= config.thresholds.ready
      ? "Ready"
      : total >= config.thresholds.almost
        ? "Almost"
        : "Needs Work";
  return {
    areas,
    totalTenths,
    total,
    category,
    explanation: {
      areas: Object.fromEntries(AREAS.map((key) => [key, areas[key].explanation])) as Record<
        ReadinessArea,
        AreaExplanation
      >,
      nextSteps: nextSteps(config, areas, inputs),
    },
  };
}
