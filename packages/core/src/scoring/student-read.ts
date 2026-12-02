import { and, avg, desc, eq } from "drizzle-orm";
import { z } from "zod";

import { campusCondition, getDb, schema, type Executor } from "@campus-msot/db";

import { can, ForbiddenError, NotFoundError, type Scope, type Viewer } from "../authz";
import { assertValidScope } from "../dal";

import type { AreaExplanation, NextStep, ReadinessArea, ReadinessCategory } from "./types";

export const READINESS_AREAS = [
  "academics",
  "dsa",
  "projectsGithub",
  "csFundamentals",
  "openSource",
  "hackathons",
  "communicationAptitude",
] as const satisfies readonly ReadinessArea[];

const componentSchema = z.object({
  key: z.string(),
  raw: z.union([z.number(), z.string(), z.null()]),
  normalised: z.number(),
  marks: z.number(),
  maxMarks: z.number(),
  missingReason: z.string().optional(),
});
const areaSchema = z.object({
  components: z.array(componentSchema),
  missingReasons: z.array(z.string()),
});
const explanationSchema = z.object({
  areas: z.object(
    Object.fromEntries(READINESS_AREAS.map((key) => [key, areaSchema])) as Record<
      ReadinessArea,
      typeof areaSchema
    >,
  ),
  nextSteps: z
    .array(
      z.object({
        key: z.string(),
        label: z.string(),
        potentialGain: z.number(),
        actionability: z.number(),
        priority: z.number(),
      }),
    )
    .max(3),
});

export interface StudentAreaView {
  readonly key: ReadinessArea;
  readonly score: number;
  readonly max: number;
  readonly cohortAverage: number | null;
  readonly explanation: AreaExplanation;
}
export interface StudentScoreView {
  readonly total: number;
  readonly category: ReadinessCategory;
  readonly batchRank: number | null;
  readonly batchSize: number | null;
  readonly cohortAverage: number | null;
  readonly computedAt: Date;
  readonly areas: readonly StudentAreaView[];
  readonly nextSteps: readonly NextStep[];
}
export interface AssessmentCoverageView {
  readonly code: string;
  readonly name: string;
  readonly score: number | null;
  readonly maxAtEntry: number | null;
  readonly assessedOn: string | null;
}
export interface StudentReadinessView {
  readonly score: StudentScoreView | null;
  readonly assessments: readonly AssessmentCoverageView[];
}

type CurrentScore = typeof schema.readinessScoreCurrent.$inferSelect;

/** Explicit allowlist: global and campus ranks never enter the student result. */
export function projectStudentScore(
  row: CurrentScore,
  weights: Readonly<Record<ReadinessArea, number>>,
  cohortAverage: number | null,
  areaAverages: Readonly<Partial<Record<ReadinessArea, number>>>,
): StudentScoreView {
  const explanation = explanationSchema.parse(row.explanation);
  const areas = READINESS_AREAS.map((key) => ({
    key,
    score: Number(row[key]),
    max: weights[key],
    cohortAverage: areaAverages[key] ?? null,
    explanation: explanation.areas[key],
  }));
  return {
    total: Number(row.total),
    category: z.enum(["Ready", "Almost", "Needs Work"]).parse(row.category),
    batchRank: row.batchRank,
    batchSize: row.batchSize,
    cohortAverage,
    computedAt: row.computedAt,
    areas,
    nextSteps: explanation.nextSteps,
  };
}

