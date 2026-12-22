# Public pages and player profiles

Historical Staff presentation groups the explicit equivalents 裁判 / Referee,
直播 / Streamer and 解说 / 解說 / Commentator. Explicit combinations appear in
each applicable group. The source umbrella “裁判 / 直播 / 解说（Staff原文统称）”
does not imply three duties: it is shown as unspecified Staff when there is no
explicit duty. Unknown role names retain their literal text. Within a group,
confirmed UIDs are deduplicated with organizer-reviewed spellings;
unresolved identities are not merged merely because their names match. Original
role/source evidence remains saved and is not turned into live role grants.

For S1–S10, the Staff page combines the saved credits and explicit roles from
recorded matches. Confirmed osu! UIDs link to the corresponding OCLR profile.
Public profiles show released editions and roles from newest to oldest in
Historical staff record below Team record. The signed-in dashboard shows My
historical staff record for the session's UID. See the [source and identity review](imports/historical-staff-review.md).

Published news, tournament participant information, edition-scoped player listings, osu! profile snapshots, the public competition center and standings. Refer to [tournament administration](tournament-management.md) for registration and publication policies.

## News, About and public participants

Routine News is projected on server reads from published registration windows, dated schedule entries, released mappools, public fixtures and approved published results. Stable event URLs are deterministic; future dates stay labelled as plans, and passing a scheduled date never proves completion. Withdrawn publication and result corrections appear on the next request. Home shares this request-scoped projection, shows at most three updates and the nearest confirmed future milestone. No cron, provider API calls, writes on GET or additional News store is involved. Captain/draft snapshots without a reliable publication timestamp are not assigned invented announcement dates.

