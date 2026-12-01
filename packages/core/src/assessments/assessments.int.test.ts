import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { schema, type Executor } from "@campus-msot/db";
import { expectPgError, withRollback } from "@campus-msot/db/test-harness";

import { scopeFor, type Viewer } from "../authz";
import { seedAuthzFixtures } from "../authz/testing";
import {
  createAssessmentImportContract,
  runDryRunImport,
  confirmImportJob,
  getImportJob,
  uploadAssessmentImportAction,
  confirmAssessmentImportAction,
} from "../imports";
import { clearStudentRecomputes, queuedStudentRecomputes } from "../scoring/test-queue";
import { bootstrapSettings, setSetting } from "../settings";
import {
  configureAssessmentAction,
  getAssessmentGrid,
  getAssessmentHistory,
  getLatestAssessment,
  normaliseAssessment,
  saveAssessmentGridAction,
} from "./index";

const deps = (db: Executor, viewer: Viewer) => ({ db, getViewer: () => Promise.resolve(viewer) });
async function setup(db: Executor) {
  const world = await seedAuthzFixtures(db);
  await bootstrapSettings(db);
  const [type] = await db
    .select()
    .from(schema.assessmentType)
    .where(eq(schema.assessmentType.code, "aptitude"));
  if (!type) throw new Error("Missing type");
  const context = {
    campusId: world.campuses.G.id,
    batchId: world.batches.G1.id,
    assessmentTypeId: type.id,
    assessedOn: "2026-11-29",
  };
  const studentId = world.fixtures.stuG1.studentId!;
  const scope = await scopeFor(world.fixtures.sa.viewer, "assessments", "write", { db });
  const sa = deps(db, world.fixtures.sa.viewer);
  const input = { context, rows: [{ studentId, score: 25 }] };
  return { ...world, context, type, studentId, scope, sa, input };
}
describe("Phase 15.4 assessment records", () => {
  it("rejects invalid import rows, stale maxima and stale authentication before applying", () =>
    withRollback(async (db) => {
      const f = await setup(db);
      const contract = createAssessmentImportContract({ batchId: f.context.batchId });
      const roll = f.fixtures.stuG1.viewer.student!.rollNo;
      const actorUserId = f.fixtures.sa.viewer.userId!;
      const preview = (csv: string) =>
        runDryRunImport(
          f.scope,
          contract,
          {
            campusId: f.context.campusId,
            actorUserId,
            fileName: "scores.csv",
            bytes: `roll_no,assessment_code,assessed_on,score\n${csv}`,
          },
          db,
        );
      for (const csv of [
        `${roll},aptitude,2026-11-29,51\n`,
        `${roll},aptitude,2026-02-30,20\n`,
        `${roll},unknown,2026-11-29,20\n`,
        `${roll},aptitude,2026-11-29,1.001\n`,
        `${roll},aptitude,2026-11-29,20\n${roll},aptitude,2026-11-29,25\n`,
      ]) {
        const job = await preview(csv);
        expect(job.summary.rejectCount).toBeGreaterThan(0);
        await expect(
          confirmImportJob(f.scope, contract, { jobId: job.job.id, actorUserId }, db),
        ).rejects.toBeDefined();
      }
      const job = await preview(`${roll},aptitude,2026-11-29,20\n`);
      const viewer = f.fixtures.sa.viewer;
      if (!viewer.authenticated) throw new Error("Missing authenticated fixture");
      const stale = deps(db, {
        ...viewer,
        session: { ...viewer.session, createdAt: new Date(0), reauthAt: null },
      });
      await expect(
        confirmAssessmentImportAction({ jobId: job.job.id }, stale),
      ).rejects.toMatchObject({ name: "FreshAuthRequiredError" });
      await expect(saveAssessmentGridAction(f.input, stale)).rejects.toMatchObject({
        name: "FreshAuthRequiredError",
      });
      await configureAssessmentAction(
        { assessmentTypeId: f.type.id, maxScore: 100, campusAdminEntry: true },
        f.sa,
      );
      expect(
        (await confirmImportJob(f.scope, contract, { jobId: job.job.id, actorUserId }, db)).outcome,
      ).toBe("failed");
      expect(await getAssessmentHistory(f.scope, f.studentId, db)).toHaveLength(0);
    }));
  it("AC-RDY-07: same-day upsert, date history/latest, frozen maxima and per-change/delete audit", () =>
    withRollback(async (db) => {
      const f = await setup(db);
      await saveAssessmentGridAction(f.input, f.sa);
      expect(await queuedStudentRecomputes(db, f.studentId)).toBe(1);
      await saveAssessmentGridAction(
        { ...f.input, rows: [{ studentId: f.studentId, score: 30 }] },
        f.sa,
      );
      expect(await getAssessmentHistory(f.scope, f.studentId, db)).toHaveLength(1);
      await configureAssessmentAction(
        { assessmentTypeId: f.type.id, maxScore: 100, campusAdminEntry: true },
        f.sa,
      );
      await saveAssessmentGridAction(
        { ...f.input, rows: [{ studentId: f.studentId, score: 40 }] },
        f.sa,
      );
      expect(
        normaliseAssessment(
          40,
          Number((await getLatestAssessment(f.scope, f.studentId, f.type.id, db))!.maxScoreAtEntry),
        ),
      ).toBe(80);
      await saveAssessmentGridAction(
        {
          context: { ...f.context, assessedOn: "2026-11-30" },
          rows: [{ studentId: f.studentId, score: 60 }],
        },
        f.sa,
      );
      await saveAssessmentGridAction(
        { ...f.input, rows: [{ studentId: f.studentId, score: 45 }] },
        f.sa,
      );
      const latest = await getLatestAssessment(f.scope, f.studentId, f.type.id, db);
      expect(latest).toMatchObject({
        assessedOn: "2026-11-30",
        score: "60.00",
        maxScoreAtEntry: "100.00",
      });
      expect(normaliseAssessment(Number(latest!.score), Number(latest!.maxScoreAtEntry))).toBe(60);
      expect(await getAssessmentHistory(f.scope, f.studentId, db)).toHaveLength(2);
      await clearStudentRecomputes(db, f.studentId);
      await saveAssessmentGridAction(
        { ...f.input, rows: [{ studentId: f.studentId, score: null }] },
        f.sa,
      );
      expect(await queuedStudentRecomputes(db, f.studentId)).toBe(1);
      const audits = await db
        .select()
        .from(schema.auditLog)
        .where(
          and(
            eq(schema.auditLog.entityType, "assessment_score"),
            eq(schema.auditLog.entityId, f.studentId),
          ),
        );
      expect(audits.filter((a) => a.action === "assessment.upsert")).toHaveLength(5);
      expect(audits.filter((a) => a.action === "assessment.delete")).toHaveLength(1);
    }));
  it("traces a campus-admin aptitude upsert by day and history", () =>
    withRollback(async (db) => {
      const f = await setup(db);
      const campusAdmin = deps(db, f.fixtures.caG.viewer);
      const scope = await scopeFor(f.fixtures.caG.viewer, "assessments", "write", { db });
      await saveAssessmentGridAction(f.input, campusAdmin);
      await saveAssessmentGridAction(
        { ...f.input, rows: [{ studentId: f.studentId, score: 30 }] },
        campusAdmin,
      );
      expect(await getAssessmentHistory(scope, f.studentId, db)).toHaveLength(1);
      await saveAssessmentGridAction(
        {
          context: { ...f.context, assessedOn: "2026-11-30" },
          rows: [{ studentId: f.studentId, score: 35 }],
        },
        campusAdmin,
      );
      expect(await getAssessmentHistory(scope, f.studentId, db)).toHaveLength(2);
      expect(await getLatestAssessment(scope, f.studentId, f.type.id, db)).toMatchObject({
        assessedOn: "2026-11-30",
        score: "35.00",
      });
    }));
  it("validates atomically, including direct database range and unique checks", () =>
    withRollback(async (db) => {
      const f = await setup(db);
      await expect(
        saveAssessmentGridAction(
          {
            ...f.input,
            rows: [...f.input.rows, { studentId: f.fixtures.stuG2.studentId, score: 51 }],
          },
          f.sa,
        ),
      ).rejects.toMatchObject({ status: 422 });
      expect(await getAssessmentHistory(f.scope, f.studentId, db)).toHaveLength(0);
      for (const score of [-1, 1.001, Infinity])
        await expect(
          saveAssessmentGridAction({ ...f.input, rows: [{ studentId: f.studentId, score }] }, f.sa),
        ).rejects.toMatchObject({ status: 422 });
      await saveAssessmentGridAction(f.input, f.sa);
      const [saved] = await getAssessmentHistory(f.scope, f.studentId, db);
      if (!saved) throw new Error("Missing row");
      await expectPgError(
        db,
        (sp) => sp.insert(schema.assessmentScore).values({ ...saved, id: undefined }),
        { code: "23505" },
      );
      await expectPgError(
        db,
        (sp) =>
          sp
            .update(schema.assessmentScore)
            .set({ score: "51" })
            .where(eq(schema.assessmentScore.id, saved.id)),
        { code: "23514" },
      );
    }));
  it("enforces campus scope, student/anonymous denials, and setting at every DAL/action", () =>
    withRollback(async (db) => {
      const f = await setup(db);
      for (const id of ["anon", "stuG1", "caJ"] as const)
        await expect(
          saveAssessmentGridAction(f.input, deps(db, f.fixtures[id].viewer)),
        ).rejects.toMatchObject({ status: id === "caJ" ? 404 : id === "anon" ? 401 : 403 });
      const ca = deps(db, f.fixtures.caG.viewer);
      await saveAssessmentGridAction(f.input, ca);
      await expect(
        configureAssessmentAction(
          { assessmentTypeId: f.type.id, maxScore: 80, campusAdminEntry: true },
          ca,
        ),
      ).rejects.toMatchObject({ status: 403 });
      await setSetting(db, "assessments.campusAdminEntry", false);
      await expect(saveAssessmentGridAction(f.input, ca)).rejects.toMatchObject({ status: 404 });
      const scope = await scopeFor(f.fixtures.caG.viewer, "assessments", "write", { db });
      await expect(getAssessmentGrid(scope, f.context, db)).rejects.toMatchObject({ status: 404 });
      await expect(getAssessmentHistory(scope, f.studentId, db)).rejects.toMatchObject({
        status: 404,
      });
      await expect(saveAssessmentGridAction(f.input, f.sa)).resolves.toEqual({ changed: 0 });
    }));
  it("imports preview diffs, updates by day, rolls back every row/audit on apply failure, and gates reports", () =>
    withRollback(async (db) => {
      const f = await setup(db);
      const contract = createAssessmentImportContract({ batchId: f.context.batchId });
      const roll = f.fixtures.stuG1.viewer.student!.rollNo;
      const bytes = `roll_no,assessment_code,assessed_on,score\n${roll},aptitude,2026-11-29,20\n${roll},aptitude,2026-11-30,30\n`;
      const dry = await runDryRunImport(
        f.scope,
        contract,
        {
          campusId: f.context.campusId,
          actorUserId: f.fixtures.sa.viewer.userId!,
          fileName: "scores.csv",
          bytes,
        },
        db,
      );
      expect(dry.summary.rejectCount).toBe(0);
      expect(dry.plannedRows[0]!.diff[0]).toMatchObject({ before: null, after: "20.00" });
      const failed = await confirmImportJob(
        f.scope,
        contract,
        {
          jobId: dry.job.id,
          actorUserId: f.fixtures.sa.viewer.userId!,
          hooks: {
            afterRow: () => {
              throw new Error("Injected failure");
            },
          },
        },
        db,
      );
      expect(failed.outcome).toBe("failed");
      expect(await getAssessmentHistory(f.scope, f.studentId, db)).toHaveLength(0);
      expect(
        await db
          .select()
          .from(schema.auditLog)
          .where(eq(schema.auditLog.entityType, "assessment_score")),
      ).toHaveLength(0);
      const ca = deps(db, f.fixtures.caG.viewer);
      const upload = {
        campusId: f.context.campusId,
        options: { batchId: f.context.batchId },
        fileName: "scores.csv",
        bytes: new TextEncoder().encode(bytes),
      };
      for (const id of ["anon", "stuG1", "caJ"] as const)
        await expect(
          uploadAssessmentImportAction(upload, deps(db, f.fixtures[id].viewer)),
        ).rejects.toBeDefined();
      const job = await uploadAssessmentImportAction(upload, ca);
      for (const id of ["anon", "stuG1", "caJ"] as const)
        await expect(
          confirmAssessmentImportAction(job, deps(db, f.fixtures[id].viewer)),
        ).rejects.toBeDefined();
      await setSetting(db, "assessments.campusAdminEntry", false);
      await expect(uploadAssessmentImportAction(upload, ca)).rejects.toMatchObject({ status: 404 });
      await expect(confirmAssessmentImportAction(job, ca)).rejects.toMatchObject({ status: 404 });
      await expect(
        getImportJob(
          await scopeFor(f.fixtures.caG.viewer, "imports", "read", { db }),
          job.jobId,
          db,
        ),
      ).rejects.toMatchObject({ status: 404 });
      await setSetting(db, "assessments.campusAdminEntry", true);
      expect((await confirmAssessmentImportAction(job, ca)).outcome).toBe("applied");
      expect(await queuedStudentRecomputes(db, f.studentId)).toBe(1);
      expect(await getAssessmentHistory(f.scope, f.studentId, db)).toHaveLength(2);
      expect(
        await db
          .select()
          .from(schema.auditLog)
          .where(eq(schema.auditLog.entityType, "assessment_score")),
      ).toHaveLength(2);
    }));
  it("bootstraps nine default maxima without overwriting HQ changes", () =>
    withRollback(async (db) => {
      const f = await setup(db);
      const types = await db.select().from(schema.assessmentType);
      expect(Object.fromEntries(types.map((t) => [t.code, Number(t.maxScore)]))).toEqual({
        aptitude: 50,
        mock_interview: 10,
        group_discussion: 10,
        dsa: 100,
        os: 40,
        dbms: 40,
        cn: 40,
        oop: 40,
        system_design: 10,
      });
      await configureAssessmentAction(
        { assessmentTypeId: f.type.id, maxScore: 80, campusAdminEntry: false },
        f.sa,
      );
      const [configurationAudit] = await db
        .select({ before: schema.auditLog.before, after: schema.auditLog.after })
        .from(schema.auditLog)
        .where(
          and(
            eq(schema.auditLog.action, "assessment.configure"),
            eq(schema.auditLog.entityId, f.type.id),
          ),
        );
      expect(configurationAudit).toMatchObject({
        before: { maxScore: "50.00", campusAdminEntry: true },
        after: { maxScore: "80.00", campusAdminEntry: false },
      });
      await bootstrapSettings(db);
      expect(
        (
          await db
            .select()
            .from(schema.assessmentType)
            .where(eq(schema.assessmentType.id, f.type.id))
        )[0]!.maxScore,
      ).toBe("80.00");
    }));
});
