import { schema } from "@campus-msot/core/authz/testing";
import { markNotificationReadAction } from "@campus-msot/core/notifications";
import {
  createWorkDraftAction,
  deleteWorkAction,
  editWorkAction,
  requestWorkCorrectionAction,
  reviewWorkAction,
  submitWorkAction,
  withdrawWorkAction,
  type WorkContent,
} from "@campus-msot/core/work";

import { probeDeps, type Probe, type ProbeContext } from "./hq-probes";

const content: Extract<WorkContent, { kind: "project" }> = {
  kind: "project",
  title: "DEMO matrix project",
  details: {
    shortDesc: "DEMO",
    longDesc: "DEMO",
    category: "personal",
    role: "Author",
    techTags: [],
    liveUrl: "https://example.test",
    hasRealUsers: false,
    team: [],
  },
};
async function item(ctx: ProbeContext, status: "draft" | "pending" | "verified", review = false) {
  const campusId = ctx.viewer.grants.find((grant) => grant.role === "campus_admin")?.campusId;
  const owner =
    review || !ctx.viewer.student
      ? ctx.fixtures.fixtures[campusId === ctx.fixtures.campuses.J.id ? "stuJ1" : "stuG2"]
      : { studentId: ctx.viewer.student.id, campusId: ctx.viewer.student.campusId };
  const [row] = await ctx.tx
    .insert(schema.workItem)
    .values({
      studentId: owner.studentId!,
      campusId: owner.campusId!,
      kind: "project",
      title: content.title,
      status,
    })
    .returning();
  if (!row) throw new Error("Work probe fixture failed.");
  await ctx.tx.insert(schema.project).values({ workItemId: row.id, ...content.details });
  return { id: row.id, version: row.version };
}
export const WORK_ACTION_PROBES: Readonly<Record<string, Probe>> = {
  "notification.read": async (ctx) => {
    const [notice] = await ctx.tx
      .insert(schema.notification)
      .values({
        userId: ctx.viewer.authenticated
          ? ctx.viewer.userId
          : ctx.fixtures.fixtures.stuG1.viewer.authenticated
            ? ctx.fixtures.fixtures.stuG1.viewer.userId
            : "",
        kind: "work.decision",
        eventKey: crypto.randomUUID(),
        payload: { title: "DEMO", message: "DEMO decision", href: "/app/me/work" },
      })
      .returning();
    if (!notice) throw new Error("Notification probe failed");
    return markNotificationReadAction({ id: notice.id }, probeDeps(ctx));
  },
  "work.create": (ctx) => createWorkDraftAction(content, probeDeps(ctx)),
  "work.submit": async (ctx) => submitWorkAction(await item(ctx, "draft"), probeDeps(ctx)),
  "work.withdraw": async (ctx) => withdrawWorkAction(await item(ctx, "pending"), probeDeps(ctx)),
  "work.delete": async (ctx) => deleteWorkAction(await item(ctx, "draft"), probeDeps(ctx)),
  "work.edit": async (ctx) =>
    editWorkAction({ ...(await item(ctx, "pending")), content }, probeDeps(ctx)),
  "work.request_correction": async (ctx) =>
    requestWorkCorrectionAction(await item(ctx, "verified"), probeDeps(ctx)),
  "work.review": async (ctx) =>
    reviewWorkAction(
      {
        ...(await item(ctx, "pending", true)),
        decision: "verified",
        mentorRating: 4,
        liveLinkOk: true,
        realUsersConfirmed: false,
      },
      probeDeps(ctx),
    ),
};