export async function getOwnStudentReadiness(
  viewer: Viewer,
  scope: Scope,
  db: Executor = getDb(),
): Promise<StudentReadinessView> {
  assertValidScope(scope);
  const studentId = scope.ownStudentId;
  if (scope.audience !== "self" || !studentId) throw new NotFoundError();
  const decision = can(viewer, "readiness:read", { studentId });
  if (!decision.allowed) throw new ForbiddenError(decision.message, decision.reason);
  const [owner] = await db
    .select({ campusId: schema.student.campusId, batchId: schema.enrolment.batchId })
    .from(schema.student)
    .innerJoin(
      schema.enrolment,
      and(eq(schema.enrolment.studentId, schema.student.id), eq(schema.enrolment.isActive, true)),
    )
    .where(
      and(
        eq(schema.student.id, studentId),
        eq(schema.student.status, "active"),
        campusCondition(schema.student.campusId, scope.campusIds),
      ),
    )
    .limit(1);
  if (!owner) throw new NotFoundError();

  const [score, types, attempts] = await Promise.all([
    db
      .select()
      .from(schema.readinessScoreCurrent)
      .where(eq(schema.readinessScoreCurrent.studentId, studentId))
      .limit(1),
    db
      .select({
        id: schema.assessmentType.id,
        code: schema.assessmentType.code,
        name: schema.assessmentType.name,
      })
      .from(schema.assessmentType)
      .where(eq(schema.assessmentType.active, true)),
    db
      .select({
        typeId: schema.assessmentScore.assessmentTypeId,
        score: schema.assessmentScore.score,
        max: schema.assessmentScore.maxScoreAtEntry,
        assessedOn: schema.assessmentScore.assessedOn,
      })
      .from(schema.assessmentScore)
      .where(eq(schema.assessmentScore.studentId, studentId))
      .orderBy(desc(schema.assessmentScore.assessedOn), desc(schema.assessmentScore.updatedAt)),
  ]);
  const latest = new Map<string, (typeof attempts)[number]>();
  for (const attempt of attempts) latest.set(attempt.typeId, latest.get(attempt.typeId) ?? attempt);
  const assessments = types.map((type) => {
    const attempt = latest.get(type.id);
    return {
      code: type.code,
      name: type.name,
      score: attempt ? Number(attempt.score) : null,
      maxAtEntry: attempt ? Number(attempt.max) : null,
      assessedOn: attempt?.assessedOn ?? null,
    };
  });
  if (!score[0]) return { score: null, assessments };
  const config = await db
    .select({ config: schema.scoringConfigVersion.config })
    .from(schema.scoringConfigVersion)
    .where(eq(schema.scoringConfigVersion.id, score[0].configVersionId))
    .limit(1);
  if (!config[0]) throw new Error("Scoring configuration for this score is missing.");
  const weights = z
    .object({
      weights: z.object(
        Object.fromEntries(READINESS_AREAS.map((key) => [key, z.number()])) as Record<
          ReadinessArea,
          z.ZodNumber
        >,
      ),
    })
    .parse(config[0].config).weights;
  const [averages] = await db
    .select({
      total: avg(schema.readinessScoreCurrent.total),
      academics: avg(schema.readinessScoreCurrent.academics),
      dsa: avg(schema.readinessScoreCurrent.dsa),
      projectsGithub: avg(schema.readinessScoreCurrent.projectsGithub),
      csFundamentals: avg(schema.readinessScoreCurrent.csFundamentals),
      openSource: avg(schema.readinessScoreCurrent.openSource),
      hackathons: avg(schema.readinessScoreCurrent.hackathons),
      communicationAptitude: avg(schema.readinessScoreCurrent.communicationAptitude),
    })
    .from(schema.readinessScoreCurrent)
    .innerJoin(schema.student, eq(schema.student.id, schema.readinessScoreCurrent.studentId))
    .innerJoin(
      schema.enrolment,
      and(eq(schema.enrolment.studentId, schema.student.id), eq(schema.enrolment.isActive, true)),
    )
    .where(
      and(
        eq(schema.student.campusId, owner.campusId),
        eq(schema.enrolment.batchId, owner.batchId),
        eq(schema.student.status, "active"),
      ),
    );
  const areaAverages = Object.fromEntries(
    READINESS_AREAS.map((key) => [
      key,
      averages?.[key] === null || averages?.[key] === undefined ? undefined : Number(averages[key]),
    ]),
  ) as Partial<Record<ReadinessArea, number>>;
  return {
    score: projectStudentScore(
      score[0],
      weights,
      averages?.total ? Number(averages.total) : null,
      areaAverages,
    ),
    assessments,
  };
}
