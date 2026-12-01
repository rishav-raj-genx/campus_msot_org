import { describe, expect, it } from "vitest";

import {
  DEFAULT_SCORING_CONFIG_V1,
  computeReadiness,
  scoringAsOfDate,
  scoringConfigSchema,
  type ScoringConfig,
  type ScoringInputs,
} from "./index";

function inputs(overrides: Partial<ScoringInputs> = {}): ScoringInputs {
  return {
    asOf: "2026-12-01",
    year: 2,
    cgpa: null,
    mstUtRecords: [],
    activeBacklogs: 0,
    leetcode: { easy: 0, medium: 0, hard: 0, state: "unlinked" },
    gfg: { solved: 0, state: "unlinked" },
    platformRatings: {},
    assessments: {},
    projects: [],
    github: { state: "unlinked" },
    contributions365d: 0,
    mergedExternalVerified: 0,
    verifiedOssPrograms: [],
    verifiedHackathons: [],
    ...overrides,
  };
}

function config(mutator?: (value: ScoringConfig) => void): ScoringConfig {
  const result = structuredClone(DEFAULT_SCORING_CONFIG_V1);
  mutator?.(result);
  return scoringConfigSchema.parse(result);
}

describe("computeReadiness", () => {
  it("uses the IST calendar date for the scheduled 02:30 recompute", () => {
    expect(scoringAsOfDate(new Date("2026-12-01T21:00:00.000Z"))).toBe("2026-12-02");
    expect(scoringAsOfDate(new Date("2026-12-01T01:00:00.000Z"))).toBe("2026-12-01");
  });

  it("limits assessment next-step gains to the affected component", () => {
    const result = computeReadiness(inputs(), DEFAULT_SCORING_CONFIG_V1);
    expect(
      result.explanation.nextSteps.find((step) => step.key === "dsa-assessment")?.potentialGain,
    ).toBe(4);
    expect(
      result.explanation.nextSteps.find((step) => step.key === "dbms-assessment")?.potentialGain,
    ).toBe(2.6);
  });
  it("RDY-GOLD-01 exactly matches the documented worked example", () => {
    const result = computeReadiness(
      inputs({
        cgpa: 8,
        mstUtRecords: [{ score: 75, maxAtEntry: 100 }],
        activeBacklogs: 1,
        leetcode: { easy: 120, medium: 80, hard: 10, state: "manual_verified" },
        platformRatings: {
          leetcode: { current: 1620, max: 1620, state: "manual_verified" },
          codeforces: { current: 1100, max: 1100, state: "api_ok" },
        },
        assessments: {
          dsa: { score: 64, maxAtEntry: 100 },
          os: { score: 30, maxAtEntry: 40 },
          dbms: { score: 28, maxAtEntry: 40 },
          oop: { score: 34, maxAtEntry: 40 },
          system_design: { score: 6, maxAtEntry: 10 },
          aptitude: { score: 38, maxAtEntry: 50 },
          mock_interview: { score: 7, maxAtEntry: 10 },
          group_discussion: { score: 8, maxAtEntry: 10 },
        },
        projects: [
          { mentorRating: 4, liveLinkOk: true, realUsersConfirmed: true },
          { mentorRating: 3, liveLinkOk: true, realUsersConfirmed: false },
        ],
        github: { state: "api_ok" },
        contributions365d: 180,
        mergedExternalVerified: 2,
        verifiedHackathons: [
          { level: "national", result: "finalist" },
          { level: "college", result: "winner" },
        ],
      }),
      DEFAULT_SCORING_CONFIG_V1,
    );

    expect(Object.values(result.areas).map((area) => area.display)).toEqual([
      10.8, 12.6, 10.3, 8.7, 4, 7.5, 7.4,
    ]);
    expect(result).toMatchObject({ total: 61.3, category: "Almost" });
  });

  it("uses MST/UT fully for Year 1 with no CGPA", () => {
    const result = computeReadiness(
      inputs({ year: 1, mstUtRecords: [{ score: 8, maxAtEntry: 10 }] }),
      DEFAULT_SCORING_CONFIG_V1,
    );
    expect(result.areas.academics.display).toBe(12);
    expect(result.areas.academics.explanation.missingReasons).not.toContain("CGPA not entered");
  });

  it("floors an academic score at zero after backlog penalties", () => {
    const result = computeReadiness(
      inputs({ cgpa: 1, activeBacklogs: 99 }),
      DEFAULT_SCORING_CONFIG_V1,
    );
    expect(result.areas.academics.display).toBe(0);
  });

  it("reports every missing scoring input as zero with a concrete reason", () => {
    const result = computeReadiness(inputs(), DEFAULT_SCORING_CONFIG_V1);
    expect(Object.values(result.areas).map((area) => area.display)).toEqual([0, 0, 0, 0, 0, 0, 0]);
    expect(result.explanation.areas.academics.missingReasons).toEqual([
      "CGPA not entered",
      "No MST/UT records",
    ]);
    expect(result.explanation.areas.dsa.missingReasons).toContain("Take the DSA assessment");
    expect(result.explanation.areas.csFundamentals.missingReasons).toEqual(
      expect.arrayContaining([
        "No OS test yet",
        "No DBMS test yet",
        "No CN test yet",
        "No OOP test yet",
        "No System Design test yet",
      ]),
    );
    expect(result.explanation.areas.communicationAptitude.missingReasons).toHaveLength(3);
  });

  it("applies the verified GSoC override over PR count", () => {
    const result = computeReadiness(
      inputs({ mergedExternalVerified: 0, verifiedOssPrograms: ["gsoc"] }),
      DEFAULT_SCORING_CONFIG_V1,
    );
    expect(result.areas.openSource.display).toBe(10);
  });

  it("uses configured weights, rather than hard-coded area maxima", () => {
    const changed = config((value) => {
      value.weights.academics = 30;
      value.weights.dsa = 5;
      value.weights.projectsGithub = 15;
      value.weights.csFundamentals = 15;
      value.weights.openSource = 10;
      value.weights.hackathons = 10;
      value.weights.communicationAptitude = 15;
    });
    const result = computeReadiness(inputs({ cgpa: 10 }), changed);
    expect(result.areas.academics.display).toBe(21);
    expect(result.areas.academics.max).toBe(30);
  });

  it.each([
    [49.9, "Needs Work"],
    [50, "Almost"],
    [69.9, "Almost"],
    [70, "Ready"],
  ] as const)("uses exact category boundary %s", (target, category) => {
    const boundaryConfig = config((value) => {
      value.weights.academics = 100;
      value.weights.dsa = 0;
      value.weights.projectsGithub = 0;
      value.weights.csFundamentals = 0;
      value.weights.openSource = 0;
      value.weights.hackathons = 0;
      value.weights.communicationAptitude = 0;
      value.academics.cgpaShare = 1;
      value.academics.mstUtShare = 0;
    });
    const result = computeReadiness(inputs({ cgpa: target / 10 }), boundaryConfig);
    expect(result.total).toBe(target);
    expect(result.category).toBe(category);
  });

  it("rounds each area half-up before adding the total", () => {
    const halfConfig = config((value) => {
      value.weights.academics = 100;
      value.weights.dsa = 0;
      value.weights.projectsGithub = 0;
      value.weights.csFundamentals = 0;
      value.weights.openSource = 0;
      value.weights.hackathons = 0;
      value.weights.communicationAptitude = 0;
      value.academics.cgpaShare = 1;
      value.academics.mstUtShare = 0;
    });
    expect(computeReadiness(inputs({ cgpa: 0.005 }), halfConfig).areas.academics.display).toBe(0.1);
  });

  it("validates config totals, shares, bands, thresholds and maxima", () => {
    const invalidWeights = structuredClone(DEFAULT_SCORING_CONFIG_V1);
    invalidWeights.weights.academics = 14;
    expect(scoringConfigSchema.safeParse(invalidWeights).success).toBe(false);
    const invalidShares = structuredClone(DEFAULT_SCORING_CONFIG_V1);
    invalidShares.dsa.problemShare = 0.6;
    expect(scoringConfigSchema.safeParse(invalidShares).success).toBe(false);
    const invalidBand = structuredClone(DEFAULT_SCORING_CONFIG_V1);
    invalidBand.dsa.ratingBands.leetcode = [1850, 1500];
    expect(scoringConfigSchema.safeParse(invalidBand).success).toBe(false);
    const invalidThresholds = structuredClone(DEFAULT_SCORING_CONFIG_V1);
    invalidThresholds.thresholds.ready = 50;
    expect(scoringConfigSchema.safeParse(invalidThresholds).success).toBe(false);
    const invalidMaximum = structuredClone(DEFAULT_SCORING_CONFIG_V1);
    invalidMaximum.assessmentMax.dbms = 0;
    expect(scoringConfigSchema.safeParse(invalidMaximum).success).toBe(false);
  });

  it("keeps areas and total bounded and is deterministic across generated valid inputs", () => {
    for (let seed = 0; seed < 100; seed += 1) {
      const generated = inputs({
        cgpa: seed % 3 === 0 ? null : (seed * 7) % 15,
        activeBacklogs: seed % 11,
        leetcode: {
          easy: seed * 100,
          medium: seed * 20,
          hard: seed,
          state: seed % 2 === 0 ? "manual_verified" : "manual_pending",
        },
        github: { state: "api_ok" },
        mergedExternalVerified: seed,
      });
      const first = computeReadiness(generated, DEFAULT_SCORING_CONFIG_V1);
      const second = computeReadiness(structuredClone(generated), DEFAULT_SCORING_CONFIG_V1);
      expect(second).toEqual(first);
      for (const area of Object.values(first.areas)) {
        expect(area.display).toBeGreaterThanOrEqual(0);
        expect(area.display).toBeLessThanOrEqual(area.max);
      }
      expect(first.total).toBeGreaterThanOrEqual(0);
      expect(first.total).toBeLessThanOrEqual(100);
    }
  });
});