Tournament news retention starts at S11 (#721). S1–S10 registration, schedule,
mappool, fixture and result updates are excluded from the shared projection,
including their old News detail URLs. S11 and later seasons retain News when
completed or archived. The saved season is authoritative, with the canonical
season slug used when a season value is unavailable; historical archives without
a recognized season do not generate News. Independent editorial announcements
and non-season tournaments retain their existing publication rules. Tournament
archives, public results and operation records remain available through their
existing pages. This policy takes effect when the updated application is deployed;
there are no stored generated News rows to delete or migrate.

Optional approved editorial content lives in `src/content/announcements.json` (or mounted `OCLR_ANNOUNCEMENTS_FILE`). Each entry has a unique slug, title, summary, publication flag/time and plain-text heading/body sections. Set `published: false` while drafting; published entries require a date and future-dated entries stay hidden until that time. Text is escaped, not executed as HTML. Add/review content in Git and redeploy, or atomically replace the approved mounted file; there is no CMS or separate editorial service. Production content starts empty. Synthetic announcements are restricted to tests.

About lists active persistent staff grants with public visibility in `/admin/staff`. Newly assigned roles default to public when the Admin confirms the grant (#650); the grant audit records that visibility. Admins can hide or show saved roles separately, with scope authorization and automatic audit events. Editing a role set preserves retained roles’ visibility. Existing grants keep their saved state. Unpublished edition assignments and bootstrap environment accounts never become an automatic public roster; revoked roles disappear on the next read. Public fields are limited to username, osu! profile/avatar and published role/scope. About and Privacy use the same explicitly approved `PRIVACY_CONTACT_OSU_ID`; no separate contact identity is configured in source. Do not infer organizer identity from repository ownership. Participant pages show explicitly published captain identities and finalized published team rosters; they never enumerate individual applications or automatically announce accepted/unpicked players. Public pool disclosure remains a separately approved draft-board setting. Privacy/correction/removal requests use the approved privacy contact.

## Player timeline (#2399)

Edition Admins can set the timeline in General settings. Enter a season number,
a start date and optionally an end date and a registered season theme. Dates
cover whole UTC days, including the end date. A single start date appears as
a point. The end cannot precede the start. The theme applies to the profile
timeline only. When reusing another season’s theme, the displayed season number
still belongs to this edition.

Saving uses the existing edition revision and audit checks. Only published
editions supply overrides to public profiles, the tournament API and remote
readers. The general settings command accepts an optional `timeline` object
with `start` and nullable `end` in `YYYY-MM-DD` format and an optional
`appearance` from [the registered season themes](../src/lib/preferences.ts).
Omitting the field preserves the saved value. Clearing all three controls
sends `timeline: null` and restores the default behavior.

The [historical dates and themes](../src/content/season-timeline.json) remain
available without an override. If the timeline has no explicit theme it can
use a historical theme or the edition’s season appearance. Profiles without
cover art fall back to the theme artwork or the standard timeline. Seasons
without dates in either source use recorded matches when available, then a
published registration deadline that has passed.

## Public player directory

### Player reactions (#969, #1193)

The player-list reaction picker contains 407 bundled image entries: 395 QQ
resources, 11 osu! Mod icons and the Twemoji circled congratulation. The 33
selectable entries in [the reviewed export](../tests/fixtures/player-reaction-selection.json)
appear first in export order, followed by the other images in catalog order. Entries
without an image are omitted. Names remain literal asset names; search also
recognizes IDs and the aliases 按按钮 / 跪拜. Search and empty-state controls use
the shared three-language catalogs.

The 11 selectable Mod icons use the classic osu! skin PNGs. The picker excludes
No Mod from the catalog and the Frequently used filter. On browser-local
previews, saved No Mod and legacy Unicode reactions can still be removed.

The picker mounts only while open, uses a bounded scrolling grid and lazy images,
and plays an animation on hover/focus. Selected reactions play their available
APNG; reduced-motion users see the static image. All images are local under
`/reactions/`; there is no visitor-time request to QQ, Discord or GitHub.
Asset URLs and SHA-256 checksums are recorded in
[`manifest.json`](../public/reactions/manifest.json), with attribution in
[`NOTICE.txt`](../public/reactions/NOTICE.txt).

The picker renders up to 40 emoji at a time on open and appends up to 40 more
as the grid is scrolled. Search covers the full catalog, and changing the query
or filter returns the grid to the first batch. The counter shows displayed
emoji over matching emoji.

The Frequently used filter (#985) ranks successful additions by count, with
ties following catalog order. Counts use stable emoji IDs in `localStorage`
under `oclr-reaction-picks`, shared across players and editions in the same
browser profile and site origin. Removing a reaction leaves its count intact.

On the tournament player list, signed-in visitors can add or remove their own
reactions. PostgreSQL stores at most one selection per account, edition, player
and emoji. Repeated requests for the same state leave the count intact. The
server checks that the registration is accepted and the edition is public.
Visitors see aggregate counts on load or refresh, and signed-in visitors also
see their own selections across devices. Each successful write returns the
current counts for that player. Other visitors see changes when they reload.

The `oclr-reactions:<edition>:<playerId>` selections made before #1193 have no
verified account owner and are excluded from shared counts. The synthetic
preview continues to use local reactions. Remote read-only player lists omit
the reaction controls.

### Directory behavior

`/tournaments/[edition]/players` and `/api/tournaments/[edition]/players` list every accepted registration in that published edition. The page reads the complete matching collection (#245), initially renders 40 players, and automatically reveals the next 40 near the bottom of the list (#841). A keyboard-operable button provides a manual fallback. Search, sorting and filters apply to the full collection and reset the visible batch; preview renders all players. Username, osu! ID and accepted participation are automatically public, as explained before submission and in Privacy. Application answers, contact fields and staff notes are never queried. Captain/team/roster details retain separate publication checks. Pending/rejected/withdrawn registrations and unpublished editions stay private. Legacy `/players?edition=...` redirects into the edition; `/players` redirects to Tournaments. The legacy directory API requires one edition and cannot return a cross-edition list. `/dashboard` remains private.

The S1–S10 player pages show one list, ordered by username by default. Search matches public names, aliases and osu! IDs. Old team, role and group parameters are ignored. The page shows the latest saved osu!standard global rank and PP, and overall o!TR, SIP and ETX by osu! ID. It uses the release-checked historical identities and shows a dash for missing metrics. Sorting and numeric filters use the values shown. These current observations are separate from the season record.

Page URL state uses `q`, `team`, `role`, `sort`, `rankMin`, `rankMax`, `ppMin` and `ppMax`. The sorting menu offers `default`, `name-asc`, `name-desc`, `rank-asc` and `rank-desc`. Legacy `pp-desc` and `pp-asc` links resolve to `rank-asc` and `rank-desc`, respectively. Team values are published team IDs. The `free_agent` filter is available for explicitly recorded free agents. Ranges include both endpoints, reject invalid or reversed bounds and exclude missing values. Rank uses positive integer placement, with smaller values ranked first. Zero PP is valid. Both sort directions put missing metrics last and break ties by ascending UID. Reset restores the full season and source order.

The live tournament directory is shown separately. The shared controls remove legacy group parameters on the next filter change on directories without grouping. Other historical archives can still use `group=list` and `group=team`.

The removed `ranked` and `hasPp` presence filters are ignored in old links and cleared on the next filter update. Advanced rank/PP ranges are grouped in a shared collapsible panel.

The live directory with ratings enabled (including S11 by default) also shows the current osu!standard o!TR rating from the same PostgreSQL cache used by the OCLR player profile. It reads ratings for the complete public roster in one query. When ratings are available, visitors can sort by highest or lowest (`otr-desc` or `otr-asc`) and set inclusive decimal bounds (`otrMin` and `otrMax`) under Advanced filters. Players without a rating appear last in either sort direction and are excluded from rating ranges. Saved remote mode includes o!TR ratings from contract 1.71.0, and the worker skips synthetic preview editions.

These directories show the total SIP rating from the [daily Skill Issue cache](sip-ratings.md).
On the **Registrations** page of an edition with ETX import enabled, Admins can open **Import ETX ratings** next
to **Export registrations** to upload the fallback ETX CSV. The import matches
osu! IDs against accepted registrations in that season, reports unmatched rows and blank scores, preserves
ratings omitted from a later export and retains provisional and outdated flags.
The directory supports ascending and descending SIP and ETX sorting and inclusive
bounds under Advanced filters. Remote frontends get SIP and imported ETX from
the backend.

### ETX refresh by season

Each ratings-enabled directory reads the saved overall [Elitebotix Duel Rating](https://www.eliteronix.de/elitebotix/api/player-duelrating?u=1176704) and its provisional and outdated flags. Existing ETX sorting and filters use the displayed score. Imported ETX remains the fallback until the provider confirms a result. A confirmed missing rating shows `—`. Timeouts, unexpected responses and network errors preserve the last confirmed result. Remote frontends use saved ETX observations from contract 1.71.0 and fall back to the eligible import when no observation exists.

The public player profile and player dashboard prefer a saved Elitebotix API
rating with a valid total. With no usable API rating, they can show an eligible
source edition CSV observation and its import time. The player profile keeps SIP and ETX
totals beside o!TR. Its information buttons open the saved breakdowns, also
available in the compact layout when the osu! snapshot is unavailable. On a
published player's profile, this list also identifies ratings with no saved
data. ETX shows five mod slots, preserves zero and leaves missing entries unscored.
SIP identifies its API observation separately if a CSV supplies the total.
The profile shows separate radar charts for Elitebotix Mod stars, SkillIssue
Mod SR, and SkillIssue skillset SR. Elitebotix uses NM, HD, HR, DT and FM.
SkillIssue uses NM, HD, HR and DT for Mods, with a separate chart for Aim,
Tapping, Low AR, High AR, High BPM, Precision and Technical. Each chart
appears when it has a saved category value, including zero, and leaves gaps
on missing axes. Hover over a point or select a score row to highlight its
axis. The SIP details still show the provider's points and ranks.

The ETX worker reads the existing `duelRating` response envelope, checks an
echoed osu! UID against the request, and projects the five mod fields named in
the [Elitebotix model](https://github.com/Eliteronix/Elitebotix/blob/2fded5e69b3fb4028c637163ec5130f591971dc6/models/DBDiscordUsers.js).
The earlier [API integration](https://github.com/OCLR-dev/OCLR-website/pull/1143)
verified the total and the explicit no-rating response. The five-field HTTP
mapping uses public source and synthetic fixtures pending a successful sample
for [#1170](https://github.com/OCLR-dev/OCLR-website/issues/1170). A timeout,
rate limit, server error or invalid observation preserves the last valid rating
and its original fetch time.

The worker deduplicates accepted players from published seasons with refresh enabled
and players in public archives, including sealed seasons. It stores results in PostgreSQL. The existing daemon runs ETX alongside SIP and o!TR
using the [shared refresh cadence and cooldowns](deployment.md#daily-rating-refresh).

These extended query parameters belong to the page UI, not new API filters. The page loads the full publication-checked read model once (completing remote collection pages when needed) and changes URL state through native browser history. Filter changes do not reload the page or fetch provider statistics; message boards retain their keyed identity across sorting/group changes. Mobile keeps search and sorting visible and can collapse other controls. Existing directory API contracts and background statistics refresh/revalidation remain in place.

## Dashboard participation history (#361)

The private `/dashboard` shows the signed-in UID's saved participation in published historical archives and completed native tournaments, newest numeric season first (unknown seasons last). It includes history-only players without a native registration, preserves historical names and distinct roles/teams, and keeps registration actions in their existing section. Missing fields remain unrecorded; a failed history read offers a retry instead of an empty-history message.

The list reuses `publicPlayer`, public tournament summaries and their existing remote resources. Archive facts take precedence over duplicate native/imported registrations; multiple confirmed roster/replacement facts in one edition remain separate. Names never match identities. Unpublished editions, unresolved UIDs, application answers and source appendices do not appear. The updated backend supplies all same-edition facts using the existing response shape; an older backend can only supply the facts its saved-read implementation already exposes. No migration or new Developer scope is required.

## osu! player profile snapshots

Published directory and team entries link to `/players/[osuId]`; `?edition=<slug>` preserves tournament context and `mode=osu|taiko|fruits|mania` selects an explicitly labeled ruleset. Directory reads and Next.js link prefetching never fetch provider profiles. Profile pages and `/api/players/[osuId]` check published participation before looking up metadata and again after provider I/O. A cached profile does not make a private applicant public. Anonymous refresh parameters are rejected.

`getOsuUserProfile(id, mode)` reuses the [official user endpoint](https://osu.ppy.sh/docs/#get-user) through the existing application `public` token. The fixed path includes `key=id` to prevent legacy numeric-username fallback; returned IDs are verified. No new player OAuth scopes or retained provider tokens are required. Only a compact validated public projection is stored in `user_profile_cache`, independently of participation and OAuth identity. Optional unavailable/invalid fields become null; unsafe numeric scores are omitted rather than rounded, while exact score strings retain precision. Provider contact fields and account history are discarded. Successful lookup updates only an existing user's mutable username, preserving all stable references.

Snapshots expire after **30 minutes** and are labeled with their source, ruleset and last successful update. The PostgreSQL cache holds at most **1,000 ID/ruleset keys**, evicting oldest attempts. In-process coalescing and database refresh claims deduplicate requests across instances; late claims cannot overwrite newer work. Refresh attempts are spaced by at least one minute per key, with five-minute backoff after failure. Temporary failures retain the last good snapshot with a stale notice; closed/deleted profiles are unavailable while their previous snapshot remains stored. Per-process provider pacing/queue limits still apply; account for aggregate traffic when scaling processes.

The player profile summary can also show the current osu!standard tournament
rating from [o!TR](https://otr.stagec.net). The note links to the provider
profile and shows when the rating was fetched. The player profile and ratings-enabled
directories share a PostgreSQL cache keyed by osu! UID. A background worker
refreshes it once a day; visiting or prefetching either page does not contact
o!TR. Temporary failures keep the last saved rating. A confirmed missing rating
clears the saved value, and a player with no cached rating shows “No rating
data” until a successful lookup. See [daily rating refresh](deployment.md#daily-rating-refresh)
for the schedule and key configuration.

Profile lookup is API-only: the protected `POST /api/admin/profiles` supplies in-context Captain identity enrichment and throttled refresh for Admins with registration permissions. There is no standalone Profile or Beatmap lookup page; beatmap previews and bulk lookup stay in the Mappool workflow. Mappoolers, Referees, captains and ordinary accounts have no lookup privilege through those roles. Lookup never creates a user, publishes participation, changes eligibility or approves a registration. Use the organizer regression input `https://osu.ppy.sh/users/651307/osu` after configuring real API credentials. Automated fixtures are synthetic; the unauthenticated official request returned HTTP 403, so that player's current statistics remain unverified.

## Player dominance graph

The Relationships chapter links to `/dominance?id={osuId}`, optionally scoped with
`&edition={slug}`. The graph selects and centres the linked player when present.
An empty `edition=` redirects to the same URL without that parameter, preserving
`id` and other query parameters. Without a season, the graph combines all public seasons before
ranking. Coaches are excluded from each season's graph roster, including isolated
nodes; a player who competes in another selected season remains eligible through
that playing season. It uses the same reviewed map appearances, team results, eligibility and
ranking as the profile's domination and dominated-by lists. Each list contributes
its first player, plus its second only when the directional win–loss margin
matches first place. Arrows run from suppressor to suppressed; duplicate directed
connections are merged without adding their counts twice.

Factions follow each player's first dominated-by opponent recursively. Additional
connections never merge factions. Roots have outgoing connections but no incoming
connection in the final union graph. Primary-parent cycles form explicitly rootless
factions, represented by the lowest UID in the cycle; tails entering a cycle share
its faction without being marked as cycle members. A primary-chain endpoint that
still has another incoming connection is also rootless. A player is isolated only
when they have no connections to any other player in the complete graph. Singleton
groups with secondary connections are concealed players, including when those edges
are hidden in the default drawing. Both kinds are never roots and do not count as
factions or receive faction codes. Each isolated or concealed player is placed near
their most frequent valid teammate
from the selected seasons, using the existing teammate ranking (shared reviewed
map appearances, then saved pp and player ID for ties). Nearby positions expand
outward until a clear slot is found, avoiding node labels and primary edges.
Teammates that are themselves isolated or concealed are placed first when possible; mutual
preferences and longer cycles use a stable starting point. Players without a
usable teammate fall back to the free gaps between factions. These placement
hints add no relationship edges and do not affect factions or layers. Seeded
placement keeps positions stable across reloads and faction filters.

Factions are ranked by descending player count, then by the descending average
saved pp (or estimated pp when saved pp is unavailable) of their core player or
primary-cycle members. Cycle tails do not contribute to this average. Missing
values are omitted from the average; cores with no available values rank last
among equally sized factions. Remaining ties use the faction's stable UID.
Codes are assigned in order `A`–`Z`, then `a`–`z`, continuing with `AA`, `AB`, …
after the first 52 factions. Filters retain these codes from the complete graph.
Avatar backgrounds and the selected player's colour swatch share a 26-colour
palette assigned in this faction order, repeating after 26 factions. Internal
edges use a faint tint of their faction colour; cross-faction edges retain the
original neutral stroke (white in dark mode). Secondary edges retain brighter
dashes. Filtering and selection do not reassign colours. Isolated players retain
the neutral muted colour.

Circular SVG nodes contain each player's cached osu! avatar, with an initial as a
fallback. Circle diameters follow primary-parent layers, with five fixed increases
above the 24-unit base: layers 1–5 use 2×, 1.8×, 1.6×, 1.4× and 1.2× respectively;
layer 6 onward and isolated or concealed players use 1×. The maximum diameter is 48 units.
Win–loss margins and subtree scores do not affect circle size. Layers are computed
from the complete graph before filtering; primary-cycle members share layer 1.
At 1:1 zoom graph units equal CSS pixels; zoom scales all nodes uniformly.
Each faction grows outward from its top
player or central primary cycle, aiming for similar primary-edge lengths rather
than aligned hierarchy rows. Cycle members share layer 1 and form the faction's
central ring; their external children share one set of branch letters. Forks with
12 or more children use staggered radial bands: a single root fills multiple
rings, while other parents fill an outward-facing sector. Bands alternate their
ordering and full rings use a half-slot offset, keeping wide forks compact instead
of increasing one circle's radius in proportion to the child count. Dense forks
reserve label space but allow spokes to cross other edges or labels. Ordinary
branches still prefer clear, similarly sized connections. Pathologically crowded
trees use a bounded fallback along each branch's existing direction. It keeps
node labels apart before display spacing is applied but can introduce long
primary edges, crossings or edges through other nodes.
By default, secondary edges pointing to layer 1 (a top player or central
cycle) are drawn, along with outgoing edges from concealed players who dominate
at least three distinct other players in the complete graph. This count ignores
incoming, duplicate, self and dangling connections and does not change with
filtering or selection. These default edges still require both endpoints to pass
the current filter. Secondary edges use brighter, higher-contrast dashes. Selecting a player also
reveals every incoming and outgoing connection for that player, including hidden
secondary edges and direct neighbours outside the current faction filter. The
selected player and all directly connected players stay bright; players two or
more connections away, and unrelated players, are dimmed. Only edges touching
the selected player stay bright, and are drawn above the dimmed context edges.
Connections count in either direction when determining direct neighbours; faction
layers do not determine this highlight. Clicking the selected player again,
clicking empty canvas or pressing Escape clears the selection and restores the
default drawing. Selecting a temporarily revealed neighbour clears the faction
filter while preserving the camera view. Secondary edges do not change factions
or layers and may cross other lines.

Names beneath the circles gradually fade in between rendered scales 0.35 and
0.9; layer labels follow between 0.65 and 1.2. Selected and keyboard-focused
players always show both labels.
Both label font sizes retain their enlarged presentation. Node centres are drawn
at half the layout spacing, retaining avatar and text sizes. Labels can be closer
together in crowded branches; zoom controls their visibility. The reset view
includes the full avatar and label bounds.
Labels begin with the faction code,
then the layer and inherited branch letters: `A12BCDD` identifies faction `A`,
layer `12`, branch `BCDD`. Layers count from 1 along primary connections; branch
letters are appended only at a split and inherited along a chain, for example
`A3A → A4A → A5AA / A5AB`. Sibling branches use `A`–`Z`, then `a`–`z`.
After 52 sibling branches, bracketed letters such as `[AA]` distinguish wide
splits from nested splits. Within each primary cycle, members receive lowercase
Greek suffixes `α`, `β`, `γ`, …, `ω`, then `αα`, `αβ`, …, ranked by the number of
distinct directly connected players in the complete graph. Both directions,
hidden secondary edges and cross-faction connections count; repeated or reciprocal
edges to one player count once, and ties use ascending player ID. For example,
the best-connected member of the faction `A` top cycle is `A1α`. Filtering or
selection does not change these ranks. Greek suffixes identify cycle members and
are not inherited by descendants. Localized details and hover text separate the
faction, layer and cycle suffix, for example `第A派系·第1层·环内α` or
`Faction A · Layer 1 · Cycle member α`. Isolated and concealed players show
their respective label instead of a numbered layer. These labels are derived
for display only and do not change the saved-read schema.

Pan, wheel/pinch zoom, zoom buttons, reset, faction filtering and searchable
player results support navigation. The sidebar's “View myself” control selects
and centres the signed-in browser user's player, clearing the faction and search
filters first. Self-focus and search focus use the same camera calculation:
centre the selected player and zoom in to at least 1:1, retaining any closer manual
zoom. At 1:1, circle diameters range from 24 to 48 CSS pixels according to layer.
Focus moves and zooms together over a 500ms eased animation. Another focus replaces
the current animation; dragging, wheel/pinch zoom, zoom buttons, faction changes
and reset interrupt it. Reduced-motion preferences make focus immediate.
The whole SVG scales uniformly, including avatars and connections, preserving
relative circle sizes. Subsequent manual zoom remains
available. Visitors receive a sign-in link; signed-in users absent from the
current season graph see an explanation and a disabled control. Remote Developer
credentials are not used as the browser viewer's identity. Nodes remain fixed as
the view moves. Faction filtering normally shows internal edges; selecting a
player temporarily adds their direct cross-faction connections. Player details
retain all cross-faction connections; isolated and concealed players have separate
filters and counts.
The selected player's details show distinct directly dominated opponents and
directly dominating opponents. Counts include secondary and cross-faction
connections from the complete graph, even when those edges are hidden, and do not
include indirect descendants or ancestors. Players without connections show zero
for both; singleton groups retain any secondary relationships in these counts.
Rendering requires no WebGL or continuously running physics. The title,
statistics, season picker, notices, controls and explanatory text are grouped in
the right sidebar, leaving the drawing area for player nodes, labels and edges.

The loader reads public directories and map projections in season batches. It
never walks profiles or contacts providers. Remote mode uses public saved reads
without falling back to a local database; local optional saved pp/BP enrichment
uses shared batches and the profile's per-subject fallback scope. Missing season
resources produce an explicit partial-data notice because they can change roots
and factions. New Chinese interface wording awaits organizer review.

## Public competition center and group standings

Current and historical tournament rules are read on the selected edition's main page at `/tournaments/{edition}#rules`. The tournament menu has no separate Rules destination, and registration acknowledgements open this same section. Published versions, eligibility, contents, historical illustrations and unavailable-rule states remain on the homepage. The legacy `/rules` route only redirects: JavaScript maps recognized chapter fragments to the corresponding homepage anchor; unknown fragments and browsers without JavaScript fall back to that edition's `#rules`. It has a homepage canonical and is excluded from indexing. Private archive previews and Admin rule editing remain separate from public navigation.

Anonymous visitors can browse edition Players, Mappools, Schedule, Results, Bracket, participant/team pages and `/tournaments/[edition]/matches/[fixtureId]`. Edition navigation exposes these destinations even before publication, with meaningful empty states. The results list filters stage, round and publication status; scheduled fixtures can exist without scores. Public match details show approved team totals, included beatmaps/mods, a released-mappool link, an explicit public note, MP source and publication time. Private imports, player-level provider scores, review reasons, actor IDs and substitutions are never part of public result DTOs.

Public GET `/api/tournaments/[edition]/matches`, `/matches/[fixtureId]` and `/bracket` need no cookies. Their database queries require fixture publication and explicitly approved published revisions; direct private IDs return 404. There is no public result-write endpoint. Dynamic rendering and no-store responses keep publication withdrawal visible immediately; staff mutations also invalidate the edition layout.

Admin configures named groups and official team membership under the fixture workspace, then explicitly publishes those assignments. A team may belong to one group in an edition's Group Stage. Round-specific ranking policies require approved win/loss points, optional confirmed draw points and ordered supported criteria (points, wins, map difference, maps won). No default points, group assignment or alphabetical tiebreak is supplied. Only published group results count; knockout/cancelled fixtures are excluded. Missing or inconsistent ranking rules produce factual statistics with points/ranks pending. Equal final criteria remain tied. Group/rule changes are audited and do not rewrite source scores.

## Global contributor directory

Global Admins manage the About contributor list at `/admin/contributors` independently of staff roles and tournament editions. Each entry has a display name, a numeric osu! ID and an optional contribution description of up to 500 characters. The osu! ID supplies the profile link, avatar and country flag. The directory shows the flag when the profile cache has a country for that ID. Entries need no site account. Move entries up/down to set display order, select **Show on About** explicitly, then save the entire list. New entries are hidden. Removing a row is a draft change until saved.

The server checks global authorization and the saved revision, rejects duplicate identities, and saves the directory and its audit event in one transaction. A conflict keeps the saved list intact and asks the operator to refresh. Developer access is read-only. Edition Admin grants do not authorize global edits. The central audit browser includes contributor changes under the site module. About displays published contributors with their profile flag and description, when available. Descriptions keep the author's language and line breaks.

Migration `0043_contributor_directory` initializes the two formerly hardcoded, already-public contributors in their existing order. Repeated migrations/initialization do not duplicate or restore entries deliberately removed later. Apply it before serving this version. It does not create accounts or grant/revoke any role. New Chinese management copy awaits organizer review.

Statistics map placements use competition ranking, matching group standings:
equal best scores share a rank and the next rank skips the tied entries
(1, 1, 3; or 1, 1, 1, 4). Average placement uses these shared ranks. Recorded
zero scores remain valid; missing map results remain unknown. Team display
filters retain the full comparison population within the selected round/map (#438).

Statistics keep player osu! IDs and edition-scoped team IDs from public source to
rendering. Names remain literal labels/search text, never grouping or filter keys;
profile links use the row's UID directly. Same-name identities stay separate and
name changes do not split one identity. Pool fixture projections add optional
`teamIds` and ban-side `teamId` fields for identity-safe filtering. Older remote
backends without those fields retain unfiltered pool coverage; selecting a team
leaves its pool coverage unknown rather than matching ambiguous names (#439).

Personal map history uses the slot saved in each live result revision's reviewed
pool snapshot, so same-round pools sharing a beatmap retain their own categories
and positions. Missing snapshot entries remain unknown; current pool edits do not
relabel already published plays (#867).

Published archive plays include an optional `winnerTeamId`, calculated from all
review-retained raw scores using the same team totals as series reconciliation.
The personal-history threshold of 2,000 still filters appearances, placements,
team-size inference and averages, but cannot reverse that winner. Statistical EZ
scaling does not change raw map results. Remote frontends need an updated backend
to receive this winner; older responses remain readable with the existing fallback
(#871). This changes derived reads only and requires no migration or reimport.
