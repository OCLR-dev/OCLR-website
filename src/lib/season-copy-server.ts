import {
  draftSessions,
  captains,
  teams,
  discordResultSettings,
  pickemSettings,
  tournamentStages,
  tournamentRounds,
  refereeRoundPolicies,
  refereeRoundKeyRules,
  refereeKeyRulesTemplates,
  mappoolEvents,
  awardSettings,
} from "@/db/schema";
import { readBoundDrafts, saveBoundDraft } from "./copy-referee";
import { readPoolTemplates, savePoolTemplates } from "./copy-pools";
import { copyAwardWeekTemplate } from "./copy-calendar";
import { draftPresetForCopy } from "./draft-order";
import { draftTurnSequence } from "./live-season-columns";
import {
  groupConfigurationInputSchema,
  scoringRulesSchema,
  standingsRulesSchema,
} from "./competition-model";
import { refereeKeyRuleItemsSchema } from "./referee-key-rules-model";
import { persistRoundKeyRules } from "./round-key-rules";
import { refereePolicySchema } from "./referee-model";
import { persistRoundRefereePolicy } from "./round-referee-policy";
import {
  awardConfigurationSchema,
  defaultAwardThresholds,
} from "./award-model";
import type { Edition } from "./editions";
import type { Section } from "./season-copy";
import { createHash, randomUUID } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db";
import { editionState } from "@/db/schema";
import type { User } from "./auth/sessions";
import { assertCapability } from "./auth/staff";
import { storedEdition } from "./tournament-reads";
import { HttpError } from "./http-error";
import { copyOptions, type CopyPreview } from "./season-copy";

type Tx = Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0];
export async function readCopyPreview(
  tx: Tx,
  actor: User,
  source: string,
): Promise<CopyPreview> {
  await assertCapability(actor, "configure_tournament", source, tx);
  const [state] = await tx
    .select()
    .from(editionState)
    .where(eq(editionState.slug, source))
    .for("share");
  const saved = state && storedEdition(state);
  if (!saved) throw new HttpError(404, "Tournament not found.");
  const options = copyOptions(saved.edition, {
    fmMode: state.fmMode,
    fmRestrictions: state.fmRestrictions,
  });
  const advanced = await advancedOptions(tx, saved.edition, actor);
  const digest = createHash("sha256")
    .update(JSON.stringify({ options, advanced }))
    .digest("hex");
  return { source, revision: saved.revision, digest, options, advanced };
}
export async function previewCopy(actor: User, source: string) {
  return db().transaction(
    async (tx) => {
      await assertCapability(actor, "configure_tournament", undefined, tx);
      return readCopyPreview(tx, actor, source);
    },
    { isolationLevel: "repeatable read" },
  );
}

async function advancedOptions(tx: Tx, e: Edition, actor: User) {
  const [draft] = await tx
    .select({ turns: draftTurnSequence })
    .from(draftSessions)
    .where(eq(draftSessions.editionSlug, e.slug));
  const sourceTeams = draft?.turns.length
    ? await tx
        .select({ id: teams.id })
        .from(teams)
        .innerJoin(
          captains,
          and(
            eq(captains.editionSlug, teams.editionSlug),
            eq(captains.userId, teams.captainId),
          ),
        )
        .where(and(eq(teams.editionSlug, e.slug), isNull(teams.archivedAt)))
        .orderBy(captains.position)
    : [];
  const draftPreset = draftPresetForCopy(
    draft?.turns ?? [],
    e.draftPreset,
    sourceTeams.map((t) => t.id),
  );
  const [award] = await tx
    .select({
      weeks: awardSettings.weeks,
      sourceVersion: awardSettings.version,
      policy: awardSettings.policy,
      thresholds: awardSettings.thresholds,
    })
    .from(awardSettings)
    .where(eq(awardSettings.editionSlug, e.slug));
  const awards = awardConfigurationSchema.parse({
    weeks: [],
    policy: award?.policy,
    thresholds: award?.thresholds ?? defaultAwardThresholds,
  });
  const [predictions] = await tx
    .select({ enabled: pickemSettings.enabled })
    .from(pickemSettings)
    .where(eq(pickemSettings.editionSlug, e.slug));
  const [discord] = await tx
    .select({ locale: discordResultSettings.locale })
    .from(discordResultSettings)
    .where(eq(discordResultSettings.editionSlug, e.slug));
  const [stage] = await tx
    .select({ configuration: tournamentStages.groupConfiguration })
    .from(tournamentStages)
    .where(
      and(
        eq(tournamentStages.editionSlug, e.slug),
        eq(tournamentStages.kind, "group"),
      ),
    );
  const groups = stage?.configuration?.groups.map((g) => g.name) ?? [];
  const [template] = await tx
    .select({ items: refereeKeyRulesTemplates.items })
    .from(refereeKeyRulesTemplates)
    .where(eq(refereeKeyRulesTemplates.editionSlug, e.slug));
  const drafts = await readBoundDrafts(tx, actor, e.slug);
  const templates = await readPoolTemplates(tx, actor, e.slug);
  const rows = await tx
    .select({
      roundId: tournamentRounds.id,
      kind: tournamentStages.kind,
      name: tournamentRounds.name,
      position: tournamentRounds.position,
      scoring: tournamentRounds.scoringRules,
      standings: tournamentRounds.standingsRules,
      policy: refereeRoundPolicies.policy,
      reminders: refereeRoundKeyRules.items,
    })
    .from(tournamentRounds)
    .innerJoin(
      tournamentStages,
      eq(tournamentStages.id, tournamentRounds.stageId),
    )
    .leftJoin(
      refereeRoundPolicies,
      eq(refereeRoundPolicies.roundId, tournamentRounds.id),
    )
    .leftJoin(
      refereeRoundKeyRules,
      eq(refereeRoundKeyRules.roundId, tournamentRounds.id),
    )
    .where(eq(tournamentRounds.editionSlug, e.slug))
    .orderBy(tournamentStages.kind, tournamentRounds.position);
  const rounds = rows.map(
    ({
      roundId,
      kind,
      name,
      position,
      scoring,
      standings,
      policy,
      reminders,
    }) => {
      const pending = drafts.get(roundId) ?? null;
      const bound =
        !!pending || !!policy?.steps.some((step) => step.entryIds.length > 0);
      return {
        kind,
        name,
        position,
        scoring,
        standings,
        pools: templates.get(roundId) ?? [],
        reminders,
        pending,
        bound,
        policy: bound ? null : policy,
      };
    },
  );
  return {
    pickem: predictions?.enabled ?? e.pickemPreset ?? false,
    discordLocale: discord ? discord.locale : undefined,
    groups,
    keyRules: template ? template.items : null,
    draftPreset,
    awards: {
      ...awards,
      sourceVersion: award?.sourceVersion ?? 0,
      awardWeekTemplate: copyAwardWeekTemplate(
        award?.weeks ?? [],
        e.awardWeekTemplate,
      ),
      thresholds: awards.thresholds ?? defaultAwardThresholds,
    },
    rounds,
  };
}
export type AdvancedCopy = Awaited<ReturnType<typeof advancedOptions>>;

