import { sql } from "drizzle-orm";
import {
  discordDeliveryFailures,
  discordDeliveryStatuses,
} from "../lib/discord-result-contract";
import { fixtureStatuses } from "../lib/fixture-status";
import {
  customType,
  pgEnum,
  doublePrecision,
  check,
  integer,
  boolean,
  primaryKey,
  foreignKey,
  uniqueIndex,
  jsonb,
  uuid,
  unique,
  bigint,
  date,
  index,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  osuId: bigint("osu_id", { mode: "number" }).primaryKey(),
  username: text("username").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
export const playerContacts = pgTable("player_contacts", {
  osuId: bigint("osu_id", { mode: "number" })
    .primaryKey()
    .references(() => users.osuId, { onDelete: "cascade" }),
  qq: text("qq"),
  discordId: text("discord_id").unique(),
  discordUsername: text("discord_username"),
  discordStateHash: text("discord_state_hash"),
  discordStateExpiresAt: timestamp("discord_state_expires_at", {
    withTimezone: true,
  }),
});

// Evidence belongs to a confirmed osu! UID, independently of an OAuth account.
export const playerNames = pgTable(
  "player_names",
  {
    osuId: bigint("osu_id", { mode: "number" }).notNull(),
    username: text("username").notNull(),
    source: text("source").notNull(),
    editionSlug: text("edition_slug").notNull().default(""),
    reference: text("reference").notNull().default(""),
    published: boolean("published").notNull().default(false),
    firstObservedAt: timestamp("first_observed_at", { withTimezone: true }),
    lastObservedAt: timestamp("last_observed_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({
      columns: [t.osuId, t.username, t.source, t.editionSlug, t.reference],
    }),
    check(
      "player_names_uid",
      sql`${t.osuId} > 0 AND ${t.osuId} <= 9007199254740991`,
    ),
    check(
      "player_names_username",
      sql`length(${t.username}) BETWEEN 1 AND 300`,
    ),
    check(
      "player_names_source",
      sql`${t.source} IN ('account', 'osu_current', 'osu_previous', 'archive_player', 'archive_staff', 'archive_replacement')`,
    ),
    index("player_names_search_idx").on(sql`lower(${t.username})`),
  ],
);
// One site-wide default; visitor cookies remain independent overrides.
export const siteSettings = pgTable(
  "site_settings",
  {
    id: integer("id").primaryKey().default(1),
    defaultAppearance: text("default_appearance")
      .$type<import("@/lib/preferences").Appearance>()
      .notNull()
      .default("default"),
    // Retired switch: retained for migration compatibility, never gates Dominance.
    dominanceEnabled: boolean("dominance_enabled").notNull().default(false),
    revision: integer("revision").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("site_settings_singleton", sql`${t.id} = 1`),
    check("site_settings_revision", sql`${t.revision} >= 0`),
    check(
      "site_settings_appearance",
      sql`${t.defaultAppearance} IN ('default', 'cute-pastel', 'swiss-minimal', 'claymorphism', 'manga-halftone', 'glassmorphism', 'esports-broadcast', 'retro-arcade', 'frutiger-aero', 'skyline-pop', 'glacier-blue', 'sakura-circuit', 'graphite-arena', 'orbital-pulse', 'prism-overture', 'azure-brush', 'verdant-prelude', 'chromatic-origins', 'frost-waltz')`,
    ),
  ],
);
export const siteSettingEvents = pgTable(
  "site_setting_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: bigint("actor_id", { mode: "number" }).references(
      () => users.osuId,
      { onDelete: "set null" },
    ),
    before: text("before_appearance").notNull(),
    after: text("after_appearance").notNull(),
    beforeDominanceEnabled: boolean("before_dominance_enabled")
      .notNull()
      .default(false),
    afterDominanceEnabled: boolean("after_dominance_enabled")
      .notNull()
      .default(false),
    revision: integer("revision").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check("site_setting_events_revision", sql`${t.revision} > 0`),
    check(
      "site_setting_events_appearances",
      sql`${t.before} IN ('default', 'cute-pastel', 'swiss-minimal', 'claymorphism', 'manga-halftone', 'glassmorphism', 'esports-broadcast', 'retro-arcade', 'frutiger-aero', 'skyline-pop', 'glacier-blue', 'sakura-circuit', 'graphite-arena', 'orbital-pulse', 'prism-overture', 'azure-brush', 'verdant-prelude', 'chromatic-origins', 'frost-waltz') AND ${t.after} IN ('default', 'cute-pastel', 'swiss-minimal', 'claymorphism', 'manga-halftone', 'glassmorphism', 'esports-broadcast', 'retro-arcade', 'frutiger-aero', 'skyline-pop', 'glacier-blue', 'sakura-circuit', 'graphite-arena', 'orbital-pulse', 'prism-overture', 'azure-brush', 'verdant-prelude', 'chromatic-origins', 'frost-waltz') AND (${t.before} <> ${t.after} OR ${t.beforeDominanceEnabled} <> ${t.afterDominanceEnabled})`,
    ),
  ],
);
// Compact public provider projection; independent of OAuth identities/participation.
export const userProfileCache = pgTable(
  "user_profile_cache",
  {
    osuId: bigint("osu_id", { mode: "number" }).notNull(),
    mode: text("mode").notNull(),
    profile:
      jsonb("profile").$type<
        import("@/lib/osu-profile-model").OsuUserProfile
      >(),
    attemptedAt: timestamp("attempted_at", { withTimezone: true }).notNull(),
    retryAt: timestamp("retry_at", { withTimezone: true }).notNull(),
    refreshToken: uuid("refresh_token"),
    errorStatus: integer("error_status"),
  },
  (t) => [
    primaryKey({ columns: [t.osuId, t.mode] }),
    index("user_profile_cache_attempt_idx").on(t.attemptedAt),
    check(
      "user_profile_cache_id_positive",
      sql`${t.osuId} > 0 AND ${t.osuId} <= 9007199254740991`,
    ),
    check(
      "user_profile_cache_mode",
      sql`${t.mode} IN ('osu', 'taiko', 'fruits', 'mania')`,
    ),
  ],
);
export const otrRatingCache = pgTable("otr_rating_cache", {
  osuId: bigint("osu_id", { mode: "number" }).primaryKey(),
  rating: jsonb("rating").$type<import("@/lib/otr-rating-cache").OtrRating>(),
  retryAt: timestamp("retry_at", { withTimezone: true }).notNull(),
  attemptedOn: date("attempted_on"),
  notFoundAt: timestamp("not_found_at", { withTimezone: true }),
});
export const etxRatingCache = pgTable("etx_rating_cache", {
  osuId: bigint("osu_id", { mode: "number" }).primaryKey(),
  rating: jsonb("rating").$type<import("@/lib/etx-rating").EtxRating>(),
  attemptedOn: date("attempted_on").notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }),
});
// Only the daily Skill Issue worker writes this public rating projection.
export const sipRatingCache = pgTable("sip_rating_cache", {
  osuId: bigint("osu_id", { mode: "number" }).primaryKey(),
  value: doublePrecision("value"),
  snapshot:
    jsonb("snapshot").$type<import("@/lib/sip-rating-model").SipSnapshot>(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull(),
  // Negative-cache a 404 without advancing the time of a verified snapshot.
  notFoundAt: timestamp("not_found_at", { withTimezone: true }),
  attemptedOn: date("attempted_on"),
});
export const ratingRefreshCooldowns = pgTable(
  "rating_refresh_cooldowns",
  {
    provider: text("provider").$type<"etx" | "sip" | "otr">().primaryKey(),
    resumeAt: timestamp("resume_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    check(
      "rating_refresh_cooldowns_provider",
      sql`${t.provider} IN ('etx', 'sip', 'otr')`,
    ),
  ],
);
// Best-score (BP) projection used to estimate pp for accounts osu! reports
// without a current ranking. Historical archive players have no users row, so
// this table intentionally has no OAuth identity foreign key.
export const playerBestScoreCache = pgTable(
  "player_best_score_cache",
  {
    osuId: bigint("osu_id", { mode: "number" }).primaryKey(),
    scores: jsonb(
      "scores",
    ).$type<import("@/lib/player-best-scores-model").PlayerBestScore[]>(),
    scoreCount: integer("score_count").notNull().default(0),
    playCount: integer("play_count"),
    basePp: doublePrecision("base_pp"),
    bonusPp: doublePrecision("bonus_pp"),
    derivedPp: doublePrecision("derived_pp"),
    source: text("source", { enum: ["api", "web"] }),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }),
    retryAt: timestamp("retry_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    // Negative cache for a missing/unavailable profile without erasing a
    // previously verified best-score list.
    notFoundAt: timestamp("not_found_at", { withTimezone: true }),
    errorStatus: integer("error_status"),
  },
  (t) => [
    index("player_best_score_cache_retry_idx").on(t.retryAt),
    check(
      "player_best_score_cache_id_positive",
      sql`${t.osuId} > 0 AND ${t.osuId} <= 9007199254740991`,
    ),
    check(
      "player_best_score_cache_scores",
      sql`${t.scores} IS NULL OR (jsonb_typeof(${t.scores}) = 'array' AND jsonb_array_length(${t.scores}) <= 100)`,
    ),
    check(
      "player_best_score_cache_count",
      sql`${t.scoreCount} >= 0 AND ${t.scoreCount} <= 100`,
    ),
    check(
      "player_best_score_cache_play_count",
      sql`${t.playCount} IS NULL OR ${t.playCount} >= 0`,
    ),
    check(
      "player_best_score_cache_pp",
      sql`(${t.basePp} IS NULL OR ${t.basePp} >= 0) AND (${t.bonusPp} IS NULL OR ${t.bonusPp} >= 0) AND (${t.derivedPp} IS NULL OR ${t.derivedPp} >= 0)`,
    ),
    check(
      "player_best_score_cache_source",
      sql`${t.source} IS NULL OR ${t.source} IN ('api', 'web')`,
    ),
  ],
);
export const sessions = pgTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("sessions_expiry_idx").on(table.expiresAt),
    index("sessions_user_idx").on(table.userId),
  ],
);
export const accountPreviews = pgTable(
  "account_previews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    sessionHash: text("session_hash").references(() => sessions.tokenHash, {
      onDelete: "set null",
    }),
    operatorId: bigint("operator_id", { mode: "number" }).notNull(),
    targetId: bigint("target_id", { mode: "number" }).notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  (table) => [
    index("account_previews_session_idx").on(table.sessionHash),
    uniqueIndex("account_previews_active_session_idx")
      .on(table.sessionHash)
      .where(sql`${table.endedAt} IS NULL`),
  ],
);
export const oauthStates = pgTable(
  "oauth_states",
  {
    stateHash: text("state_hash").primaryKey(),
    desktopRequestId: uuid("desktop_request_id"),
    pickemReturnTo: text("pickem_return_to"),
    chatReturnEdition: text("chat_return_edition"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("oauth_states_expiry_idx").on(table.expiresAt)],
);

// This credential family is deliberately distinct from browser sessions.
export const developerApiTokens = pgTable(
  "developer_api_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    sessionHash: text("session_hash")
      .notNull()
      .references(() => sessions.tokenHash, { onDelete: "cascade" }),
    userId: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId, { onDelete: "cascade" }),
    origin: text("origin").notNull(),
    ports: integer("ports").array(),
    scopes: jsonb("scopes")
      .$type<import("@/lib/developer-api-model").DeveloperApiScope[]>()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    index("developer_api_tokens_user_idx").on(t.userId),
    index("developer_api_tokens_session_idx").on(t.sessionHash),
    check("developer_api_tokens_hash", sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
    check(
      "developer_api_tokens_ports",
      sql`${t.ports} IS NULL OR (array_ndims(${t.ports}) = 1 AND cardinality(${t.ports}) BETWEEN 1 AND 20 AND array_position(${t.ports}, NULL) IS NULL AND 1 <= ALL(${t.ports}) AND 65535 >= ALL(${t.ports}))`,
    ),
    check(
      "developer_api_tokens_expiry",
      sql`${t.expiresAt} > ${t.createdAt} AND ${t.expiresAt} <= ${t.createdAt} + interval '1 hour'`,
    ),
    check(
      "developer_api_tokens_scopes",
      sql`jsonb_typeof(${t.scopes}) = 'array' AND jsonb_array_length(${t.scopes}) BETWEEN 1 AND 4 AND ${t.scopes} <@ '["identity:read","tournaments:read","tournaments:private:read","profiles:read"]'::jsonb`,
    ),
  ],
);
// Retain authorization history after logout cascades the credential itself.
export const developerApiEvents = pgTable(
  "developer_api_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: bigint("actor_id", { mode: "number" }).references(
      () => users.osuId,
      { onDelete: "set null" },
    ),
    accessId: uuid("access_id").notNull(),
    action: text("action").$type<"create" | "revoke">().notNull(),
    detail: jsonb("detail")
      .$type<{
        before:
          import("@/lib/developer-api-model").DeveloperTokenMetadata | null;
        after: import("@/lib/developer-api-model").DeveloperTokenMetadata;
      }>()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "developer_api_events_action",
      sql`${t.action} IN ('create', 'revoke')`,
    ),
  ],
);

export const streamingApiTokens = pgTable(
  "streaming_api_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tokenHash: text("token_hash").notNull().unique(),
    sessionHash: text("session_hash")
      .notNull()
      .references(() => sessions.tokenHash, { onDelete: "cascade" }),
    userId: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId, { onDelete: "cascade" }),
    origin: text("origin").notNull(),
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    scopes: jsonb("scopes")
      .$type<import("@/lib/streaming-api-model").StreamingApiScope[]>()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    index("streaming_api_tokens_user_idx").on(t.userId),
    index("streaming_api_tokens_session_idx").on(t.sessionHash),
    check("streaming_api_tokens_hash", sql`${t.tokenHash} ~ '^[0-9a-f]{64}$'`),
    check(
      "streaming_api_tokens_expiry",
      sql`${t.expiresAt} > ${t.createdAt} AND ${t.lastUsedAt} >= ${t.createdAt} AND ${t.expiresAt} <= ${t.lastUsedAt} + interval '1 hour'`,
    ),
    check(
      "streaming_api_tokens_scopes",
      sql`jsonb_typeof(${t.scopes}) = 'array' AND jsonb_array_length(${t.scopes}) = 1 AND ${t.scopes} <@ '["streaming:read"]'::jsonb`,
    ),
  ],
);
// Retain authorization history after logout cascades the credential itself.
export const streamingApiEvents = pgTable(
  "streaming_api_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: bigint("actor_id", { mode: "number" }).references(
      () => users.osuId,
      { onDelete: "set null" },
    ),
    accessId: uuid("access_id").notNull(),
    action: text("action").$type<"create" | "revoke">().notNull(),
    detail: jsonb("detail")
      .$type<{
        before:
          import("@/lib/streaming-api-model").StreamingTokenMetadata | null;
        after: import("@/lib/streaming-api-model").StreamingTokenMetadata;
      }>()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "streaming_api_events_action",
      sql`${t.action} IN ('create', 'revoke')`,
    ),
  ],
);

