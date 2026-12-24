import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { format } from "prettier";
import resources from "./extended-read-resources.json" with { type: "json" };
const walk = (dir: string): string[] =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((e) =>
      e.isDirectory()
        ? walk(path.posix.join(dir, e.name))
        : [path.posix.join(dir, e.name)],
    );
const known = new Map(resources.map((r) => [r.fn, r.id]));
for (const [fn, id] of Object.entries({
  frontendSite: "getPublicSite",
  frontendTournaments: "listPublicTournaments",
  frontendTournament: "getPublicTournament",
  frontendPlayers: "listPublicPlayers",
  frontendProfile: "getOclrProfile",
  frontendPrivateTournaments: "listStaffTournaments",
  frontendPrivateTournament: "getStaffTournament",
  frontendConnection: "getApiIdentity",
  currentUser: "getApiIdentity",
  requireUser: "getApiIdentity",
  requireStaff: "staffAccess",
  getPublicEditions: "listPublicTournaments",
  getPublicEdition: "publicEnrollment",
  publicDraftResults: "publicBroadcastDraft",
  getEdition: "privateSavedTournament",
  readTournament: "privateSavedTournament",
  getEditionChoices: "listStaffTournaments",
  frontendLegacyPlayers: "listPublicPlayers",
  publicPlayers: "listPublicPlayers",
  frontendLegacyProfile: "getPublicPlayer",
  publishedPlayerProfile: "getPublicPlayer",
  historicalPage: "publicEnrollment",
  publicEditionContext: "publicEnrollment",
  cachedOsuUserProfile: "getSavedProfile",
  getOsuUserProfile: "ownSavedProfile",
  verifyEligibility: "ownEligibility",
  privacyContact: "getPublicSite",
  publicNews: "publicNewsModel",
  publicNewsItem: "publicNewsModel",
  publishedTeam: "publishedTeams",
  captainSetupPresence: "captainSetup",
  staffGroupWorkspace: "staffFixtures",
}))
  known.set(fn, id);
const componentOps: Record<string, string[]> = {
  // Server service: the page imports one function, but it reads public
  // editions, published archive statistics and public player directories.
  playerLeaderboard: [
    "listPublicTournaments",
    "publicArchiveStatistics",
    "listPublicPlayers",
  ],
  publicFixtureForPage: ["publicCompetition", "publicFixture"],
  publicMappoolPageReferences: ["publicMappools"],
  RegistrationList: ["listApplications", "listStaffTournaments", "staffAccess"],
  EventPlayers: ["publicPlayerMessages"],
  PlayerMessageBoard: ["publicPlayerMessages"],
  SelectionWorkbench: ["selectionWorkspace", "candidateComments"],
  MappoolEditor: ["replayList", "downloadReplay"],
  historicalPoolChoices: [
    "listPublicTournaments",
    "publicEnrollment",
    "publicMappools",
  ],
  ExhibitionPoolImport: [
    "listPublicTournaments",
    "publicEnrollment",
    "publicMappools",
  ],
  BroadcastDraft: ["publicBroadcastDraft"],
  LiveDraft: ["publicDraft", "captainDraft"],
  PublicTeams: ["getTeamAvatar"],
  TeamEditor: ["getTeamAvatar"],
  TeamDirectory: ["getTeamAvatar"],
  CaptainManager: ["captainIdentities"],
  StaffDraft: ["staffDraft"],
  StreamingManager: ["streamingWorkspace"],
  MatchReview: ["matchReview"],
  HistoricalArchiveView: ["publicEnrollment"],
};
function hasReadHandler(file: string) {
  const source = ts.createSourceFile(
    file,
    fs.readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
  );
  return source.statements.some((node) => {
    if (ts.isFunctionDeclaration(node))
      return (
        ["GET", "HEAD"].includes(node.name?.text ?? "") &&
        node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
      );
    if (
      ts.isExportDeclaration(node) &&
      node.exportClause &&
      ts.isNamedExports(node.exportClause)
    )
      return node.exportClause.elements.some((e) =>
        ["GET", "HEAD"].includes(e.name.text),
      );
    if (
      ts.isVariableStatement(node) &&
      node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
    )
      return node.declarationList.declarations.some((d) =>
        ["GET", "HEAD"].includes(d.name.getText(source)),
      );
    return false;
  });
}
const showcaseReplayDownloadRoute =
  "src/pages/api/internal/streaming/tournaments/[edition]/showcase/pools/[poolId]/replays/[replayId].ts";
