# Versioned saved-data read API (#269–#272)

The saved-read API serves the existing OCLR frontend through one versioned
resource contract. The [full-site remote adapter](remote-development.md) needs no
local database, migrations, seed or OAuth secret. Its minimum compatible contract
is 1.2.0 within v1, returned in `X-OCLR-Read-Contract` and the OpenAPI version.

The machine-readable OpenAPI 3.1 document is served, without authentication or a
DB connection, at `/api/v1/openapi.json`. It is a raw OpenAPI document; all business
resources below use the standard envelope. The checked-in copy is
[read-api.openapi.json](read-api.openapi.json). Each GET/HEAD/OPTIONS operation has
a stable `operationId` and `x-oclr-issues`. The document is generated, never
hand-edited; `npm run read-api:generate` refreshes it together with the other
generated contracts, and `npm run read-api:check` verifies it before a push (see
[generating and checking contracts](#generating-and-checking-contracts)).

The canonical document supports ETag revalidation and a 30-second shared
cache for anonymous GET and HEAD requests without a query or Cookie,
Authorization, Origin, or Range headers. See the
[staging rule and purge procedure](static-asset-caching.md#staging-the-public-document).

## Resources and authorization

Contract 1.41 adds an optional `parentId` to Liru gallery messages. It identifies
the top-level message being replied to. Top-level messages and replies whose
parent has been deleted omit the field.

Contract 1.21 adds optional `rankHistory.dayOffsets` alongside the numeric rank
history. Each offset identifies that sample's day relative to the snapshot date
(0 is the snapshot day), preserving gaps for unranked days. Older cached snapshots
and backends omit offsets and retain the sequential fallback; lost gaps become
available after the normal profile refresh. Existing numeric `data` is unchanged.
Generated schedule news also retains optional `precision` so its summary and
list/detail timestamps respect date-only milestones; absent precision keeps the
existing instant formatting. Stored timestamps, ordering and event URLs stay stable.

Contract 1.20 adds optional edition `ezScoreMultiplier`, statistics `rawScore` /
`scoreMultiplier` fields and score-policy evidence. Statistical values are already
adjusted by the backend; remote frontends must display them without multiplying
again. Historical match-detail and native approved-result projections retain raw
and reviewed totals alongside an optional `statisticsTotal`. Older backends that
omit adjustment metadata retain their existing unadjusted behavior. See
[EZ statistics configuration](tournament-management.md#ez-statistics-score-multiplier-844).

| GET resource (relative to `/api/v1`)     | Anonymous | Bearer scope               | Data                                                                     |
| ---------------------------------------- | --------- | -------------------------- | ------------------------------------------------------------------------ |
| `/me`                                    | No        | `identity:read`            | Current token subject, scopes and expiry                                 |
| `/site`                                  | Yes       | `tournaments:read`         | Public site name, default appearance, supported locales, privacy contact |
| `/tournaments`                           | Yes       | `tournaments:read`         | Published tournament summaries                                           |
| `/tournaments/{edition}`                 | Yes       | `tournaments:read`         | Published information and public overview                                |
| `/tournaments/{edition}/players`         | Yes       | `tournaments:read`         | Complete public directory via bounded collection pages                   |
| `/tournaments/{edition}/players/{osuId}` | Yes       | `tournaments:read`         | Public participation and saved profile for that edition                  |
| `/staff/tournaments`                     | No        | `tournaments:private:read` | Saved tournament summaries, including unpublished editions               |
| `/staff/tournaments/{edition}`           | No        | `tournaments:private:read` | Whitelisted saved tournament configuration and archive metadata/counts   |
| `/staff/profiles/{osuId}`                | No        | `profiles:read`            | Saved osu! profile snapshot only                                         |

The full resource/operation list is the generated OpenAPI document. Additional
resource families use the same authorization/envelope and existing domain models:

| Resource family                                                                                                                                                     | Scope / behavior                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/site/staff`, `/site/news?locale=...`                                                                                                                              | Public-only published identities/news; explicit interface locale.                                                                                                |
| `/tournaments/{edition}/configuration`                                                                                                                              | Published configuration and saved revision; archive fields are available only for a published edition; questions and staff eligibility settings remain excluded. |
| `/tournaments/{edition}/competition`, `/bracket`, `/teams`, `/captains`, `/mappools`, `/draft`, `/draft/broadcast`, `/ratings`, `/awards`, `/statistics`            | Existing publication boundaries and saved snapshots; optional mappool UUID filter.                                                                               |
| `/tournaments/{edition}/matches/{id}`, `/matches/{id}/ratings`, `/players/{osuId}/messages`                                                                         | Edition-scoped published records.                                                                                                                                |
| `/staff/tournaments/{edition}/configuration`, `/workspace`, `/captains`, `/teams`, `/draft`, `/mappools`, `/fixtures`, `/awards`, `/statistics`, `/streaming`       | `tournaments:private:read`; full saved workspaces, with commands disabled. Historical statistics use a recorded fixture key.                                     |
| `/staff/tournaments/{edition}/matches/{id}`, `/matches/{id}/ratings`, `/matches/{id}/review`, `/mappool-entries/{id}/replays`                                       | `tournaments:private:read`; existing authorized saved evidence and replay metadata.                                                                              |
| `/staff/tournament-workspace`, `/staff/roles`, `/staff/site-settings`, `/staff/registrations`, `/staff/registrations/{id}`, `/staff/audit`                          | `tournaments:private:read`; existing bounded filters/redaction. Selectors reuse the versioned private summary collection; there is no sensitive batch export.    |
| `/me/staff-access`, `/me/profile`, `/me/applications`, `/me/registrations`, `/me/tournaments/{edition}/team`, `/captain`, `/draft`, `/eligibility`, `/registration` | `identity:read`; the backend supplies the actual subject, with real Captain appointment checks and saved-only eligibility/profile data.                          |
| `/media/tournaments/{edition}/artwork/{id}` | Current WebP. Private previews require private scope plus permission to configure the edition. |
| `/media/teams/{id}/avatar`                                                                                                                                          | Published WebP; unpublished identities also require private scope and live staff read authorization.                                                             |
| `/staff/tournaments/{edition}/mappool-entries/{id}/replays/{replayId}/file`                                                                                         | `tournaments:private:read`; authorized binary download, never a storage path or provider proxy.                                                                  |

The global contributor directory uses `/site/contributors` for the published
name/osu! ID projection and `/staff/contributors` for the saved private workspace
under `tournaments:private:read`. `/players/{osuId}/participations` supplies public
participation for the dashboard profile link, with an optional edition filter.
These reuse the existing #275/#277 models without a local database fallback.

Badge review reads at `/staff/tournaments/{edition}/registrations/{id}/bws` additionally require both `tournaments:private:read` and `profiles:read`; only `mode=osu` is supported. They read saved snapshots and reviews without a provider refresh.

Binary resources return their bytes directly, with matching MIME, bounded length,
`nosniff`, sandbox and safe attachment filename headers. WebP is limited to 1 MiB;
replays to 8 MiB. CORS exposes the download/contract/request headers. All binary
reads revalidate access after reading. Public JSON resources still never expose
private records merely because a Bearer token is supplied.

An explicit Authorization header is always validated, including on public routes.
Invalid credentials never fall back to anonymous access or a browser session.
A valid token on a public route still gets only the public projection; it cannot
expose an unpublished edition. Private routes recheck the current Developer grant,
parent session, token, scope and allowed browser port on every request. An Admin
without a Developer grant cannot use them. The global Developer read grant does
not confer edition staff capabilities or authorize mutations. See
[developer-api.md](developer-api.md) for issuance, revocation, quotas and local-port
CORS configuration. Use `credentials: "omit"` in local browser requests.

Both profile resources accept only `mode=osu|taiko|fruits|mania`, default `osu`.
IDs are positive safe integers and edition slugs use the existing edition schema.
Site, identity and core tournament detail accept no query parameters. Unknown/repeated
parameters return 400; technical values, authored text, names, metadata and URLs
are never translated by the API. Timestamps retain their stored values; display
formatting uses the returned tournament `timeZone`.

## Envelopes, nulls and bounded collections

Success: `{ data, meta: { apiVersion: "1", requestId, pagination? } }`.
Error: `{ error: { code, message, requestId } }`. Match errors by `code`, with
localized display text in the client; do not parse the message. All responses are
`no-store`. HEAD runs the same authorization/query/projection checks and returns
the same status/headers without a body. OPTIONS is unauthenticated and returns
only CORS/method headers. Mutation methods return 405 `READ_ONLY`.

The versioned summary/player collection resources accept `q` (trimmed, at most 100 characters), `page` (default 1),
`pageSize` (default 50, maximum 100), and `version`. `meta.pagination` contains
`page`, `pageSize`, `total`, `totalPages`, `nextPage`, and `collectionVersion`.
The version is a SHA-256 of the full filtered ordered projection, including saved
statistics and source revision/time. Later pages **require** the first page's
version. A concurrent change returns 409 `COLLECTION_CHANGED`: discard partial
results and restart at page 1. An empty collection has `totalPages: 0` and
`nextPage: null`. A page beyond the end is empty. Keep the same filters and page
size while traversing. At most 10,000 matching records are supported; larger
collections return 413 rather than truncating. Narrow `q` if necessary.

[Collection pagination benchmark and server reuse rules](collection-pagination-baseline.md).

Public tournaments sort by season (numeric, descending), then slug. Private
summaries retain the existing updated-at descending, slug order. Current players
retain username then osuId order; archives/preview retain source order. The
existing SSR players page consumes the full common model and remains a single
complete list; transport pagination does not introduce UI pagination.

```ts
import type {
  PublicPlayer,
  ReadApiResponse,
} from "../src/lib/read-api-contract";

async function publicPlayers(backend: string): Promise<PublicPlayer[]> {
  const result: PublicPlayer[] = [];
  let page: number | null = 1;
  let version: string | undefined;
  while (page !== null) {
    const query = new URLSearchParams({ page: String(page), pageSize: "100" });
    if (version) query.set("version", version);
    const response = await fetch(
      `${backend}/api/v1/tournaments/s11/players?${query}`,
      { credentials: "omit" },
    );
    if (!response.ok) throw await response.json(); // Handle codes/restart in the UI.
    const body: ReadApiResponse<PublicPlayer[]> = await response.json();
    result.push(...body.data);
    const pagination = body.meta.pagination!;
    version = pagination.collectionVersion;
    page = pagination.nextPage;
  }
  return result;
}
```

This illustrates the collection contract. The application adapter implements
whole-collection restart and bounds; do not silently accept a partial list. The shared Zod schemas, serializable TypeScript types and envelopes live
in `src/lib/read-api-contract.ts`; operation definitions live in
`src/lib/read-api-operations.ts`. Runtime responses and generated OpenAPI use the
same schemas. Database, provider clients and credentials are server-only.

## Authority and publication

Common query models in `src/lib/public-read-models.ts` serve the existing
tournament list/overview/player SSR and v1 routes. `source.kind` distinguishes
`database`, `historical_archive`, `preview`, and `saved_profile`, with nullable
`revision`, `updatedAt`, `capturedOn`. An archive keeps its recorded identity,
role, Tier and source order; present-day profiles never replace archive statistics.
Only the existing development-only `dev-s11` preview selector can produce preview
data. It is explicitly marked and disabled in production.

The current directory includes accepted minimal identities, published
Captain/team/roster information under their independent release boundaries, and
independently published coach identities required by #149. `participation` and
`role` distinguish these. Pending/rejected/withdrawn applications, private answers,
notes and internal audit fields are excluded. An explicitly public introduction
uses the existing opt-in projection (#204); it does not expose the answer object.
Captain is literally `Captain` (Tier 0). Other players receive Tier N only from a
released authoritative draft whose matching revision establishes valid round N;
unknown/withheld/irregular order remains null. BWS uses the existing calculation
on the saved profile, never a new stored eligibility decision.

Player statistics distinguish `fresh`, `stale`, `missing`, `not_recorded` and
`preview` (or `unavailable` for a failed cache read); unranked global rank is null, valid PP zero is 0. Saved profile models
whitelist the normalized osu! profile fields and verify osuId/mode against the
cache key. An optional `profile.rankHistory` carries the requested ruleset's
daily global ranks (oldest first, unranked days omitted) for the players-page
rank chart; rows saved before it was retained, and older v1 backends, return
`null`. `statistics.globalRankPercent` (0..1) is the share of the ranked
population above the player, used for the tiered rank colours; it is `null` for
rows saved before it was retained and for older v1 backends. Error/stale cache state remains explicit. Missing or malformed saved
profiles return 404 `PROFILE_SNAPSHOT_NOT_FOUND` on the standalone staff resource.
A published participant without a profile still returns 200 with identity and
`snapshot: null`; missing directory statistics have state `missing`. Historical
participants always have `snapshot: null`, directory statistics state
`not_recorded`, and no current BWS. The requested mode is returned explicitly; a
missing mode-specific profile does not erase saved standard-mode directory stats.

Overview modules retain existing fail-soft behavior: `overview.unavailable`
identifies unavailable secondary modules without returning database errors or
pretending a failed read is authoritative empty data. Missing rules/dates remain
null/empty as configured. The core summary/overview/player schemas exclude application questions and
internal configuration. The published configuration resource additionally serves the approved archive.
Application questions and automatic/staff eligibility settings remain excluded
from anonymous configuration. The subject-bound registration form supplies the
existing published questions only while registration is open. Submitted answers,
review notes and unpublished configurations remain private.

## Read-only behavior and compatibility

V1 business reads use a PostgreSQL repeatable-read, READ ONLY transaction with a
five-second statement timeout. Existing domain services reuse that connection;
services with savepoints run serially. V1 GET/HEAD never fetch a provider, claim a
cache refresh, write a registration decision, import, publish or change business
versions. Token authentication and process-local request limits remain separate.
JSON responses are bounded at 256 KiB for `/me`, 2 MiB for other v1 resources/spec;
oversized data returns 413 `RESOURCE_TOO_LARGE`, never a partial success.

Legacy `/api/players/...` and existing authenticated refresh workflows retain
their established behavior, including provider-backed refresh where previously
allowed. They share the normalized saved-profile projection where applicable.
The ordinary SSR directory can still schedule its existing bounded background
refresh after rendering and recheck publication; the v1 common model never runs
that callback. OAuth, profile/edition deep links and staff write APIs are unchanged.

Typical errors: 400 `INVALID_REQUEST` / `COLLECTION_VERSION_REQUIRED`, 401 invalid
or missing bearer, 403 origin/scope/grant rejection, 404 unpublished/missing
resource or `PROFILE_SNAPSHOT_NOT_FOUND`, 409 `COLLECTION_CHANGED`, 413
`RESOURCE_TOO_LARGE`, 429 with `Retry-After`, and sanitized 5xx. No database
configuration yields 503 `DATA_UNAVAILABLE`; unexpected query/serialization
failures return sanitized 500. The OpenAPI document describes operation-specific
responses and the shared error envelope.

Local verification uses a named isolated `TEST_DATABASE_URL`, synthetic provider
fixtures and desktop/mobile browsers. It establishes contract, publication,
collection completeness and read-only behavior, not real OAuth, organizer grants
or a production deployment. No migration is added by #269, #271 or #272.

## Shared request/response schemas and issue mapping

`src/lib/read-api-queries.ts` supplies the exact request schemas also used by
registration/audit/streaming services. OpenAPI query types, enums, defaults, UUIDs,
dates and limits come from those schemas. The finite resource registry maps
operationId to its existing service. The [explicit response contracts](../src/lib/explicit-read-contracts.ts)
cover all 59 extended saved reads. Services use their declared response types.
The generator emits JSON Schema from either a Zod contract or a declared
TypeScript response type built from shared domain models. It requires exactly
one explicit contract for each resource. Runtime response validation and OpenAPI
consume the generated definitions.
JSON dates are ISO strings. The SSR service adapter restores Dates using schema
metadata, including for Replay creation timestamps.
Unknown audit/answer JSON keeps its existing authorized, bounded projection.

Every operation has `x-oclr-issues`; GET operations also identify the query model,
read-only behavior and [page/module matrix](remote-coverage.json). The matrix links
operation IDs to services, pages and required tests. `read-api-dx.test.ts` checks
source drift and every OpenAPI reference; `extended-read.test.ts` checks all domain
responses and unchanged stored state.

Rate counters are shared across Next route bundles, while each bundle constructs
its own error instances. `developer-api-bundles.test.ts` reloads the module graph
against the same exhausted counters and verifies HTTP 429, `RATE_LIMITED` and
`Retry-After: 60`; route bundling must not turn throttling into an internal error.

## Generating and checking contracts

Contract 1.27.0 adds optional historical-map `backgroundSetId`, a positive
beatmapset ID for artwork only. It does not replace map identity, metadata,
original-map actions or download destinations. Older responses may omit it;
reviewed targets receive a read-only local supplement without provider requests.
See [background source evidence](archive-map-metadata.md#background-alternatives-for-404-images-852).

Contract 1.26.0 adds optional `downloadMirror` to native public/staff mappool
entries (nullable) and historical archive maps (omitted when unset). This is a
credential-free HTTPS browser download URL, independent of provider metadata,
the official map identity and archive source cells. Existing publication and
read-only remote boundaries apply. Older backends can omit it; the confirmed
S2/S6 slots also receive a read-only fallback from the checked download manifest.

Contract 1.25.0 adds optional historical-map `beatmapSetId` and `coverPath`.
`coverPath` is a same-origin `/archive/beatmaps/BID/cover.jpg` asset path; arbitrary
URLs and traversal are rejected. S6 NM3 uses the organizer-supplied exact original
file. Older saved archives remain valid without these fields; the data migration
and subsequent normalization persist them for the saved-read and typed paths.

Contract 1.23.0 adds optional fixture-local `exhibitionSides` to staff fixtures,
`openExhibition` to trusted review/referee contexts, and an optional `exhibition`
marker on public side descriptors. Referee captains may be null for open sides.
Saved match sources may include minimal public MP `players` (osu! ID and name),
and reviewed score attribution may use `provider` evidence/confidence. These are
read projections of saved, permission-filtered data, with no provider work or
write grants on read. Side IDs are fixture-local, not official team-directory IDs;
clients must render their labels without team-directory links. Formal fixtures
retain roster attribution and existing authorization/publication rules.

Contract 1.22.0 adds optional `difficultySnapshot` data to public native mappool
metadata and historical archive maps. It contains validated official base values,
ruleset/checksum/fetch time and exact per-Mod attributes. These are saved numeric
snapshots composed by the backend, with no provider request or tournament write
on the read path. Older responses may omit them; clients must show unavailable
adjusted values rather than estimate SR. See [difficulty preparation](mappools.md#public-difficulty-preview-851).

Three files are generated from source and checked in:

| Generated file                         | Generator                                |
| -------------------------------------- | ---------------------------------------- |
| `src/lib/extended-read-contracts.json` | `scripts/generate-extended-contracts.ts` |
| `docs/read-api.openapi.json`           | `scripts/read-api-spec.ts`               |
| `docs/remote-coverage.json`            | `scripts/generate-remote-matrix.ts`      |

Refresh all three with one command, then verify them without writing:

```sh
npm run read-api:generate
npm run read-api:check
```

Run `read-api:generate` whenever you change a shared read schema or the resource
registry (`src/lib/read-api-contract.ts`, `src/lib/read-api-operations.ts`,
`src/lib/osu-profile-model.ts`, `scripts/extended-read-resources.json`), and
whenever a rebase or merge of `main` changes those sources. Commit the regenerated
files in the same commit as the source change. Do not hand-edit them and do not
resolve a merge conflict in them by picking either side: let the rebase/merge
finish, then regenerate and commit the result.

Run `npm run read-api:check` before pushing. It needs no database or build and
runs the same two suites included in CI. `tests/unit/read-api.test.ts` checks
the read API contract, including comparing the OpenAPI document against the
runtime specification. `tests/unit/read-api-dx.test.ts` runs both
`scripts/generate-extended-contracts.ts` and `scripts/generate-remote-matrix.ts`
with `--check` to detect drift.
A stale contract is not only a documentation problem: `src/lib/extended-read-resources.ts`
uses the generated contract as the runtime response schema, so drift makes HTTP
reads fail with `INTERNAL_ERROR` and shows up as failing `verify` and `e2e` jobs.
When the change affects stored responses, also run
`npx vitest run tests/integration/extended-read.test.ts` against an isolated
`TEST_DATABASE_URL`.

For a migration that preserves the wire contract, run
`npm run read-api:compare -- BASELINE_REF` after generation. It resolves shared
schema references, compares runtime resources and OpenAPI operations, and
ignores the order of required fields and consecutive literal alternatives. It
also ignores repeated identical union branches while preserving the order of
distinct nonliteral branches, which the remote adapter uses to revive values.

## Browser Bearer and existing Next SSR/BFF examples

For a separate browser frontend, keep the short-lived credential in memory and
let the browser supply Origin/preflight. Do not send backend session cookies:

```ts
async function savedProfile(backend: string, osuId: number, token: string) {
  const response = await fetch(
    `${backend}/api/v1/staff/profiles/${osuId}?mode=osu`,
    {
      method: "GET",
      credentials: "omit",
      cache: "no-store",
      headers: { Accept: "application/json", Authorization: `Bearer ${token}` },
    },
  );
  const body = await response.json();
  if (!response.ok) throw body.error; // Match code; respect Retry-After on 429.
  return body.data; // Validate with the shared SavedProfile schema.
}
```

For this Next application, use its existing service boundary in a server component:

```tsx
import { publicMappools } from "@/lib/mappools";
import { MappoolBrowser } from "@/components/mappool-browser";
export async function SavedPools({ edition }: { edition: string }) {
  const pools = await publicMappools(edition);
  return (
    <>
      {pools.map((pool) => (
        <MappoolBrowser key={pool.id} slug={edition} pool={pool} />
      ))}
    </>
  );
}
```

With `OCLR_DATA_SOURCE=remote`, that service calls only the registered BFF resource;
database mode runs the existing backend service. Client polling continues to use
its same-origin legacy read URL, such as `/api/tournaments/{edition}/draft`, and
receives no Bearer token. The application BFF, not a browser bundle, stores the
credential. Local connection/preferences are independent of business writes.

A missing/older successful contract header produces `REMOTE_INCOMPATIBLE`; a new
additive 1.x minor remains compatible. New optional fields must preserve existing
v1 projections; incompatible meaning/authorization changes require a new major
contract. See the setup/troubleshooting guide for backend prerequisites and the
separate local-versus-real-deployment acceptance boundary.

## Streaming projection (#540, contract 1.4)

The shared `nextStreamingRead` model is available to an appointed Streamer through
`/me/tournaments/{edition}/streaming/next` with Developer `identity:read`, and to an
independent streaming credential through `/streaming/tournaments/{edition}/next`.
Both paths return the identical fixture/stage/mappools schema. The latter accepts
only the edition-bound streaming audience and grants no other Developer reads.
See [Streaming API](streaming-api.md) for selection, idle expiry and transport.

### Contract 1.13.0: saved profile badge artwork

Saved osu! profile badges add optional `imageUrl` and `image2xUrl` fields, both
restricted to `https://assets.ppy.sh` when fetched from the provider. Older saved
rows and backends omit them and parse as `null`; the badge count still comes from
the saved `badges` array. This is an additive read-only projection with no
database migration or write capability. The players page shows the total profile
badge count and uses the artwork in its explanatory panel.

### Contract 1.7.0: repeated Mod Bans

Referee policies add optional `banCategoryRules: { allowRepeats, repeatExceptions }`.
It applies per team to active Ban selections across phases. Omission preserves
legacy allowed-repeat behavior. Exceptions accept NM/HD/HR/DT/FM only; TB can
never be banned. The field travels with the saved policy and session basis;
existing revision/history protections remain unchanged. Desktop consumers using
a strict policy schema must update their shared model before consuming the new
field; it must not be stripped while claiming to enforce this policy.

### Contract 1.6.0: round referee policies

The saved `mappoolWorkspace` adds optional `refereeRules`, containing each round's
stable ID, saved policy/revision and configured series. The field is optional for
older backend compatibility; it is never a write capability. Round management
uses these saved records for the policy editor and preserves the read-only
Developer/remote channel. The generated OpenAPI and runtime contracts share the
same additive projection. S11 templates are unsaved UI drafts, not saved API data.

### Contract 1.5.0: team configuration

The saved edition configuration adds optional `coachesEnabled`; newly created
editions store `false`. S11 without an explicit value defaults to disabled, while
other existing editions retain coaching. The staff team workspace projects the
effective setting. Staff fixture management includes active unpublished team
choices marked `unpublished`, solely for authorized private configuration.
Public fixture/result and group publication still require official finalized,
published teams. Remote frontends need this backend contract for these controls;
older backends do not supply the new setup behavior.

## Historical metadata additions (v1.14.0, #610)

The v1.15.0 follow-up exposes optional `publicTournament.seasonWindow` from the
saved archive, including a nullable unknown boundary and optional `precision`
(`day` or `instant`). It does not use `capturedOn` or infer registration dates.
Archive match formats additionally accept capped series
`{ maxGames, winsRequired }`, preserving the draw-capable BO8/BO10 sources.
Older response payloads without the new optional fields remain readable.

Optional `placingRange` on public participation retains start/end, official and
tied facts. Optional match-game `excludedReason` provides the reviewed enum (or
unknown) without exposing reviewer evidence. Authorized statistics workspaces
add optional structured adjudication, excludedGames, reviewedBy/reviewedAt and
evidenceUrl. Existing technical notices stay boolean presentation flags; they are
derived from structured snapshots. See [archive metadata](archive-metadata.md).
These additions do not grant read tokens any business write capability.

The v1.16.0 follow-up adds `candidateHistory` at
`/api/v1/staff/tournaments/{edition}/mappool-workbench/{id}/history`.
It requires the existing private tournament read scope and current selection
read capability for the candidate's edition. The saved-only lookup returns the
candidate BID and minimal matching public historical pool identities/slots;
unpublished data and other candidates are excluded. Existing responses are unchanged.

The v1.17.0 follow-up adds multiple private commentary bookings to
`streamingWorkspace`, with role-specific candidates/self-service flags, individual
reconfirmation and conflicts across broadcast roles. Schedule review includes
commentary conflicts. Streamer-only API credentials and public fixture projections
retain their existing authorization. See [commentary tasks](streaming.md#commentary-tasks-667).

The v1.18.0 follow-up adds `skillsetTags` (stable English skill IDs) and
`skillsetVersion` to private `selectionWorkspace` candidates. Existing candidates
start with no tags and version 1. These fields are saved staff collaboration data;
they do not change public pools or grant Developer/remote write access.

### Contract 1.19.0 — exhibitions (#788)

Saved round/pool/fixture stage values additionally accept `exhibition`. Released
exhibition fixtures remain available through competition, schedule and match
resources with their explicit stage. They are excluded from official player
career results, ratings, placements, map performance and award calculations.
Public exhibition match details have no official rating. Pool entries add
optional nullable `source` provenance (edition slug/name, pool ID/name, original slot and
BID); existing entries return `null`, and older saved-read backends may omit this additive field. No credentials, private source records or
replay attachments are included. The historical pool selector composes existing
public tournament, enrollment and mappool resources; it adds no remote write
capability.

Contract 1.24.0 adds public saved-ranking reads at `/rankings/players` and
`/players/{osuId}/mra`. Responses include `state` (`ready`/`pending`) and
`calculatedAt`; a missing/stale snapshot never starts a calculation or writes
from this channel. Single-player reads use the generation/UID index. See
[background player analytics](background-player-analytics.md) for source guards,
background refresh and the older-backend compatibility path.

Contract 1.28.0 adds optional historical-map `hp` (nullable numeric) and
`sourceTitle` (nullable original text). File recovery can restore a display title
while retaining its exact prior statistics identity through `sourceTitle`;
existing maps without these fields remain compatible. See
[the S2 NM2 recovery](archive-map-metadata.md#s2-nm2-official-file-recovery-852).

Contract 1.40.0 adds the public saved read
`/tournaments/{edition}/statistics/series` for live editions. It returns
published fixtures, public identities and eligible game scores together.
Historical Series use the same published archive statistics release as the
other statistics views. The response also carries the optional MRA v4 guidance
inputs (`scoringType`, `ezScoreMultiplier`, `storedEzMultiplier`, and each
score's `rawTotal`, `accuracy`, `combo` and `mods`). A backend without these fields
cannot reproduce v4 ratings; older remote frontends remain readable but their
Series table should be upgraded alongside the backend. See
[YumuRating](yumu-rating.md).

Contract 1.73.0 extends authorized staff reads with positional draft presets,
pending round map restrictions and relative award week templates. Copied
introduction choices and prediction preferences remain private setup data.
The public referee workflow only uses confirmed policies. Apply migration
`0178_referee_binding_drafts.sql` on the backend before serving these reads.

Contract 1.72.0 adds optional `timeline` and `community` fields to season
summaries and details. Timeline dates use UTC. An absent invitation inherits
the edition or site default. A null invitation hides that channel. See
[season setup](tournament-management.md#copy-settings-to-a-new-season).

Branding references may now include local URLs of the form
`/api/tournaments/{edition}/artwork/{id}.webp`. The remote frontend resolves
these through the registered binary route
`/api/v1/media/tournaments/{edition}/artwork/{id}`. Each response holds at most
1 MiB. The server checks the current reference, publication and viewer access
on each read. Replacing or removing an upload invalidates its old ID. This
release requires migration 0177 on the backend before uploading new artwork.
The existing browser settings command accepts `artworkUploads` alongside the
general settings. Developer access remains read-only.

Contract 1.71.0 adds optional public `seasonSettings` (playoff format, brand
and ratings visibility), per-season draft and playoff defaults in authorized
workspaces, and optional award thresholds. On enabled live directories,
`directoryRatings` carries saved o!TR and ETX observations for both local and
remote readers. An omitted ETX observation permits fallback to the same
edition's accepted CSV row. An explicit null indicates a confirmed miss.
The source edition accompanies eligible profile CSV observations. Private
switches, unpublished form templates and stream room mappings are excluded
from the public configuration. See [season setup](tournament-management.md#copy-settings-to-a-new-season).

Contract 1.70.0 adds the optional team `placement` to public team rankings.
It is the final season placement label (exact or a range such as `4-6`);
unfinished or underivable placements are omitted and displayed as `0`.

Contract 1.69.0 adds the optional `vice` marker to public team roster members.
Historical rosters can mark a vice captain independently of the captain and
draft tier; the team page orders that member directly after the captain.

Contract 1.68.0 adds the optional team `classCategory` to public team
rankings. It is the v1 player-class category derived from each team's ERA/DRA
ranking among teams, and the page uses its colour for the MRA box. Older
backends omit it and fall back to the performance colour.

Contract 1.67.0 adds public `GET /api/v1/rankings/teams` with one row per
team and edition, a public roster, artwork and match and map statistics.
The [team leaderboard](background-player-analytics.md#team-leaderboard)
shows a pending state on older backends or while its snapshot is missing.

Contract 1.66.0 adds optional `keyRulesTemplate` to the private mappool
workspace for staff who manage fixtures in that edition. It supplies a separate
template revision and ordered items. Revision 0 returns the built-in template
until an authorized organizer saves their own. Older responses omit the field.

Contract 1.65.0 adds optional `exLineupTiers` to the authorized S11 fixture
review context when the referee has saved an EX declaration. It maps fixture
roster osu! IDs to their published draft Tier. A missing entry requires manual
verification. An omitted field keeps the existing manual eligibility check.

Contract 1.64.0 accepts `statistics=1` on the same live Series resource. The
response includes `statisticsScores` for the general score tables, using the
same published revision and visible players. Those rows preserve the reviewed
round, pool slot, MP room, score, and statistics multiplier. The query is
optional and older backends still serve the Series without these rows.

Contract 1.55.0 accepts `contacts=1` on public and self OCLR profile reads. It returns the player’s published QQ and Discord identity, or `null` when both are absent. Omit the parameter for the previous response shape.

Contract 1.56.0 adds public `GET /statistics/dominance` with an optional
`edition` slug query. It returns the saved dominance graph (`nodes`, `links`,
`factions` and `unavailableEditions`) for published editions. The API reads the
matching saved snapshot only; missing, invalid or stale snapshots return an empty
graph with the affected published edition slugs in `unavailableEditions`. These
reads never start a calculation or refresh. Remote pages use this resource on
1.56.0+ backends. Older backends retain the page with an unavailable graph and
never rebuild it from downloaded statistics. See
[background player analytics](background-player-analytics.md).

Contract 1.57.0 accepts `ratings=1` on `/tournaments/{edition}/players`.
For published S1–S10 archives, `statistics` then contains the latest saved
osu!standard global rank and PP, and `currentRatings` contains nullable
`otr`, `sip` and `etx` totals. This view searches player names, public
aliases and osu! IDs. Keep `ratings=1` on subsequent collection pages.
Omitting the parameter retains the archive-only statistics response. The
individual edition player resource still returns the archive record.

Contract 1.58.0 adds `fixture.hasApprovedResult` to the referee workspace when
the fixture has a saved approval. The referee panel uses this optional flag to
show approved history without prompting for a configuration recheck.

Contract 1.59.0 adds optional `referees` and `streamer` names to public
competition fixtures. Names come from assignments with active, public grants
for the relevant role and edition, including applicable global grants. Public
results also expose optional `firstPickTeamId` and `firstBanTeamId` from the
referee order recorded at the published result's referee revision. Older
backends may omit these fields.

Contract 1.60.0 adds optional `eraIndex`, `draIndex` and `rwsIndex` to saved
player-leaderboard rows. Each is a 0–1 midrank percentile (0 is best) over the
same cross-season rating population used for player classes. The class badge
draws them as its ERA/DRA/RWS bars; older saved-read backends omit the fields
and their leaderboard rows keep the badge without bars.

Contract 1.62.0 adds optional `refereeMpId` to the private fixture match review.
It is a saved room suggestion for staff, independent of the official import and
published result. The review read performs no provider request.

Contract 1.61.0 adds optional `streamerUrl` to public competition fixtures.
The field appears with a public streamer assignment when a reviewed HTTPS
channel is configured for that edition and osu! ID. Older backends can omit it.

Contract 1.63.0 adds optional `commentators` names to public competition
fixtures. The list uses current assignments with an active public Commentator
grant for that edition. For MP imports, the existing `firstPickTeamId` can also
come from referee picks saved before the published proposal was submitted,
when the complete pick sequence agrees with its reviewed games.

Contract 1.54.0 replaces the player-evaluation code vocabulary with the
[current upstream names](yumu-rating.md#player-evaluation-194). The 11 base
categories are now `BC`, `CA`, `MF`, `SP`, `WR`, `OR`, `CO`, `SU`, `LI`, `NO`
and `EB`, and twelve RWS refinements were renamed; the classification boundaries
are unchanged. Cached leaderboard rows and immutable published award releases
that still carry the earlier codes are translated when read. The same version
adds the unrated category `UN` with its single code `UNK` for any player whose
class cannot be calculated: no recorded appearance, fewer than three comparable
players, or a missing rank index. Other classifications are unchanged; players
that previously had no classification now carry `UN`/`UNK`. See
[YumuRating](yumu-rating.md#player-evaluation-194).

Contract 1.51.0 adds the `exhibition` milestone kind. The schedule write API
(v0.9.0) accepts `exhibition_1`, `exhibition_2` or `exhibition_3` as the
label. Each exhibition has one optional instant (`at`). Starting with write
API v0.10.0 the draft ceremony follows the same single-time rule.

Contract 1.50.0 adds the draft phase kind to tournament schedules. The schedule write operation accepts the fixed phase and name pairs documented in [tournament management](tournament-management.md#competition-times-and-milestones-430).

Contract 1.49.0 adds optional `exMode` to public game outcomes and played-map
details. Referee results use the declarations at their published referee revision.
An MP-reviewed game uses its saved per-game EX flag. The field is omitted for
ordinary games and when a raw MP game cannot be matched unambiguously.

Contract 1.46.0 adds optional `summary.performance` to staff `replayList`
attachments. It includes the stored score and full-combo flag, plus the
accuracy fraction and letter grade calculated from the replay's recorded hits.
Accuracy and grade can be null for unsupported judgement formats or empty hits.
Contract 1.48.0 adds optional `summary.performance.maxCombo`, the highest
combo recorded in the replay header. Older backends and attachments with an
unavailable original file can omit this field.

Contract 1.45.0 adds optional `beatmapCached` to staff `mappoolWorkspace`
entries for viewers with edition mappool management access. It indicates
whether an OSZ package has been saved for the entry.

Contract 1.44.0 adds optional `replayCount` to each entry of the staff
`mappoolWorkspace`. It counts saved private attachments on that entry.
The workspace's existing edition replay-read authorization applies.
Earlier backends may omit the field.

Contract 1.43.0 adds `ratings=2` on the public, self and edition-scoped staff
OCLR profile reads. ETX includes its selected `source` (`api` or `csv`),
available NM/HD/HR/DT/FM stars, and nullable provisional/outdated flags.
`importedAt` records when OCLR fetched that API observation or imported that
CSV row. A confirmed miss can fall back to an eligible S11 CSV. The original
`ratings=1` shape requires boolean flags. When an API observation has an
unknown flag, that format returns an eligible CSV observation or null.
Clients request version 2 from 1.43+, version 1 from 1.39–1.42, and omit
the query on older servers.

Contract 1.47.0 limits [Showcase replay lists and original file downloads](streaming-api.md#showcase-replays-1189)
to each slot's explicitly preferred replay. The list retains its existing
`replays` array with zero or one attachment per slot.

Contract 1.42.0 adds [Showcase replay lists and original file downloads](streaming-api.md#showcase-replays-1189)
to the Streaming bearer channel. Showcase pool details include a stable
`entryId` for every slot, and Admin-only Showcase grants report replay access.

Contract 1.39.0 adds the optional `ratings=1` query to public, self and
edition-scoped staff OCLR profile reads. The field is omitted by default.
Published participation gates the saved o!TR and SkillIssue metrics.
S11 CSV metrics additionally require a published S11 edition and an accepted
registration for the same osu! UID. A missing observation is null. Times are
OCLR fetch or import times. The read does not contact providers.
The ETX value prefers the saved Elitebotix API result over the S11 CSV import.
For ETX, `importedAt` is the time OCLR saved the API response or imported the CSV
row. A confirmed missing API rating has no total.

Contract 1.37.0 adds [Showcase pools](streaming-api.md#showcase-pools-1115)
to the edition-bound Streaming bearer channel. The staff mappool workspace
adds optional Admin-only `showcaseStreamers` and `showcaseGrants` under the
pool. Public pool reads maintain their publication requirements.

Contract 1.36.0 adds optional `poolSlot` to each game in native and historical
match details. It links to an unambiguous beatmap slot in the published pool
used for that result. Earlier backends omit this field.

Contract 1.35.0 adds public `GET /rankings/career` and `GET /rankings/beatmap`.
They return the current background snapshot with `state` and `calculatedAt`, or
empty results in `pending` state while the snapshot is missing or stale. See
[background player analytics](background-player-analytics.md) for the shared
worker and its publication checks.

Contract 1.34.0 adds optional `importedRatings` to published S11 player rows.
It contains the [cached Skill Issue SIP total](sip-ratings.md) and the imported
ETX total with provisional and outdated flags when available. Public reads
never call Skill Issue. Browser write contract 0.6.0 limits the Admin CSV import
to ETX.

Contract 1.33.0 adds an optional positive integer `tier` to each published
broadcast draft pick. It represents the confirmed draft round and is omitted
when the published board lacks matching round evidence.

Contract 1.32.0 adds the `ended` fixture status for a match that has ended.
The write contract 0.4.0 accepts this status when creating or editing a fixture.
It is independent of result review and publication. An ended public fixture can
have `result: null` while review is pending. Desktop referee v1 continues to
serve the live panel and omits ended fixtures from its active list.

Contract 1.31.0 allows a null `rulesSnapshot` on a reviewed exhibition result
computed from recorded MP scores. Existing round-scored proposals continue to
carry their original snapshot. The write contract 0.3.0 makes `rulesConfirmed`
optional in the submit request. The server still requires it for formal fixtures.

Contract 1.30.0 exposes an optional `round.exhibition` marker and the saved
`session.basis.skipBans` choice in referee workspaces. An order event with
`skipBans: true` has a first Pick side and a null first Ban side. Earlier saved
orders retain their original fields and sequence.

Contract 1.29.0 exposes reviewed historical knockout paths through the existing
`/tournaments/{edition}/bracket` resource. The optional `showAdvancement`
flag identifies the reviewed group and `groupSeed` identifies a recorded
qualifying seed where available. Each advancement uses the existing slot
`kind` and `sourceMatchId` fields. See [historical bracket
presentation](historical-bracket-display.md).
