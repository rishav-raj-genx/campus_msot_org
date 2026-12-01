import { randomUUID } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { schema, seedAuthzFixtures, withAuthzRollback } from "@campus-msot/core/authz/testing";
import {
  DEFAULT_SCORING_CONFIG_V1,
  activateScoringConfigAction,
  duplicateScoringConfigAction,
  previewScoringConfig,
  saveScoringConfigDraftAction,
} from "@campus-msot/core/scoring";

import { probeDeps } from "./hq-probes";

describe("scoring configuration", () => {
  it("full preview includes active students without a current year mapping", () =>
    withAuthzRollback(async (tx) => {
      const fixtures = await seedAuthzFixtures(tx);
      const before = await previewScoringConfig(
        DEFAULT_SCORING_CONFIG_V1,
        DEFAULT_SCORING_CONFIG_V1,
        1000,
        tx,
      );
      const [batch] = await tx
        .insert(schema.batch)
        .values({
          campusId: fixtures.campuses.G.id,
          startYear: 2039,
          endYear: 2043,
          label: `2039-2043-${randomUUID().slice(0, 8)}`,
        })
        .returning();
      const suffix = randomUUID().slice(0, 8);
      const [student] = await tx
        .insert(schema.student)
        .values({
          campusId: fixtures.campuses.G.id,
          rollNo: `RDY-${suffix}`,
          fullName: "Readiness Preview",
          officialEmail: `rdy-${suffix}@students.mirai.test`,
          status: "active",
        })
        .returning();
      if (!batch || !student) throw new Error("Preview fixture creation failed");
      await tx.insert(schema.enrolment).values({
        studentId: student.id,
        batchId: batch.id,
        startsOn: "2026-01-01",
        reason: "admission",
        isActive: true,
      });
      const after = await previewScoringConfig(
        DEFAULT_SCORING_CONFIG_V1,
        DEFAULT_SCORING_CONFIG_V1,
        1000,
        tx,
      );
      expect(after.sampleSize).toBe(before.sampleSize + 1);
    }));
  it("AC-RDY-04 rejects invalid weights, activates one version, audits and queues recompute", () =>
    withAuthzRollback(async (tx) => {
      const fixtures = await seedAuthzFixtures(tx);
      const viewer = fixtures.fixtures.sa.viewer;
      await tx
        .insert(schema.scoringConfigVersion)
        .values({ version: 1, status: "active", config: DEFAULT_SCORING_CONFIG_V1 })
        .onConflictDoNothing({ target: schema.scoringConfigVersion.version });
      const [active] = await tx
        .select()
        .from(schema.scoringConfigVersion)
        .where(eq(schema.scoringConfigVersion.status, "active"));
      expect(active).toBeDefined();
      const deps = probeDeps({ tx, fixtures, viewer });
      const duplicate = await duplicateScoringConfigAction(
        { sourceId: active!.id, note: "Integration test" },
        deps,
      );
      const invalid = structuredClone(DEFAULT_SCORING_CONFIG_V1);
      invalid.weights.academics = 14;
      await expect(
        saveScoringConfigDraftAction({ id: duplicate.id, note: "Invalid", config: invalid }, deps),
      ).rejects.toThrow();
      const [unchanged] = await tx
        .select()
        .from(schema.scoringConfigVersion)
        .where(eq(schema.scoringConfigVersion.id, duplicate.id));
      expect(unchanged?.note).toBe("Integration test");
      await saveScoringConfigDraftAction(
        { id: duplicate.id, note: "Ready", config: DEFAULT_SCORING_CONFIG_V1 },
        deps,
      );
      await activateScoringConfigAction({ id: duplicate.id }, deps);
      const counts = await tx.execute<{ active: number; retired: number; queued: number }>(sql`
        SELECT (SELECT count(*)::int FROM scoring_config_version WHERE status = 'active') AS active,
               (SELECT count(*)::int FROM scoring_config_version WHERE status = 'retired') AS retired,
               (SELECT count(*)::int FROM pgboss.job WHERE name = 'readiness.recompute.all' AND state = 'created') AS queued
      `);
      expect(counts.rows[0]).toMatchObject({ active: 1, queued: 1 });
      expect(counts.rows[0]!.retired).toBeGreaterThanOrEqual(1);
      const [audit] = await tx
        .select()
        .from(schema.auditLog)
        .where(eq(schema.auditLog.action, "scoring.config_activate"));
      expect(audit?.entityId).toBe(duplicate.id);
      expect(audit?.before).toMatchObject({ id: active!.id, status: "active" });
      expect(audit?.after).toMatchObject({ id: duplicate.id, status: "active" });
    }));
});
