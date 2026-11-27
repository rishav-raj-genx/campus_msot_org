import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { schema, type Executor } from "@campus-msot/db";
import {
  makeBatch,
  makeCampus,
  makeSection,
  makeSession,
  makeStudent,
  makeUser,
} from "@campus-msot/db/test-fixtures";
import { withRollback } from "@campus-msot/db/test-harness";

import { ForbiddenError, scopeFor, type AuthenticatedViewer } from "../authz";
import {
  CLEAR_TOKEN,
  runDryRunImport,
  STUDENT_IMPORT_CONTRACT,
  type StudentCreatePayload,
  type StudentUpdatePayload,
} from "./index";

function adminViewer(
  userId: string,
  campusId: string,
  title: "campus_manager" | "president" = "campus_manager",
): AuthenticatedViewer {
  return {
    authenticated: true,
    userId,
    email: `${title}@staff.mirai.test`,
    name: title,
    emailVerified: true,
    twoFactorEnabled: false,
    session: { id: "s1", createdAt: new Date(), lastActiveAt: new Date(), reauthAt: new Date() },
    grants: [{ id: "g1", role: "campus_admin", campusId, title }],
  };
}

function superAdminViewer(userId: string): AuthenticatedViewer {
  return {
    authenticated: true,
    userId,
    email: "sa@staff.mirai.test",
    name: "HQ",
    emailVerified: true,
    twoFactorEnabled: true,
    session: { id: "s2", createdAt: new Date(), lastActiveAt: new Date(), reauthAt: new Date() },
    grants: [{ id: "g2", role: "super_admin", campusId: null, title: null }],
  };
}

async function seedImportWorld(tx: Executor) {
  const campusA = await makeCampus(tx, {
    slug: "imp-a",
    name: "Import Campus A",
    settings: { rollNoPattern: "^IMP-[0-9]{3}$" },
  });
  const campusB = await makeCampus(tx, {
    slug: "imp-b",
    name: "Import Campus B",
  });

  await tx
    .update(schema.academicSession)
    .set({ isCurrent: false })
    .where(eq(schema.academicSession.isCurrent, true));
  const session = await makeSession(tx, { label: "2026-27-imp", isCurrent: true });

  const batchY1 = await makeBatch(tx, campusA.id, {
    startYear: 2026,
    endYear: 2030,
    label: "2026–2030",
  });
  const batchY2 = await makeBatch(tx, campusA.id, {
    startYear: 2025,
    endYear: 2029,
    label: "2025–2029",
  });
  await tx.insert(schema.batchSessionYear).values([
    { batchId: batchY1.id, sessionId: session.id, yearOfStudy: 1 },
    { batchId: batchY2.id, sessionId: session.id, yearOfStudy: 2 },
  ]);

  const secY1A = await makeSection(tx, batchY1.id, "A");
  const secY1B = await makeSection(tx, batchY1.id, "B");
  const secY2A = await makeSection(tx, batchY2.id, "A");

  await tx
    .insert(schema.allowedEmailDomain)
    .values({ domain: "students.mirai.test", kind: "student", active: true })
    .onConflictDoNothing();

  // Existing student 1 (will be updated with empty cells preserved)
  const s1 = await makeStudent(tx, campusA.id, {
    rollNo: "IMP-001",
    fullName: "Existing One",
    officialEmail: "imp001@students.mirai.test",
    phone: "+919876543210",
    status: "active",
  });
  await tx.insert(schema.studentProfile).values({
    studentId: s1.id,
    track: "Backend",
  });
  await tx.insert(schema.enrolment).values({
    studentId: s1.id,
    batchId: batchY1.id,
    sectionId: secY1A.id,
    startsOn: "2026-07-01",
    isActive: true,
    reason: "admission",
  });

  // Existing student 2 (will have section, phone, track cleared via __CLEAR__)
  const s2 = await makeStudent(tx, campusA.id, {
    rollNo: "IMP-002",
    fullName: "Existing Two",
    officialEmail: "imp002@students.mirai.test",
    phone: "+919811111111",
    status: "invited",
  });
  await tx.insert(schema.studentProfile).values({
    studentId: s2.id,
    track: "Systems",
  });
  await tx.insert(schema.enrolment).values({
    studentId: s2.id,
    batchId: batchY1.id,
    sectionId: secY1B.id,
    startsOn: "2026-07-01",
    isActive: true,
    reason: "admission",
  });

  // Existing student 3 (unchanged)
  const s3 = await makeStudent(tx, campusA.id, {
    rollNo: "IMP-003",
    fullName: "Existing Three",
    officialEmail: "imp003@students.mirai.test",
    phone: "+919822222222",
    status: "active",
  });
  await tx.insert(schema.studentProfile).values({
    studentId: s3.id,
    track: "Data",
  });
  await tx.insert(schema.enrolment).values({
    studentId: s3.id,
    batchId: batchY2.id,
    sectionId: secY2A.id,
    startsOn: "2026-07-01",
    isActive: true,
    reason: "admission",
  });

  // Other campus student (for AC-IMP-02 cross-campus roll_no rejection)
  const foreignStudent = await makeStudent(tx, campusB.id, {
    rollNo: "IMP-999",
    fullName: "Foreign Student",
    officialEmail: "foreign999@students.mirai.test",
    status: "active",
  });

  const staffUser = await makeUser(tx, {
    name: "Staff CA",
    email: "staff.imp@staff.mirai.test",
    status: "active",
  });
  const presUser = await makeUser(tx, {
    name: "Pres CA",
    email: "pres.imp@staff.mirai.test",
    status: "active",
  });
  const saUser = await makeUser(tx, {
    name: "HQ SA",
    email: "sa.imp@staff.mirai.test",
    status: "active",
    twoFactorEnabled: true,
  });

  return {
    campusA,
    campusB,
    batchY1,
    batchY2,
    secY1A,
    secY1B,
    secY2A,
    s1,
    s2,
    s3,
    foreignStudent,
    staffUser,
    presUser,
    saUser,
  };
}

