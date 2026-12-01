import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { schema, type Executor } from "@campus-msot/db";
import { withRollback } from "@campus-msot/db/test-harness";

import { scopeFor, type Viewer } from "../authz";
import { seedAuthzFixtures } from "../authz/testing";
import { queuedStudentRecomputes } from "../scoring/test-queue";
import {
  createAcademicImportContract,
  runDryRunImport,
  confirmImportJob,
  getImportJob,
  listImportJobRows,
  listRecentImportJobs,
  buildImportReportCsv,
  STUDENT_IMPORT_CONTRACT,
  uploadAcademicImportAction,
  confirmAcademicImportAction,
} from "./index";

const deps = (db: Executor, viewer: Viewer) => ({ db, getViewer: () => Promise.resolve(viewer) });
async function setup(db: Executor) {
  const world = await seedAuthzFixtures(db);
  const [session] = await db
    .insert(schema.academicSession)
    .values({
      label: "ACADEMIC IMPORT",
      startsOn: "2026-01-01",
      endsOn: "2026-12-31",
      isCurrent: true,
    })
    .returning();
  if (!session) throw new Error("Session missing");
  await db
    .insert(schema.batchSessionYear)
    .values({ batchId: world.batches.G1.id, sessionId: session.id, yearOfStudy: 1 });
  const scope = await scopeFor(world.fixtures.sa.viewer, "imports", "write", { db });
  const admin = await scopeFor(world.fixtures.caG.viewer, "imports", "write", { db });
  const viewer = world.fixtures.stuG1.viewer;
  if (!viewer.student) throw new Error("Student missing");
  const options = {
    batchId: world.batches.G1.id,
    sessionId: session.id,
    variant: "summary" as const,
  };
  const csv = `roll_no,tenth_pct,twelfth_pct,cgpa,active_backlogs,attendance_pct\n${viewer.student.rollNo},75,80,8.5,0,90\n`;
  const input = {
    fileName: "marks.csv",
    bytes: new TextEncoder().encode(csv),
    campusId: world.campuses.G.id,
    actorUserId: world.fixtures.sa.userId!,
  };
  return { ...world, scope, admin, options, input, rollNo: viewer.student.rollNo };
}
describe("academic CSV import", () => {
  it("creates roster and academics together, rolls both back on failure, and rejects a stale academic preview", () =>
    withRollback(async (db) => {
      const w = await setup(db);
      await db
        .insert(schema.allowedEmailDomain)
        .values({ domain: "students.mirai.test", kind: "student", active: true })
        .onConflictDoNothing();
      const input = {
        ...w.input,
        bytes:
          "roll_no,name,email,year,cgpa\nACADEMIC-NEW,DEMO Academic Import,new-academic@students.mirai.test,1,8.25\n",
      };
      const first = await runDryRunImport(w.scope, STUDENT_IMPORT_CONTRACT, input, db);
      expect(first.summary.rejectCount).toBe(0);
      const failed = await confirmImportJob(
        w.scope,
        STUDENT_IMPORT_CONTRACT,
        {
          jobId: first.job.id,
          actorUserId: w.input.actorUserId,
          hooks: {
            afterRow: () => {
              throw new Error("rollback roster and marks");
            },
          },
        },
        db,
      );
      expect(failed.outcome).toBe("failed");
      expect(
        await db.select().from(schema.student).where(eq(schema.student.rollNo, "ACADEMIC-NEW")),
      ).toHaveLength(0);
      expect(await db.select().from(schema.academicProfile)).toHaveLength(0);
      const second = await runDryRunImport(w.scope, STUDENT_IMPORT_CONTRACT, input, db);
      expect(
        (
          await confirmImportJob(
            w.scope,
            STUDENT_IMPORT_CONTRACT,
            { jobId: second.job.id, actorUserId: w.input.actorUserId },
            db,
          )
        ).outcome,
      ).toBe("applied");
      const contract = createAcademicImportContract(w.options);
      const preview = await runDryRunImport(w.scope, contract, w.input, db);
      await db.insert(schema.academicProfile).values({
        studentId: w.fixtures.stuG1.studentId!,
        updatedBy: w.input.actorUserId,
        cgpa: "7",
      });
      expect(
        (
          await confirmImportJob(
            w.scope,
            contract,
            { jobId: preview.job.id, actorUserId: w.input.actorUserId },
            db,
          )
        ).outcome,
      ).toBe("failed");
      const [profile] = await db
        .select()
        .from(schema.academicProfile)
        .where(eq(schema.academicProfile.studentId, w.fixtures.stuG1.studentId!));
      expect(profile?.cgpa).toBe("7.00");
    }));
  it("previews without domain writes, commits audited values and denies campus access to jobs, rows and reports", () =>
    withRollback(async (db) => {
      const w = await setup(db);
      const contract = createAcademicImportContract(w.options);
      const preview = await runDryRunImport(w.scope, contract, w.input, db);
      expect(preview.plannedRows[0]?.diff).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ field: "cgpa", before: null, after: "8.5" }),
        ]),
      );
      expect(await db.select().from(schema.academicProfile)).toHaveLength(0);
      expect((await getImportJob(w.scope, preview.job.id, db)).context).toEqual(w.options);
      for (const read of [
        () => getImportJob(w.admin, preview.job.id, db),
        () => listImportJobRows(w.admin, preview.job.id, {}, db),
        () => buildImportReportCsv(w.admin, preview.job.id, db),
      ])
        await expect(read()).rejects.toMatchObject({ status: 404 });
      expect(await listRecentImportJobs(w.admin, {}, db)).toEqual([]);
      const result = await confirmAcademicImportAction(
        { jobId: preview.job.id },
        deps(db, w.fixtures.sa.viewer),
      );
      expect(result.outcome).toBe("applied");
      expect(await queuedStudentRecomputes(db, w.fixtures.stuG1.studentId!)).toBe(1);
      const [profile] = await db.select().from(schema.academicProfile);
      expect(profile?.cgpa).toBe("8.50");
      const audits = await db
        .select()
        .from(schema.auditLog)
        .where(eq(schema.auditLog.entityType, "academic_cell"));
      expect(audits).toHaveLength(4);
      expect(
        audits.every(
          (a) =>
            typeof a.meta === "object" &&
            a.meta !== null &&
            "source" in a.meta &&
            a.meta.source === "import",
        ),
      ).toBe(true);
    }));
  it("rejects duplicate identities, wrong batch, invalid rows, and rolls back every value and audit on injected apply failure", () =>
    withRollback(async (db) => {
      const w = await setup(db);
      const contract = createAcademicImportContract(w.options);
      const duplicate = await runDryRunImport(
        w.scope,
        contract,
        {
          ...w.input,
          bytes: `roll_no,tenth_pct,twelfth_pct,cgpa,active_backlogs,attendance_pct\n${w.rollNo},,,8,,\n${w.rollNo},,,9,,\n`,
        },
        db,
      );
      expect(duplicate.summary.rejectCount).toBe(2);
      await expect(
        confirmImportJob(
          w.scope,
          contract,
          { jobId: duplicate.job.id, actorUserId: w.input.actorUserId },
          db,
        ),
      ).rejects.toThrow("Fix every rejected row");
      const preview = await runDryRunImport(w.scope, contract, w.input, db);
      const result = await confirmImportJob(
        w.scope,
        contract,
        {
          jobId: preview.job.id,
          actorUserId: w.input.actorUserId,
          hooks: {
            afterRow: () => {
              throw new Error("injected rollback");
            },
          },
        },
        db,
      );
      expect(result.outcome).toBe("failed");
      expect(await db.select().from(schema.academicProfile)).toHaveLength(0);
      expect(
        await db
          .select()
          .from(schema.auditLog)
          .where(eq(schema.auditLog.entityType, "academic_cell")),
      ).toHaveLength(0);
      const invalid = await runDryRunImport(
        w.scope,
        contract,
        {
          ...w.input,
          bytes: `roll_no,tenth_pct,twelfth_pct,cgpa,active_backlogs,attendance_pct\n${w.rollNo},,,11,,\nMISSING,,,8,,\n`,
        },
        db,
      );
      expect(invalid.summary.rejectCount).toBe(2);
    }));
  it("imports semester and MST/UT identities; preserves blank values and explicitly clears summary values", () =>
    withRollback(async (db) => {
      const w = await setup(db);
      for (const [variant, csv] of [
        ["semester", `roll_no,semester_no,sgpa\n${w.rollNo},1,9.2\n`],
        [
          "internal",
          `roll_no,semester_no,kind,sequence,score,max_score,held_on\n${w.rollNo},1,MST,1,32,40,2026-11-30\n`,
        ],
      ] as const) {
        const contract = createAcademicImportContract({ ...w.options, variant });
        const p = await runDryRunImport(w.scope, contract, { ...w.input, bytes: csv }, db);
        expect(p.summary.rejectCount).toBe(0);
        expect(
          (
            await confirmImportJob(
              w.scope,
              contract,
              { jobId: p.job.id, actorUserId: w.input.actorUserId },
              db,
            )
          ).outcome,
        ).toBe("applied");
      }
      expect(await db.select().from(schema.semesterResult)).toHaveLength(1);
      expect(await db.select().from(schema.internalAssessment)).toHaveLength(1);
      const p = await runDryRunImport(
        w.scope,
        STUDENT_IMPORT_CONTRACT,
        { ...w.input, bytes: `roll_no,cgpa,tenth_pct\n${w.rollNo},8.5,75\n` },
        db,
      );
      await expect(getImportJob(w.admin, p.job.id, db)).rejects.toMatchObject({ status: 404 });
      expect(
        (
          await confirmImportJob(
            w.scope,
            STUDENT_IMPORT_CONTRACT,
            { jobId: p.job.id, actorUserId: w.input.actorUserId },
            db,
          )
        ).outcome,
      ).toBe("applied");
      const clear = await runDryRunImport(
        w.scope,
        STUDENT_IMPORT_CONTRACT,
        { ...w.input, bytes: `roll_no,cgpa,tenth_pct\n${w.rollNo},,__CLEAR__\n` },
        db,
      );
      expect(clear.plannedRows[0]?.diff).toEqual([
        expect.objectContaining({ field: "tenthPct", kind: "clear", before: "75", after: null }),
      ]);
      await confirmImportJob(
        w.scope,
        STUDENT_IMPORT_CONTRACT,
        { jobId: clear.job.id, actorUserId: w.input.actorUserId },
        db,
      );
      const [profile] = await db.select().from(schema.academicProfile);
      expect(profile?.cgpa).toBe("8.50");
      expect(profile?.tenthPct).toBeNull();
    }));
  it("AC-IMP-03 denies academic roster headers before rows/jobs, including empty cells; rejects every non-HQ academic action and stale authentication", () =>
    withRollback(async (db) => {
      const w = await setup(db);
      for (const column of ["cgpa", "tenth_pct", "sgpa"]) {
        await expect(
          runDryRunImport(
            w.admin,
            STUDENT_IMPORT_CONTRACT,
            { ...w.input, bytes: `roll_no,${column}\n${w.rollNo},\n` },
            db,
          ),
        ).rejects.toThrow("Super Admin only");
      }
      expect(await db.select().from(schema.importJob)).toHaveLength(0);
      await expect(
        uploadAcademicImportAction(
          { ...w.input, options: w.options },
          deps(db, w.fixtures.sa.viewer),
        ),
      ).rejects.toMatchObject({ status: 422 });
      const input = {
        campusId: w.input.campusId,
        fileName: w.input.fileName,
        bytes: w.input.bytes,
        options: w.options,
      };
      const job = await uploadAcademicImportAction(input, deps(db, w.fixtures.sa.viewer));
      for (const id of ["caG", "presG", "stuG1", "anon"] as const) {
        const status = id === "anon" ? 401 : 403;
        await expect(
          uploadAcademicImportAction(input, deps(db, w.fixtures[id].viewer)),
        ).rejects.toMatchObject({ status });
        await expect(
          confirmAcademicImportAction(job, deps(db, w.fixtures[id].viewer)),
        ).rejects.toMatchObject({ status });
      }
      const viewer = w.fixtures.sa.viewer;
      if (!viewer.authenticated) throw new Error("Missing viewer");
      await expect(
        confirmAcademicImportAction(
          job,
          deps(db, {
            ...viewer,
            session: { ...viewer.session, createdAt: new Date(0), reauthAt: null },
          }),
        ),
      ).rejects.toMatchObject({ name: "FreshAuthRequiredError" });
      expect(await db.select().from(schema.academicProfile)).toHaveLength(0);
    }));
});