export const registrationStatus = pgEnum("registration_status", [
  "pending",
  "deferred",
  "accepted",
  "rejected",
  "withdrawn",
]);
export const fmMode = pgEnum("fm_mode", ["free_mod", "force_mod"]);
export const editionState = pgTable("edition_state", {
  slug: text("slug").primaryKey(),
  fmMode: fmMode("fm_mode").notNull().default("free_mod"),
  fmRestrictions: text("fm_restrictions").notNull().default(""),
  configuration:
    jsonb("configuration").$type<
      import("../lib/editions").EditionConfiguration
    >(),
  configurationVersion: integer("configuration_version").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  configurationUpdatedAt: timestamp("configuration_updated_at", {
    withTimezone: true,
  })
    .notNull()
    .defaultNow(),
  lockedAt: timestamp("locked_at", { withTimezone: true }),
  registrationPausedAt: timestamp("registration_paused_at", {
    withTimezone: true,
  }),
  setupVersion: integer("setup_version").notNull().default(0),
  poolPublished: boolean("pool_published").notNull().default(false),
});
export const editionRevisions = pgTable(
  "edition_revisions",
  {
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    version: integer("version").notNull(),
    configuration: jsonb("configuration")
      .$type<import("../lib/editions").EditionConfiguration>()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.editionSlug, t.version] })],
);
export const importedPlayerRatings = pgTable(
  "imported_player_ratings",
  {
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug, { onDelete: "cascade" }),
    userId: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId, { onDelete: "cascade" }),
    source: text("source").$type<"sip" | "etx">().notNull(),
    value: doublePrecision("value").notNull(),
    etxMods:
      jsonb("etx_mods").$type<import("@/lib/etx-rating-model").EtxMods>(),
    importedAt: timestamp("imported_at", { withTimezone: true }),
    provisional: boolean("provisional").notNull().default(false),
    outdated: boolean("outdated").notNull().default(false),
  },
  (t) => [
    primaryKey({ columns: [t.editionSlug, t.source, t.userId] }),
    check("imported_player_ratings_source", sql`${t.source} IN ('sip', 'etx')`),
    check(
      "imported_player_ratings_value",
      sql`${t.value} > '-Infinity'::float8 AND ${t.value} < 'Infinity'::float8 AND (${t.source} = 'sip' OR ${t.value} >= 0)`,
    ),
  ],
);
// Reviewed graphs can be installed before their historical archive is imported.
// Readers verify them against the matching saved archive before showing them.
export const historicalBrackets = pgTable("historical_brackets", {
  editionSlug: text("edition_slug").primaryKey(),
  sourceUrl: text("source_url").notNull(),
  matchCount: integer("match_count").notNull(),
  advancementCount: integer("advancement_count").notNull(),
});

export const historicalBracketMatches = pgTable(
  "historical_bracket_matches",
  {
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => historicalBrackets.editionSlug),
    fixtureId: text("fixture_id").notNull(),
    position: integer("position").notNull(),
    lane: text("lane").$type<"upper" | "lower" | "grand-final">().notNull(),
    teamA: text("team_a").notNull(),
    teamB: text("team_b").notNull(),
    winnerSlot: integer("winner_slot").$type<0 | 1>().notNull(),
    seedA: text("seed_a"),
    seedB: text("seed_b"),
  },
  (t) => [
    primaryKey({ columns: [t.editionSlug, t.fixtureId] }),
    unique("historical_bracket_match_position").on(t.editionSlug, t.position),
    check(
      "historical_bracket_match_slots",
      sql`${t.position} >= 0 AND ${t.teamA} <> ${t.teamB} AND ${t.winnerSlot} IN (0, 1)`,
    ),
    check(
      "historical_bracket_match_lane",
      sql`${t.lane} IN ('upper', 'lower', 'grand-final')`,
    ),
  ],
);

export const historicalBracketAdvancements = pgTable(
  "historical_bracket_advancements",
  {
    editionSlug: text("edition_slug").notNull(),
    targetFixtureId: text("target_fixture_id").notNull(),
    targetSlot: integer("target_slot").$type<0 | 1>().notNull(),
    sourceFixtureId: text("source_fixture_id").notNull(),
    outcome: text("outcome").$type<"winner" | "loser">().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.editionSlug, t.targetFixtureId, t.targetSlot] }),
    unique("historical_bracket_source_outcome").on(
      t.editionSlug,
      t.sourceFixtureId,
      t.outcome,
    ),
    foreignKey({
      name: "historical_bracket_advancement_target_fk",
      columns: [t.editionSlug, t.targetFixtureId],
      foreignColumns: [
        historicalBracketMatches.editionSlug,
        historicalBracketMatches.fixtureId,
      ],
    }),
    foreignKey({
      name: "historical_bracket_advancement_source_fk",
      columns: [t.editionSlug, t.sourceFixtureId],
      foreignColumns: [
        historicalBracketMatches.editionSlug,
        historicalBracketMatches.fixtureId,
      ],
    }),
    check(
      "historical_bracket_advancement_slots",
      sql`${t.targetSlot} IN (0, 1) AND ${t.outcome} IN ('winner', 'loser') AND ${t.targetFixtureId} <> ${t.sourceFixtureId}`,
    ),
  ],
);

export const registrations = pgTable(
  "registrations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    userId: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId, { onDelete: "cascade" }),
    status: registrationStatus("status").notNull().default("pending"),
    source: text("source")
      .$type<"player" | "staff">()
      .notNull()
      .default("player"),
    rulesVersion: text("rules_version"),
    eligibilityAcknowledged: boolean("eligibility_acknowledged"),
    eligibilityVerification: jsonb("eligibility_verification").$type<
      import("@/lib/eligibility-model").EligibilityVerification
    >(),
    configurationVersion: integer("configuration_version"),
    answers: jsonb("answers").$type<Record<string, string>>().notNull(),
    attempt: integer("attempt").notNull().default(1),
    statusReason: text("status_reason"),
    draftUnavailableReason: text("draft_unavailable_reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    foreignKey({
      name: "registrations_configuration_fk",
      columns: [table.editionSlug, table.configurationVersion],
      foreignColumns: [editionRevisions.editionSlug, editionRevisions.version],
    }),
    check(
      "registrations_source_valid",
      sql`${table.source} IN ('player', 'staff')`,
    ),
    check(
      "registrations_staff_no_ack",
      sql`${table.source} <> 'staff' OR (${table.rulesVersion} IS NULL AND ${table.eligibilityAcknowledged} IS NULL AND ${table.answers} = '{}'::jsonb)`,
    ),
    unique("registrations_edition_user_unique").on(
      table.editionSlug,
      table.userId,
    ),
    index("registrations_status_idx").on(table.editionSlug, table.status),
    check("registrations_attempt_positive", sql`${table.attempt} > 0`),
  ],
);
export const registrationAnswers = pgTable(
  "registration_answers",
  {
    registrationId: uuid("registration_id")
      .notNull()
      .references(() => registrations.id, { onDelete: "cascade" }),
    questionId: text("question_id").notNull(),
    value: text("value").notNull(),
  },
  (t) => [primaryKey({ columns: [t.registrationId, t.questionId] })],
);

export type RegistrationAttemptSnapshot = Omit<
  typeof registrations.$inferSelect,
  "createdAt" | "updatedAt"
> & { createdAt: string; updatedAt: string };
export const registrationAttempts = pgTable(
  "registration_attempts",
  {
    registrationId: uuid("registration_id")
      .notNull()
      .references(() => registrations.id, { onDelete: "cascade" }),
    attempt: integer("attempt").notNull(),
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    configurationVersion: integer("configuration_version"),
    snapshot: jsonb("snapshot").$type<RegistrationAttemptSnapshot>().notNull(),
    archivedBy: bigint("archived_by", { mode: "number" }).references(
      () => users.osuId,
      { onDelete: "set null" },
    ),
    archivedAt: timestamp("archived_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.registrationId, t.attempt] }),
    check("registration_attempts_positive", sql`${t.attempt} > 0`),
    foreignKey({
      name: "registration_attempts_configuration_fk",
      columns: [t.editionSlug, t.configurationVersion],
      foreignColumns: [editionRevisions.editionSlug, editionRevisions.version],
    }),
  ],
);
export const registrationEvents = pgTable(
  "registration_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    registrationId: uuid("registration_id")
      .notNull()
      .references(() => registrations.id, { onDelete: "cascade" }),
    actorId: bigint("actor_id", { mode: "number" }).references(
      () => users.osuId,
      { onDelete: "set null" },
    ),
    operation: text("operation").$type<
      "staff_remove" | "staff_restore" | "player_withdraw" | "player_reapply"
    >(),
    attempt: integer("attempt").notNull().default(1),
    fromStatus: registrationStatus("from_status"),
    toStatus: registrationStatus("to_status").notNull(),
    reason: text("reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("registration_events_registration_idx").on(table.registrationId),
    check(
      "registration_events_operation_valid",
      sql`${table.operation} IS NULL OR ${table.operation} IN ('staff_remove', 'staff_restore', 'player_withdraw', 'player_reapply')`,
    ),
    check("registration_events_attempt_positive", sql`${table.attempt} > 0`),
  ],
);

export const captains = pgTable(
  "captains",
  {
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    userId: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId),
    position: integer("position").notNull(),
    published: boolean("published").notNull().default(false),
  },
  (table) => [
    primaryKey({ columns: [table.editionSlug, table.userId] }),
    unique("captains_edition_position_unique").on(
      table.editionSlug,
      table.position,
    ),
  ],
);
export const captainDiscordBindings = pgTable(
  "captain_discord_bindings",
  {
    editionSlug: text("edition_slug").notNull(),
    captainId: bigint("captain_id", { mode: "number" }).notNull(),
    discordUserId: text("discord_user_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.editionSlug, t.captainId] }),
    foreignKey({
      name: "captain_discord_appointment_fk",
      columns: [t.editionSlug, t.captainId],
      foreignColumns: [captains.editionSlug, captains.userId],
    }).onDelete("cascade"),
    unique("captain_discord_user_per_edition").on(t.editionSlug, t.discordUserId),
    check("captain_discord_valid_user_id", sql`${t.discordUserId} ~ '^[1-9][0-9]{16,19}$' AND (length(${t.discordUserId}) < 20 OR ${t.discordUserId} COLLATE "C" <= '18446744073709551615')`),
  ],
);

export const editionEvents = pgTable(
  "edition_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    actorId: bigint("actor_id", { mode: "number" }).references(
      () => users.osuId,
      { onDelete: "set null" },
    ),
    kind: text("kind").notNull(),
    reason: text("reason"),
    detail: jsonb("detail").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("edition_events_edition_idx").on(table.editionSlug)],
);

// Classification is edition/ruleset-specific; the source inventory fingerprint
// invalidates it when upstream badges change. Private evidence stays in audit.
export const badgeReviews = pgTable(
  "badge_reviews",
  {
    editionSlug: text("edition_slug").notNull(),
    userId: bigint("user_id", { mode: "number" }).notNull(),
    mode: text("mode")
      .$type<import("@/lib/osu-profile-model").ProfileMode>()
      .notNull(),
    fingerprint: text("fingerprint").notNull(),
    classifications: jsonb("classifications")
      .$type<import("@/lib/bws-model").BadgeClassification[]>()
      .notNull(),
    version: integer("version").notNull().default(1),
    reviewedBy: bigint("reviewed_by", { mode: "number" }).notNull(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.editionSlug, t.userId, t.mode] }),
    foreignKey({
      columns: [t.editionSlug, t.userId],
      foreignColumns: [registrations.editionSlug, registrations.userId],
    }),
    check(
      "badge_review_mode",
      sql`${t.mode} IN ('osu', 'taiko', 'fruits', 'mania')`,
    ),
    check("badge_review_version", sql`${t.version} > 0`),
    check(
      "badge_review_inventory",
      sql`jsonb_typeof(${t.classifications}) = 'array' AND jsonb_array_length(${t.classifications}) <= 100`,
    ),
  ],
);

export const teams = pgTable(
  "teams",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    captainId: bigint("captain_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId),
    avatarKey: uuid("avatar_key"),
    name: text("name").notNull(),
    capacity: integer("capacity"),
    identityPublished: boolean("identity_published").notNull().default(false),
    rosterPublished: boolean("roster_published").notNull().default(false),
    finalizedAt: timestamp("finalized_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
  },
  (table) => [
    unique("teams_id_edition_unique").on(table.id, table.editionSlug),
    uniqueIndex("teams_active_captain_unique")
      .on(table.editionSlug, table.captainId)
      .where(sql`${table.archivedAt} IS NULL`),
  ],
);
// Team support roles are separate from playing memberships and staff capabilities.
export const teamCoaches = pgTable(
  "team_coaches",
  {
    teamId: uuid("team_id").notNull(),
    editionSlug: text("edition_slug").notNull(),
    userId: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId),
  },
  (t) => [
    primaryKey({ columns: [t.teamId, t.userId] }),
    foreignKey({
      columns: [t.teamId, t.editionSlug],
      foreignColumns: [teams.id, teams.editionSlug],
    }),
  ],
);

export const memberships = pgTable(
  "memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionSlug: text("edition_slug").notNull(),
    teamId: uuid("team_id").notNull(),
    userId: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId),
    origin: text("origin").notNull(),
    joinedAt: timestamp("joined_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    leftAt: timestamp("left_at", { withTimezone: true }),
  },
  (table) => [
    foreignKey({
      columns: [table.teamId, table.editionSlug],
      foreignColumns: [teams.id, teams.editionSlug],
    }),
    uniqueIndex("membership_active_edition_user_unique")
      .on(table.editionSlug, table.userId)
      .where(sql`${table.leftAt} IS NULL`),
    index("membership_team_idx").on(table.teamId),
  ],
);

export const draftState = pgEnum("draft_state", [
  "setup",
  "ready",
  "live",
  "paused",
  "completed",
  "finalized",
  "aborted",
]);
export const draftSessions = pgTable("draft_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  editionSlug: text("edition_slug")
    .notNull()
    .unique()
    .references(() => editionState.slug),
  state: draftState("state").notNull().default("setup"),
  version: integer("version").notNull().default(0),
  turnIndex: integer("turn_index").notNull().default(0),
  turnSequence: jsonb("turn_sequence").$type<string[]>().notNull().default([]),
  pool: jsonb("pool").$type<number[]>().notNull().default([]),
  publicVersion: integer("public_version").notNull().default(0),
  publishedRevision: integer("published_revision").notNull().default(-1),
  publicSnapshot:
    jsonb("public_snapshot").$type<import("../lib/draft-types").DraftBoard>(),
  captainSnapshot:
    jsonb("captain_snapshot").$type<
      import("../lib/draft-types").CaptainBoard
    >(),
});
export const draftRecordings = pgTable("draft_recordings", {
  sessionId: uuid("session_id")
    .primaryKey()
    .references(() => draftSessions.id, { onDelete: "cascade" }),
  vodUrl: text("vod_url").notNull(),
});
export const draftPoolEntries = pgTable(
  "draft_pool_entries",
  {
    sessionId: uuid("session_id")
      .notNull()
      .references(() => draftSessions.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    userId: bigint("user_id", { mode: "number" }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.sessionId, t.position] }),
    index("draft_pool_entries_membership_idx").on(t.sessionId, t.userId),
    check("draft_pool_entry_position", sql`${t.position} > 0`),
    check(
      "draft_pool_entry_user",
      sql`${t.userId} BETWEEN 1 AND 9007199254740991`,
    ),
  ],
);