const localRolePreviewPage = "src/app/dev/roles/page.tsx";
const accountPreviewPage = "src/app/account-preview/page.tsx";
const clientsUsingSharedRequests = new Set([
  "src/components/mappool-workbench.tsx",
  "src/components/draft-mappool-discussion.tsx",
]);
const files = [
  ...walk("src/app").filter(
    (p) =>
      /\/(?:page|layout)\.tsx$/.test(p) ||
      (/\/route\.ts$/.test(p) && hasReadHandler(p)),
  ),
  showcaseReplayDownloadRoute,
  ...walk("src/components").filter(
    (p) =>
      /\.tsx?$/.test(p) &&
      (clientsUsingSharedRequests.has(p) ||
        /\b(?:usePoll|fetch)\(/.test(fs.readFileSync(p, "utf8"))),
  ),
].sort();
const rows = files.map((file) => {
  if (
    file.includes("/[edition]/team/strategy/") ||
    file === "src/components/captain-strategy.tsx"
  ) {
    return {
      file,
      kind: file.endsWith("/route.ts")
        ? "read-route"
        : file.endsWith("/page.tsx")
          ? "page"
          : "client",
      authority: "denied",
      operations: [],
      commands: "Direct browser session only",
      metadata: "Private captain workspace",
      services: ["src/lib/captain-strategy.ts"],
      test: "integration/captain-strategy.test.ts + unit/captain-strategy-route.test.ts",
      authorization:
        "Current edition captain of a participating team; own team's plans for a published fixture and pool",
      adapter: "Disabled in remote development",
      media: "None",
      requiredVerification:
        "Opponent and edition isolation, publication checks, stale versions and idempotent saves",
    };
  }
  if (file === accountPreviewPage) {
    return {
      file,
      kind: "page",
      authority: "denied",
      operations: [],
      commands: "Read-only account preview through a direct browser session",
      metadata: "Static, noindex",
      services: ["src/lib/auth/account-preview.ts"],
      test: "unit/account-preview.test.ts + integration/account-preview.test.ts",
      authorization: "Opt-in runtime allowlist of bootstrap Admins over HTTPS",
      adapter: "Disabled in remote development",
      media: "None",
      requiredVerification:
        "Original session binding, expiry, revocation and write denial",
    };
  }
  if (file === localRolePreviewPage) {
    return {
      file,
      kind: "page",
      authority: "denied",
      operations: [],
      commands: "Local synthetic role preview only",
      metadata: "Static, noindex",
      services: ["src/lib/auth/local-role-preview.ts"],
      test: "unit/local-role-preview.test.ts + integration/auth.test.ts",
      authorization:
        "Explicit opt-in, exact loopback origin and dedicated demo database",
      adapter: "Disabled in remote development",
      media: "None",
      requiredVerification:
        "Disabled and remote rejection, synthetic account selection and session isolation",
    };
  }
  if (
    file ===
    "src/app/api/tournaments/[edition]/mappools/archive-preview/[beatmapId]/[hash]/[asset]/route.ts"
  ) {
    return {
      file,
      kind: "read-route",
      authority: "denied",
      operations: [],
      commands: "None",
      metadata: "Published historical BID and verified OSZ source",
      services: [
        "src/lib/archive-preview.ts",
        "src/lib/archive-mirror.ts",
        "src/lib/public-mappool-replays.ts",
      ],
      test: "integration/archive-preview.test.ts + integration/mappool-replays.test.ts",
      authorization:
        "Published archive membership and managed cache, local index, published live cache or mirror approval",
      adapter: "Disabled in remote development",
      media: "Operator-approved OSZ and installed skin",
      requiredVerification:
        "First playback, shared cache and publication revocation",
    };
  }
  if (
    file ===
    "src/app/api/tournaments/[edition]/mappools/[poolId]/entries/[entryId]/replay/[replayId]/[asset]/route.ts"
  ) {
    return {
      file,
      kind: "read-route",
      authority: "denied",
      operations: [],
      commands: "None",
      metadata: "Published entry scoped",
      services: ["src/lib/public-mappool-replays.ts"],
      test: "integration/mappool-replays.test.ts + components/public-mappools.spec.ts",
      authorization:
        "Published edition and pool, preferred replay and matching cached beatmap",
      adapter:
        "Native database and media storage; disabled in remote development",
      media: "Selected OSR, matched OSZ and installed skin",
      requiredVerification:
        "Anonymous playback, publication, preference replacement and revocation",
    };
  }
  if (
    file ===
    "src/app/api/tournaments/[edition]/mappools/entries/[entryId]/beatmaps/[beatmapId]/reviews/route.ts"
  ) {
    return {
      file,
      kind: "read-route",
      authority: "denied",
      operations: [],
      commands: "Browser session only",
      metadata: "Published mappool review list",
      services: ["src/lib/mappool-reviews.ts"],
      test: "integration/mappools.test.ts + components/public-mappools.spec.ts",
      authorization: "Published edition and matching entry in a published pool",
      adapter: "Native database; disabled in remote development",
      media: "None",
      requiredVerification:
        "Publication, entry identity, ownership and version checks",
    };
  }
  if (
    file === "src/app/tournaments/[edition]/chat/page.tsx" ||
    file === "src/components/liru-chat.tsx"
  ) {
    return {
      file,
      kind: file.endsWith("/page.tsx") ? "page" : "client",
      authority: "denied",
      operations: [],
      commands: "Local website session only",
      metadata: "Inherited",
      services: ["src/lib/chat-sources.ts"],
      test: "integration/liru-chat.test.ts + components/liru-chat.spec.ts",
      authorization:
        "Website session, published edition and public evidence only",
      adapter: "Disabled in remote development",
      media: "Local Liru icon",
      requiredVerification:
        "Published citations, expired sessions and provider isolation",
    };
  }
  if (
    /\/pickem\/|\/components\/pickem-(?:admin|match-card|named-predictions)\.tsx$/.test(
      file,
    )
  ) {
    return {
      file,
      kind: file.endsWith("/page.tsx")
        ? "page"
        : file.endsWith("/route.ts")
          ? "read-route"
          : "client",
      authority: "denied",
      operations: [],
      commands: "Website browser session only",
      metadata: "Inherited or static",
      services: ["src/lib/pickem.ts"],
      test: "integration/pickem.test.ts + unit/pickem.test.ts",
      authorization:
        "Published, enabled edition; own session for private reads and writes; edition Admin for configuration",
      adapter: "Local website session and native database",
      media: "Published team avatars",
      requiredVerification:
        "Publication, ownership, deadline, score settlement and remote rejection",
    };
  }
  if (file === "src/app/api/osu-images/[variant]/[id]/route.ts") {
    return {
      file,
      kind: "read-route",
      authority: "static-or-local-interaction",
      operations: [],
      commands: "None",
      metadata: "Official image by numeric ID",
      services: ["src/lib/osu-image-cache.ts#readOsuImage"],
      test: "integration/osu-image-cache.test.ts",
      authorization: "Public osu! artwork",
      adapter:
        "Remote mode redirects to the official image without database access",
      media: "Official avatar and beatmapset artwork",
      requiredVerification:
        "Public image response, per-image refresh and remote redirect",
    };
  }
  const draftDiscussionRoute =
    file.endsWith(
      "/mappools/entries/[entryId]/beatmaps/[beatmapId]/comments/route.ts",
    ) ||
    file.endsWith(
      "/mappools/pools/[poolId]/slots/[category]/[position]/comments/route.ts",
    ) ||
    file.endsWith(
      "/mappools/pools/[poolId]/slots/[category]/[position]/backups/route.ts",
    );
  if (draftDiscussionRoute || file.endsWith("/draft-mappool-discussion.tsx")) {
    return {
      file,
      kind: draftDiscussionRoute ? "read-route" : "client",
      authority: "denied",
      operations: [],
      commands: "Browser-session discussion and slot backup changes only",
      metadata:
        "Private mappool beatmap discussion, slot discussion and slot backups",
      services: [
        "src/lib/mappool-discussion.ts",
        "src/lib/mappool-slot-backups.ts",
      ],
      test: "integration/mappool-workbench.test.ts + components/mappool-actions.spec.ts",
      authorization:
        "Edition-scoped selection/mappool access and a saved or planned slot",
      adapter: "Native staff workspace",
      media: "Beatmap cover",
      requiredVerification:
        "Shared BID across draft and published pools, pool/slot isolation across map replacement, planned empty slots, slot backups and edition isolation",
    };
  }
  const beatmapCacheRoute = file.endsWith("/beatmap-cache/route.ts");
  const archiveCacheRoute = file.endsWith(
    "/archive/[beatmapId]/beatmap-cache/route.ts",
  );
  if (beatmapCacheRoute || file.endsWith("/mappool-beatmap-cache.tsx")) {
    return {
      file,
      kind: beatmapCacheRoute ? "read-route" : "client",
      authority: "denied",
      operations: [],
      commands: "Browser-session mutation only",
      metadata: "Native cache state",
      services: archiveCacheRoute
        ? ["src/lib/archive-cache-management.ts#archiveBeatmapCacheStatus"]
        : ["src/lib/mappool-beatmap-cache.ts#mappoolBeatmapCacheStatus"],
      test: archiveCacheRoute
        ? "integration/archive-preview.test.ts"
        : "integration/mappool-replays.test.ts",
      authorization:
        "Current edition-scoped mappool management, local browser session",
      adapter: "Browser-session media route",
      media: "Private beatmap archive cache",
      requiredVerification:
        "Edition scope, pool version, archive identity and atomic replacement",
    };
  }
  const playbackRoute = file.endsWith(
    "/replays/[replayId]/playback/[asset]/route.ts",
  );
  const playbackViewer = file.endsWith("/mappool-replay-viewer.tsx");
  if (
    playbackRoute ||
    playbackViewer ||
    file.endsWith("/mappool-replay-player.tsx")
  ) {
    return {
      file,
      kind: playbackRoute ? "read-route" : "client",
      authority: "denied",
      operations: [],
      commands: "Read-only",
      metadata: "Inherited or static",
      services: [
        playbackViewer
          ? "src/lib/mappool-replays.ts#replayList"
          : "src/lib/mappool-replays.ts#loadMappoolReplayPlaybackAsset",
      ],
      test: playbackRoute
        ? "integration/mappool-replays.test.ts + unit/replay-playback-archive.test.ts"
        : "components/mappool-actions.spec.ts",
      authorization:
        "Edition-scoped browser session and saved replay membership; remote frontend does not offer site-hosted playback",
      adapter: playbackViewer
        ? "Browser-session replay list"
        : "Browser-session media route",
      media: playbackViewer
        ? "Private replay list"
        : "Private beatmap and skin archives",
      requiredVerification:
        "Replay membership, revocation and exact beatmap checksum",
    };
  }
  const download = file === showcaseReplayDownloadRoute;
  if (download || file.endsWith("/showcase/pools/[poolId]/replays/route.ts")) {
    return {
      file,
      kind: "read-route",
      authority: "backend-only",
      operations: [download ? "showcaseReplayFile" : "showcaseReplays"],
      commands: "Read-only",
      metadata: "Inherited or static",
      services: [
        `src/lib/streaming-showcase-read.ts#${download ? "streamingShowcaseReplayFile" : "streamingShowcaseReplays"}`,
      ],
      test: "integration/streaming-api.test.ts",
      authorization:
        "Edition-bound Streaming Bearer, non-participant and version-specific replay grant; remote frontend rejects these URLs with 403",
      adapter: "Streaming API for the Overlay server",
      media: "Private replay attachments",
      requiredVerification: download
        ? "Versioned replay and attachment authorization, original bytes and fixed HTTP length"
        : "Versioned replay and attachment authorization",
    };
  }
  const text = fs.readFileSync(file, "utf8");
  const source = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const operations = new Set<string>();
  for (const node of source.statements)
    if (
      ts.isImportDeclaration(node) &&
      node.importClause?.namedBindings &&
      ts.isNamedImports(node.importClause.namedBindings)
    )
      for (const item of node.importClause.namedBindings.elements) {
        const name = item.propertyName?.text ?? item.name.text;
        // The root layout reads database grants only in its local branch.
        if (file === "src/app/layout.tsx" && name === "staffAccess") continue;
        const op = known.get(name);
        if (op) operations.add(op);
        for (const op of componentOps[name] ?? []) operations.add(op);
      }
  const clientOperations: Record<string, string[]> = {
    "live-draft": ["publicDraft", "captainDraft"],
    "broadcast-draft": ["publicBroadcastDraft"],
    "staff-draft": ["staffDraft"],
    "streaming-manager": ["streamingWorkspace"],
    "statistics-manager": ["statisticsWorkspace"],
    "mappool-workbench": ["selectionWorkspace", "candidateComments"],
    "mappool-discussion-panel": ["candidateComments"],
    "mappool-replays": ["replayList", "downloadReplay"],
    "exhibition-pool-import": [
      "listPublicTournaments",
      "publicEnrollment",
      "publicMappools",
    ],
    "player-message-board": ["publicPlayerMessages"],
    "bws-review": ["staffBws"],
    "team-editor": ["getTeamAvatar"],
    "match-review": ["matchReview"],
  };
  for (const op of clientOperations[
    path.basename(file).replace(/\.tsx?$/, "")
  ] ?? [])
    operations.add(op);
  if (file.includes("/api/v1/")) operations.add("ALL_REGISTERED_READS");
  if (file === "src/app/amusement/gallery/page.tsx")
    operations.add("publicLiruGalleryMessages");
  if (file.includes("/artwork/[file]/route")) operations.add("getEditionArtwork");
  if (file.includes("/avatar/route")) operations.add("getTeamAvatar");
  if (file.includes("/replays/[replayId]/route"))
    operations.add("downloadReplay");
  if (file.includes("/register/page")) {
    operations.add("publicEnrollment");
    operations.add("publicEnrollmentState");
  }
  if (file.includes("/captains/page")) {
    operations.add("captainIdentities");
    operations.add("captainSetup");
  }
  const desktopLiveOnly =
    /\/desktop\/|\/api\/referee\/v1\/|\/referee\/irc\/route\.ts$|\/components\/(?:desktop-sessions|referee-irc)\.tsx$/.test(
      file,
    );
  const denied =
    desktopLiveOnly ||
    /\/pickem\/|\/components\/pickem-(?:admin|match-card|named-predictions)\.tsx$/.test(
      file,
    ) ||
    file === "src/app/api/wiki/liru-gallery/gacha/route.ts" ||
    file === "src/components/liru-gacha.tsx" ||
    file ===
      "src/app/api/tournaments/[edition]/players/[osuId]/reactions/route.ts" ||
    /\/tournaments\/\[edition\]\/player\//.test(file) ||
    file === "src/components/practice-match-import.tsx" ||
    /\/components\/player-(?:practice|timetable|workspace-save)\.tsx?$/.test(
      file,
    ) ||
    file.includes("/schedule/requests/") ||
    file.includes("/matches/schedule-requests/") ||
    file.endsWith("/schedule-manager.tsx") ||
    file === "src/app/api/admin/settings/chat/index/route.ts" ||
    file.includes("/admin/backups/") ||
    file.endsWith("/archive-json/route.ts") ||
    file.endsWith("/backup-manager.tsx") ||
    file.includes("/api/streaming/") ||
    file.includes("/streaming/[edition]/") ||
    file === "src/app/streaming/page.tsx" ||
    file.endsWith("/streaming-access.tsx") ||
    file.endsWith("/streaming-connect.tsx") ||
    /\/api\/games\/|\/auth\/|\/api\/health\/|\/api\/developer\/|\/registrations\/export\//.test(
      file,
    );
  const remoteControl =
    file.includes("/remote/") ||
    file.includes("/login/") ||
    file.includes("/developer/page");
  const backendOnly = file.includes("/api/v1/");
  const kind = file.endsWith("/page.tsx")
    ? "page"
    : file.endsWith("/layout.tsx")
      ? "layout"
      : file.endsWith("/route.ts")
        ? "read-route"
        : "client";
  if (
    kind === "read-route" &&
    !denied &&
    !remoteControl &&
    !file.endsWith("/api/me/route.ts") &&
    ![...operations].some(
      (op) => !["getApiIdentity", "staffAccess"].includes(op),
    )
  )
    throw new Error("Classify the read model for " + file);
  return {
    file,
    kind,
    authority: backendOnly
      ? "backend-only"
      : denied
        ? "denied"
        : remoteControl
          ? "connection-control"
          : operations.size
            ? "saved-read"
            : kind === "client" &&
                /method:\s*["'](POST|PUT|PATCH|DELETE)/.test(text)
              ? "command-disabled"
              : "static-or-local-interaction",
    operations: [...operations].sort(),
    commands:
      "Denied in remote mode; connection management and preference cookies remain separate",
    metadata: text.includes("generateMetadata")
      ? "Same file; shared request adapter for dynamic data"
      : "Inherited or static",
    services: backendOnly
      ? ["src/lib/read-api.ts#readApiRoute"]
      : [...operations]
          .filter((op) => op !== "ALL_REGISTERED_READS")
          .map((op) => {
            const resource = resources.find((r) => r.id === op);
            return resource
              ? `src/lib/${resource.module}.ts#${resource.fn}`
              : `src/lib/public-read-models.ts / frontend-data.ts (${op})`;
          }),
    test: backendOnly
      ? "integration/read-api.test.ts + integration/extended-read.test.ts + e2e/read-api.spec.ts + remote-e2e/interactions.spec.ts"
      : kind === "client"
        ? "remote-e2e/interactions.spec.ts + existing e2e interaction tests"
        : "remote-e2e/full-site.spec.ts + integration/extended-read.test.ts",
    authorization: backendOnly
      ? "Authoritative backend public/Bearer checks; local remote frontend rejects these URLs with 403"
      : denied
        ? "Denied in remote mode"
        : file.includes("/admin/")
          ? "Live Developer + private scope; write controls disabled"
          : file.includes("/dashboard/") ||
              file.includes("/[edition]/team/") ||
              file.includes("/draft/captain/")
            ? "Actual token subject; existing appointment checks"
            : "Existing publication/subject boundaries",
    adapter: backendOnly
      ? "Backend registry; frontend uses its legacy reads/local BFF instead of hosting another v1 backend"
      : denied
        ? "proxy rejection"
        : remoteControl
          ? "bounded in-memory connection"
          : operations.size
            ? "shared service wrapper → fixed v1 resource"
            : "no database; repository content/navigation/preferences",
    media: /\/mappool-(?:workbench|discussion-panel)/.test(file)
      ? "Public beatmap cover assets; private candidates and comments"
      : file.includes("/mappool")
        ? "Replay list/file authorization"
        : /team|bracket|schedule|matches/.test(file)
          ? "Published/protected avatar routes"
          : "Existing public assets",
    requiredVerification: backendOnly
      ? "Backend contract/CORS and local frontend 403 without database/provider access"
      : kind === "client"
        ? "Browser interaction/polling + API snapshot immutability"
        : denied
          ? "403 without database/provider access"
          : kind === "layout"
            ? "Rendered by matching page direct load and navigation"
            : "Desktop/mobile direct load, reload/navigation; authorized denial where applicable",
  };
});
const pages = rows
  .filter((row) => row.kind === "page" && row.authority !== "denied")
  .map(
    ({ file }) =>
      file.replace(/^src\/app/, "").replace(/\/page\.tsx$/, "") || "/",
  );
const reads = rows
  .filter(
    (r) =>
      r.kind === "read-route" &&
      r.authority !== "denied" &&
      r.authority !== "backend-only",
  )
  .map((r) => r.file.replace(/^src\/app/, "").replace(/\/route\.ts$/, ""));
const pathsOutput = await format(JSON.stringify({ pages, reads }), {
  parser: "json",
});
const pathsTarget = "src/lib/remote-route-paths.json";
if (process.argv.includes("--check")) {
  if (fs.readFileSync(pathsTarget, "utf8") !== pathsOutput)
    throw Error("Remote route allowlist drifted.");
} else fs.writeFileSync(pathsTarget, pathsOutput);
const output = await format(JSON.stringify({ issues: [271, 272], rows }), {
  parser: "json",
});
const target = "docs/remote-coverage.json";
if (process.argv.includes("--check")) {
  if (fs.readFileSync(target, "utf8") !== output)
    throw Error(
      "Remote page/read-route matrix drifted; regenerate and extend browser evidence.",
    );
} else fs.writeFileSync(target, output);
console.log(
  `${rows.length} page/layout/read-route/client coverage rows checked.`,
);
