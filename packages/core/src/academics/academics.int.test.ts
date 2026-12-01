import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { schema, type Executor } from "@campus-msot/db";
import { expectPgError, withRollback } from "@campus-msot/db/test-harness";

import { scopeFor, type Viewer } from "../authz";
import { seedAuthzFixtures } from "../authz/testing";
import { queuedStudentRecomputes } from "../scoring/test-queue";
import {
  academicHistoryAction,
  getAcademicGrid,
  saveAcademicGridAction,
  type AcademicContext,
} from "./index";

const blank = { tenthPct: "", twelfthPct: "", cgpa: "", activeBacklogs: "0", attendancePct: "" };
const deps = (db: Executor, viewer: Viewer) => ({ db, getViewer: () => Promise.resolve(viewer) });
async function setup(db: Executor) {
  const world = await seedAuthzFixtures(db);
  const [session] = await db
    .insert(schema.academicSession)
    .values({ label: "ACADEMIC TEST", startsOn: "2026-01-01", endsOn: "2026-12-31" })
    .returning();
  if (!session) throw new Error("Missing session");
  const context: AcademicContext = {
    campusId: world.campuses.G.id,
    batchId: world.batches.G1.id,
    sessionId: session.id,
    view: "summary",
    semesterNo: 1,
    kind: "MST",
    sequence: 1,
    subject: "",
  };
  return { ...world, context };
}
describe("HQ academic transactional grid", () => {
  it("saves all views, audits every change, preserves zero, rejects stale saves and deduplicates null subjects", () =>
    withRollback(async (db) => {
      const { fixtures, context } = await setup(db);
      const sa = deps(db, fixtures.sa.viewer);
      const studentId = fixtures.stuG1.studentId!;
      const result = await saveAcademicGridAction(
        {
          context,
          rows: [{ studentId, before: blank, values: { ...blank, cgpa: "8.50", tenthPct: "0" } }],
        },
        sa,
      );
      expect(result.changedCells).toBe(2);
      expect(await queuedStudentRecomputes(db, studentId)).toBe(1);
      const history = await academicHistoryAction({ studentId }, sa);
      expect(history).toHaveLength(2);
      expect(history.map((r) => r.after)).toEqual(
        expect.arrayContaining([{ value: "0" }, { value: "8.5" }]),
      );
      expect(
        history.every(
          (r) =>
            typeof r.meta === "object" &&
            r.meta !== null &&
            "source" in r.meta &&
            r.meta.source === "grid",
        ),
      ).toBe(true);
      await expect(
        saveAcademicGridAction(
          { context, rows: [{ studentId, before: blank, values: { ...blank, cgpa: "9" } }] },
          sa,
        ),
      ).rejects.toMatchObject({ status: 422 });
      await saveAcademicGridAction(
        {
          context: { ...context, view: "semester" },
          rows: [{ studentId, before: { sgpa: "" }, values: { sgpa: "9.25" } }],
        },
        sa,
      );
      const internal = { ...context, view: "internal" as const };
      const values = { score: "0", maxScore: "40", heldOn: "2026-11-30" };
      await saveAcademicGridAction(
        {
          context: internal,
          rows: [{ studentId, before: { score: "", maxScore: "", heldOn: "" }, values }],
        },
        sa,
      );
      await saveAcademicGridAction(
        {
          context: internal,
          rows: [{ studentId, before: values, values: { ...values, score: "32" } }],
        },
        sa,
      );
      expect(await db.select().from(schema.internalAssessment)).toHaveLength(1);
      const scope = await scopeFor(fixtures.sa.viewer, "academics", "read", { db });
      expect(
        (await getAcademicGrid(scope, internal, db)).find((r) => r.studentId === studentId)?.values
          .score,
      ).toBe("32");
    }));
  it("rolls back earlier rows and audits when a later student is outside the batch; invalid cell writes nothing", () =>
    withRollback(async (db) => {
      const { fixtures, context } = await setup(db);
      const sa = deps(db, fixtures.sa.viewer);
      const row = {
        studentId: fixtures.stuG1.studentId!,
        before: blank,
        values: { ...blank, cgpa: "8" },
      };
      await expect(
        saveAcademicGridAction(
          { context, rows: [row, { ...row, studentId: fixtures.stuJ1.studentId! }] },
          sa,
        ),
      ).rejects.toMatchObject({ status: 404 });
      expect(await db.select().from(schema.academicProfile)).toHaveLength(0);
      expect(
        await db
          .select()
          .from(schema.auditLog)
          .where(eq(schema.auditLog.entityType, "academic_cell")),
      ).toHaveLength(0);
      await expect(
        saveAcademicGridAction(
          {
            context,
            rows: [
              row,
              { ...row, studentId: fixtures.stuG2.studentId!, values: { ...blank, cgpa: "11" } },
            ],
          },
          sa,
        ),
      ).rejects.toMatchObject({ status: 422 });
      expect(await db.select().from(schema.academicProfile)).toHaveLength(0);
    }));
  it("denies every non-HQ actor, denies stale authentication, and leaves academic rows unchanged", () =>
    withRollback(async (db) => {
      const { fixtures, context } = await setup(db);
      const studentId = fixtures.stuG1.studentId!;
      for (const id of ["caG", "presG", "caJ", "stuG1", "stuG2", "anon"] as const) {
        const status = id === "anon" ? 401 : 403;
        await expect(
          saveAcademicGridAction(
            { context, rows: [{ studentId, before: blank, values: { ...blank, cgpa: "8" } }] },
            deps(db, fixtures[id].viewer),
          ),
        ).rejects.toMatchObject({ status });
        await expect(
          academicHistoryAction({ studentId }, deps(db, fixtures[id].viewer)),
        ).rejects.toMatchObject({ status });
      }
      const viewer = fixtures.sa.viewer;
      if (!viewer.authenticated) throw new Error("Missing HQ viewer");
      await expect(
        saveAcademicGridAction(
          { context, rows: [{ studentId, before: blank, values: { ...blank, cgpa: "8" } }] },
          deps(db, {
            ...viewer,
            session: { ...viewer.session, createdAt: new Date(0), reauthAt: null },
          }),
        ),
      ).rejects.toMatchObject({ name: "FreshAuthRequiredError" });
      expect(await db.select().from(schema.academicProfile)).toHaveLength(0);
    }));
  it("enforces database constraints independently of Zod", () =>
    withRollback(async (db) => {
      const { fixtures, context } = await setup(db);
      const common = { studentId: fixtures.stuG1.studentId!, updatedBy: fixtures.sa.userId! };
      for (const values of [
        { cgpa: "11" },
        { tenthPct: "101" },
        { twelfthPct: "-1" },
        { attendancePct: "101" },
        { activeBacklogs: -1 },
      ])
        await expectPgError(
          db,
          (tx) => tx.insert(schema.academicProfile).values({ ...common, ...values }),
          { code: "23514" },
        );
      await expectPgError(
        db,
        (tx) =>
          tx
            .insert(schema.semesterResult)
            .values({ ...common, sessionId: context.sessionId, semesterNo: 13, sgpa: "8" }),
        { code: "23514" },
      );
      const internal = {
        ...common,
        sessionId: context.sessionId,
        semesterNo: 1,
        kind: "MST",
        sequence: 1,
        subject: null,
        score: "10",
        maxScore: "40",
        heldOn: "2026-11-30",
      };
      await expectPgError(
        db,
        (tx) => tx.insert(schema.internalAssessment).values({ ...internal, score: "41" }),
        { code: "23514" },
      );
      await db.insert(schema.internalAssessment).values(internal);
      await expectPgError(db, (tx) => tx.insert(schema.internalAssessment).values(internal), {
        code: "23505",
      });
      expect(
        await db
          .select()
          .from(schema.internalAssessment)
          .where(
            and(
              eq(schema.internalAssessment.studentId, common.studentId),
              eq(schema.internalAssessment.score, "10"),
            ),
          ),
      ).toHaveLength(1);
    }));
});