export const draftTurnSlots = pgTable(
  "draft_turn_slots",
  {
    sessionId: uuid("session_id")
      .notNull()
      .references(() => draftSessions.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    teamId: uuid("team_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.sessionId, t.position] }),
    check("draft_turn_slot_position", sql`${t.position} > 0`),
  ],
);

export const draftPicks = pgTable(
  "draft_picks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => draftSessions.id),
    turnIndex: integer("turn_index").notNull(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id),
    captainId: bigint("captain_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId),
    playerId: bigint("player_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId),
    actorId: bigint("actor_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId),
    mode: text("mode").$type<"captain_direct" | "staff_on_behalf">().notNull(),
    requestKey: uuid("request_key").notNull(),
    requestHash: text("request_hash").notNull(),
    revision: integer("revision").notNull(),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("draft_active_turn_unique")
      .on(table.sessionId, table.turnIndex)
      .where(sql`${table.voidedAt} IS NULL`),
    uniqueIndex("draft_active_player_unique")
      .on(table.sessionId, table.playerId)
      .where(sql`${table.voidedAt} IS NULL`),
    unique("draft_actor_request_unique").on(
      table.sessionId,
      table.actorId,
      table.requestKey,
    ),
  ],
);

export const staffRole = pgEnum("staff_role", [
  "admin",
  "mappooler",
  "referee",
  "developer",
  "streamer",
  "tester",
  "replayer",
  "designer",
  "commentator",
  "mapper",
]);
export const staffRoles = pgTable(
  "staff_roles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId, { onDelete: "cascade" }),
    editionSlug: text("edition_slug").references(() => editionState.slug),
    role: staffRole("role").notNull(),
    grantedBy: bigint("granted_by", { mode: "number" }).notNull(),
    grantedAt: timestamp("granted_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    aboutPublished: boolean("about_published").notNull().default(false),
  },
  (t) => [
    uniqueIndex("staff_global_role_unique")
      .on(t.userId, t.role)
      .where(sql`${t.editionSlug} IS NULL AND ${t.revokedAt} IS NULL`),
    uniqueIndex("staff_scoped_role_unique")
      .on(t.userId, t.role, t.editionSlug)
      .where(sql`${t.editionSlug} IS NOT NULL AND ${t.revokedAt} IS NULL`),
    index("staff_roles_user_idx").on(t.userId),
    check(
      "developer_global_only",
      sql`${t.role}::text <> 'developer' OR ${t.editionSlug} IS NULL`,
    ),
  ],
);
export const staffRoleEvents = pgTable(
  "staff_role_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    grantId: uuid("grant_id")
      .notNull()
      .references(() => staffRoles.id, { onDelete: "cascade" }),
    actorId: bigint("actor_id", { mode: "number" }).notNull(),
    targetId: bigint("target_id", { mode: "number" }).notNull(),
    role: staffRole("role").notNull(),
    editionSlug: text("edition_slug"),
    action: text("action")
      .$type<"grant" | "revoke" | "publish_profile" | "hide_profile">()
      .notNull(),
    reason: text("reason"),
    before: jsonb("before").$type<Record<string, unknown>>(),
    after: jsonb("after").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("staff_role_events_grant_idx").on(t.grantId)],
);

export const stageKind = pgEnum("stage_kind", [
  "group",
  "knockout",
  "exhibition",
]);
export const tournamentStages = pgTable(
  "tournament_stages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    kind: stageKind("kind").notNull(),
    version: integer("version").notNull().default(0),
    groupConfiguration: jsonb("group_configuration").$type<
      import("../lib/competition-model").GroupConfiguration
    >(),
    groupsPublishedAt: timestamp("groups_published_at", { withTimezone: true }),
  },
  (t) => [
    unique("stage_edition_kind_unique").on(t.editionSlug, t.kind),
    unique("stage_id_edition_unique").on(t.id, t.editionSlug),
  ],
);
export const tournamentRounds = pgTable(
  "tournament_rounds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionSlug: text("edition_slug").notNull(),
    stageId: uuid("stage_id").notNull(),
    name: text("name").notNull(),
    position: integer("position").notNull(),
    version: integer("version").notNull().default(0),
    scoringRules:
      jsonb("scoring_rules").$type<
        import("../lib/competition-model").ScoringRules
      >(),
    standingsRules:
      jsonb("standings_rules").$type<
        import("../lib/competition-model").StandingsRules
      >(),
  },
  (t) => [
    foreignKey({
      columns: [t.stageId, t.editionSlug],
      foreignColumns: [tournamentStages.id, tournamentStages.editionSlug],
    }),
    unique("round_stage_position_unique").on(t.stageId, t.position),
    unique("round_id_edition_unique").on(t.id, t.editionSlug),
  ],
);
export const mappoolCategory = pgEnum("mappool_category", [
  "NM",
  "HD",
  "DT",
  "HR",
  "FM",
  "TB",
]);
export const mappools = pgTable(
  "mappools",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionSlug: text("edition_slug").notNull(),
    roundId: uuid("round_id").notNull(),
    name: text("name").notNull(),
    referenceSr: doublePrecision("reference_sr"),
    plannedSlotCounts: jsonb("planned_slot_counts")
      .$type<import("../lib/mappool-model").PlannedSlotCounts>()
      .notNull()
      .default({}),
    // Kept for legacy practice records and migration history.
    fmMode: fmMode("fm_mode"),
    fmRestrictions: text("fm_restrictions").notNull().default(""),
    mappackUrl: text("mappack_url"),
    version: integer("version").notNull().default(0),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    selectionLockedAt: timestamp("selection_locked_at", { withTimezone: true }),
    showcaseAt: timestamp("showcase_at", { withTimezone: true }),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.roundId, t.editionSlug],
      foreignColumns: [tournamentRounds.id, tournamentRounds.editionSlug],
    }),
    unique("pool_round_name_unique").on(t.roundId, t.name),
    unique("pool_id_edition_unique").on(t.id, t.editionSlug),
    unique("pool_id_round_edition_unique").on(t.id, t.roundId, t.editionSlug),
    index("pool_public_edition_idx").on(t.editionSlug, t.publishedAt),
    check(
      "mappool_reference_sr_valid",
      sql`${t.referenceSr} >= 0 AND ${t.referenceSr} < 'Infinity'::float8`,
    ),
  ],
);
export const mappoolShowcaseRecordings = pgTable("mappool_showcase_recordings", {
  poolId: uuid("pool_id")
    .primaryKey()
    .references(() => mappools.id, { onDelete: "cascade" }),
  vodUrl: text("vod_url").notNull(),
});
export const mappoolShowcaseAccess = pgTable(
  "mappool_showcase_access",
  {
    poolId: uuid("pool_id")
      .notNull()
      .references(() => mappools.id, { onDelete: "cascade" }),
    userId: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId, { onDelete: "cascade" }),
    approvedVersion: integer("approved_version").notNull(),
    // Legacy storage retained for older releases. Current Showcase grants include replays.
    allowReplays: boolean("allow_replays").notNull().default(false),
    approvedLockAt: timestamp("approved_lock_at", {
      withTimezone: true,
    }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.poolId, t.userId] })],
);
export const mappoolEntries = pgTable(
  "mappool_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    poolId: uuid("pool_id")
      .notNull()
      .references(() => mappools.id),
    category: mappoolCategory("category").notNull(),
    position: integer("position").notNull(),
    beatmapId: bigint("beatmap_id", { mode: "number" }).notNull(),
    downloadMirror: text("download_mirror"),
    metadata: jsonb("metadata")
      .$type<import("../lib/mappool-model").BeatmapMetadata>()
      .notNull(),
    source:
      jsonb("source").$type<
        import("../lib/exhibition-pools").HistoricalMapSource
      >(),
    metadataFetchedAt: timestamp("metadata_fetched_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("pool_slot_unique").on(t.poolId, t.category, t.position),
    index("pool_entry_pool_idx").on(t.poolId),
  ],
);
export const mappoolReviews = pgTable(
  "mappool_reviews",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entryId: uuid("entry_id")
      .notNull()
      .references(() => mappoolEntries.id, { onDelete: "cascade" }),
    beatmapId: bigint("beatmap_id", { mode: "number" }).notNull(),
    authorId: bigint("author_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId, { onDelete: "cascade" }),
    requestId: uuid("request_id").notNull(),
    rating: integer("rating").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("mappool_review_author_entry").on(t.entryId, t.beatmapId, t.authorId),
    unique("mappool_review_author_request").on(t.authorId, t.requestId),
    index("mappool_review_entry_time").on(t.entryId, t.beatmapId, t.createdAt),
    check("mappool_review_rating", sql`${t.rating} BETWEEN 1 AND 5`),
    check("mappool_review_body", sql`char_length(btrim(${t.body})) BETWEEN 1 AND 1000`),
  ],
);

export const mappoolEntrySuggesters = pgTable(
  "mappool_entry_suggesters",
  {
    entryId: uuid("entry_id")
      .primaryKey()
      .references(() => mappoolEntries.id, { onDelete: "cascade" }),
    osuId: bigint("osu_id", { mode: "number" }),
    username: text("username").notNull(),
    // Retain the original attribution if the private candidate is later removed.
    candidateId: uuid("candidate_id"),
  },
  (t) => [
    check(
      "mappool_entry_suggester_username",
      sql`char_length(btrim(${t.username})) BETWEEN 1 AND 80`,
    ),
    check(
      "mappool_entry_suggester_candidate_requires_osu",
      sql`${t.candidateId} IS NULL OR ${t.osuId} IS NOT NULL`,
    ),
  ],
);
export const mappoolEntrySkillsets = pgTable(
  "mappool_entry_skillsets",
  {
    entryId: uuid("entry_id")
      .primaryKey()
      .references(() => mappoolEntries.id, { onDelete: "cascade" }),
    skillsetTags: text("skillset_tags")
      .array()
      .$type<import("../lib/mappool-skillsets").SkillsetTag[]>()
      .notNull()
      .default(sql`'{}'::text[]`),
    skillsetVersion: integer("skillset_version").notNull().default(1),
  },
  (t) => [
    check(
      "mappool_entry_skillset_version_valid",
      sql`${t.skillsetVersion} > 0`,
    ),
  ],
);
export const mappoolBeatmapCache = pgTable("mappool_beatmap_cache", {
  entryId: uuid("entry_id")
    .primaryKey()
    .references(() => mappoolEntries.id, { onDelete: "cascade" }),
  fileKey: uuid("file_key").notNull().unique(),
  beatmapMd5: text("beatmap_md5").notNull(),
  sha256: text("sha256").notNull(),
  size: integer("size").notNull(),
  source: text("source", { enum: ["mirror", "upload"] }).notNull(),
  cachedAt: timestamp("cached_at", { withTimezone: true }).notNull(),
});
// Keep a version after removal so stale confirmations cannot recreate a package.
export const archiveBeatmapCache = pgTable(
  "archive_beatmap_cache",
  {
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug, { onDelete: "cascade" }),
    beatmapId: bigint("beatmap_id", { mode: "number" }).notNull(),
    version: integer("version").notNull(),
    package: jsonb("package").$type<{
      source: "upload" | "mirror";
      fileKey: string;
      size: number;
      sha256: string;
      md5: string;
      setId?: number;
      cachedAt: string;
    }>(),
  },
  (t) => [primaryKey({ columns: [t.editionSlug, t.beatmapId] })],
);
/** Current provider data shared by published pools, independent of tournament revisions. */
export const beatmapDifficultySnapshots = pgTable(
  "beatmap_difficulty_snapshots",
  {
    beatmapId: bigint("beatmap_id", { mode: "number" }).primaryKey(),
    snapshot:
      jsonb("snapshot").$type<
        import("../lib/mappool-model").DifficultySnapshot
      >(),
    retryAt: timestamp("retry_at", { withTimezone: true }),
  },
  (t) => [check("beatmap_difficulty_positive_id", sql`${t.beatmapId} > 0`)],
);
export const mappoolReplays = pgTable(
  "mappool_replays",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    entryId: uuid("entry_id")
      .notNull()
      .references(() => mappoolEntries.id),
    sha256: text("sha256").notNull(),
    filename: text("filename").notNull(),
    size: integer("size").notNull(),
    description: text("description").notNull().default(""),
    preferred: boolean("preferred").notNull().default(false),
    // Legacy opt-in retained for compatibility with earlier releases.
    publicPlayback: boolean("public_playback").notNull().default(false),
    uploaderId: bigint("uploader_id", { mode: "number" }).notNull(),
    uploaderName: text("uploader_name").notNull(),
    summary: jsonb("summary")
      .$type<import("../lib/replay-model").ReplaySummary>()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("replay_entry_sha_unique").on(t.entryId, t.sha256),
    uniqueIndex("replay_entry_preferred_unique")
      .on(t.entryId)
      .where(sql`${t.preferred}`),
    check(
      "replay_public_playback_requires_preference",
      sql`NOT ${t.publicPlayback} OR ${t.preferred}`,
    ),
  ],
);

export const mappoolEvents = pgTable(
  "mappool_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    poolId: uuid("pool_id").references(() => mappools.id),
    actorId: bigint("actor_id", { mode: "number" }).notNull(),
    action: text("action").notNull(),
    reason: text("reason"),
    before: jsonb("before").$type<Record<string, unknown>>(),
    after: jsonb("after").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("mappool_events_pool_idx").on(t.poolId)],
);

export const fixtureStatus = pgEnum("fixture_status", fixtureStatuses);
export const fixtures = pgTable(
  "fixtures",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionSlug: text("edition_slug").notNull(),
    roundId: uuid("round_id").notNull(),
    label: text("label").notNull(),
    homeTeamId: uuid("home_team_id"),
    awayTeamId: uuid("away_team_id"),
    exhibitionSides:
      jsonb("exhibition_sides").$type<
        import("../lib/exhibition-sides").ExhibitionSides
      >(),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    timeZone: text("time_zone").notNull(),
    status: fixtureStatus("status").notNull().default("scheduled"),
    mappoolId: uuid("mappool_id"),
    position: integer("position").notNull(),
    homeSourceId: uuid("home_source_id"),
    homeSourceOutcome: text("home_source_outcome").$type<"winner" | "loser">(),
    awaySourceId: uuid("away_source_id"),
    awaySourceOutcome: text("away_source_outcome").$type<"winner" | "loser">(),
    groupSeeds: jsonb("group_seeds").$type<import("../lib/knockout-model").FixtureGroupSeeds>(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    assignmentRevision: integer("assignment_revision").notNull().default(0),
    streamRevision: integer("stream_revision").notNull().default(0),
    version: integer("version").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.roundId, t.editionSlug],
      foreignColumns: [tournamentRounds.id, tournamentRounds.editionSlug],
    }),
    foreignKey({
      columns: [t.homeTeamId, t.editionSlug],
      foreignColumns: [teams.id, teams.editionSlug],
    }),
    foreignKey({
      columns: [t.awayTeamId, t.editionSlug],
      foreignColumns: [teams.id, teams.editionSlug],
    }),
    foreignKey({
      columns: [t.mappoolId, t.roundId, t.editionSlug],
      foreignColumns: [mappools.id, mappools.roundId, mappools.editionSlug],
    }),
    foreignKey({
      columns: [t.homeSourceId, t.editionSlug],
      foreignColumns: [t.id, t.editionSlug],
    }),
    foreignKey({
      columns: [t.awaySourceId, t.editionSlug],
      foreignColumns: [t.id, t.editionSlug],
    }),
    unique("fixture_id_edition_unique").on(t.id, t.editionSlug),
    unique("fixture_round_position_unique").on(t.roundId, t.position),
    check("fixture_distinct_teams", sql`${t.homeTeamId} <> ${t.awayTeamId}`),
    check(
      "fixture_exhibition_sides_independent",
      sql`${t.exhibitionSides} IS NULL OR (${t.homeTeamId} IS NULL AND ${t.awayTeamId} IS NULL AND ${t.homeSourceId} IS NULL AND ${t.awaySourceId} IS NULL)`,
    ),
    check("fixture_positive_position", sql`${t.position} > 0`),
    check(
      "fixture_home_source_pair",
      sql`(${t.homeSourceId} IS NULL AND ${t.homeSourceOutcome} IS NULL) OR (${t.homeSourceId} IS NOT NULL AND ${t.homeSourceOutcome} IS NOT NULL AND ${t.homeSourceOutcome} IN ('winner', 'loser'))`,
    ),
    check(
      "fixture_away_source_pair",
      sql`(${t.awaySourceId} IS NULL AND ${t.awaySourceOutcome} IS NULL) OR (${t.awaySourceId} IS NOT NULL AND ${t.awaySourceOutcome} IS NOT NULL AND ${t.awaySourceOutcome} IN ('winner', 'loser'))`,
    ),
    index("fixtures_reminder_time_idx")
      .on(t.scheduledAt)
      .where(sql`${t.publishedAt} IS NOT NULL AND ${t.status} = 'scheduled'`),
    index("fixtures_public_schedule_idx").on(
      t.editionSlug,
      t.publishedAt,
      t.scheduledAt,
    ),
  ],
);
export const fixtureRecordings = pgTable("fixture_recordings", {
  fixtureId: uuid("fixture_id")
    .primaryKey()
    .references(() => fixtures.id, { onDelete: "cascade" }),
  vodUrl: text("vod_url").notNull(),
});

export const fixtureReferees = pgTable(
  "fixture_referees",
  {
    fixtureId: uuid("fixture_id")
      .notNull()
      .references(() => fixtures.id),
    userId: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId),
    assignedBy: bigint("assigned_by", { mode: "number" }).notNull(),
    assignedAt: timestamp("assigned_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.fixtureId, t.userId] }),
    index("fixture_referee_user_idx").on(t.userId),
  ],
);
// One current Streamer per fixture. Immutable changes live in edition_events,
// so deleting an otherwise removable fixture preserves attribution/history.
export const fixtureStreams = pgTable(
  "fixture_streams",
  {
    fixtureId: uuid("fixture_id")
      .primaryKey()
      .references(() => fixtures.id, { onDelete: "cascade" }),
    userId: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId),
    source: text("source").$type<"self" | "staff">().notNull(),
    assignedBy: bigint("assigned_by", { mode: "number" })
      .notNull()
      .references(() => users.osuId),
    assignedAt: timestamp("assigned_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    confirmedScheduledAt: timestamp("confirmed_scheduled_at", {
      withTimezone: true,
    }),
    confirmedTimeZone: text("confirmed_time_zone").notNull(),
  },
  (t) => [
    index("fixture_streams_user_idx").on(t.userId),
    check("fixture_streams_source", sql`${t.source} IN ('self', 'staff')`),
  ],
);

