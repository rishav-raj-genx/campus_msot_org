// Server-side session revocation. Sessions live only in the database (no secondary storage, no
// cookie cache), so deleting the row ends the session on its very next request.
import { and, eq, ne } from "drizzle-orm";

import { schema, type Executor } from "@campus-msot/db";

/** Revoke one session by id. Returns whether a session was removed. */
export async function revokeSession(db: Executor, sessionId: string): Promise<boolean> {
  const removed = await db
    .delete(schema.session)
    .where(eq(schema.session.id, sessionId))
    .returning({ id: schema.session.id });
  return removed.length > 0;
}

/**
 * Revoke every session of a user ("sign out everywhere", password reset, deactivation). Pass
 * `exceptSessionId` to keep the caller's current session. Returns the number removed.
 */
export async function revokeAllSessionsForUser(
  db: Executor,
  userId: string,
  options: { exceptSessionId?: string } = {},
): Promise<number> {
  const condition = options.exceptSessionId
    ? and(eq(schema.session.userId, userId), ne(schema.session.id, options.exceptSessionId))
    : eq(schema.session.userId, userId);
  const removed = await db
    .delete(schema.session)
    .where(condition)
    .returning({ id: schema.session.id });
  return removed.length;
}

/**
 * Record authenticated activity for the admin idle limit. Throttled: writes only when the stored
 * value is older than `minIntervalMs` (default 60 s), so a busy page does not write per request.
 */
export async function touchSessionActivity(
  db: Executor,
  session: { id: string; lastActiveAt: Date | null },
  now: Date = new Date(),
  minIntervalMs = 60_000,
): Promise<boolean> {
  if (session.lastActiveAt && now.getTime() - session.lastActiveAt.getTime() < minIntervalMs) {
    return false;
  }
  const updated = await db
    .update(schema.session)
    .set({ lastActiveAt: now })
    .where(eq(schema.session.id, session.id))
    .returning({ id: schema.session.id });
  return updated.length > 0;
}
