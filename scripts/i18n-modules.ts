const moduleRules = [
  ["practice", /^(?:player-practice|published-live-practice|practice)(?:-|$)/],
  ["archive", /^(?:archive|historical|s\d+-archive)(?:-|$)/],
  ["referee", /^(?:referee|round-referee|desktop-referee|match-review)(?:-|$)/],
  ["pickem", /^pickem(?:-|$)/],
  ["streaming", /^(?:streaming|obs|recording-settings)(?:-|$)/],
  [
    "draft",
    /^(?:draft|captain|captains|broadcast-draft|live-draft|staff-draft)(?:-|$)/,
  ],
  [
    "mappool",
    /^(?:mappools?|public-mappools?|exhibition-pools?|replay|beatmap|osu-beatmaps|map-card|workbench-action|difficulty)(?:-|$)/,
  ],
  [
    "registration",
    /^(?:register|registration|registrations|application|eligibility|manual-registration|manual-registrations|bulk-manual-registration|staff-registration|review-form)(?:-|$)/,
  ],
  ["awards", /^(?:award|awards)(?:-|$)/],
  [
    "schedule",
    /^(?:schedule|scheduling|event-schedule|group-schedule|group-scheduler|player-timetable|availability)(?:-|$)/,
  ],
  ["statistics", /^(?:statistics|event-statistics|stat-format)(?:-|$)/],
  [
    "ratings",
    /^(?:ranking|leaderboard|rank-chart|player-leaderboard|bws|etx|sip|otr|yumu-rating|mra|rating|ratings|round-ratings|profile-ratings|published-profile-ratings|player-rating|player-ratings|player-rank|listed-player-ratings)(?:-|$)/,
  ],
  [
    "players",
    /^(?:player|players|public-player|profile|previous-usernames|osu-profiles)(?:-|$)/,
  ],
  ["fixtures", /^(?:fixture|fixtures|force-fixture-delete)(?:-|$)/],
  [
    "results",
    /^(?:results?|match|matches|public-matches|osu-matches|discord-(?:result|delivery|failure))(?:-|$)/,
  ],
  ["teams", /^(?:team|teams|own-team|public-teams|stage-groups)(?:-|$)/],
  [
    "staff",
    /^(?:staff|public-staff|organizer-directory|contributors?|contribution)(?:-|$)/,
  ],
  ["liru", /^(?:liru|chat|site-chat-prompt|discord-bot)(?:-|$)/],
  ["ocl-chess", /^ocl-chess(?:-|$)/],
  ["wiki", /^(?:wiki|gallery)(?:-|$)/],
  ["news", /^(?:news|public-news|announcements|public-milestones)(?:-|$)/],
  ["developer", /^(?:developer|remote|api-access|read-api|write-api)(?:-|$)/],
  [
    "account",
    /^(?:account|auth|desktop|login|privacy|dashboard|local-role-preview|roles)(?:-|$)/,
  ],
  [
    "site",
    /^(?:about|appearance|header|language-control|theme-control|site-frame|site-appearance|public-navigation|preferences|home-entry|navigation|osu-image-cache)(?:-|$)/,
  ],
  [
    "tournaments",
    /^(?:tournaments?|competition|editions?|event|season|rules|brackets?|rounds?|standings|public-competition|milestone-names|delete-tournament-draft)(?:-|$)/,
  ],
  [
    "admin",
    /^(?:admin|audit|backup|backups|site-settings|osu-image-settings)(?:-|$)/,
  ],
] as const;

export type MessageModule =
  "shared" | "legacy" | (typeof moduleRules)[number][0];
export const messageModules: readonly MessageModule[] = (
  [
    "legacy",
    "shared",
    ...moduleRules.map(([module]) => module),
  ] satisfies MessageModule[]
).sort();

export function messageModule(path: string): MessageModule {
  const parts = path.split(/[\\/]/);
  const file = parts.pop()?.replace(/\.tsx?$/, "") ?? "";
  // Specific features take precedence over broad route segments such as tournaments.
  const sources = [...parts, file];
  if (parts.length === 1 && parts[0] === "app") return "site";
  return (
    moduleRules.find(([, pattern]) =>
      sources.some((part) => pattern.test(part)),
    )?.[0] ?? "shared"
  );
}
