import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { schema, type Executor } from "@campus-msot/db";
import { withRollback } from "@campus-msot/db/test-harness";

import { configureAssessmentAction } from "../assessments";
import { getRegisteredActions, project, scopeFor, type Viewer } from "../authz";
import { seedAuthzFixtures } from "../authz/testing";
import {
  uploadAcademicImportAction,
  confirmAcademicImportAction,
  runDryRunImport,
  STUDENT_IMPORT_CONTRACT,
} from "../imports";
import { applyAcademicChanges, getAcademicRecord, saveAcademicGridAction } from "./index";

const deps = (db: Executor, viewer: Viewer) => ({ db, getViewer: () => Promise.resolve(viewer) });
async function fixture(db: Executor) {
  const world = await seedAuthzFixtures(db);
  const [session] = await db
    .insert(schema.academicSession)
    .values({ label: "DEMO Academic reads", startsOn: "2026-01-01", endsOn: "2026-12-31" })
    .returning();
  const [type] = await db
    .insert(schema.assessmentType)
    .values({
      code: "demo_enforcement",
      name: "DEMO Enforcement",
      maxScore: "50",
      scoreArea: "communication_aptitude",
    })
    .returning();
  if (!session || !type) throw new Error("Missing fixture");
  const studentId = world.fixtures.stuG1.studentId!;
  const editor = world.fixtures.sa.viewer.userId!;
  await db.insert(schema.academicProfile).values({
    studentId,
    tenthPct: "73",
    twelfthPct: "87",
    cgpa: "8.25",
    activeBacklogs: 2,
    attendancePct: "91",
    updatedBy: editor,
  });
  await db
    .insert(schema.semesterResult)
    .values({ studentId, semesterNo: 1, sessionId: session.id, sgpa: "8.75", updatedBy: editor });
  await db.insert(schema.internalAssessment).values({
    studentId,
    sessionId: session.id,
    semesterNo: 1,
    kind: "MST",
    sequence: 1,
    score: "27",
    maxScore: "40",
    heldOn: "2026-11-30",
    updatedBy: editor,
  });
  return { ...world, session, type, studentId, editor };
}
async function snapshot(db: Executor) {
  return {
    profiles: await db
      .select()
      .from(schema.academicProfile)
      .orderBy(schema.academicProfile.studentId),
    semesters: await db.select().from(schema.semesterResult).orderBy(schema.semesterResult.id),
    internals: await db
      .select()
      .from(schema.internalAssessment)
      .orderBy(schema.internalAssessment.id),
    types: await db.select().from(schema.assessmentType).orderBy(schema.assessmentType.id),
    scores: await db.select().from(schema.assessmentScore).orderBy(schema.assessmentScore.id),
    jobs: await db.select().from(schema.importJob).orderBy(schema.importJob.id),
    rows: await db.select().from(schema.importJobRow).orderBy(schema.importJobRow.id),
  };
}
describe("15.5 academic enforcement", () => {
  it("AC-ROLE-05/AC-RDY-08: every academic and assessment-max action denies both campus titles with 403 and no domain changes", () =>
    withRollback(async (db) => {
      const f = await fixture(db);
      const context = {
        campusId: f.campuses.G.id,
        batchId: f.batches.G1.id,
        sessionId: f.session.id,
        view: "summary",
        semesterNo: 1,
        kind: "MST",
        sequence: 1,
        subject: "",
      };
      const upload = {
        campusId: f.campuses.G.id,
        options: { batchId: f.batches.G1.id, sessionId: f.session.id, variant: "summary" },
        fileName: "academic.csv",
        bytes: new TextEncoder().encode(
          `roll_no,tenth_pct,twelfth_pct,cgpa,active_backlogs,attendance_pct\n${f.fixtures.stuG1.viewer.student!.rollNo},73,87,9,2,91\n`,
        ),
      };
      const job = await uploadAcademicImportAction(upload, deps(db, f.fixtures.sa.viewer));
      const input = {
        context,
        rows: [
          {
            studentId: f.studentId,
            before: {
              tenthPct: "73",
              twelfthPct: "87",
              cgpa: "8.25",
              activeBacklogs: "2",
              attendancePct: "91",
            },
            values: {
              tenthPct: "73",
              twelfthPct: "87",
              cgpa: "9",
              activeBacklogs: "2",
              attendancePct: "91",
            },
          },
        ],
      };
      const attempts: Readonly<Record<string, (viewer: Viewer) => Promise<unknown>>> = {
        "academic.grid.save": (viewer) => saveAcademicGridAction(input, deps(db, viewer)),
        "import.academic.preview": (viewer) => uploadAcademicImportAction(upload, deps(db, viewer)),
        "import.academic.apply": (viewer) => confirmAcademicImportAction(job, deps(db, viewer)),
        "assessment.configure": (viewer) =>
          configureAssessmentAction(
            { assessmentTypeId: f.type.id, maxScore: 100, campusAdminEntry: false },
            deps(db, viewer),
          ),
      };
      const protectedKeys = getRegisteredActions()
        .filter(
          (a) =>
            a.audited &&
            (a.module === "academics" ||
              a.key.startsWith("import.academic.") ||
              a.key === "assessment.configure"),
        )
        .map((a) => a.key)
        .sort();
      expect(protectedKeys).toEqual(Object.keys(attempts).sort());
      const before = await snapshot(db);
      for (const id of ["caG", "presG"] as const) {
        const viewer = f.fixtures[id].viewer;
        for (const [key, run] of Object.entries(attempts)) {
          await expect(run(viewer), `${key} as ${id}`).rejects.toMatchObject({ status: 403 });
          expect(await snapshot(db), `${key} changed data as ${id}`).toEqual(before);
        }
        const scope = await scopeFor(viewer, "imports", "write", { db });
        await expect(
          applyAcademicChanges(scope, input, viewer.userId!, "grid", db),
        ).rejects.toMatchObject({ status: 403 });
        await expect(
          runDryRunImport(
            scope,
            STUDENT_IMPORT_CONTRACT,
            {
              campusId: f.campuses.G.id,
              actorUserId: viewer.userId!,
              fileName: "roster.csv",
              bytes: `roll_no,cgpa\n${f.fixtures.stuG1.viewer.student!.rollNo},9\n`,
            },
            db,
          ),
        ).rejects.toMatchObject({ status: 403 });
        expect(await snapshot(db)).toEqual(before);
      }
      expect(
        await db
          .select()
          .from(schema.auditLog)
          .where(eq(schema.auditLog.action, "academic.summary.cgpa")),
      ).toHaveLength(0);
    }));
  it("AC-ROLE-06: self/HQ see full records, staff see summary only, officers see none, peers and other campuses are denied", () =>
    withRollback(async (db) => {
      const f = await fixture(db);
      const read = async (id: keyof typeof f.fixtures, studentId = f.studentId) =>
        getAcademicRecord(
          await scopeFor(f.fixtures[id].viewer, "academics", "read", { db }),
          studentId,
          db,
        );
      const own = await read("stuG1");
      expect(own).toMatchObject({
        cgpa: "8.25",
        activeBacklogs: 2,
        tenthPct: "73.00",
        twelfthPct: "87.00",
        semesters: [{ sgpa: "8.75" }],
        internals: [{ score: "27.00" }],
      });
      expect(await read("sa")).toEqual(own);
      expect(await read("caG")).toEqual({
        cgpa: "8.25",
        activeBacklogs: 2,
        attendancePct: "91.00",
      });
      expect(await read("presG")).toBeNull();
      await expect(read("stuG2")).rejects.toMatchObject({ status: 404 });
      await expect(read("caJ")).rejects.toMatchObject({ status: 404 });
      await expect(read("anon")).rejects.toMatchObject({ status: 401 });
      const selfScope = await scopeFor(f.fixtures.presG.viewer, "profile", "read", { db });
      const officerOwnId = f.fixtures.presG.viewer.student!.id;
      expect(await getAcademicRecord(selfScope, officerOwnId, db)).toHaveProperty("semesters");
      const staffScope = await scopeFor(f.fixtures.caG.viewer, "academics", "read", { db });
      const narrowed = await getAcademicRecord(staffScope, f.studentId, db, {
        audiences: { cgpa: "super_admin" },
      });
      expect(narrowed).not.toHaveProperty("cgpa");
      expect(
        project(
          { cgpa: "8.25", tenthPct: "73", unregistered: "private" },
          "academic_profile",
          "campus_admin_student",
          { audiences: { cgpa: "anonymous", tenthPct: "members" } },
        ),
      ).toEqual({});
    }));
});
