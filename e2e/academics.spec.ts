import { randomUUID } from "node:crypto";

import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";

import { schema } from "@campus-msot/db";

import { openOwnerDb, removeUser, seriousAxeViolations, signInSuperAdmin } from "./support/hq";

test("HQ academic grid: keyboard transaction, validation, paste, history and all views", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  const { db, pool, env } = openOwnerDb();
  const user = await signInSuperAdmin(
    page,
    db,
    env.BETTER_AUTH_SECRET!,
    `academics-${testInfo.project.name}`,
  );
  const suffix = randomUUID().slice(0, 8);
  const [batch] = await db.select().from(schema.batch).limit(1);
  const [session] = await db.select().from(schema.academicSession).limit(1);
  if (!batch || !session) throw new Error("Missing DEMO batch/session");
  const [student] = await db
    .insert(schema.student)
    .values({
      campusId: batch.campusId,
      rollNo: `ACADEMIC-${suffix}`,
      fullName: "DEMO Academic Student",
      officialEmail: `academic.${suffix}@students.mirai.test`,
      status: "active",
    })
    .returning();
  if (!student) throw new Error("Student missing");
  await db.insert(schema.enrolment).values({
    studentId: student.id,
    batchId: batch.id,
    startsOn: "2026-01-01",
    reason: "admission",
    isActive: true,
  });
  const url = `/hq/academics?campusId=${batch.campusId}&batchId=${batch.id}&sessionId=${session.id}`;
  const cell = (label: string) =>
    page.getByRole("textbox", { name: `${student.rollNo} ${label}`, exact: true });
  async function save() {
    await page.getByRole("button", { name: "Review changes", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Review academic changes" })).toBeVisible();
    await page.getByRole("button", { name: "Save changes", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Review academic changes" })).toHaveCount(0);
    await expect(
      page.getByRole("status").filter({ hasText: /Saved \d+ changed values/ }),
    ).toBeVisible();
  }
  try {
    await page.goto(url);
    await expect(
      page.getByRole("heading", { name: "Academic records", exact: true }),
    ).toBeVisible();
    await cell("10th %").focus();
    await page.keyboard.type("85.25");
    await page.keyboard.press("Tab");
    await expect(cell("12th %")).toBeFocused();
    await page.keyboard.type("90");
    await page.keyboard.press("ArrowRight");
    await expect(cell("CGPA")).toBeFocused();
    await page.keyboard.type("11");
    await expect(cell("CGPA")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByRole("button", { name: "Review changes", exact: true })).toBeDisabled();
    await page.keyboard.press("ControlOrMeta+A");
    await page.keyboard.type("8.5");
    await save();
    const [profile] = await db
      .select()
      .from(schema.academicProfile)
      .where(eq(schema.academicProfile.studentId, student.id));
    expect(profile?.cgpa).toBe("8.50");
    expect(profile?.tenthPct).toBe("85.25");
    const audits = await db
      .select()
      .from(schema.auditLog)
      .where(eq(schema.auditLog.entityId, student.id));
    expect(audits).toHaveLength(3);
    await page.getByRole("button", { name: `History for ${student.rollNo}` }).click();
    await expect(page.getByRole("dialog")).toContainText("academic.summary.cgpa");
    await page.keyboard.press("Escape");
    await cell("10th %").evaluate((element) => {
      const data = new DataTransfer();
      data.setData("text/plain", "86\t91");
      element.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }),
      );
    });
    await expect(cell("10th %")).toHaveValue("86");
    await expect(cell("12th %")).toHaveValue("91");
    await save();
    await page.reload();
    await expect(cell("10th %")).toHaveValue("86");
    expect(await seriousAxeViolations(page)).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)).toBe(
      false,
    );
    await page.goto(`${url}&view=semester`);
    await cell("SGPA").fill("9.2");
    await save();
    await page.goto(`${url}&view=internal`);
    await cell("Score").fill("32");
    await cell("Maximum score").fill("40");
    await cell("Held on").fill("2026-11-30");
    await save();
    await page.reload();
    await expect(cell("Score")).toHaveValue("32");
  } finally {
    await db
      .delete(schema.internalAssessment)
      .where(eq(schema.internalAssessment.studentId, student.id));
    await db.delete(schema.semesterResult).where(eq(schema.semesterResult.studentId, student.id));
    await db.delete(schema.academicProfile).where(eq(schema.academicProfile.studentId, student.id));
    await db.delete(schema.enrolment).where(eq(schema.enrolment.studentId, student.id));
    await db.delete(schema.student).where(eq(schema.student.id, student.id));
    await removeUser(db, user.userId);
    await pool.end();
  }
});