describe("Student import dry-run pipeline (Prompt 9.2: AC-IMP-01 & AC-IMP-02)", () => {
  it("AC-IMP-01 & AC-IMP-02: processes fixture CSV covering create, empty vs __CLEAR__, unchanged, cross-campus, duplicates, domain, batch/section, pattern, and writes nothing to student or enrolment", () =>
    withRollback(async (tx: Executor) => {
      const f = await seedImportWorld(tx);
      const scope = await scopeFor(adminViewer(f.staffUser.id, f.campusA.id), "imports", "write", {
        db: tx,
      });

      const [studentsBeforeRow] = await tx
        .select({ cnt: sql<number>`count(*)::int` })
        .from(schema.student);
      const [enrolmentsBeforeRow] = await tx
        .select({ cnt: sql<number>`count(*)::int` })
        .from(schema.enrolment);
      const studentsBefore = studentsBeforeRow?.cnt ?? 0;
      const enrolmentsBefore = enrolmentsBeforeRow?.cnt ?? 0;

      const fixtureCsv = [
        "\uFEFFroll_no,name,email,year,section,phone,track",
        // Row 1: valid create (year 1 -> batchY1, section b -> B, 10-digit Indian mobile -> +91...)
        "imp-101,New Student 101,new101@students.mirai.test,1,b,9876543210,Full-stack",
        // Row 2: valid update with empty cells (email, year, phone, track empty -> NO CHANGE)
        "IMP-001,Updated One,,,b,,",
        // Row 3: valid update with __CLEAR__ on section, phone, track
        `IMP-002,,${""},,${CLEAR_TOKEN},${CLEAR_TOKEN},${CLEAR_TOKEN}`,
        // Row 4: unchanged (exact same values, 10-digit mobile matches stored +919822222222)
        "IMP-003,Existing Three,imp003@students.mirai.test,2,A,9822222222,Data",
        // Row 5: cross-campus roll_no (IMP-999 belongs to Import Campus B) -> reject
        "imp-999,Cross Campus,cross@students.mirai.test,1,A,,",
        // Row 6: duplicate roll_no in file (IMP-101 already on Row 1) -> reject
        "IMP-101,Dup Roll,dup101@students.mirai.test,1,A,,",
        // Row 7: duplicate email in file (new101@students.mirai.test already on Row 1) -> reject
        "IMP-102,Dup Email,new101@students.mirai.test,1,A,,",
        // Row 8: disallowed email domain -> reject
        "IMP-103,Bad Domain,bad@outside.example,1,A,,",
        // Row 9: missing required fields for new student (no email, no year) -> reject
        "IMP-104,Missing Fields,,,,,",
        // Row 10: unmapped year (year 4 has no batch_session_year) -> reject
        "IMP-105,Bad Year,new105@students.mirai.test,4,A,,",
        // Row 11: missing section in resolved batch (year 2 has only section A, not Z) -> reject
        "IMP-106,Bad Section,new106@students.mirai.test,2,Z,,",
        // Row 12: roll_no pattern mismatch -> reject
        "BAD-ROLL,Bad Pattern,badroll@students.mirai.test,1,A,,",
        // Row 13: email already taken in DB by IMP-001 -> reject
        "IMP-107,Taken Email,imp001@students.mirai.test,1,A,,",
      ].join("\r\n");

      const now = new Date("2026-11-27T11:00:00.000Z");
      const result = await runDryRunImport(
        scope,
        STUDENT_IMPORT_CONTRACT,
        {
          fileName: "C:\\fakepath\\cohort-2026.csv",
          bytes: new TextEncoder().encode(fixtureCsv),
          actorUserId: f.staffUser.id,
          now,
        },
        tx,
      );

      // AC-IMP-01: student & enrolment tables completely untouched
      const [studentsAfterRow] = await tx
        .select({ cnt: sql<number>`count(*)::int` })
        .from(schema.student);
      const [enrolmentsAfterRow] = await tx
        .select({ cnt: sql<number>`count(*)::int` })
        .from(schema.enrolment);
      expect(studentsAfterRow?.cnt ?? 0).toBe(studentsBefore);
      expect(enrolmentsAfterRow?.cnt ?? 0).toBe(enrolmentsBefore);

      // Existing student rows unchanged in DB
      const [s1Db] = await tx.select().from(schema.student).where(eq(schema.student.id, f.s1.id));
      expect(s1Db?.fullName).toBe("Existing One");
      expect(s1Db?.phone).toBe("+919876543210");

      const [s2Db] = await tx.select().from(schema.student).where(eq(schema.student.id, f.s2.id));
      expect(s2Db?.phone).toBe("+919811111111");

      // Job metadata & 30-day retention timestamp
      expect(result.job.kind).toBe("students");
      expect(result.job.status).toBe("validated");
      expect(result.job.fileName).toBe("cohort-2026.csv");
      expect(result.job.fileSha256).toMatch(/^[0-9a-f]{64}$/);
      expect(result.job.retainUntil.getTime() - now.getTime()).toBe(30 * 24 * 60 * 60 * 1000);
      expect(result.job.expiresAt.getTime() - now.getTime()).toBe(24 * 60 * 60 * 1000);
      expect(result.summary).toEqual({
        totalRows: 13,
        createCount: 1,
        updateCount: 2,
        unchangedCount: 1,
        rejectCount: 9,
        headers: ["roll_no", "name", "email", "year", "section", "phone", "track"],
      });

      const byRow = new Map(result.rows.map((r) => [r.rowNo, r]));

      // Row 1: create
      const r1 = byRow.get(1)!;
      expect(r1.action).toBe("create");
      expect(r1.targetStudentId).toBeNull();
      expect(r1.parsed as StudentCreatePayload).toMatchObject({
        kind: "create",
        rollNo: "IMP-101",
        fullName: "New Student 101",
        officialEmail: "new101@students.mirai.test",
        batchId: f.batchY1.id,
        sectionId: f.secY1B.id,
        phone: "+919876543210",
        track: "Full-stack",
      });

      // Row 2: update with empty cells preserved (only name + section in diff)
      const r2 = byRow.get(2)!;
      expect(r2.action).toBe("update");
      expect(r2.targetStudentId).toBe(f.s1.id);
      expect(r2.diff.map((d) => d.field)).toEqual(["name", "section"]);
      const r2Parsed = r2.parsed as StudentUpdatePayload;
      expect(r2Parsed.fullName).toBe("Updated One");
      expect(r2Parsed.sectionId).toBe(f.secY1B.id);
      expect(r2Parsed.officialEmail).toBeUndefined();
      expect(r2Parsed.phone).toBeUndefined();
      expect(r2Parsed.track).toBeUndefined();

      // Row 3: update with __CLEAR__
      const r3 = byRow.get(3)!;
      expect(r3.action).toBe("update");
      expect(r3.targetStudentId).toBe(f.s2.id);
      expect(r3.diff).toEqual([
        { field: "section", label: "Section", kind: "clear", before: "B", after: null },
        { field: "phone", label: "Phone", kind: "clear", before: "+919811111111", after: null },
        { field: "track", label: "Track", kind: "clear", before: "Systems", after: null },
      ]);
      expect(r3.parsed as StudentUpdatePayload).toMatchObject({
        kind: "update",
        studentId: f.s2.id,
        sectionId: null,
        phone: null,
        track: null,
      });

      // Row 4: unchanged
      expect(byRow.get(4)!.action).toBe("unchanged");
      expect(byRow.get(4)!.diff).toEqual([]);

      // Row 5: cross-campus rejection
      expect(byRow.get(5)!.action).toBe("reject");
      expect(byRow.get(5)!.errors[0]).toMatchObject({
        field: "roll_no",
        code: "cross_campus_roll_no",
      });
      expect(byRow.get(5)!.errors[0]!.message).toContain("Import Campus B");

      // Row 6 & 7: in-file duplicates
      expect(byRow.get(6)!.action).toBe("reject");
      expect(byRow.get(6)!.errors.some((e) => e.code === "duplicate_roll_no_in_file")).toBe(true);
      expect(byRow.get(7)!.action).toBe("reject");
      expect(byRow.get(7)!.errors.some((e) => e.code === "duplicate_email_in_file")).toBe(true);

      // Row 8: disallowed email domain
      expect(byRow.get(8)!.action).toBe("reject");
      expect(byRow.get(8)!.errors.some((e) => e.code === "disallowed_email_domain")).toBe(true);

      // Row 9: missing required fields for new student
      expect(byRow.get(9)!.action).toBe("reject");
      expect(byRow.get(9)!.errors.map((e) => e.field)).toEqual(
        expect.arrayContaining(["email", "year"]),
      );

      // Row 10: unmapped year
      expect(byRow.get(10)!.action).toBe("reject");
      expect(byRow.get(10)!.errors.some((e) => e.code === "batch_year_not_found")).toBe(true);

      // Row 11: missing section in resolved batch
      expect(byRow.get(11)!.action).toBe("reject");
      expect(byRow.get(11)!.errors.some((e) => e.code === "section_not_found")).toBe(true);

      // Row 12: rollNoPattern mismatch
      expect(byRow.get(12)!.action).toBe("reject");
      expect(byRow.get(12)!.errors.some((e) => e.code === "student_roll_pattern")).toBe(true);

      // Row 13: DB duplicate email
      expect(byRow.get(13)!.action).toBe("reject");
      expect(byRow.get(13)!.errors.some((e) => e.code === "duplicate_email")).toBe(true);
    }));

  it("enforces campus scope, hides existing phone from campus_admin_student, and supports HQ target campus", () =>
    withRollback(async (tx: Executor) => {
      const f = await seedImportWorld(tx);

      // Campus admin cannot target another campus
      const staffScope = await scopeFor(
        adminViewer(f.staffUser.id, f.campusA.id),
        "imports",
        "write",
        { db: tx },
      );
      await expect(
        runDryRunImport(
          staffScope,
          STUDENT_IMPORT_CONTRACT,
          {
            fileName: "tamper.csv",
            bytes: "roll_no,name,email,year\nIMP-200,X,x@students.mirai.test,1\n",
            campusId: f.campusB.id,
            actorUserId: f.staffUser.id,
          },
          tx,
        ),
      ).rejects.toBeInstanceOf(ForbiddenError);

      // President (campus_admin_student) does not see or clear existing student's phone
      const presScope = await scopeFor(
        adminViewer(f.presUser.id, f.campusA.id, "president"),
        "imports",
        "write",
        { db: tx },
      );
      const presRes = await runDryRunImport(
        presScope,
        STUDENT_IMPORT_CONTRACT,
        {
          fileName: "pres.csv",
          bytes: `roll_no,phone,track\nIMP-001,${CLEAR_TOKEN},Systems\n`,
          actorUserId: f.presUser.id,
        },
        tx,
      );
      expect(presRes.rows[0]!.diff).toEqual([
        { field: "track", label: "Track", kind: "change", before: "Backend", after: "Systems" },
      ]);

      // HQ Super Admin can import into an explicit campusId (and must specify one)
      const saScope = await scopeFor(superAdminViewer(f.saUser.id), "imports", "write", {
        db: tx,
      });
      await expect(
        runDryRunImport(
          saScope,
          STUDENT_IMPORT_CONTRACT,
          {
            fileName: "hq-missing-campus.csv",
            bytes: "roll_no,name,email,year\nIMP-201,Y,y@students.mirai.test,1\n",
            actorUserId: f.saUser.id,
          },
          tx,
        ),
      ).rejects.toThrow(/campus/i);

      const saRes = await runDryRunImport(
        saScope,
        STUDENT_IMPORT_CONTRACT,
        {
          fileName: "hq.csv",
          bytes: "roll_no,name,email,year\nIMP-201,HQ New,hq201@students.mirai.test,1\n",
          campusId: f.campusA.id,
          actorUserId: f.saUser.id,
        },
        tx,
      );
      expect(saRes.job.campusId).toBe(f.campusA.id);
      expect(saRes.summary.createCount).toBe(1);
    }));
});
