import { eq } from "drizzle-orm";

import { schema } from "@campus-msot/core/authz/testing";
import {
  DEFAULT_SCORING_CONFIG_V1,
  activateScoringConfigAction,
  duplicateScoringConfigAction,
  getScoringPreviewJobAction,
  previewScoringConfigAction,
  requestFullScoringPreviewAction,
  saveScoringConfigDraftAction,
} from "@campus-msot/core/scoring";

import { probeDeps, type Probe } from "./hq-probes";

async function prepare(ctx: Parameters<Probe>[0]) {
  await ctx.tx
    .insert(schema.scoringConfigVersion)
    .values({ version: 1, status: "active", config: DEFAULT_SCORING_CONFIG_V1 })
    .onConflictDoNothing({ target: schema.scoringConfigVersion.version });
  const [active] = await ctx.tx
    .select()
    .from(schema.scoringConfigVersion)
    .where(eq(schema.scoringConfigVersion.status, "active"));
  if (!active) throw new Error("Missing active scoring config");
  const [draft] = await ctx.tx
    .insert(schema.scoringConfigVersion)
    .values({ version: 2, status: "draft", config: DEFAULT_SCORING_CONFIG_V1 })
    .onConflictDoNothing({ target: schema.scoringConfigVersion.version })
    .returning();
  const [existing] = draft
    ? [draft]
    : await ctx.tx
        .select()
        .from(schema.scoringConfigVersion)
        .where(eq(schema.scoringConfigVersion.version, 2));
  if (!existing) throw new Error("Missing scoring draft");
  return { active, draft: existing };
}

export const SCORING_ACTION_PROBES: Readonly<Record<string, Probe>> = {
  "scoring.config_preview_all": async (ctx) =>
    requestFullScoringPreviewAction({ id: (await prepare(ctx)).draft.id }, probeDeps(ctx)),
  "scoring.config_preview_status": async (ctx) => {
    const { draft } = await prepare(ctx);
    const queued = await requestFullScoringPreviewAction({ id: draft.id }, probeDeps(ctx));
    return getScoringPreviewJobAction({ jobId: queued.jobId }, probeDeps(ctx));
  },
  "scoring.config_preview": async (ctx) => {
    await prepare(ctx);
    return previewScoringConfigAction({ config: DEFAULT_SCORING_CONFIG_V1 }, probeDeps(ctx));
  },
  "scoring.config_duplicate": async (ctx) =>
    duplicateScoringConfigAction(
      { sourceId: (await prepare(ctx)).active.id, note: "Probe" },
      probeDeps(ctx),
    ),
  "scoring.config_save": async (ctx) =>
    saveScoringConfigDraftAction(
      { id: (await prepare(ctx)).draft.id, note: "Probe", config: DEFAULT_SCORING_CONFIG_V1 },
      probeDeps(ctx),
    ),
  "scoring.config_activate": async (ctx) =>
    activateScoringConfigAction({ id: (await prepare(ctx)).draft.id }, probeDeps(ctx)),
};