// Multiple commentators may book one fixture independently of its Streamer.
export const fixtureCommentators = pgTable(
  "fixture_commentators",
  {
    fixtureId: uuid("fixture_id")
      .notNull()
      .references(() => fixtures.id, { onDelete: "cascade" }),
    userId: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId),
    source: text("source").$type<"self" | "staff">().notNull(),
    assignedBy: bigint("assigned_by", { mode: "number" })
      .notNull()
      .references(() => users.osuId),
    assignedAt: timestamp("assigned_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    confirmedScheduledAt: timestamp("confirmed_scheduled_at", {
      withTimezone: true,
    }),
    confirmedTimeZone: text("confirmed_time_zone").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.fixtureId, t.userId] }),
    index("fixture_commentators_user_idx").on(t.userId),
    check("fixture_commentators_source", sql`${t.source} IN ('self', 'staff')`),
  ],
);

export const matchImports = pgTable(
  "match_imports",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fixtureId: uuid("fixture_id")
      .notNull()
      .references(() => fixtures.id),
    externalMatchId: bigint("external_match_id", { mode: "number" }).notNull(),
    fingerprint: text("fingerprint").notNull(),
    source: jsonb("source").$type<unknown>().notNull(),
    createdBy: bigint("created_by", { mode: "number" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("import_id_fixture_unique").on(t.id, t.fixtureId),
    unique("match_import_revision_unique").on(
      t.fixtureId,
      t.externalMatchId,
      t.fingerprint,
    ),
  ],
);
export const matchGames = pgTable(
  "match_games",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    importId: uuid("import_id")
      .notNull()
      .references(() => matchImports.id),
    externalGameId: bigint("external_game_id", { mode: "number" }).notNull(),
    beatmapId: bigint("beatmap_id", { mode: "number" }),
    data: jsonb("data").$type<unknown>().notNull(),
  },
  (t) => [unique("match_import_game_unique").on(t.importId, t.externalGameId)],
);
export const resultState = pgEnum("result_state", [
  "draft",
  "submitted",
  "approved",
]);
export const matchResults = pgTable(
  "match_results",
  {
    fixtureId: uuid("fixture_id")
      .primaryKey()
      .references(() => fixtures.id),
    state: resultState("state").notNull().default("draft"),
    version: integer("version").notNull().default(0),
    currentRevision: integer("current_revision").notNull().default(0),
    latestImportId: uuid("latest_import_id"),
    publishedRevision: integer("published_revision"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      columns: [t.latestImportId, t.fixtureId],
      foreignColumns: [matchImports.id, matchImports.fixtureId],
    }),
  ],
);
export const resultRevisions = pgTable(
  "result_revisions",
  {
    fixtureId: uuid("fixture_id")
      .notNull()
      .references(() => matchResults.fixtureId),
    revision: integer("revision").notNull(),
    importId: uuid("import_id"),
    proposal: jsonb("proposal").$type<unknown>().notNull(),
    reason: text("reason"),
    createdBy: bigint("created_by", { mode: "number" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    approvedBy: bigint("approved_by", { mode: "number" }),
    approvedAt: timestamp("approved_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.fixtureId, t.revision] }),
    foreignKey({
      columns: [t.importId, t.fixtureId],
      foreignColumns: [matchImports.id, matchImports.fixtureId],
    }),
    check("result_revision_positive", sql`${t.revision} > 0`),
    check(
      "result_approval_actor_pair",
      sql`(${t.approvedAt} IS NULL AND ${t.approvedBy} IS NULL) OR (${t.approvedAt} IS NOT NULL AND ${t.approvedBy} IS NOT NULL)`,
    ),
  ],
);
export const resultAuditEvents = pgTable(
  "result_audit_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fixtureId: uuid("fixture_id")
      .notNull()
      .references(() => fixtures.id),
    actorId: bigint("actor_id", { mode: "number" }).notNull(),
    action: text("action").notNull(),
    requestKey: uuid("request_key"),
    requestHash: text("request_hash"),
    reason: text("reason"),
    detail: jsonb("detail").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("result_audit_fixture_idx").on(t.fixtureId),
    uniqueIndex("result_command_key_unique")
      .on(t.fixtureId, t.actorId, t.requestKey)
      .where(sql`${t.requestKey} IS NOT NULL`),
  ],
);
export const resultGameClaims = pgTable(
  "result_game_claims",
  {
    editionSlug: text("edition_slug").notNull(),
    externalGameId: bigint("external_game_id", { mode: "number" }).notNull(),
    fixtureId: uuid("fixture_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.editionSlug, t.externalGameId] }),
    foreignKey({
      columns: [t.fixtureId, t.editionSlug],
      foreignColumns: [fixtures.id, fixtures.editionSlug],
    }),
  ],
);

// Award releases are reviewed snapshots of the existing approved result pipeline.
export const awardSettings = pgTable(
  "award_settings",
  {
    editionSlug: text("edition_slug")
      .primaryKey()
      .references(() => editionState.slug),
    version: integer("version").notNull().default(0),
    policy: text("policy").notNull().default("relative-game-mean-v1"),
    thresholds: jsonb("thresholds").$type<
      import("@/lib/award-model").AwardThresholds
    >(),
    weeks: jsonb("weeks")
      .$type<import("@/lib/award-model").AwardWeek[]>()
      .notNull()
      .default([]),
    tiers: jsonb("tiers")
      .$type<import("@/lib/award-model").AwardTier[]>()
      .notNull()
      .default([]),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [check("award_settings_version", sql`${t.version} >= 0`)],
);
export const weeklyAwardReleases = pgTable(
  "weekly_award_releases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    week: integer("week").notNull(),
    revision: integer("revision").notNull(),
    fingerprint: text("fingerprint").notNull(),
    report: jsonb("report")
      .$type<import("@/lib/staff-workspace-read-contracts").AwardReport>()
      .notNull(),
    publishedBy: bigint("published_by", { mode: "number" }).notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    active: boolean("active").notNull().default(true),
  },
  (t) => [
    unique("weekly_award_revision").on(t.editionSlug, t.week, t.revision),
    uniqueIndex("weekly_award_active")
      .on(t.editionSlug, t.week)
      .where(sql`${t.active}`),
    check("weekly_award_positive", sql`${t.week} > 0 AND ${t.revision} > 0`),
  ],
);

// MP-derived historical statistics have independent draft/release versions.
export const historicalStatistics = pgTable(
  "historical_statistics",
  {
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    mpId: bigint("mp_id", { mode: "number" }).notNull(),
    fixtureId: text("fixture_id").notNull(),
    version: integer("version").notNull().default(0),
    draft: jsonb("draft")
      .$type<import("@/lib/archive-statistics-model").StatisticsSnapshot>()
      .notNull(),
    published:
      jsonb("published").$type<
        import("@/lib/archive-statistics-model").StatisticsSnapshot
      >(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.editionSlug, t.mpId] }),
    check(
      "historical_statistics_version",
      sql.raw("version >= 0 AND mp_id > 0"),
    ),
  ],
);

// Source publication evidence from a season transfer never activates a local release.
export const transferredHistoricalStatisticsReleases = pgTable(
  "transferred_historical_statistics_releases",
  {
    editionSlug: text("edition_slug").notNull(),
    mpId: bigint("mp_id", { mode: "number" }).notNull(),
    snapshot: jsonb("snapshot")
      .$type<import("@/lib/statistics-snapshot").StatisticsSnapshot>()
      .notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.editionSlug, t.mpId] }),
    foreignKey({
      columns: [t.editionSlug, t.mpId],
      foreignColumns: [
        historicalStatistics.editionSlug,
        historicalStatistics.mpId,
      ],
      name: "transferred_historical_statistics_release_source_fk",
    }),
  ],
);

// Immutable signed public messages; author and timestamp are the transactional write record.
export const playerMessages = pgTable(
  "player_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    playerId: bigint("player_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId, { onDelete: "cascade" }),
    authorId: bigint("author_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId, { onDelete: "cascade" }),
    requestId: uuid("request_id").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("player_messages_author_request_unique").on(t.authorId, t.requestId),
    index("player_messages_target_idx").on(
      t.editionSlug,
      t.playerId,
      t.createdAt,
    ),
    index("player_messages_author_time_idx").on(t.authorId, t.createdAt),
    check(
      "player_messages_body_length",
      sql`char_length(btrim(${t.body})) BETWEEN 1 AND 1000`,
    ),
  ],
);

export const tournamentPlayerReactions = pgTable(
  "tournament_player_reactions",
  {
    editionSlug: text("edition_slug").notNull(),
    playerId: bigint("player_id", { mode: "number" }).notNull(),
    emojiId: text("emoji_id").notNull(),
    authorId: bigint("author_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({
      name: "tournament_player_reactions_pk",
      columns: [t.editionSlug, t.playerId, t.emojiId, t.authorId],
    }),
    foreignKey({
      name: "tournament_player_reactions_registration_fk",
      columns: [t.editionSlug, t.playerId],
      foreignColumns: [registrations.editionSlug, registrations.userId],
    }).onDelete("cascade"),
    index("tournament_player_reactions_author_idx").on(t.authorId),
  ],
);

// A private, per-account daily receipt. A saved roll is also the spend marker.
export const liruDailyGacha = pgTable(
  "liru_daily_gacha",
  {
    osuId: bigint("osu_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId, { onDelete: "cascade" }),
    day: date("day").notNull(),
    checkedInAt: timestamp("checked_in_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    drawnAt: timestamp("drawn_at", { withTimezone: true }),
    cards:
      jsonb("cards").$type<import("@/lib/liru-gacha-model").LiruGachaCard[]>(),
  },
  (t) => [
    primaryKey({ columns: [t.osuId, t.day] }),
    check(
      "liru_daily_gacha_draw_receipt",
      sql`CASE WHEN ${t.cards} IS NULL THEN ${t.drawnAt} IS NULL
          WHEN jsonb_typeof(${t.cards}) = 'array' THEN
            ${t.drawnAt} IS NOT NULL AND jsonb_array_length(${t.cards}) = 10
            AND COALESCE(${t.cards}->9->>'rarity' IN ('UR', 'SSR', 'SR'), FALSE)
          ELSE FALSE END`,
    ),
  ],
);

// The gallery's public messages are independent of tournament registrations.
export const liruGalleryMessages = pgTable(
  "liru_gallery_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    authorId: bigint("author_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId, { onDelete: "cascade" }),
    parentId: uuid("parent_id"),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "liru_gallery_messages_parent_fk",
      columns: [t.parentId],
      foreignColumns: [t.id],
    }).onDelete("set null"),
    index("liru_gallery_messages_parent_idx").on(t.parentId),
    index("liru_gallery_messages_recent_idx").on(t.createdAt, t.id),
    check(
      "liru_gallery_messages_body_length",
      sql`char_length(btrim(${t.body})) BETWEEN 1 AND 1000`,
    ),
  ],
);

export const liruGalleryMessageEvents = pgTable(
  "liru_gallery_message_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    authorId: bigint("author_id", { mode: "number" }).references(
      () => users.osuId,
      { onDelete: "set null" },
    ),
    messageId: uuid("message_id").notNull(),
    // The request's original parent survives a parent deletion and detachment.
    parentId: uuid("parent_id"),
    requestId: uuid("request_id"),
    kind: text("kind").$type<"posted" | "edited" | "deleted">().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("liru_gallery_message_request_unique").on(t.authorId, t.requestId),
    index("liru_gallery_message_activity_idx").on(
      t.authorId,
      t.kind,
      t.createdAt,
    ),
    check(
      "liru_gallery_message_event_kind",
      sql`(${t.kind} = 'posted' AND ${t.requestId} IS NOT NULL) OR (${t.kind} IN ('edited', 'deleted') AND ${t.requestId} IS NULL)`,
    ),
  ],
);

// Ordered, global display identities. These entries never grant staff access.
export const contributorDirectory = pgTable(
  "contributor_directory",
  {
    id: integer("id").primaryKey().default(1),
    entries: jsonb("entries")
      .$type<import("@/lib/contributor-model").Contributor[]>()
      .notNull()
      .default([]),
    revision: integer("revision").notNull().default(0),
  },
  (t) => [
    check("contributor_directory_singleton", sql`${t.id} = 1`),
    check("contributor_directory_revision", sql`${t.revision} >= 0`),
    check(
      "contributor_directory_array",
      sql`jsonb_typeof(${t.entries}) = 'array'`,
    ),
  ],
);
export const contributorEvents = pgTable(
  "contributor_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: bigint("actor_id", { mode: "number" }).references(
      () => users.osuId,
      { onDelete: "set null" },
    ),
    before: jsonb("before")
      .$type<import("@/lib/contributor-model").Contributor[]>()
      .notNull(),
    after: jsonb("after")
      .$type<import("@/lib/contributor-model").Contributor[]>()
      .notNull(),
    revision: integer("revision").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [check("contributor_events_revision", sql`${t.revision} > 0`)],
);