export async function saveCopiedRounds(
  tx: Tx,
  actor: User,
  slug: string,
  advanced: AdvancedCopy,
  sections: Section[],
) {
  if (sections.includes("discordLocale") && advanced.discordLocale)
    await tx.insert(discordResultSettings).values({
      editionSlug: slug,
      locale: advanced.discordLocale,
      revision: 1,
      enabled: false,
      proposalsEnabled: false,
    });
  if (sections.includes("awards")) {
    const { thresholds, policy } = advanced.awards;
    await tx
      .insert(awardSettings)
      .values({ editionSlug: slug, thresholds, policy });
  }
  if (sections.includes("keyRules") && advanced.keyRules) {
    await assertCapability(actor, "manage_fixtures", slug, tx);
    const saved = {
      items: refereeKeyRuleItemsSchema.parse(advanced.keyRules),
      revision: 1,
    };
    await tx
      .insert(refereeKeyRulesTemplates)
      .values({ editionSlug: slug, ...saved });
    await tx.insert(mappoolEvents).values({
      editionSlug: slug,
      actorId: actor.osuId,
      action: "key_rules_template",
      before: null,
      after: saved,
    });
  }
  const stages = new Map<string, string>();
  if (sections.includes("groups") && advanced.groups.length) {
    await assertCapability(actor, "manage_fixtures", slug, tx);
    const groupConfiguration = {
      version: randomUUID(),
      groups: advanced.groups.map((name) => ({
        name,
        key: randomUUID(),
        teamIds: [],
      })),
    };
    if (!groupConfigurationInputSchema.safeParse(groupConfiguration).success)
      throw new HttpError(409, "Check the source groups before copying.");
    const [stage] = await tx
      .insert(tournamentStages)
      .values({ editionSlug: slug, kind: "group", groupConfiguration })
      .returning({ id: tournamentStages.id });
    stages.set("group", stage.id);
  }
  if (!sections.includes("rounds")) return;
  await assertCapability(actor, "manage_fixtures", slug, tx);
  for (const row of advanced.rounds) {
    const scoring = row.scoring && scoringRulesSchema.safeParse(row.scoring);
    const standings =
      row.standings && standingsRulesSchema.safeParse(row.standings);
    if (
      (scoring &&
        (!scoring.success ||
          (scoring.data.series.type === "first_to" &&
            scoring.data.tiedMapPolicy === "count_as_draw") ||
          (scoring.data.exPlayersPerTeam ?? 0) >
            scoring.data.playersPerTeam)) ||
      (standings && (!standings.success || row.kind !== "group"))
    ) {
      throw new HttpError(
        409,
        "Check the source scoring and standings rules before copying.",
      );
    }
    let stageId = stages.get(row.kind);
    if (!stageId) {
      const [stage] = await tx
        .insert(tournamentStages)
        .values({ editionSlug: slug, kind: row.kind })
        .returning({ id: tournamentStages.id });
      stages.set(row.kind, stage.id);
      stageId = stage.id;
    }
    const [round] = await tx
      .insert(tournamentRounds)
      .values({
        editionSlug: slug,
        stageId,
        name: row.name,
        position: row.position,
        scoringRules: scoring
          ? { ...scoring.data, version: randomUUID() }
          : null,
        standingsRules: standings
          ? { ...standings.data, version: randomUUID() }
          : null,
      })
      .returning({ id: tournamentRounds.id });
    if (sections.includes("pools"))
      await savePoolTemplates(tx, actor, slug, round.id, row.pools);
    if (sections.includes("keyRules") && row.reminders)
      await persistRoundKeyRules(
        tx,
        actor,
        slug,
        round.id,
        0,
        refereeKeyRuleItemsSchema.parse(row.reminders),
      );
    if (row.pending && sections.includes("referee"))
      await saveBoundDraft(tx, actor, slug, round.id, row.pending);
    if (row.policy && sections.includes("referee")) {
      const policy = refereePolicySchema.safeParse(row.policy);
      if (!policy.success)
        throw new HttpError(
          409,
          "Check the source referee policy before copying.",
        );
      await persistRoundRefereePolicy(
        tx,
        actor,
        slug,
        round.id,
        0,
        policy.data,
      );
    }
  }
}
