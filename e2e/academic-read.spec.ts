import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";

import { schema } from "@campus-msot/db";

import { openOwnerDb, provisionUser, removeUser, signIn, signInSuperAdmin } from "./support/hq";

test("academic records: staff summary, President denial, HQ detail and own record", async ({
  page,
}) => {
  test.setTimeout(120_000);
  page.setDefaultTimeout(15_000);
  const { db, pool, env } = openOwnerDb();
  const suffix = randomUUID().slice(0, 8);
  const hq = await signInSuperAdmin(page, db, env.BETTER_AUTH_SECRET!, `academic-read-${suffix}`);
  const [batch] = await db.select().from(schema.batch).limit(1);
  if (!batch) throw new Error("Missing DEMO batch");
  const studentUser = await provisionUser(db, env.BETTER_AUTH_SECRET!, {
    email: `academic-self.${suffix}@students.mirai.test`,
  });
  const admin = await provisionUser(db, env.BETTER_AUTH_SECRET!, {
    email: `academic-staff.${suffix}@staff.mirai.test`,
  });
  await db.insert(schema.roleAssignment).values({
    userId: admin.userId,
    role: "campus_admin",
    campusId: batch.campusId,
    title: "campus_manager",
  });
  const [student] = await db
    .insert(schema.student)
    .values({
      campusId: batch.campusId,
      userId: studentUser.userId,
      rollNo: `DEMO-AR-${suffix}`,
      fullName: "DEMO Academic Reader",
      officialEmail: studentUser.email,
      status: "active",
    })
    .returning();
  if (!student) throw new Error("Missing student fixture");
  await db.insert(schema.enrolment).values({
    studentId: student.id,
    batchId: batch.id,
    startsOn: "2026-01-01",
    reason: "admission",
    isActive: true,
  });
  await db.insert(schema.studentProfile).values({
    studentId: student.id,
    githubUrl: `https://github.com/academic-${suffix}`,
    linkedinUrl: `https://www.linkedin.com/in/academic-${suffix}`,
    resumeUrl: `https://files.example.test/academic-${suffix}.pdf`,
    profileCompletedAt: new Date(),
  });
  await db.insert(schema.externalAccount).values({
    studentId: student.id,
    platform: "leetcode",
    handle: `academic-${suffix}`,
    handleNormalized: `academic-${suffix}`,
    profileUrl: `https://leetcode.com/u/academic-${suffix}/`,
    active: true,
  });
  await db.insert(schema.academicProfile).values({
    studentId: student.id,
    cgpa: "8.23",
    tenthPct: "73.19",
    twelfthPct: "87.31",
    activeBacklogs: 2,
    attendancePct: "91.27",
    updatedBy: hq.userId,
  });
  try {
    await page.goto(`/hq/students/${student.id}?tab=academics`);
    const summary = page.getByRole("region", { name: "Academic summary", exact: true });
    await expect(summary).toContainText("73.19%");
    await expect(summary.getByRole("link", { name: "Open academic marks grid" })).toBeVisible();

    await page.context().clearCookies();
    await signIn(page, admin);
    await expect(page).toHaveURL(/\/admin/);
    const staffResponse = await page.goto(`/admin/students/${student.id}?tab=academics`);
    await expect(summary).toContainText("8.23 / 10");
    await expect(summary).toContainText("91.27%");
    await expect(summary.getByRole("button")).toHaveCount(0);
    await expect(summary.getByRole("link")).toHaveCount(0);
    await expect(summary.getByText("10th percentage")).toHaveCount(0);
    expect(await staffResponse!.text()).not.toContain("73.19");

    await db
      .update(schema.roleAssignment)
      .set({ title: "president" })
      .where(eq(schema.roleAssignment.userId, admin.userId));
    const officerResponse = await page.reload();
    await expect(page.getByRole("tab", { name: "Academic summary", exact: true })).toHaveCount(0);
    await expect(summary).toHaveCount(0);
    expect(await officerResponse!.text()).not.toContain("8.23");

    await page.context().clearCookies();
    await signIn(page, studentUser);
    await expect(page).toHaveURL(/\/app/);
    await page.goto("/app/me/profile");
    const own = page.getByRole("region", {
      name: "Academic record (managed by Mirai HQ)",
      exact: true,
    });
    await expect(own).toContainText("8.23 / 10");
    await expect(own).toContainText("73.19%");
    await expect(own.getByRole("button")).toHaveCount(0);
  } finally {
    await db.delete(schema.academicProfile).where(eq(schema.academicProfile.studentId, student.id));
    await db.delete(schema.externalAccount).where(eq(schema.externalAccount.studentId, student.id));
    await db.delete(schema.studentProfile).where(eq(schema.studentProfile.studentId, student.id));
    await db.delete(schema.enrolment).where(eq(schema.enrolment.studentId, student.id));
    await db.delete(schema.student).where(eq(schema.student.id, student.id));
    for (const user of [studentUser, admin, hq]) await removeUser(db, user.userId);
    await pool.end();
  }
});