// Private referee work records are deliberately separate from official results.
export const refereeBindingDrafts = pgTable(
  "referee_binding_drafts",
  {
    roundId: uuid("round_id").primaryKey(),
    editionSlug: text("edition_slug").notNull(),
    draft: jsonb("draft")
      .$type<import("../lib/copy-referee").BoundRefereeDraft>()
      .notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.roundId, t.editionSlug],
      foreignColumns: [tournamentRounds.id, tournamentRounds.editionSlug],
    }).onDelete("cascade"),
  ],
);
export const refereeRoundPolicies = pgTable(
  "referee_round_policies",
  {
    roundId: uuid("round_id").primaryKey(),
    editionSlug: text("edition_slug").notNull(),
    revision: integer("revision").notNull(),
    policy: jsonb("policy")
      .$type<import("../lib/referee-model").RefereePolicy>()
      .notNull(),
    updatedBy: bigint("updated_by", { mode: "number" })
      .notNull()
      .references(() => users.osuId),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.roundId, t.editionSlug],
      foreignColumns: [tournamentRounds.id, tournamentRounds.editionSlug],
    }),
    check("referee_policy_revision_positive", sql`${t.revision} > 0`),
  ],
);
// Round-scoped referee quick-reference reminders (#2084); independent of match-locked BP policies.
export const refereeRoundKeyRules = pgTable(
  "referee_round_key_rules",
  {
    roundId: uuid("round_id").primaryKey(),
    editionSlug: text("edition_slug").notNull(),
    revision: integer("revision").notNull(),
    items: jsonb("items")
      .$type<import("../lib/referee-key-rules-model").RefereeKeyRuleItem[]>()
      .notNull(),
    updatedBy: bigint("updated_by", { mode: "number" })
      .notNull()
      .references(() => users.osuId),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.roundId, t.editionSlug],
      foreignColumns: [tournamentRounds.id, tournamentRounds.editionSlug],
    }),
    check("referee_key_rules_revision_positive", sql`${t.revision} > 0`),
  ],
);
export const refereeKeyRulesTemplates = pgTable(
  "referee_key_rules_templates",
  {
    editionSlug: text("edition_slug")
      .primaryKey()
      .references(() => editionState.slug),
    revision: integer("revision").notNull(),
    items: jsonb("items")
      .$type<import("../lib/referee-key-rules-model").RefereeKeyRuleItem[]>()
      .notNull(),
  },
  (t) => [
    check("referee_key_rules_template_revision_positive", sql`${t.revision} > 0`),
  ],
);
export const refereeSessions = pgTable(
  "referee_sessions",
  {
    fixtureId: uuid("fixture_id").primaryKey(),
    editionSlug: text("edition_slug").notNull(),
    revision: integer("revision").notNull().default(0),
    firstBanTeamId: uuid("first_ban_team_id"),
    firstPickTeamId: uuid("first_pick_team_id"),
    exhibitionOrder:
      jsonb("exhibition_order").$type<
        import("../lib/referee-model").RefereeOrders
      >(),
    settings: jsonb("settings")
      .$type<import("../lib/referee-commands").RefereeSettings>()
      .notNull(),
    dependencyFingerprint: text("dependency_fingerprint").notNull(),
    basis: jsonb("basis")
      .$type<import("../lib/fixture-read-contracts").RefereeBasis>()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.fixtureId, t.editionSlug],
      foreignColumns: [fixtures.id, fixtures.editionSlug],
    }),
    foreignKey({
      columns: [t.firstBanTeamId, t.editionSlug],
      foreignColumns: [teams.id, teams.editionSlug],
    }),
    foreignKey({
      columns: [t.firstPickTeamId, t.editionSlug],
      foreignColumns: [teams.id, teams.editionSlug],
    }),
    check(
      "referee_exhibition_order_independent",
      sql`${t.exhibitionOrder} IS NULL OR (${t.firstBanTeamId} IS NULL AND ${t.firstPickTeamId} IS NULL)`,
    ),
    check("referee_session_revision_nonnegative", sql`${t.revision} >= 0`),
    check(
      "referee_session_fingerprint",
      sql`${t.dependencyFingerprint} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
);
export const refereeEvents = pgTable(
  "referee_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fixtureId: uuid("fixture_id")
      .notNull()
      .references(() => refereeSessions.fixtureId),
    ordinal: integer("ordinal").notNull(),
    actorId: bigint("actor_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId),
    requestKey: uuid("request_key").notNull(),
    requestHash: text("request_hash").notNull(),
    payload: jsonb("payload")
      .$type<import("../lib/referee-model").RefereeEventPayload>()
      .notNull(),
    resolvedPickId: uuid("resolved_pick_id").generatedAlwaysAs(
      sql`CASE WHEN payload->>'type' = 'attempt_resolved'
                AND (payload->>'pickId') ~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$'
               THEN (payload->>'pickId')::uuid END`,
    ),
    resolvedAttemptId: uuid("resolved_attempt_id").generatedAlwaysAs(
      sql`CASE WHEN payload->>'type' = 'attempt_resolved'
                AND (payload->>'attemptId') ~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$'
               THEN (payload->>'attemptId')::uuid END`,
    ),
    resolvedStatus: text("resolved_status")
      .$type<
        Extract<
          import("../lib/referee-model").RefereeEventPayload,
          { type: "attempt_resolved" }
        >["status"]
      >()
      .generatedAlwaysAs(
        sql`CASE WHEN payload->>'type' = 'attempt_resolved' THEN payload->>'status' END`,
      ),
    resolvedWinnerTeamId: uuid("resolved_winner_team_id").generatedAlwaysAs(
      sql`CASE WHEN payload->>'type' = 'attempt_resolved'
                AND (payload->>'winnerTeamId') ~ '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$'
               THEN (payload->>'winnerTeamId')::uuid END`,
    ),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("referee_event_ordinal_unique").on(t.fixtureId, t.ordinal),
    unique("referee_event_request_unique").on(
      t.fixtureId,
      t.actorId,
      t.requestKey,
    ),
    check("referee_event_ordinal_positive", sql`${t.ordinal} > 0`),
    check("referee_event_hash", sql`${t.requestHash} ~ '^[a-f0-9]{64}$'`),
    check(
      "referee_event_payload_object",
      sql`jsonb_typeof(${t.payload}) = 'object'`,
    ),
  ],
);

// Only a newly completed referee event can schedule the first private approval.
export const refereeAutoReviews = pgTable(
  "referee_auto_reviews",
  {
    fixtureId: uuid("fixture_id")
      .primaryKey()
      .references(() => refereeSessions.fixtureId, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => refereeEvents.id, { onDelete: "cascade" }),
    matchId: bigint("match_id", { mode: "number" }).notNull(),
    fromBinding: boolean("from_binding").notNull(),
    fixtureVersion: integer("fixture_version").notNull(),
    resultVersion: integer("result_version").notNull(),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("referee_auto_reviews_due").on(t.nextAttemptAt)],
);

export { refereeReconciliations } from "./referee-reconciliation-schema";
// One bounded canvas serializes accepted pixel and moderation writes.
export const chessBoards = pgTable(
  "chess_boards",
  {
    id: integer("id").primaryKey(),
    pixels: text("pixels").notNull(),
    revision: integer("revision").notNull().default(0),
    enabled: boolean("enabled").notNull().default(false),
  },
  (t) => [
    check("chess_board_singleton", sql`${t.id} = 1`),
    check(
      "chess_pixels_valid",
      sql`length(${t.pixels}) = 16384 AND ${t.pixels} ~ '^[0-9a-f]+$'`,
    ),
  ],
);
export const chessPlayers = pgTable("chess_players", {
  userId: bigint("user_id", { mode: "number" })
    .primaryKey()
    .references(() => users.osuId),
  nextAt: timestamp("next_at", { withTimezone: true }).notNull(),
});
export const chessEvents = pgTable("chess_events", {
  requestId: uuid("request_id").primaryKey(),
  actorId: bigint("actor_id", { mode: "number" })
    .notNull()
    .references(() => users.osuId),
  command: jsonb("command").notNull(),
  revision: integer("revision").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export {
  refereeIrcConnections,
  refereeIrcCommands,
} from "./referee-irc-schema";

export {
  desktopAuthorizations,
  desktopSessions,
  desktopTokens,
  desktopSecurityEvents,
} from "./desktop-auth-schema";

// Private candidate selection, independent of official pool publication/locks.
export const mappoolCandidates = pgTable(
  "mappool_candidates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    category: text("category", {
      enum: ["unassigned", "NM", "HD", "DT", "HR", "FM", "TB"],
    })
      .notNull()
      .default("unassigned"),
    skillsetTags: text("skillset_tags")
      .array()
      .$type<import("../lib/mappool-skillsets").SkillsetTag[]>()
      .notNull()
      .default(sql`'{}'::text[]`),
    skillsetVersion: integer("skillset_version").notNull().default(1),
    beatmapId: bigint("beatmap_id", { mode: "number" }).notNull(),
    metadata: jsonb("metadata")
      .$type<import("../lib/mappool-model").BeatmapMetadata>()
      .notNull(),
    metadataFetchedAt: timestamp("metadata_fetched_at", {
      withTimezone: true,
    }).notNull(),
    authorId: bigint("author_id", { mode: "number" }).notNull(),
    authorName: text("author_name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    check(
      "candidate_category_valid",
      sql`${t.category} in ('unassigned', 'NM', 'HD', 'DT', 'HR', 'FM', 'TB')`,
    ),
    check("candidate_skillset_version_valid", sql`${t.skillsetVersion} > 0`),
    unique("candidate_edition_category_bid_unique").on(
      t.editionSlug,
      t.category,
      t.beatmapId,
    ),
    unique("candidate_id_edition_unique").on(t.id, t.editionSlug),
  ],
);
export const mappoolCandidateRounds = pgTable(
  "mappool_candidate_rounds",
  {
    candidateId: uuid("candidate_id").notNull(),
    roundId: uuid("round_id").notNull(),
    editionSlug: text("edition_slug").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.candidateId, t.roundId] }),
    foreignKey({
      columns: [t.candidateId, t.editionSlug],
      foreignColumns: [mappoolCandidates.id, mappoolCandidates.editionSlug],
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.roundId, t.editionSlug],
      foreignColumns: [tournamentRounds.id, tournamentRounds.editionSlug],
    }).onDelete("cascade"),
    index("candidate_round_target_idx").on(t.roundId),
  ],
);
export const mappoolCandidateComments = pgTable(
  "mappool_candidate_comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    candidateId: uuid("candidate_id"),
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug, { onDelete: "cascade" }),
    beatmapId: bigint("beatmap_id", { mode: "number" }).notNull(),
    requestId: uuid("request_id").notNull(),
    authorId: bigint("author_id", { mode: "number" }).notNull(),
    authorName: text("author_name").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.candidateId, t.editionSlug],
      foreignColumns: [mappoolCandidates.id, mappoolCandidates.editionSlug],
    }),
    unique("candidate_comment_request_unique").on(
      t.candidateId,
      t.authorId,
      t.requestId,
    ),
    index("candidate_comment_target_idx").on(t.candidateId, t.createdAt),
    index("mappool_discussion_beatmap_idx").on(
      t.editionSlug,
      t.beatmapId,
      t.createdAt,
    ),
  ],
);
export const mappoolSlotComments = pgTable(
  "mappool_slot_comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug, { onDelete: "cascade" }),
    poolId: uuid("pool_id").notNull(),
    category: mappoolCategory("category").notNull(),
    position: integer("position").notNull(),
    requestId: uuid("request_id").notNull(),
    authorId: bigint("author_id", { mode: "number" }).notNull(),
    authorName: text("author_name").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.poolId, t.editionSlug],
      foreignColumns: [mappools.id, mappools.editionSlug],
    }).onDelete("cascade"),
    check(
      "mappool_slot_comment_position",
      sql`${t.position} BETWEEN 1 AND 999`,
    ),
    check(
      "mappool_slot_comment_body",
      sql`char_length(btrim(${t.body})) BETWEEN 1 AND 2000`,
    ),
    unique("mappool_slot_comment_request_unique").on(
      t.poolId,
      t.category,
      t.position,
      t.authorId,
      t.requestId,
    ),
    index("mappool_slot_comment_target_idx").on(
      t.editionSlug,
      t.poolId,
      t.category,
      t.position,
      t.createdAt,
    ),
  ],
);
export const mappoolSlotBackups = pgTable(
  "mappool_slot_backups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug, { onDelete: "cascade" }),
    poolId: uuid("pool_id").notNull(),
    category: mappoolCategory("category").notNull(),
    position: integer("position").notNull(),
    beatmapId: bigint("beatmap_id", { mode: "number" }).notNull(),
    metadata: jsonb("metadata")
      .$type<import("../lib/mappool-model").BeatmapMetadata>()
      .notNull(),
    metadataFetchedAt: timestamp("metadata_fetched_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    addedById: bigint("added_by_id", { mode: "number" }).notNull(),
    addedByName: text("added_by_name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.poolId, t.editionSlug],
      foreignColumns: [mappools.id, mappools.editionSlug],
    }).onDelete("cascade"),
    check(
      "mappool_slot_backup_position",
      sql`${t.position} BETWEEN 1 AND 999`,
    ),
    check("mappool_slot_backup_beatmap_id", sql`${t.beatmapId} > 0`),
    unique("mappool_slot_backup_unique").on(
      t.poolId,
      t.category,
      t.position,
      t.beatmapId,
    ),
    index("mappool_slot_backup_target_idx").on(
      t.editionSlug,
      t.poolId,
      t.category,
      t.position,
      t.createdAt,
    ),
  ],
);

// Private scheduling data. Requests retain their immutable fixture snapshot after deletion.
export const scheduleAvailability = pgTable(
  "schedule_availability",
  {
    fixtureId: uuid("fixture_id")
      .notNull()
      .references(() => fixtures.id, { onDelete: "cascade" }),
    userId: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId),
    membershipId: uuid("membership_id")
      .notNull()
      .references(() => memberships.id),
    intervals: jsonb("intervals")
      .$type<import("@/lib/schedule-model").AvailabilityInterval[]>()
      .notNull(),
    version: integer("version").notNull().default(1),
  },
  (t) => [
    primaryKey({ columns: [t.fixtureId, t.userId] }),
    check(
      "schedule_availability_intervals",
      sql`jsonb_typeof(${t.intervals}) = 'array' AND jsonb_array_length(${t.intervals}) <= 40`,
    ),
  ],
);
export const scheduleAvailabilityIntervals = pgTable(
  "schedule_availability_intervals",
  {
    fixtureId: uuid("fixture_id").notNull(),
    userId: bigint("user_id", { mode: "number" }).notNull(),
    position: integer("position").notNull(),
    // Preserve the exact ISO offsets and precision accepted by the API.
    start: text("start").notNull(),
    end: text("end").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.fixtureId, t.userId, t.position] }),
    foreignKey({
      name: "schedule_availability_intervals_owner_fk",
      columns: [t.fixtureId, t.userId],
      foreignColumns: [
        scheduleAvailability.fixtureId,
        scheduleAvailability.userId,
      ],
    }).onDelete("cascade"),
    check("schedule_interval_position", sql`${t.position} BETWEEN 1 AND 40`),
  ],
);

export const scheduleRequests = pgTable(
  "schedule_requests",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    fixtureId: uuid("fixture_id").references(() => fixtures.id, {
      onDelete: "set null",
    }),
    fixtureSnapshotId: uuid("fixture_snapshot_id").notNull(),
    label: text("label").notNull(),
    basis: jsonb("basis")
      .$type<import("@/lib/schedule-model").ScheduleBasis>()
      .notNull(),
    proposedAt: timestamp("proposed_at", { withTimezone: true }).notNull(),
    proposedTimes: jsonb("proposed_times").$type<string[]>().notNull().default([]),
    proposerId: bigint("proposer_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId),
    status: text("status")
      .$type<import("@/lib/schedule-model").ScheduleStatus>()
      .notNull(),
    version: integer("version").notNull().default(1),
    decisionNote: text("decision_note"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("schedule_one_active_request")
      .on(t.fixtureId)
      .where(sql`${t.status} IN ('waiting', 'pending')`),
    index("schedule_requests_edition").on(t.editionSlug),
    check(
      "schedule_request_proposed_times",
      sql`jsonb_typeof(${t.proposedTimes}) = 'array' AND jsonb_array_length(${t.proposedTimes}) <= 5`,
    ),
    check(
      "schedule_request_status",
      sql`${t.status} IN ('waiting','pending','approved','rejected','withdrawn','expired')`,
    ),
  ],
);
export const scheduleEvents = pgTable(
  "schedule_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    requestId: uuid("request_id").references(() => scheduleRequests.id),
    actorId: bigint("actor_id", { mode: "number" }).references(
      () => users.osuId,
      { onDelete: "set null" },
    ),
    requestKey: uuid("request_key"),
    requestHash: text("request_hash"),
    action: text("action").notNull(),
    detail: jsonb("detail").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("schedule_event_request_key").on(
      t.editionSlug,
      t.actorId,
      t.requestKey,
    ),
    index("schedule_events_request").on(t.requestId),
  ],
);

export { refereeMpBindings, refereeMpScores } from "./referee-mp-schema";

// Personal workspace data is private and has no public result/publication role.
export const playerPracticeRecords = pgTable(
  "player_practice_records",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    userId: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId, { onDelete: "cascade" }),
    // Keep the original context if an organizer replaces/removes a map slot.
    entryId: uuid("entry_id").notNull(),
    variant: integer("variant").notNull().default(1),
    mods: text("mods").$type<
      import("@/lib/player-workspace-model").FmPracticeMod
    >(),
    beatmapId: bigint("beatmap_id", { mode: "number" }).notNull(),
    contextKey: text("context_key").notNull(),
    score: bigint("score", { mode: "number" }),
    scoreAttempts: jsonb("score_attempts")
      .$type<import("@/lib/player-workspace-model").PracticeAttempt[]>()
      .notNull()
      .default([]),
    teamScores: jsonb("team_scores").$type<
      import("@/lib/player-workspace-model").PracticeTeamScores
    >(),
    // Legacy storage only; current practice commands and projections omit ACC.
    accuracy: doublePrecision("accuracy"),
    rating: integer("rating"),
    feel: integer("feel").$type<
      import("@/lib/player-workspace-model").PracticeFeel
    >(),
    comment: text("comment").notNull().default(""),
    version: integer("version").notNull().default(1),
    // Retain the version after deletion so stale pages cannot recreate/overwrite a record.
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("player_practice_owner_entry_variant_unique").on(
      t.editionSlug,
      t.userId,
      t.entryId,
      t.variant,
    ),
    index("player_practice_entry_idx").on(t.editionSlug, t.entryId),
    check(
      "player_practice_score_valid",
      sql`${t.score} IS NULL OR ${t.score} BETWEEN 0 AND 9007199254740991`,
    ),
    check(
      "player_practice_team_scores_valid",
      sql`${t.teamScores} IS NULL OR (
        jsonb_typeof(${t.teamScores}) = 'object'
        AND ${t.teamScores} ?& ARRAY['best', 'average']
        AND (${t.teamScores}->>'best' IS NULL OR (
          jsonb_typeof(${t.teamScores}->'best') = 'number'
          AND ${t.teamScores}->>'best' ~ '^[0-9]+$'
          AND (${t.teamScores}->>'best')::numeric <= 9007199254740991
        ))
        AND (${t.teamScores}->>'average' IS NULL OR (
          jsonb_typeof(${t.teamScores}->'average') = 'number'
          AND ${t.teamScores}->>'average' ~ '^[0-9]+$'
          AND (${t.teamScores}->>'average')::numeric <= 9007199254740991
        ))
        AND (${t.teamScores}->>'best' IS NULL OR ${t.teamScores}->>'average' IS NULL
          OR (${t.teamScores}->>'average')::numeric <= (${t.teamScores}->>'best')::numeric)
      )`,
    ),
    check(
      "player_practice_accuracy_valid",
      sql`${t.accuracy} IS NULL OR ${t.accuracy} BETWEEN 0 AND 100`,
    ),
    check(
      "player_practice_rating_valid",
      sql`${t.rating} IS NULL OR ${t.rating} BETWEEN 1 AND 5`,
    ),
    check("player_practice_comment_bounded", sql`length(${t.comment}) <= 2000`),
    check(
      "player_practice_feel_valid",
      sql`${t.feel} IS NULL OR ${t.feel} BETWEEN 1 AND 10`,
    ),
    check("player_practice_version_valid", sql`${t.version} > 0`),
    check("player_practice_variant_valid", sql`${t.variant} BETWEEN 1 AND 3`),
    check(
      "player_practice_mods_valid",
      sql`${t.mods} IS NULL OR ${t.mods} IN ('NM', 'HD', 'HR', 'EZ', 'HD+HR', 'HD+EZ')`,
    ),
  ],
);

export const playerPracticeVotes = pgTable(
  "player_practice_votes",
  {
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    userId: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId, { onDelete: "cascade" }),
    entryId: uuid("entry_id").notNull(),
    contextKey: text("context_key").notNull(),
    vote: text("vote").$type<
      import("@/lib/player-workspace-model").PracticeVote
    >(),
    version: integer("version").notNull().default(1),
  },
  (t) => [
    primaryKey({ columns: [t.editionSlug, t.teamId, t.userId, t.entryId] }),
    index("player_practice_votes_team_entry_idx").on(
      t.editionSlug,
      t.teamId,
      t.entryId,
    ),
    check(
      "player_practice_vote_valid",
      sql`${t.vote} IS NULL OR ${t.vote} IN ('ban', 'pick')`,
    ),
  ],
);

export const playerSeasonAvailability = pgTable(
  "player_season_availability",
  {
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    userId: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId, { onDelete: "cascade" }),
    intervals: jsonb("intervals")
      .$type<
        import("@/lib/player-workspace-model").SeasonAvailabilityInterval[]
      >()
      .notNull(),
    version: integer("version").notNull().default(1),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.editionSlug, t.userId] }),
    check(
      "player_season_availability_bounded",
      sql`jsonb_typeof(${t.intervals}) = 'array' AND jsonb_array_length(${t.intervals}) <= 200`,
    ),
    check("player_season_availability_version_valid", sql`${t.version} > 0`),
  ],
);

// Kept outside generic staff audit projections because notes and slots are personal.
export const playerSeasonAvailabilityIntervals = pgTable(
  "player_season_availability_intervals",
  {
    editionSlug: text("edition_slug").notNull(),
    userId: bigint("user_id", { mode: "number" }).notNull(),
    position: integer("position").notNull(),
    start: text("start").notNull(),
    end: text("end").notNull(),
    status:
      text("status").$type<
        import("@/lib/player-workspace-model").AvailabilityState
      >(),
  },
  (t) => [
    primaryKey({ columns: [t.editionSlug, t.userId, t.position] }),
    foreignKey({
      name: "player_season_availability_intervals_owner_fk",
      columns: [t.editionSlug, t.userId],
      foreignColumns: [
        playerSeasonAvailability.editionSlug,
        playerSeasonAvailability.userId,
      ],
    }).onDelete("cascade"),
    check(
      "player_season_interval_position",
      sql`${t.position} BETWEEN 1 AND 200`,
    ),
    check(
      "player_season_interval_status",
      sql`${t.status} IN ('available','unsure','unavailable')`,
    ),
  ],
);

export const captainStrategyPlans = pgTable(
  "captain_strategy_plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionSlug: text("edition_slug").notNull(),
    teamId: uuid("team_id").notNull(),
    fixtureId: uuid("fixture_id").notNull(),
    opponentId: uuid("opponent_id").notNull(),
    poolId: uuid("pool_id").notNull(),
    notes: text("notes").notNull(),
    version: integer("version").notNull(),
  },
  (t) => [
    foreignKey({
      name: "captain_plan_team_fk",
      columns: [t.teamId, t.editionSlug],
      foreignColumns: [teams.id, teams.editionSlug],
    }).onDelete("cascade"),
    foreignKey({
      name: "captain_plan_opponent_fk",
      columns: [t.opponentId, t.editionSlug],
      foreignColumns: [teams.id, teams.editionSlug],
    }).onDelete("cascade"),
    foreignKey({
      name: "captain_plan_fixture_fk",
      columns: [t.fixtureId, t.editionSlug],
      foreignColumns: [fixtures.id, fixtures.editionSlug],
    }).onDelete("cascade"),
    foreignKey({
      name: "captain_plan_pool_fk",
      columns: [t.poolId, t.editionSlug],
      foreignColumns: [mappools.id, mappools.editionSlug],
    }).onDelete("cascade"),
    unique("captain_plan_team_fixture_opponent_pool").on(
      t.teamId,
      t.fixtureId,
      t.opponentId,
      t.poolId,
    ),
    check(
      "captain_plan_valid",
      sql`${t.teamId} <> ${t.opponentId} AND ${t.version} > 0 AND length(${t.notes}) <= 2000`,
    ),
  ],
);

export const captainStrategyMaps = pgTable(
  "captain_strategy_maps",
  {
    planId: uuid("plan_id")
      .notNull()
      .references(() => captainStrategyPlans.id, { onDelete: "cascade" }),
    entryId: uuid("entry_id")
      .notNull()
      .references(() => mappoolEntries.id, { onDelete: "cascade" }),
    beatmapId: bigint("beatmap_id", { mode: "number" }).notNull(),
    category: mappoolCategory("category").notNull(),
    action: text("action").$type<"ban" | "pick" | "neutral">().notNull(),
    note: text("note").notNull(),
    ex: boolean("ex").notNull().default(false),
    playerIds: bigint("player_ids", { mode: "number" })
      .array()
      .notNull()
      .default(sql`'{}'::bigint[]`),
  },
  (t) => [
    primaryKey({ columns: [t.planId, t.entryId] }),
    check(
      "captain_map_action_valid",
      sql`${t.action} IN ('ban', 'pick', 'neutral')`,
    ),
    check("captain_map_note_bounded", sql`length(${t.note}) <= 500`),
  ],
);

export const playerWorkspaceEvents = pgTable(
  "player_workspace_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    actorId: bigint("actor_id", { mode: "number" }).notNull(),
    resource: text("resource")
      .$type<"practice" | "availability" | "captain_strategy">()
      .notNull(),
    entityId: text("entity_id").notNull(),
    requestKey: uuid("request_key").notNull(),
    payloadHash: text("payload_hash").notNull(),
    before: jsonb("before").$type<unknown>(),
    after: jsonb("after")
      .$type<{ version: number } & Record<string, unknown>>()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("player_workspace_request_unique").on(
      t.editionSlug,
      t.actorId,
      t.requestKey,
    ),
    check(
      "player_workspace_resource_valid",
      sql`${t.resource} IN ('practice','availability','captain_strategy')`,
    ),
  ],
);

// Rebuildable historical read models. Source JSONB and revisions are never removed.
export const archiveReadVersions = pgTable(
  "archive_read_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    configurationVersion: integer("configuration_version").notNull(),
    archiveHash: text("archive_hash").notNull(),
    sourceHash: text("source_hash").notNull(),
    statisticsManifestHash: text("statistics_manifest_hash"),
    statisticsScorePolicy: text("statistics_score_policy"),
    ezScoreMultiplier: doublePrecision("ez_score_multiplier"),
    publicStatistics:
      jsonb("public_statistics").$type<
        import("@/lib/archive-statistics-projection").ArchiveStatisticsSummary
      >(),
    publicSummaryDocumentId: uuid("public_summary_document_id"),
    publicPlayCount: integer("public_play_count"),
    projectorVersion: integer("projector_version").notNull(),
    header: jsonb("header").$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("archive_read_current_idx").on(
      t.editionSlug,
      t.configurationVersion,
      t.projectorVersion,
      t.sourceHash,
    ),
    check(
      "archive_read_version_positive",
      sql`${t.configurationVersion} >= 0 AND ${t.projectorVersion} > 0`,
    ),
    foreignKey({
      columns: [t.editionSlug, t.publicSummaryDocumentId],
      foreignColumns: [
        archiveRelationDocuments.editionSlug,
        archiveRelationDocuments.id,
      ],
    }),
  ],
);

const archiveBigint = (name: string) => bigint(name, { mode: "number" });

export const archiveReadTeams = pgTable(
  "archive_read_teams",
  {
    generationId: uuid("generation_id")
      .notNull()
      .references(() => archiveReadVersions.id),
    position: integer("position").notNull(),
    teamKey: text("team_key").notNull(),
    name: text("name").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.generationId, t.position] }),
    unique("archive_read_team_key").on(t.generationId, t.teamKey),
  ],
);

export const archiveReadPeople = pgTable(
  "archive_read_people",
  {
    generationId: uuid("generation_id")
      .notNull()
      .references(() => archiveReadVersions.id),
    position: integer("position").notNull(),
    kind: text("kind").notNull(),
    sourcePosition: integer("source_position").notNull(),
    personPosition: integer("person_position").notNull(),
    osuId: archiveBigint("osu_id"),
    username: text("username").notNull(),
    teamId: text("team_id"),
    role: text("role").notNull(),
    tier: integer("tier"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.generationId, t.position] }),
    index("archive_read_person_uid_idx").on(t.osuId, t.generationId),
    index("archive_read_person_team_idx").on(t.generationId, t.teamId),
  ],
);

export const archiveReadPicks = pgTable(
  "archive_read_picks",
  {
    generationId: uuid("generation_id")
      .notNull()
      .references(() => archiveReadVersions.id),
    position: integer("position").notNull(),
    round: integer("round").notNull(),
    pick: integer("pick").notNull(),
    teamId: text("team_id"),
    osuId: archiveBigint("osu_id"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.generationId, t.position] })],
);

export const archiveReadMatches = pgTable(
  "archive_read_matches",
  {
    generationId: uuid("generation_id")
      .notNull()
      .references(() => archiveReadVersions.id),
    position: integer("position").notNull(),
    fixtureId: text("fixture_id").notNull(),
    stage: text("stage").notNull(),
    phase: text("phase"),
    roundIndex: integer("round_index"),
    teamA: text("team_a").notNull(),
    teamB: text("team_b").notNull(),
    scheduledAt: text("scheduled_at"),
    recorded: boolean("recorded").notNull(),
    label: text("label").notNull(),
    scoreA: integer("score_a"),
    scoreB: integer("score_b"),
    forfeitWinner: integer("forfeit_winner"),
    adjudication: text("adjudication"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.generationId, t.position] }),
    unique("archive_read_fixture_key").on(t.generationId, t.fixtureId),
    index("archive_read_match_stage_idx").on(t.generationId, t.stage),
  ],
);

export const archiveReadMps = pgTable(
  "archive_read_mps",
  {
    generationId: uuid("generation_id")
      .notNull()
      .references(() => archiveReadVersions.id),
    position: integer("position").notNull(),
    fixtureId: text("fixture_id").notNull(),
    mpId: archiveBigint("mp_id").notNull(),
    url: text("url").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.generationId, t.position] }),
    index("archive_read_mp_idx").on(t.mpId, t.generationId),
    foreignKey({
      columns: [t.generationId, t.fixtureId],
      foreignColumns: [
        archiveReadMatches.generationId,
        archiveReadMatches.fixtureId,
      ],
    }),
  ],
);

export const archiveReadPools = pgTable(
  "archive_read_pools",
  {
    generationId: uuid("generation_id")
      .notNull()
      .references(() => archiveReadVersions.id),
    position: integer("position").notNull(),
    poolId: text("pool_id").notNull(),
    name: text("name").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.generationId, t.position] }),
    unique("archive_read_pool_key").on(t.generationId, t.poolId),
  ],
);

export const archiveReadMaps = pgTable(
  "archive_read_maps",
  {
    generationId: uuid("generation_id")
      .notNull()
      .references(() => archiveReadVersions.id),
    position: integer("position").notNull(),
    poolId: text("pool_id").notNull(),
    slot: text("slot").notNull(),
    beatmapId: archiveBigint("beatmap_id"),
    title: text("title"),
    mapper: text("mapper"),
    stars: doublePrecision("stars"),
    bpm: doublePrecision("bpm"),
    drainSeconds: doublePrecision("drain_seconds"),
    cs: doublePrecision("cs"),
    ar: doublePrecision("ar"),
    od: doublePrecision("od"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.generationId, t.position] }),
    unique("archive_read_map_slot").on(t.generationId, t.poolId, t.slot),
    index("archive_read_map_bid_idx").on(t.beatmapId, t.generationId),
    foreignKey({
      columns: [t.generationId, t.poolId],
      foreignColumns: [archiveReadPools.generationId, archiveReadPools.poolId],
    }),
  ],
);

export const archiveReadPlacements = pgTable(
  "archive_read_placements",
  {
    generationId: uuid("generation_id")
      .notNull()
      .references(() => archiveReadVersions.id),
    position: integer("position").notNull(),
    kind: text("kind").notNull(),
    teamId: text("team_id"),
    scope: text("scope").notNull(),
    placementStart: integer("placement_start"),
    placementEnd: integer("placement_end"),
    rank: integer("rank"),
    wins: integer("wins"),
    losses: integer("losses"),
    mapsWon: integer("maps_won"),
    mapsLost: integer("maps_lost"),
    tied: boolean("tied"),
    qualified: boolean("qualified"),
    official: boolean("official"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.generationId, t.position] })],
);

export const archiveReadSnapshots = pgTable(
  "archive_read_snapshots",
  {
    generationId: uuid("generation_id")
      .notNull()
      .references(() => archiveReadVersions.id),
    mpId: archiveBigint("mp_id").notNull(),
    kind: text("kind").notNull(),
    fixtureId: text("fixture_id").notNull(),
    rowVersion: integer("row_version").notNull(),
    snapshotHash: text("snapshot_hash").notNull(),
    archiveKey: text("archive_key").notNull(),
    sourceFingerprint: text("source_fingerprint").notNull(),
    poolId: text("pool_id").notNull(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
    reviewedBy: archiveBigint("reviewed_by"),
    reviewedAt: text("reviewed_at"),
    adjudication: text("adjudication"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  },
  (t) => [primaryKey({ columns: [t.generationId, t.mpId, t.kind] })],
);

export const archiveReadGames = pgTable(
  "archive_read_games",
  {
    generationId: uuid("generation_id")
      .notNull()
      .references(() => archiveReadVersions.id),
    mpId: archiveBigint("mp_id").notNull(),
    kind: text("kind").notNull(),
    position: integer("position").notNull(),
    gameId: archiveBigint("game_id").notNull(),
    beatmapId: archiveBigint("beatmap_id"),
    included: boolean("included").notNull(),
    scoringType: text("scoring_type"),
    startTime: text("start_time"),
    endTime: text("end_time"),
    mode: text("mode"),
    teamType: text("team_type"),
    mods: text("mods").array().notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.generationId, t.mpId, t.kind, t.position] }),
    foreignKey({
      columns: [t.generationId, t.mpId, t.kind],
      foreignColumns: [
        archiveReadSnapshots.generationId,
        archiveReadSnapshots.mpId,
        archiveReadSnapshots.kind,
      ],
    }),
  ],
);

export const archiveReadScores = pgTable(
  "archive_read_scores",
  {
    generationId: uuid("generation_id")
      .notNull()
      .references(() => archiveReadVersions.id),
    mpId: archiveBigint("mp_id").notNull(),
    kind: text("kind").notNull(),
    gamePosition: integer("game_position").notNull(),
    position: integer("position").notNull(),
    osuId: archiveBigint("osu_id"),
    total: archiveBigint("total"),
    accuracy: doublePrecision("accuracy"),
    combo: archiveBigint("combo"),
    passed: boolean("passed"),
    rawTeam: text("raw_team"),
    mods: text("mods").array().notNull(),
    hitGreat: archiveBigint("hit_great"),
    hitOk: archiveBigint("hit_ok"),
    hitMeh: archiveBigint("hit_meh"),
    hitMiss: archiveBigint("hit_miss"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  },
  (t) => [
    primaryKey({
      columns: [t.generationId, t.mpId, t.kind, t.gamePosition, t.position],
    }),
    index("archive_read_score_uid_idx").on(t.osuId, t.generationId),
    foreignKey({
      columns: [t.generationId, t.mpId, t.kind, t.gamePosition],
      foreignColumns: [
        archiveReadGames.generationId,
        archiveReadGames.mpId,
        archiveReadGames.kind,
        archiveReadGames.position,
      ],
    }),
  ],
);

export const archiveReadDecisions = pgTable(
  "archive_read_decisions",
  {
    generationId: uuid("generation_id")
      .notNull()
      .references(() => archiveReadVersions.id),
    mpId: archiveBigint("mp_id").notNull(),
    kind: text("kind").notNull(),
    position: integer("position").notNull(),
    decision: text("decision").notNull(),
    gameId: archiveBigint("game_id").notNull(),
    osuId: archiveBigint("osu_id"),
    reason: text("reason"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.generationId, t.mpId, t.kind, t.position] }),
    foreignKey({
      columns: [t.generationId, t.mpId, t.kind],
      foreignColumns: [
        archiveReadSnapshots.generationId,
        archiveReadSnapshots.mpId,
        archiveReadSnapshots.kind,
      ],
    }),
  ],
);

export const archiveReadPlays = pgTable(
  "archive_read_plays",
  {
    generationId: uuid("generation_id")
      .notNull()
      .references(() => archiveReadVersions.id),
    position: integer("position").notNull(),
    fixtureId: text("fixture_id").notNull(),
    mpId: archiveBigint("mp_id").notNull(),
    gameId: archiveBigint("game_id").notNull(),
    osuId: archiveBigint("osu_id"),
    teamId: text("team_id"),
    stage: text("stage").notNull(),
    title: text("title").notNull().default(""),
    slot: text("slot").notNull(),
    beatmapId: archiveBigint("beatmap_id"),
    score: archiveBigint("score").notNull(),
    rawScore: archiveBigint("raw_score").notNull(),
    scoreMultiplier: doublePrecision("score_multiplier").notNull(),
    playedAt: text("played_at").notNull(),
    scoringType: text("scoring_type").notNull(),
    winnerTeamId: text("winner_team_id"),
    accuracy: doublePrecision("accuracy"),
    combo: archiveBigint("combo"),
    passed: boolean("passed"),
    relative: doublePrecision("relative"),
    mods: text("mods").array().notNull(),
    hitGreat: archiveBigint("hit_great"),
    hitOk: archiveBigint("hit_ok"),
    hitMeh: archiveBigint("hit_meh"),
    hitMiss: archiveBigint("hit_miss"),
    optionalFields: text("optional_fields")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.generationId, t.position] }),
    index("archive_read_play_uid_idx").on(t.generationId, t.osuId),
    index("archive_read_play_team_idx").on(t.generationId, t.teamId),
    index("archive_read_play_game_idx").on(t.generationId, t.gameId),
    index("archive_read_play_scope_idx").on(
      t.generationId,
      t.fixtureId,
      t.stage,
      t.teamId,
    ),
    index("archive_read_play_map_idx").on(t.generationId, t.beatmapId),
    index("archive_read_play_counted_uid_idx")
      .on(t.generationId, t.osuId, t.gameId, t.teamId)
      .where(sql`${t.rawScore} >= 2000`),
    index("archive_read_play_counted_team_idx")
      .on(t.generationId, t.teamId, t.gameId)
      .where(sql`${t.rawScore} >= 2000`),
  ],
);

// Immutable MP JSONB history, populated transactionally by migration 0077's trigger.
export const historicalStatisticsRevisions = pgTable(
  "historical_statistics_revisions",
  {
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    mpId: bigint("mp_id", { mode: "number" }).notNull(),
    version: integer("version").notNull(),
    contentHash: text("content_hash").notNull(),
    fixtureId: text("fixture_id").notNull(),
    draft: jsonb("draft")
      .$type<import("@/lib/statistics-snapshot").StatisticsSnapshot>()
      .notNull(),
    published:
      jsonb("published").$type<
        import("@/lib/statistics-snapshot").StatisticsSnapshot
      >(),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    sourceUpdatedAt: timestamp("source_updated_at", {
      withTimezone: true,
    }).notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.editionSlug, t.mpId, t.version, t.contentHash] }),
  ],
);

// Small, transaction-maintained digests; no raw MP JSONB is duplicated here.
export const historicalStatisticsSources = pgTable(
  "historical_statistics_sources",
  {
    editionSlug: text("edition_slug").notNull(),
    mpId: bigint("mp_id", { mode: "number" }).notNull(),
    sourceHash: text("source_hash").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.editionSlug, t.mpId] }),
    foreignKey({
      columns: [t.editionSlug, t.mpId],
      foreignColumns: [
        historicalStatistics.editionSlug,
        historicalStatistics.mpId,
      ],
    })
      .onDelete("cascade")
      .onUpdate("cascade"),
    check(
      "historical_statistics_source_hash",
      sql`${t.sourceHash} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
);

