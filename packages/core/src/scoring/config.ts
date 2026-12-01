import { z } from "zod";

const share = z.number().finite().min(0).max(1);
const positive = z.number().finite().positive();
const weight = z.number().finite().min(0).max(100);

const sharesTotalOne = (keys: readonly string[]) => (value: object) => {
  const numeric = value as Record<string, unknown>;
  return (
    Math.abs(
      keys.reduce(
        (total, key) => total + (typeof numeric[key] === "number" ? numeric[key] : 0),
        0,
      ) - 1,
    ) <= 0.0001
  );
};

const assessmentMaxSchema = z.strictObject({
  aptitude: positive,
  mock_interview: positive,
  group_discussion: positive,
  dsa: positive,
  os: positive,
  dbms: positive,
  cn: positive,
  oop: positive,
  system_design: positive,
});

const ratingBandsSchema = z.strictObject({
  leetcode: z.tuple([z.number().finite(), z.number().finite()]),
  codeforces: z.tuple([z.number().finite(), z.number().finite()]),
  codechef: z.tuple([z.number().finite(), z.number().finite()]),
});

export const scoringConfigSchema = z
  .strictObject({
    weights: z
      .strictObject({
        academics: weight,
        dsa: weight,
        projectsGithub: weight,
        csFundamentals: weight,
        openSource: weight,
        hackathons: weight,
        communicationAptitude: weight,
      })
      .refine(
        (value) => Object.values(value).reduce((total, current) => total + current, 0) === 100,
        "Weights must total exactly 100.",
      ),
    academics: z
      .strictObject({
        cgpaShare: share,
        mstUtShare: share,
        cgpaMax: positive,
        year1NoCgpaUsesMstUtFully: z.boolean(),
        backlogPenaltyPerBacklog: z.number().finite().min(0),
        mstUtWindow: z.literal("current_session"),
      })
      .refine(sharesTotalOne(["cgpaShare", "mstUtShare"]), "Academic shares must total 1."),
    dsa: z
      .strictObject({
        problemShare: share,
        ratingShare: share,
        mockShare: share,
        points: z.strictObject({ easy: positive, medium: positive, hard: positive, gfg: positive }),
        fullPoints: positive,
        ratingBands: ratingBandsSchema,
        ratingField: z.enum(["current", "max"]),
        mockAssessment: z.literal("dsa"),
      })
      .refine(
        sharesTotalOne(["problemShare", "ratingShare", "mockShare"]),
        "DSA shares must total 1.",
      )
      .refine(
        (value) => Object.values(value.ratingBands).every(([low, high]) => low < high),
        "Each rating band must have a low value below its high value.",
      ),
    projectsGithub: z
      .strictObject({
        projectsShare: share,
        githubShare: share,
        bestN: z.number().int().positive().max(100),
        perProject: z
          .strictObject({ mentorRating: share, liveLink: share, realUsers: share })
          .refine(
            sharesTotalOne(["mentorRating", "liveLink", "realUsers"]),
            "Per-project shares must total 1.",
          ),
        mentorRatingMax: positive,
        contributionsForFull: positive,
        contributionsWindowDays: z.literal(365),
      })
      .refine(sharesTotalOne(["projectsShare", "githubShare"]), "Project shares must total 1."),
    csFundamentals: z
      .strictObject({
        coreShare: share,
        systemDesignShare: share,
        core: z.tuple([z.literal("os"), z.literal("dbms"), z.literal("cn"), z.literal("oop")]),
        systemDesign: z.literal("system_design"),
      })
      .refine(sharesTotalOne(["coreShare", "systemDesignShare"]), "CS shares must total 1."),
    openSource: z.strictObject({
      mergedExternalPrsForFull: positive,
      programFullMarks: z.array(z.string().trim().min(1).max(100)).min(1).max(100),
    }),
    hackathons: z.strictObject({
      levels: z.strictObject({
        college: positive,
        state: positive,
        national: positive,
        international: positive,
      }),
      results: z.strictObject({ participant: positive, finalist: positive, winner: positive }),
      pointsForFull: positive,
    }),
    communicationAptitude: z
      .strictObject({ aptitude: share, mockInterview: share, groupDiscussion: share })
      .refine(
        sharesTotalOne(["aptitude", "mockInterview", "groupDiscussion"]),
        "Communication shares must total 1.",
      ),
    assessmentMax: assessmentMaxSchema,
    thresholds: z
      .strictObject({
        ready: z.number().finite().min(0).max(100),
        almost: z.number().finite().min(0).max(100),
      })
      .refine(
        (value) => value.ready > value.almost,
        "Ready threshold must exceed Almost threshold.",
      ),
    staleness: z.strictObject({
      apiHours: z.number().finite().positive(),
      manualDays: z.number().finite().positive(),
    }),
  })
  .superRefine((value, context) => {
    const expected = value.assessmentMax[value.dsa.mockAssessment];
    if (!Number.isFinite(expected) || expected <= 0) {
      context.addIssue({
        code: "custom",
        path: ["assessmentMax", value.dsa.mockAssessment],
        message: "Assessment maximum must be positive.",
      });
    }
  });

export type ScoringConfig = z.output<typeof scoringConfigSchema>;

export const DEFAULT_SCORING_CONFIG_V1: ScoringConfig = scoringConfigSchema.parse({
  weights: {
    academics: 15,
    dsa: 20,
    projectsGithub: 20,
    csFundamentals: 15,
    openSource: 10,
    hackathons: 10,
    communicationAptitude: 10,
  },
  academics: {
    cgpaShare: 0.7,
    mstUtShare: 0.3,
    cgpaMax: 10,
    year1NoCgpaUsesMstUtFully: true,
    backlogPenaltyPerBacklog: 1,
    mstUtWindow: "current_session",
  },
  dsa: {
    problemShare: 0.5,
    ratingShare: 0.3,
    mockShare: 0.2,
    points: { easy: 1, medium: 2, hard: 3, gfg: 0.5 },
    fullPoints: 400,
    ratingBands: { leetcode: [1500, 1850], codeforces: [800, 1600], codechef: [1000, 1800] },
    ratingField: "current",
    mockAssessment: "dsa",
  },
  projectsGithub: {
    projectsShare: 0.7,
    githubShare: 0.3,
    bestN: 3,
    perProject: { mentorRating: 0.7, liveLink: 0.15, realUsers: 0.15 },
    mentorRatingMax: 5,
    contributionsForFull: 300,
    contributionsWindowDays: 365,
  },
  csFundamentals: {
    coreShare: 0.7,
    systemDesignShare: 0.3,
    core: ["os", "dbms", "cn", "oop"],
    systemDesign: "system_design",
  },
  openSource: {
    mergedExternalPrsForFull: 5,
    programFullMarks: ["gsoc", "lfx", "outreachy", "mlh_fellowship"],
  },
  hackathons: {
    levels: { college: 1, state: 2, national: 3, international: 4 },
    results: { participant: 1, finalist: 2, winner: 3 },
    pointsForFull: 12,
  },
  communicationAptitude: { aptitude: 0.4, mockInterview: 0.4, groupDiscussion: 0.2 },
  assessmentMax: {
    aptitude: 50,
    mock_interview: 10,
    group_discussion: 10,
    dsa: 100,
    os: 40,
    dbms: 40,
    cn: 40,
    oop: 40,
    system_design: 10,
  },
  thresholds: { ready: 70, almost: 50 },
  staleness: { apiHours: 72, manualDays: 45 },
});
