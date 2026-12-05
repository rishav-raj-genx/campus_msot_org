import { randomUUID } from "node:crypto";

import { test, expect } from "@playwright/test";
import { eq, inArray } from "drizzle-orm";

import { schema } from "@campus-msot/db";

import {
  openOwnerDb,
  signInSuperAdmin,
  provisionUser,
  signIn,
  removeUser,
  seriousAxeViolations,
} from "./support/hq";

test("assessment grid, preserved maxima, date history, import and campus-admin switch", async ({
  page,
}, testInfo) => {
  test.setTimeout(150_000);
  page.setDefaultTimeout(15_000);
  const { db, pool, env } = openOwnerDb();
  const hq = await signInSuperAdmin(
    page,
    db,
    env.BETTER_AUTH_SECRET!,
    `assessment-${testInfo.project.name}`,
  );
  const [batch] = await db.select().from(schema.batch).limit(1);
  if (!batch) throw new Error("Missing DEMO batch");
  const suffix = randomUUID().slice(0, 8);
  const [student] = await db
    .insert(schema.student)
    .values({
      campusId: batch.campusId,
      rollNo: `DEMO-AS-${suffix}`,
      fullName: "DEMO Assessment",
      officialEmail: `assessment.${suffix}@students.mirai.test`,
      status: "active",
    })
    .returning();
  const [type] = await db
    .insert(schema.assessmentType)
    .values({
      code: `demo_${suffix}`,
      name: `DEMO Assessment ${suffix}`,
      maxScore: "50",
      scoreArea: "communication_aptitude",
    })
    .returning();
  if (!student || !type) throw new Error("Missing fixture");
  await db.insert(schema.enrolment).values({
    studentId: student.id,
    batchId: batch.id,
    startsOn: "2026-01-01",
    reason: "admission",
    isActive: true,
  });
  const admin = await provisionUser(db, env.BETTER_AUTH_SECRET!, {
    email: `assessment-admin.${suffix}@staff.mirai.test`,
  });
  await db.insert(schema.roleAssignment).values({
    userId: admin.userId,
    role: "campus_admin",
    campusId: batch.campusId,
    title: "campus_manager",
  });
  const [setting] = await db
    .select()
    .from(schema.systemSetting)
    .where(eq(schema.systemSetting.key, "assessments.campusAdminEntry"));
  const path = (zone: string, date: string) =>
    `/${zone}/assessments?campusId=${batch.campusId}&batchId=${batch.id}&assessmentTypeId=${type.id}&assessedOn=${date}`;
  const records = () =>
    db
      .select()
      .from(schema.assessmentScore)
      .where(eq(schema.assessmentScore.studentId, student.id));
  try {
    await page.goto(path("hq", "2026-11-29"));
    const score = page.getByRole("spinbutton", { name: `Score ${student.rollNo}`, exact: true });
    await score.fill("25");
    await page.getByRole("button", { name: "Save scores", exact: true }).click();
    await expect(page.getByRole("status").filter({ hasText: /^Saved\.$/ })).toHaveText("Saved.");
    expect(await records()).toHaveLength(1);
    await score.fill("30");
    await page.getByRole("button", { name: "Save scores", exact: true }).click();
    await expect.poll(async () => (await records())[0]?.score).toBe("30.00");
    expect(await records()).toHaveLength(1);
    await page.getByRole("spinbutton", { name: "Maximum for future entries" }).fill("100");
    await page.getByRole("checkbox", { name: "Allow campus-admin assessment entry" }).check();
    await page.getByRole("button", { name: "Save assessment settings" }).click();
    await expect
      .poll(
        async () =>
          (
            await db
              .select()
              .from(schema.assessmentType)
              .where(eq(schema.assessmentType.id, type.id))
          )[0]?.maxScore,
      )
      .toBe("100.00");
    await page.reload();
    await expect(score).toHaveAttribute("max", "50.00");
    await page.goto(path("hq", "2026-11-30"));
    await expect(score).toHaveAttribute("max", "100.00");
    await score.fill("70");
    await page.getByRole("button", { name: "Save scores", exact: true }).click();
    await expect.poll(async () => (await records()).length).toBe(2);
    expect(await seriousAxeViolations(page)).toEqual([]);
    await page.getByLabel("Assessment CSV").setInputFiles({
      name: "scores.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        `roll_no,assessment_code,assessed_on,score\n${student.rollNo},${type.code},2026-11-30,80\n`,
      ),
    });
    await page.getByRole("button", { name: "Preview assessment import" }).click();
    await expect(page).toHaveURL(/\/hq\/imports\//);
    await expect(page.getByText("Score:", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Confirm assessment import" }).click();
    await expect(page).toHaveURL(/saved=applied/);
    expect((await records()).find((r) => r.assessedOn === "2026-11-30")?.score).toBe("80.00");
    await page.goto(path("hq", "2026-11-30"));
    await page.getByRole("checkbox", { name: "Allow campus-admin assessment entry" }).uncheck();
    await page.getByRole("button", { name: "Save assessment settings" }).click();
    await expect
      .poll(
        async () =>
          (
            await db
              .select()
              .from(schema.systemSetting)
              .where(eq(schema.systemSetting.key, "assessments.campusAdminEntry"))
          )[0]?.value,
      )
      .toBe(false);
    await page.context().clearCookies();
    await signIn(page, admin);
    await expect(page).toHaveURL(/\/admin/);
    await page.goto("/admin/students");
    await expect(page.getByRole("link", { name: "Assessments", exact: true })).toHaveCount(0);
    await page.goto(path("admin", "2026-11-30"));
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await db
      .update(schema.systemSetting)
      .set({ value: true })
      .where(eq(schema.systemSetting.key, "assessments.campusAdminEntry"));
    await page.goto(path("admin", "2026-11-30"));
    await expect(score).toHaveValue("80.00");
    await score.fill("90");
    await page.getByRole("button", { name: "Save scores", exact: true }).click();
    await expect
      .poll(async () => (await records()).find((r) => r.assessedOn === "2026-11-30")?.score)
      .toBe("90.00");
  } finally {
    if (setting)
      await db
        .update(schema.systemSetting)
        .set({ value: setting.value, updatedBy: setting.updatedBy })
        .where(eq(schema.systemSetting.key, setting.key));
    else
      await db
        .delete(schema.systemSetting)
        .where(eq(schema.systemSetting.key, "assessments.campusAdminEntry"));
    const jobs = await db
      .select()
      .from(schema.importJob)
      .where(inArray(schema.importJob.createdBy, [hq.userId, admin.userId]));
    for (const job of jobs) {
      await db.delete(schema.importJobRow).where(eq(schema.importJobRow.jobId, job.id));
      await db.delete(schema.importJob).where(eq(schema.importJob.id, job.id));
    }
    await db.delete(schema.assessmentScore).where(eq(schema.assessmentScore.studentId, student.id));
    await db.delete(schema.assessmentType).where(eq(schema.assessmentType.id, type.id));
    await db.delete(schema.enrolment).where(eq(schema.enrolment.studentId, student.id));
    await db.delete(schema.student).where(eq(schema.student.id, student.id));
    await removeUser(db, hq.userId);
    await removeUser(db, admin.userId);
    await pool.end();
  }
});