// Complete typed historical documents. Original JSONB/revisions remain evidence.
export const archiveRelationDocuments = pgTable(
  "archive_relation_documents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    documentKey: text("document_key").notNull(),
    kind: text("kind").notNull(),
    mpId: bigint("mp_id", { mode: "number" }),
    snapshotKind: text("snapshot_kind"),
    contentHash: text("content_hash").notNull(),
    codecVersion: integer("codec_version").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("archive_relation_document_scope").on(
      t.editionSlug,
      t.documentKey,
      t.id,
    ),
    unique("archive_relation_document_edition_id").on(t.editionSlug, t.id),
    index("archive_relation_document_content_idx").on(
      t.editionSlug,
      t.documentKey,
      t.codecVersion,
      t.contentHash,
    ),
    index("archive_relation_document_mp_idx").on(
      t.editionSlug,
      t.mpId,
      t.snapshotKind,
    ),
    check(
      "archive_relation_document_kind",
      sql`${t.kind} IN ('archive','statistics','summary')`,
    ),
    check(
      "archive_relation_document_source",
      sql`(${t.kind} IN ('archive','summary') AND ${t.mpId} IS NULL AND ${t.snapshotKind} IS NULL) OR (${t.kind}='statistics' AND ${t.mpId} IS NOT NULL AND ${t.snapshotKind} IS NOT NULL AND ${t.mpId}>0 AND ${t.snapshotKind} IN ('draft','published'))`,
    ),
    check(
      "archive_relation_document_hash",
      sql`${t.contentHash} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
);
// Transaction-maintained source identity. Public reads compare small digests;
// they do not serialize/hash the source archive during each request.
export const historicalArchiveSources = pgTable(
  "historical_archive_sources",
  {
    editionSlug: text("edition_slug")
      .primaryKey()
      .references(() => editionState.slug, {
        onDelete: "cascade",
        onUpdate: "cascade",
      }),
    sourceHash: text("source_hash").notNull(),
    configurationHash: text("configuration_hash"),
  },
  (t) => [
    check(
      "historical_archive_source_hash",
      sql`${t.sourceHash} ~ '^[a-f0-9]{64}$'`,
    ),
    check(
      "historical_archive_configuration_hash",
      sql`${t.configurationHash} ~ '^[a-f0-9]{64}$'`,
    ),
  ],
);
export const archiveRelationHeads = pgTable(
  "archive_relation_heads",
  {
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    documentKey: text("document_key").notNull(),
    documentId: uuid("document_id").notNull(),
    sourceHash: text("source_hash").notNull(),
    archiveSourceDigest: text("archive_source_digest"),
  },
  (t) => [
    primaryKey({ columns: [t.editionSlug, t.documentKey] }),
    foreignKey({
      columns: [t.editionSlug, t.documentKey, t.documentId],
      foreignColumns: [
        archiveRelationDocuments.editionSlug,
        archiveRelationDocuments.documentKey,
        archiveRelationDocuments.id,
      ],
    }),
    check(
      "archive_relation_head_digest",
      sql`${t.archiveSourceDigest} IS NULL OR (${t.documentKey} = 'archive' AND ${t.archiveSourceDigest} ~ '^[a-f0-9]{64}$')`,
    ),
  ],
);

// Immutable background-generated public rankings. Raw archives/MP JSONB remain authoritative.
export const playerLeaderboardVersions = pgTable(
  "player_leaderboard_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sourceHash: text("source_hash").notNull(),
    projectorVersion: integer("projector_version").notNull(),
    calculatedAt: timestamp("calculated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    editions: integer("editions").notNull(),
    unavailableEditions: integer("unavailable_editions").notNull(),
    maps: integer("maps").notNull(),
    skippedMaps: integer("skipped_maps").notNull(),
    players: integer("players").notNull(),
  },
  (t) => [
    index("player_leaderboard_source_idx").on(
      t.sourceHash,
      t.projectorVersion,
      t.calculatedAt,
    ),
    check(
      "player_leaderboard_source_hash",
      sql`${t.sourceHash} ~ '^[a-f0-9]{64}$'`,
    ),
    check(
      "player_leaderboard_counts",
      sql`${t.editions} >= 0 AND ${t.unavailableEditions} >= 0 AND ${t.maps} >= 0 AND ${t.skippedMaps} >= 0 AND ${t.players} >= 0`,
    ),
  ],
);
export const playerLeaderboardRows = pgTable(
  "player_leaderboard_rows",
  {
    generationId: uuid("generation_id")
      .notNull()
      .references(() => playerLeaderboardVersions.id),
    position: integer("position").notNull(),
    osuId: bigint("osu_id", { mode: "number" }).notNull(),
    username: text("username").notNull(),
    team: text("team"),
    mra: doublePrecision("mra").notNull(),
    rws: doublePrecision("rws"),
    eraIndex: doublePrecision("era_index"),
    draIndex: doublePrecision("dra_index"),
    rwsIndex: doublePrecision("rws_index"),
    classCategory:
      text("class_category").$type<import("@/lib/player-class").BaseClass>(),
    classCode:
      text("class_code").$type<import("@/lib/player-class").PlayerClassCode>(),
    wins: integer("wins").notNull(),
    losses: integer("losses").notNull(),
    draws: integer("draws").notNull(),
    appearances: integer("appearances").notNull(),
    winRate: doublePrecision("win_rate"),
    participation: doublePrecision("participation"),
    nm: doublePrecision("nm").notNull(),
    mod: doublePrecision("mod").notNull(),
    hd: doublePrecision("hd").notNull(),
    hr: doublePrecision("hr").notNull(),
    dt: doublePrecision("dt").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.generationId, t.osuId] }),
    unique("player_leaderboard_order_key").on(t.generationId, t.position),
    check(
      "player_leaderboard_row_identity",
      sql`${t.osuId} > 0 AND ${t.osuId} <= 9007199254740991 AND ${t.position} >= 0`,
    ),
    check(
      "player_leaderboard_row_class",
      sql`(${t.classCategory} IS NULL) = (${t.classCode} IS NULL)`,
    ),
    check(
      "player_leaderboard_row_indices",
      sql`(${t.eraIndex} IS NULL OR (${t.eraIndex} >= 0 AND ${t.eraIndex} <= 1))
        AND (${t.draIndex} IS NULL OR (${t.draIndex} >= 0 AND ${t.draIndex} <= 1))
        AND (${t.rwsIndex} IS NULL OR (${t.rwsIndex} >= 0 AND ${t.rwsIndex} <= 1))`,
    ),
  ],
);

// Each row is a complete derived ranking, published atomically by the timer.
export const rankingSnapshots = pgTable(
  "ranking_snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    kind: text("kind", { enum: ["career", "beatmap", "team"] }).notNull(),
    sourceHash: text("source_hash").notNull(),
    calculatedAt: timestamp("calculated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    result: jsonb("result").notNull(),
  },
  (t) => [
    index("ranking_snapshots_source_idx").on(
      t.kind,
      t.sourceHash,
      t.calculatedAt,
    ),
    check("ranking_snapshots_kind", sql`${t.kind} IN ('career', 'beatmap', 'team')`),
    check("ranking_snapshots_hash", sql`${t.sourceHash} ~ '^[a-f0-9]{64}$'`),
    check(
      "ranking_snapshots_result",
      sql`jsonb_typeof(${t.result}) = 'object'`,
    ),
  ],
);

// One immutable graph per selection; requests never project map statistics.
export const dominanceSnapshots = pgTable(
  "dominance_snapshots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    scope: text("scope").notNull(), // empty string means all public seasons
    sourceHash: text("source_hash").notNull(),
    calculatedAt: timestamp("calculated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    result: jsonb("result")
      .$type<import("../lib/player-dominance-model").DominanceGraph>()
      .notNull(),
  },
  (t) => [
    index("dominance_snapshots_source_idx").on(t.scope, t.sourceHash, t.calculatedAt),
    check("dominance_snapshots_hash", sql`${t.sourceHash} ~ '^[a-f0-9]{64}$'`),
    check("dominance_snapshots_result", sql`jsonb_typeof(${t.result}) = 'object'`),
  ],
);

export const pickemSettings = pgTable("pickem_settings", {
  editionSlug: text("edition_slug")
    .primaryKey()
    .references(() => editionState.slug),
  enabled: boolean("enabled").notNull().default(false),
  version: integer("version").notNull().default(0),
});

export const pickemWindows = pgTable(
  "pickem_windows",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    fixtureId: uuid("fixture_id").notNull(),
    roundId: uuid("round_id").notNull(),
    homeTeamId: uuid("home_team_id").notNull(),
    awayTeamId: uuid("away_team_id").notNull(),
    rules: jsonb("rules")
      .$type<import("../lib/pickem-model").PickemRules>()
      .notNull(),
    ruleVersion: text("rule_version").notNull(),
    scoringVersion: integer("scoring_version").notNull(),
    scoreEnabled: boolean("score_enabled").notNull(),
    closesAt: timestamp("closes_at", { withTimezone: true }).notNull(),
    followsFixtureStart: boolean("follows_fixture_start")
      .notNull()
      .default(false),
    version: integer("version").notNull().default(0),
    voidReason: text("void_reason", {
      enum: ["admin", "fixture_changed", "round_changed", "cancelled"],
    }),
    openedAt: timestamp("opened_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.fixtureId, t.editionSlug],
      foreignColumns: [fixtures.id, fixtures.editionSlug],
    }),
    foreignKey({
      columns: [t.roundId, t.editionSlug],
      foreignColumns: [tournamentRounds.id, tournamentRounds.editionSlug],
    }),
    foreignKey({
      columns: [t.homeTeamId, t.editionSlug],
      foreignColumns: [teams.id, teams.editionSlug],
    }),
    foreignKey({
      columns: [t.awayTeamId, t.editionSlug],
      foreignColumns: [teams.id, teams.editionSlug],
    }),
    uniqueIndex("pickem_windows_active_fixture")
      .on(t.fixtureId)
      .where(sql`${t.voidReason} is null`),
    index("pickem_windows_edition").on(t.editionSlug),
    check("pickem_windows_sides", sql`${t.homeTeamId} <> ${t.awayTeamId}`),
    check(
      "pickem_windows_void_reason",
      sql`${t.voidReason} in ('admin', 'fixture_changed', 'round_changed', 'cancelled')`,
    ),
  ],
);

export const pickemPicks = pgTable(
  "pickem_picks",
  {
    windowId: uuid("window_id")
      .notNull()
      .references(() => pickemWindows.id),
    userId: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId, { onDelete: "cascade" }),
    outcomeKey: text("outcome_key", {
      enum: ["home", "away", "draw"],
    }).notNull(),
    namedAfterMatch: boolean("named_after_match").notNull().default(false),
    homeWins: integer("home_wins"),
    awayWins: integer("away_wins"),
    version: integer("version").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.windowId, t.userId] }),
    index("pickem_picks_user").on(t.userId, t.windowId),
    check(
      "pickem_picks_outcome",
      sql`${t.outcomeKey} in ('home', 'away', 'draw')`,
    ),
    check(
      "pickem_picks_score",
      sql`(${t.homeWins} is null and ${t.awayWins} is null) or (${t.homeWins} is not null and ${t.awayWins} is not null and ${t.homeWins} between 0 and 99 and ${t.awayWins} between 0 and 99)`,
    ),
  ],
);

export const pickemReceipts = pgTable(
  "pickem_receipts",
  {
    windowId: uuid("window_id").notNull(),
    userId: bigint("user_id", { mode: "number" }).notNull(),
    requestId: uuid("request_id").notNull(),
    fingerprint: text("fingerprint").notNull(),
    receipt: jsonb("receipt")
      .$type<import("../lib/pickem-types").PickemSaved>()
      .notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.windowId, t.userId, t.requestId] }),
    foreignKey({
      columns: [t.windowId, t.userId],
      foreignColumns: [pickemPicks.windowId, pickemPicks.userId],
    }).onDelete("cascade"),
  ],
);

// Legacy leaderboard preferences are retained for existing databases.
export const pickemVisibility = pgTable(
  "pickem_visibility",
  {
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug),
    userId: bigint("user_id", { mode: "number" })
      .notNull()
      .references(() => users.osuId, { onDelete: "cascade" }),
    listed: boolean("listed").notNull(),
    version: integer("version").notNull(),
  },
  (t) => [primaryKey({ columns: [t.editionSlug, t.userId] })],
);

export const osuImagePolicies = pgTable("osu_image_policies", {
  kind: text("kind")
    .$type<import("../lib/osu-image-urls").ImageKind>()
    .primaryKey(),
  ttlHours: integer("ttl_hours").notNull(),
  capacityMiB: integer("capacity_mib").notNull(),
  invalidatedAt: timestamp("invalidated_at", { withTimezone: true }),
  revision: integer("revision").notNull().default(0),
});

const imageBytes = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});
export const editionArtwork = pgTable(
  "edition_artwork",
  {
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug, { onDelete: "cascade" }),
    slot: text("slot").$type<import("../lib/edition-artwork-model").ArtworkSlot>().notNull(),
    id: uuid("id").notNull().unique(),
    image: imageBytes("image").notNull(),
  },
  (t) => [primaryKey({ columns: [t.editionSlug, t.slot] })],
);
export const osuCachedImages = pgTable(
  "osu_cached_images",
  {
    variant: text("variant")
      .$type<import("../lib/osu-image-urls").ImageVariant>()
      .notNull(),
    imageId: integer("image_id").notNull(),
    kind: text("kind")
      .notNull()
      .references(() => osuImagePolicies.kind),
    contentType: text("content_type").notNull(),
    data: imageBytes("data").notNull(),
    byteSize: integer("byte_size").notNull(),
    etag: text("etag").notNull(),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.variant, t.imageId] }),
    index("osu_images_eviction_idx").on(t.kind, t.fetchedAt),
  ],
);

export const osuImageEvents = pgTable("osu_image_events", {
  id: uuid("id").defaultRandom().primaryKey(),
  actorId: bigint("actor_id", { mode: "number" })
    .notNull()
    .references(() => users.osuId),
  kind: text("kind").notNull(),
  operation: text("operation").notNull(),
  details: jsonb("details").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const chatRuleIndexes = pgTable("chat_rule_indexes", {
  editionSlug: text("edition_slug")
    .primaryKey()
    .references(() => editionState.slug, { onDelete: "cascade" }),
  fingerprint: text("fingerprint").notNull(),
  sections: jsonb("sections")
    .$type<import("../lib/chat-retrieval").ChatSource[]>()
    .notNull(),
});

const embeddingVector = customType<{ data: number[]; driverData: string }>({
  dataType: () => "vector",
  toDriver: (value) => JSON.stringify(value),
  fromDriver: (value) => JSON.parse(value) as number[],
});

export const chatSourceVectors = pgTable(
  "chat_source_vectors",
  {
    editionSlug: text("edition_slug")
      .notNull()
      .references(() => editionState.slug, { onDelete: "cascade" }),
    digest: text("digest").notNull(),
    collection: text("collection")
      .$type<import("../lib/chat-season-content").ChatCollection>()
      .notNull(),
    title: text("title").notNull(),
    url: text("url").notNull(),
    content: text("content").notNull(),
    model: text("model"),
    keywords: text("keywords").array().notNull(),
    embedding: doublePrecision("embedding").array(),
    embeddingVector: embeddingVector("embedding_vector"),
  },
  (t) => [
    primaryKey({ columns: [t.editionSlug, t.digest] }),
    index("chat_source_keywords_idx").using("gin", t.keywords),
  ],
);

// Global public pages have no edition owner. Their URL is the canonical identity.
export const chatPublicPages = pgTable(
  "chat_public_pages",
  {
    url: text("url").primaryKey(),
    title: text("title").notNull(),
    content: text("content").notNull(),
    keywords: text("keywords").array().notNull(),
    model: text("model"),
    embedding: embeddingVector("embedding"),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }).notNull(),
    retryAt: timestamp("retry_at", { withTimezone: true }),
    embeddingAttemptAt: timestamp("embedding_attempt_at", {
      withTimezone: true,
    }),
  },
  (t) => [
    index("chat_public_pages_keywords_idx").using("gin", t.keywords),
    index("chat_public_pages_checked_idx").on(t.checkedAt),
  ],
);

export const chatArtworkCaptions = pgTable("chat_artwork_captions", {
  image: text("image").primaryKey(),
  model: text("model").notNull(),
  digest: text("digest"),
  caption: text("caption"),
  issue: jsonb("issue").$type<import("@/lib/chat-prompt-contract").ArtworkIssue & { model: string }>(),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
});

export const chatPromptSettings = pgTable(
  "chat_prompt_settings",
  {
    id: integer("id").primaryKey().default(1),
    maxOutputTokens: integer("max_output_tokens").notNull().default(2048),
    prompt: text("prompt").notNull().default(""),
    revision: integer("revision").notNull().default(0),
  },
  (t) => [
    check("chat_prompt_settings_singleton", sql`${t.id} = 1`),
    check(
      "chat_prompt_settings_output_limit",
      sql`${t.maxOutputTokens} between 1 and 16384`,
    ),
    check("chat_prompt_settings_revision", sql`${t.revision} >= 0`),
    check("chat_prompt_settings_length", sql`char_length(${t.prompt}) <= 3000`),
  ],
);

export const chatIndexRuns = pgTable("chat_index_runs", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  actorId: bigint("actor_id", { mode: "number" }).references(
    () => users.osuId,
    { onDelete: "set null" },
  ),
  lockPid: integer("lock_pid").notNull(),
  artwork: jsonb("artwork").$type<import("@/lib/chat-prompt-contract").ArtworkReport>(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  status: text("status").$type<"running" | "complete" | "partial" | "failed">().notNull().default("running"),
  updated: integer("updated").notNull().default(0),
  removed: integer("removed").notNull().default(0),
  failed: integer("failed").notNull().default(0),
  pending: integer("pending").notNull().default(0),
});

export const chatPromptEvents = pgTable("chat_prompt_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  actorId: bigint("actor_id", { mode: "number" }).references(
    () => users.osuId,
    { onDelete: "set null" },
  ),
  revision: integer("revision").notNull().unique(),
  beforeMaxOutputTokens: integer("before_max_output_tokens"),
  afterMaxOutputTokens: integer("after_max_output_tokens"),
  beforeLength: integer("before_length").notNull(),
  afterLength: integer("after_length").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const discordResultSettings = pgTable(
  "discord_result_settings",
  {
    editionSlug: text("edition_slug")
      .primaryKey()
      .references(() => editionState.slug, { onDelete: "cascade" }),
    revision: integer("revision").notNull(),
    destinationId: uuid("destination_id"),
    sealedUrl: text("sealed_url"),
    proposalDestinationId: uuid("proposal_destination_id"),
    proposalSealedUrl: text("proposal_sealed_url"),
    proposalsEnabled: boolean("proposals_enabled").notNull().default(false),
    enabled: boolean("enabled").notNull(),
    locale: text("locale").$type<import("@/i18n/config").Locale>().notNull(),
  },
  (t) => [
    check(
      "discord_proposals_credentials",
      sql`(${t.proposalDestinationId} IS NULL) = (${t.proposalSealedUrl} IS NULL) AND (NOT ${t.proposalsEnabled} OR ${t.proposalDestinationId} IS NOT NULL)`,
    ),
    check("discord_result_settings_revision", sql`${t.revision} > 0`),
    check(
      "discord_result_settings_locale",
      sql`${t.locale} IN ('en', 'zh-Hans', 'zh-Hant')`,
    ),
    check(
      "discord_result_settings_credentials",
      sql`
      (${t.destinationId} IS NULL) = (${t.sealedUrl} IS NULL)
      AND (NOT ${t.enabled} OR ${t.sealedUrl} IS NOT NULL)
    `,
    ),
  ],
);

export const discordMatchReminders = pgTable(
  "discord_match_reminders",
  {
    fixtureId: uuid("fixture_id")
      .notNull()
      .references(() => fixtures.id, { onDelete: "cascade" }),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    status: text("status", { enum: discordDeliveryStatuses }).notNull(),
    failure: text("failure", { enum: discordDeliveryFailures }),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.fixtureId, t.scheduledAt] }),
    index("discord_match_reminders_active_idx")
      .on(t.status, t.scheduledAt)
      .where(sql`${t.status} IN ('pending', 'sending')`),
  ],
);

// The two team IDs are sorted so swapping home and away keeps the same notice.
export const discordNextMatches = pgTable(
  "discord_next_matches",
  {
    fixtureId: uuid("fixture_id")
      .notNull()
      .references(() => fixtures.id, { onDelete: "cascade" }),
    teamOneId: uuid("team_one_id").notNull(),
    teamTwoId: uuid("team_two_id").notNull(),
    destinationId: uuid("destination_id").notNull(),
    status: text("status", { enum: discordDeliveryStatuses })
      .notNull()
      .default("pending"),
    failure: text("failure", { enum: discordDeliveryFailures }),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.fixtureId, t.teamOneId, t.teamTwoId] }),
    check("discord_next_matches_team_order", sql`${t.teamOneId} < ${t.teamTwoId}`),
    index("discord_next_matches_ready_idx")
      .on(t.nextAttemptAt)
      .where(sql`${t.status} = 'pending'`),
    index("discord_next_matches_sending_idx")
      .on(t.updatedAt)
      .where(sql`${t.status} = 'sending'`),
    index("discord_next_matches_destination_idx").on(t.destinationId),
  ],
);

export const discordFixtureChanges = pgTable(
  "discord_fixture_changes",
  {
    fixtureId: uuid("fixture_id")
      .notNull()
      .references(() => fixtures.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    destinationId: uuid("destination_id").notNull(),
    kind: text("kind", {
      enum: ["rescheduled", "cancelled", "restored"],
    }).notNull(),
    previousStart: timestamp("previous_start", { withTimezone: true }),
    officialStart: timestamp("official_start", { withTimezone: true }),
    homeTeamId: uuid("home_team_id"),
    awayTeamId: uuid("away_team_id"),
    status: text("status", { enum: discordDeliveryStatuses })
      .notNull()
      .default("pending"),
    failure: text("failure", { enum: discordDeliveryFailures }),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.fixtureId, t.version] }),
    index("discord_fixture_changes_ready_idx")
      .on(t.nextAttemptAt)
      .where(sql`${t.status} = 'pending'`),
    index("discord_fixture_changes_sending_idx")
      .on(t.updatedAt)
      .where(sql`${t.status} = 'sending'`),
    index("discord_fixture_changes_destination_idx").on(t.destinationId),
  ],
);

export type DiscordMappoolSlotChange = {
  slot: string;
  before: number | null;
  after: number | null;
};

export const discordMappoolDeliveries = pgTable(
  "discord_mappool_deliveries",
  {
    poolId: uuid("pool_id")
      .notNull()
      .references(() => mappools.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    destinationId: uuid("destination_id").notNull(),
    kind: text("kind", { enum: ["published", "changed", "links"] }).notNull(),
    messageId: text("message_id"),
    changes: jsonb("changes").$type<DiscordMappoolSlotChange[]>().notNull(),
    lastRecipientUid: text("last_recipient_uid"),
    status: text("status", { enum: discordDeliveryStatuses })
      .notNull()
      .default("pending"),
    failure: text("failure", { enum: discordDeliveryFailures }),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.poolId, t.version] }),
    index("discord_mappool_deliveries_ready_idx")
      .on(t.nextAttemptAt)
      .where(sql`${t.status} = 'pending'`),
    index("discord_mappool_deliveries_sending_idx")
      .on(t.updatedAt)
      .where(sql`${t.status} = 'sending'`),
    index("discord_mappool_deliveries_destination_idx").on(t.destinationId),
  ],
);

// Each counterproposal is a new notification, even when it targets the same fixture.
export const discordScheduleDeliveries = pgTable(
  "discord_schedule_deliveries",
  {
    requestId: uuid("request_id")
      .notNull()
      .references(() => scheduleRequests.id, { onDelete: "cascade" }),
    version: integer("version").notNull(),
    responseReminder: boolean("response_reminder").notNull().default(false),
    manual: boolean("manual").notNull().default(false),
    agreedStart: timestamp("agreed_start", { withTimezone: true }),
    decision: jsonb("decision").$type<{
      kind: "declined" | "withdrawn" | "rejected";
      captainIds: number[];
    }>(),
    destinationId: uuid("destination_id").notNull(),
    status: text("status", { enum: discordDeliveryStatuses })
      .notNull()
      .default("pending"),
    failure: text("failure", { enum: discordDeliveryFailures }),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({
      name: "discord_schedule_deliveries_pkey",
      columns: [t.requestId, t.version, t.responseReminder],
    }),
    index("discord_schedule_deliveries_ready_idx")
      .on(t.nextAttemptAt)
      .where(sql`${t.status} = 'pending'`),
    index("discord_schedule_deliveries_sending_idx")
      .on(t.updatedAt)
      .where(sql`${t.status} = 'sending'`),
    index("discord_schedule_deliveries_destination_idx").on(t.destinationId),
  ],
);

export const discordResultDeliveries = pgTable(
  "discord_result_deliveries",
  {
    editionSlug: text("edition_slug").notNull(),
    fixtureId: uuid("fixture_id").notNull(),
    destinationId: uuid("destination_id").notNull(),
    resultVersion: integer("result_version").notNull(),
    publishedRevision: integer("published_revision"),
    repostRequested: boolean("repost_requested").notNull().default(false),
    messageId: text("message_id"),
    status: text("status", {
      enum: discordDeliveryStatuses,
    })
      .notNull()
      .default("pending"),
    failure: text("failure", {
      enum: discordDeliveryFailures,
    }),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    leaseId: uuid("lease_id"),
    leaseExpiresAt: timestamp("lease_expires_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.fixtureId, t.destinationId] }),
    foreignKey({
      columns: [t.fixtureId, t.editionSlug],
      foreignColumns: [fixtures.id, fixtures.editionSlug],
    }).onDelete("cascade"),
    check(
      "discord_result_deliveries_revision",
      sql`
      ${t.resultVersion} > 0 AND (${t.publishedRevision} IS NULL OR ${t.publishedRevision} > 0)
    `,
    ),
    check(
      "discord_result_deliveries_lease",
      sql`
      (${t.leaseId} IS NULL) = (${t.leaseExpiresAt} IS NULL)
      AND (${t.status} = 'sending') = (${t.leaseId} IS NOT NULL)
    `,
    ),
    index("discord_result_deliveries_ready_idx")
      .on(t.nextAttemptAt)
      .where(sql`${t.status} = 'pending'`),
    index("discord_result_deliveries_lease_idx")
      .on(t.leaseExpiresAt)
      .where(sql`${t.status} = 'sending'`),
    index("discord_result_deliveries_edition_idx").on(
      t.editionSlug,
      t.updatedAt,
    ),
  ],
);
