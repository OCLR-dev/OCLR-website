# Competition workflows

How captains, teams, the live draft, fixtures, multiplayer imports, referee approval and published results fit together. For running an event and recovering from failures, also see the [deployment runbook](deployment.md#draft-operator-runbook-and-rehearsal).

## Captains and eligible pool

The captain workspace shows eligible players and appointed captains as avatar/country cards. Drag an eligible player into the captain area or use its Appoint button. Reorder captains with the grip (mouse/touch) or labeled move buttons, then Save captain order. Publication, replacement, revocation, availability and locking remain under advanced controls. Country details use existing cached official profiles; only visible missing identities are lazily requested through the existing protected profile endpoint, serially, with unavailable data labeled honestly. Team setup links guide organizers from accepted applications to captains and team configuration instead of leaving an empty page.

Staff use `/admin/tournaments/[edition]/captains` to appoint/revoke/replace accepted, available individual players, save a complete captain order, mark a noncaptain unavailable with a reason, and lock reviewed setup. There are no assumed captain counts, roster sizes, clocks or snake rounds. Commands validate the current setup revision; routine saves do not require a written reason or extra dialog, while publication and consequential changes require confirmation; edition locks and database uniqueness protect concurrent actions. Captains cannot withdraw themselves or gain staff powers. Captain/pool identities remain private until an explicit staff publication approval. Locked setup rejects normal changes; supervised recovery must be handled through the draft controls rather than silent edits.

## Teams

Staff configure exactly one approved team identity per captain at `/admin/tournaments/[edition]/teams` **before locking setup**. Optional capacity is a maximum including the captain, not an invented required roster size. Captain membership is created transactionally. A partial unique PostgreSQL index enforces one active membership per player per edition; composite foreign keys prevent cross-edition assignments. Revoking an unstarted captain archives their team and ends membership without erasing history. Assigned draft rosters require supervised correction.

Publishing captains and order grants access to the captain draft room and the captain’s own team view. Until publication, the dashboard and player workspaces show the same personal information as for an unappointed player, and captain read APIs withhold the appointment. Self-withdrawal for an appointed captain still requires staff review.

Captains view only their own team at `/tournaments/[edition]/team`; no self-service team creation, invitations, roster edits or unapproved branding edits exist. Public `/teams` routes project approved identities only. Rosters require finalization by the draft engine and separate staff publication. Private memberships, capacity, internal operations and unpublished identities are excluded. The bracket consumes these finalized, published team IDs directly.

**Publish all team identities** confirms and publishes the edition’s remaining active team identities in one versioned transaction. Publish their captains first. An unpublished captain blocks the whole operation. Roster visibility follows its separate approval. The team management table, group cards, editor preview and public team pages use the captain’s osu! avatar when there is no custom team image.

The team editor accepts JPEG, PNG, GIF and WebP uploads up to 5 MiB. GIF and WebP animations retain their playback when saved. Use a shorter or lower resolution animation if the avatar exceeds the processing limits.

General tournament settings include **Enable coaches for this tournament** (#544). New editions default to disabled; S11 also defaults to disabled when the saved setting is absent, as requested by the organizer. Other existing editions without this setting retain their previous enabled behavior. Disabling hides and locks coach configuration, retaining assignments and their existing publication state; re-enabling restores management. The server checks this setting again under the edition lock. No migration or automatic publication change is required.

Administrators can add or remove coaches by verified osu! UID in the same team workspace. Coach assignments use `team_coaches` (migration `0028`), separate from playing memberships, captain appointments and staff permissions. They do not create registrations, consume player capacity, enter the draft or assign an award Tier. The same person may retain an independently earned player/captain role; coaching never changes that role. Team-scoped assignments, setup version checks and transactional audit events protect updates. Unknown/unavailable provider identities cannot be added.

Coach cards and edition-bound profiles become public only when the edition, captain, team identity and finalized roster are published. Changes to an already published roster's coaches take effect immediately; hiding the roster, captain, team or edition hides those assignments. The public participant count still counts accepted player registrations only. Archived teams retain assignment history but do not expose coaches publicly. Coach administration remains available after draft finalization because it does not alter the playing roster or draft snapshots.

## Group assignments

Round competition settings stack scoring rules followed by applicable group ranking rules in one column at every viewport width (#932). Fields and saving continue to use the same approved round rules.

The group-round competition heading provides a secondary link to this edition's team group assignments (#931). Exhibition and knockout rounds omit this group-only navigation; exhibition participants use their fixture-local red/blue sides without official team or group setup.

Team management uses a compact team table for captain identity, membership/status and row actions; team editing, publication and coaches retain their existing commands. Captain appointment/player-pool controls and bulk captain-team settings are available together on the same page, with the existing captain route retained for compatibility.

Configure stage-scoped groups at **Team management → Group assignments** before arranging fixtures (#545). The fixture configuration links to this workspace. Saving and publishing still use the existing versioned `stage_groups` command; group identifiers, membership, standings and publication rules are unchanged. Choose up to four groups (or no groups) and generate the group rows (#551), then assign teams using each row’s picker, drag a team card, or select a team and activate its destination. Moving a team between cards removes its previous membership, so each team belongs to at most one group per stage. The unassigned pool also accepts returned teams. The browser and server write contract share the four-group limit; existing larger saved configurations remain readable and are never automatically truncated. Increasing the count preserves existing group keys and members; shrinking it asks for confirmation when removed groups contain teams and returns those teams to the pool. These edits remain local until Save and its confirmation; each saved group still requires at least two teams. Publication is a separate explicit choice, and unpublished teams retain their staff-only marker and existing publication checks.

After saving the groups, open **Automatic group schedule** and choose the competition round, start date, and end date. The preview pairs each team once with every team in its group. It uses Saturday and Sunday slots within the inclusive date range in the edition time zone. The default times are 20:00, 21:00 and 22:00. Each team gets at most one match per local day, counting existing non-cancelled fixtures. Teams can play on both days of a weekend. The preview skips existing group pairings and reserved start times. If the schedule does not fit, adjust the dates or match times. Confirmation creates the new fixtures together as unpublished records. Changes to the dates, groups or existing schedule require a fresh preview.

To correct a mistaken draw, open **Fixtures & results → Bracket → Delete knockout fixtures**.
Select the affected matches or select all unused fixtures in one stage.
Include later matches that use their winners or losers. Check the round and
match labels in the confirmation dialog before deleting. The entire selection
must pass the normal unpublished fixture deletion checks. A stale revision,
protected history or remaining dependent cancels the entire operation.
The rounds, group matches and audit history are retained. Once the stage is
empty, you can generate a new draw.

In **Fixtures & results → Bracket**, open **Automatic knockout allocation**.
Choose how to pair the published groups. For the four-group template, use the three stages below.
For the standard format, map each wave to an existing knockout round.
With four groups, **Randomize group pairings** draws one of
the three possible pairings and fills the selector for the next preview.
Each pair starts with first place versus first place in the
winners bracket and second place versus the other group's third place in the
losers bracket. Later fixtures refer to the corresponding match winner or loser
and feed a single grand final. Preview and confirm to create unpublished
fixtures. Leave the start date blank for times to be announced. Use an empty
target stage when allocating a new draw.

The preview uses final published group standings when every pairing has a
published result and ranks 1–3 are unique. Until then it shows group seeds.
After the standings are final, **Apply group rankings** fills the saved group
seeds in one audited operation. The usual review and publication flow applies
to advancing teams from knockout match results. The current public schedule
uses the same winners, losers and grand-final layout as historical seasons for
complete linked brackets.

### S11 playoffs

Edition Admins can select the same versioned draw in general settings for
another edition. An existing S11 configuration without a selection uses
`four-groups-v1`. Other editions default to `standard`. The first knockout
fixture locks the selection, including unpublished and manually entered games.
The draw preview includes the selected version in its fingerprint.

The [four-group draw](../src/lib/four-group-playoffs.ts) binds each match to its bracket,
round, two entrants or sources, and pool stage. The four
group winners enter the upper bracket. Second and third place enter the lower
bracket. S11 defaults to A vs C and B vs D. W1 and W2 pair the group
winners in that order. Each half of the lower bracket takes one match
from each pairing. L1 (A2 vs C3) and L2 (B2 vs D3) feed L5. L3 (C2 vs A3)
and L4 (D2 vs B3) feed L6. A different group draw follows the same pattern.
No team receives a bye.

Open **Suggested schedule** in **Automatic knockout allocation**. The default
**3 weeks** plan uses one shared pool per weekend. Arrows show the recommended
order of play within each day. Switching plans recalculates suggested dates
in the preview. Pairings and selected pools stay in place.

| Week | Shared pool | Saturday | Sunday | Matches |
| --- | --- | --- | --- | --- |
| 1 | Semi-finals | L1 → L2 → L3 → L4 | W1 → W2 → L5 → L6 | 8 |
| 2 | Finals | L7 → L8 | W3 → L9 | 4 |
| 3 | Grand Finals | L10 (LF) | GF | 2 |

Choose **4 weeks** to spread the Semi-finals across two weekends.

| Shared pool | Matches | Suggested Saturday | Suggested Sunday |
| --- | --- | --- | --- |
| Semi-finals | LR1 | Week 1 · L1, L2 | Week 1 · L3, L4 |
| Semi-finals | WR1, LR2 | Week 2 · W1, W2 | Week 2 · L5, L6 |
| Finals | WF, LR3, LR4 | Week 3 · W3, L7, L8 | Week 3 · L9 |
| Grand Finals | LF, GF | Week 4 · L10 | Week 4 · GF |

#### Preview and save a playoff schedule

In **Fixtures & results → Bracket**, open **Automatic knockout allocation →
Suggested schedule** for a new draw or **Automatic playoff schedule** for
an existing draw.

1. Select **3 weeks** or **4 weeks** and a start date. The first Saturday
   on or after that date starts week 1. A Sunday start uses the following
   weekend. All dates use the edition time zone, including across clock changes.
2. Set the daily first start and minutes between starts. Defaults are 19:00
   and 60 minutes. The first match of each day uses the same local time.
   Shorten the interval or move the first start earlier if a day would overflow.
3. Check each start in **Schedule preview**. Edit individual dates or times,
   including weekdays. Manual edits survive plan changes until you reset them
   or clear the start date. Existing times are preserved by default. To move
   all eligible matches, opt into recalculating saved starts and compare
   each proposal with its previous time. Started, cancelled and scored
   matches cannot be moved by the batch operation.
4. For new fixtures, preview the draw again after adjusting times and confirm
   creation. For existing fixtures, select **Save schedule** and confirm.
   Changes to published fixtures become public immediately. The usual
   notification rules apply. No schedule is written during preview.

The optional `schedule` in `preview_knockout` and `create_knockout` contains
the edition `timeZone` and one `{label, scheduledAt}` per match. The preview
fingerprint includes the proposed times. For saved fixtures, `schedule_knockout`
accepts `timeZone` and changed targets with `fixtureId`, `expectedVersion`
and `scheduledAt`. Send instants with a UTC offset. An invalid dependency
order, occupied start, protected match or stale target rejects the entire
batch. Successful changes advance the affected fixture versions and record
their audit events in the same transaction.

#### Setup and result publication

1. Before rollout, review any saved S11 fixtures, published rules and pool
   assignments. The release requires no migration or regeneration. A nonempty
   target rejects allocation with HTTP 409. Review any incompatible records
   individually with the organizer. The public draw uses only the 14 configured
   match identifiers. Staff can inspect older records in fixture management.
2. Publish four groups of at least three teams. Under the knockout stage,
   configure three ordered competition rounds with their existing scoring,
   map count and pick/ban settings. Select one pool belonging to each round.
   Both `preview_knockout` and `create_knockout` take aligned `roundIds` and
   `poolIds` in the order Semi-finals, Finals, Grand Finals. Check the preview
   and confirm. The transaction rechecks the fingerprint and creates 14
   unpublished fixtures with 8, 4 and 2 references to the three existing pools.
3. Review times and publish through the usual controls. Each match keeps its
   pool when moved. Both fixture edits and approved reschedules check the
   order of dated dependencies across undated intermediate matches.
   A match with source slots needs confirmed teams from published results
   before play. The weekends above are suggestions.
4. Review and publish results as usual. Publication fills empty downstream
   slots and records the changes. Manually filled slots and matches with
   results require staff review if the source changes. W1, W2 and W3 losers
   enter L7, L8 and L10 respectively. L1–L4 losers share 9–12, L5–L6 losers
   share 7–8 and L7–L8 losers share 5–6. L9 and L10 losers finish fourth
   and third. W3 and L10 winners meet once in GF. Either winner is champion
   and the loser is runner-up. Publishing the decisive result validates the
   full draw, records completion in the edition revision and audit log, and
   closes registration in the same transaction. Pick'em settles on that
   published match. A draft submission cannot award a title.

The public competition projection drives the bracket, schedule, results,
statistics and final standings. The overview includes a localized format
guide alongside organizer-authored rules. Check the saved rules for outdated
wording before publication. The Developer read contract and access checks
are unchanged. Referee and streaming reads use the fixture's stored pool ID.
Existing OCLR Stream Overlay and OBS consumers can use that ID and the
published pool snapshot. For osu!Tourney, check the assigned fixture and
its selected pool when preparing the lobby. No external client update or
additional match after GF is required.

Schedule stage buttons use covers from published pools for that stage. Historical
buttons prefer recorded match-to-pool links and use recognized pool names when
the match links are absent. S5's first two pools belong to its preliminary
stage, as recorded in the [S5 match audit](s5-statistics-audit.md). Captain and
coach qualifiers keep their own mappool buttons. Archive artwork uses saved
beatmapset IDs or archived cover files so the schedule can load without an osu!
metadata request.

## Authoritative draft engine

Both the active captain and authorized staff use **the same** `pickPlayer` command and `/api/tournaments/[edition]/draft/picks` endpoint. A request contains only session ID, expected revision, turn index, candidate ID and idempotency key. Actor, action mode and receiving captain/team are derived on the server. One transaction locks edition/session, validates the frozen pool and current turn/capacity, inserts the uniquely constrained pick and membership, advances the turn/revision and records the actual actor/mode in the private audit. Captain status never grants staff control.

Staff configure the **full team-ID turn sequence** after reviewed captain/team setup is locked. Choose Snake (alternating captain order), Repeat forward, or Custom, set the pick-round count, and inspect the numbered preview before saving. No mode, roster size or clock is assumed; ambiguous saved sequences display as Custom. Save validates the draft and reviewed setup revisions, eligible player count and configured capacities (including captains). `ready` confirms and freezes the saved order and accepted available player pool, revalidating current constraints. States: setup → ready → live ↔ paused → completed → finalized; staff can abort only from setup/ready/paused/completed, then confirm recovery to unlocked setup. Every control checks the expected revision; routine saves/pause/resume are direct, while freeze, publication and consequential actions require confirmation.

Staff explicitly start/release an approved public draft. Confirmed picks and normal transitions then update public/captain snapshots atomically with the mutation; public snapshots exclude actor IDs, action modes, private answers, audit reasons and idempotency keys. Remaining pool identities require separate approval. Captain snapshots contain only the published board plus approved eligible identities needed for selection. Picks require a released board, but no separate per-turn publication. Public reads never advance a draft. Duplicate retries by the same actor/key return the existing receipt; different payloads with the same key fail.

All appointed captains use `/tournaments/[edition]/draft/captain` to browse the last published eligible pool and their own roster. The active captain can drag a player into My Team or choose a card by click, keyboard or touch, then confirm the pending pick once. Dragging never writes a pick or moves a roster member. Waiting captains have a searchable read-only board. Staff use the same picker for the active captain. The UI clears unconfirmed selections when disconnected or when the published revision changes; sent requests retain their idempotency key for safe receipt retries after uncertain network failures. Rosters update only from authoritative snapshots, with no optimistic captain roster publication.

Supervised corrections are deliberately limited: pause (or complete), confirm voiding the last pick, preserve its history, end its membership, automatically update the corrected snapshot, then resume. Earlier corrections require undoing subsequent picks in reverse order, or explicit abort/recovery; finalized drafts are immutable. Abort voids draft picks/memberships and preserves audit/history. Finalization requires all configured turns committed, roster invariants satisfied and last picks published, then marks teams finalized. Team roster publication remains a separate explicit staff approval. Unconfirmed substitutions/post-finalization corrections are not invented.

## Read-only brackets and results

Once an edition has database fixtures, its database competition pipeline is the sole score authority. `/tournaments/[edition]/bracket` adapts published knockout fixtures and approved published result revisions into the existing responsive bracket renderer, with a keyboard-accessible full match list and source-detail links. Progression uses only explicitly configured winner/loser fixture relationships. No elimination format, bye, forfeit or winner is invented.

Legacy `src/content/brackets.json` or `OCLR_BRACKETS_FILE` remains a read-only compatibility source **only for editions with no database fixtures**. Once any database fixture exists, legacy scores are ignored for the entire edition, including when all database fixtures are unpublished. Never add independent file-based scores to an edition managed through referee review. Existing synthetic legacy fixtures continue to test the renderer.

A hidden or unresolved parent result yields a TBA slot, never the future fixture's stored team assignment. Publishing a corrected parent winner immediately withholds a downstream score/MP source when its approved teams no longer agree with progression. Staff must review affected fixtures, withdraw an invalid result, explicitly amend the unpublished fixture if needed, and follow fresh import/review/approval/publication. Historical revisions are retained. The same database projection drives schedule, result pages, standings and bracket so corrections cannot leave contradictory public scores.

## Broadcast overlay

The read-only `/tournaments/[edition]/draft/overlay` browser source is designed for 1920×1080; `?background=transparent` enables compositing. It shows published picks, receiving teams, the next pick and player ratings. OBS can layer the existing Bilibili live chat source into the header. Both pick methods use the same feed. Reconnect/reload does not mutate or replay the draft. See [OBS setup and rehearsal](deployment.md#obs-browser-source) for source settings and verification limits.

## Competition fixtures and result foundation

Admin manages `/admin/tournaments/[edition]/matches`; Referee assignments expose only that operator's fixtures. Private fixture setup can select active unpublished teams for internal testing (#546), clearly marked Unpublished. This does not publish their identities or roster. Published fixtures and result reporting still require finalized, published identities/rosters. Fixtures reference existing edition/round/team IDs and an optional pool from the same round. Enter confirmed match times in the displayed IANA zone, or leave time TBA. Match options contains optional pool, order, status and progression settings; new fixture positions follow the selected round’s existing matches. Routine changes require the current version and are audited automatically; safe label/time edits retain publication, while active proposals and approved structural history protect teams, rounds, pools and progression. Winner/loser links are optional, explicitly configured knockout relationships; cycles and cross-edition/stage references are rejected. No automatic forfeits or advancement rules are assumed.

Round scoring remains `null` until explicitly configured: rules version, game mode, supported team/scoring mode, score aggregation, players per game, first-to/fixed-map series and substitution policy. Ranking remains pending without separately approved points and ordered tiebreak criteria; missing draw points cannot be guessed. First-to rounds require tied maps to be replayed; saving `count_as_draw` with a first-to series is rejected before any update (#800). Fixed-map series may explicitly count draws. Approved historical scoring rules cannot be silently rewritten. Round configuration uses the existing edition audit stream; fixture, import and result operations use a private fixture audit stream.

`fixtureForReview(actor, editionSlug, fixtureId)` is the importer contract: freshly authorized assigned Referee/Admin, fixture/version, stage/round/rules, the two stable team IDs and finalized roster osu! IDs, optional associated map IDs/FM policy, result state and private history. Role/assignment removal applies to subsequent calls. Dated scheduled fixtures show **In progress** from the scheduled instant. An approved result revision makes the fixture show **Ended**. TBA fixtures stay scheduled until a time or explicit status is saved, and cancellation takes priority. Admins can also choose **Ended** in Match options after play finishes. The status projection uses saved evidence and leaves fixture versions and result publication independent. Source fingerprints, per-import game uniqueness, result revisions and per-edition game claims support both automatic and manual review. A source import alone cannot create or publish an official score. The referee workflow below uses these records, and the public result adapter consumes approved published revisions.

## Multiplayer source parsing

The single server API client uses the official [Get Match endpoint](https://osu.ppy.sh/docs/#get-match), `public` client-credentials scope and response version `20220705`. The independent history fetcher requests ascending `after` pages (100 events), deduplicates events/games, checks reported boundaries and detects history/game changes during retrieval. Imports are bounded to 100 pages, 10,000 events, 3,000 games and 8 MiB of aggregate provider responses; reaching an incomplete range cannot produce a final result. It retains validated scoring/event provenance and omits unrelated provider user profiles. A SHA-256 fingerprint excludes retrieval time so identical source facts remain idempotent; refresh comparisons identify added, removed and changed games.

The side-effect-free scorer attributes players using the fixture's official team IDs and rosters, never lobby-title names. Every source game requires an explicit include/exclude decision; exclusions require reasons. Included games require mod/rule confirmation and explanation of warnings/overrides. Non-roster players require a permitted, explicitly justified substitution attribution and eventual Admin approval; official rosters are unchanged. Incomplete, conflicting, mixed-team or unsupported scores cannot silently produce winners. Scoring uses the approved sum/average aggregation, first-to/fixed-map completion, failed-score, tied-map and substitution policies. Reviewers may include completed games with unequal player counts when both teams have recorded scores, including after a disconnect. Averages use each team's actual recorded player count. Live MP automatic scoring still requires the configured lineup. Unknown Force Mod restrictions block compliance. Missing rules, incomplete history, unreviewed games, extra games and unresolved ties prevent a final result. No automatic forfeits or lobby-title team parsing exist.

An unauthenticated request to the organizer's `117427458` example returned HTTP **403** in this environment. No real osu! client credentials were present. Its actual teams, games and final score have **not** been verified or fabricated. Automated responses are clearly synthetic fixtures. These parser/scorer checks do not establish that a hosted referee workflow or live provider integration is operational; the isolated PostgreSQL and browser rehearsals below validate protected persistence/review/publication, while live provider and hosted verification remain external gates.

## Referee review and result approval

After migration `0171_referee_auto_reviews`, recording the deciding game of a group or knockout fixture queues a private review in the same transaction. This includes a result saved by live MP sync or restored after withdrawal. The fixture must have a saved referee room or a previous MP result import and no previous proposal. The server checks the triggering official's current permission and assignment, the referee event, room and versions before approving. No panel needs to stay open. A later correction invalidates a pending check. The server never scans old completed fixtures for approval.

The Node server checks for due reviews every ten seconds, independently of Discord delivery. It retries open rooms, incomplete history and temporary provider failures up to 30 attempts, with delays rising to one minute. A changed or removed game, conflicting evidence or an exhausted retry limit leaves the result for staff review. The approval history distinguishes a system approval (reserved approver value `-1`) from an osu! account. Its audit event links the referee event and initiating user. Referees retain their existing permissions.

When the checks pass for a published fixture, the server approves and publishes the first result in one transaction. This locks the pool, closes any open prediction window and queues configured Discord notifications. Public standings and knockout progression use the published revision immediately. If the fixture is private, the result stays approved and private. An Admin can publish it after publishing the fixture. The server leaves previously approved results alone.

For a manual retry of the first result, an Admin can choose **Auto-review** on the match card or beside the MP import controls. Enter an official match link or ID, or leave the card field blank to use the saved referee room and then the latest result import as a fallback. A supplied ID must agree with a saved referee room. Choose **Check and publish** for a public fixture or **Check and approve** for a private fixture. The server fetches the closed room and compares the full series with the current referee record. Every map, category, game winner and series score must agree. Existing game links and live MP scores must still match. The server checks rosters, scoring rules and Mods, includes the referee bans and applies the same publication rules as the background review.

An incomplete or changed source, replay, extra game, unresolved warning or disagreement requires manual review. The automatic action leaves existing proposals and corrections to the manual workflow. TB allows any recorded combination of room and player Mods, including none, in live sync and match review. Missing evidence and manual changes still require review.

An assigned Referee or Admin opens `/admin/tournaments/[edition]/matches/[fixtureId]`, imports a canonical osu! MP link using the server-side client-credentials configuration, and reviews every game. Include/exclude decisions, exclusion/override reasons, explicitly permitted substitutions and mod compliance are validated again on the server. The UI displays the current scoring policy and derived series; no client-supplied winner or score is accepted. Internal reasons and individual provider scores stay staff-only. The separate public result note is intended for publication.

The review can suggest the fixture's saved IRC room or a current local MP binding. An existing import remains the starting point. Importing a different MP still requires an explicit staff action. In the manual workflow, suggestions only fill undecided games; the referee confirms game decisions and the source and rules before submitting. A custom FM policy, unresolved EX eligibility and replay or extra-game decisions require manual review. Mod notes document the review without changing provider scores.

Every import is fingerprinted and immutable. Identical imports reuse stored games; retries use actor-scoped request keys. Changed source histories show added, removed and changed games and require new review. Competing submissions with the same expected version produce one committed result and a 409 conflict. Reload and server restart read authoritative database state. Provider failures preserve prior sources and results.

Submitting creates a numbered immutable revision containing source, roster, pool and scoring-rule evidence, plus per-game attribution confidence and player/team evidence. Only Admins can manually approve, reject, withdraw or publish. The normal final action is **Approve & publish result**, after reviewing dependencies; approved private revisions can also be explicitly published. Approval reserves the included game IDs within the edition and permanently freezes the associated mappool. Publication requires an approved result and a published fixture. In the manual workflow, an Admin confirms publication. An import or a submitted proposal alone never publishes a score. A correction follows the same review/approval/publication sequence. The old published revision remains authoritative until its replacement is explicitly published. Unpublishing withholds the public result; withdrawal also releases game claims, preserving all source/revision/audit history and inventing no forfeit. Active reports must be withdrawn before changing fixture identity; fixtures with approved history require a replacement for structural changes, preserving historical snapshots; scoring corrections receive a new policy release automatically and never rewrite saved approved snapshots. Unchanged scoring, standings and group-assignment saves retain their existing policy identifiers. Ordinary views show workflow states; technical identifiers remain in protected audit/provenance details. Published tournament Rules identifiers remain explicit because players acknowledge those releases.

Before submitting an MP result, expand a completed game in **Game review** and
choose **Supplement player score**. Select the missing roster member, enter
the score, lobby color, Mods and staff evidence, then save the draft. The
preview recalculates using the recorded and supplemental scores together.
Remove an incorrect draft before replacing it or excluding the game. Refreshing
the MP preserves drafts on unchanged games. If a supplemented game changed,
remove its draft before importing the updated source. Drafts require manual
MP submission and Admin review. Saving alone never publishes a result.

Use **Supplement player score** in the approval workspace to submit one missing
player score for a completed game in a published match with saved MP evidence.
Select the player from a published match roster and record the referee evidence.
Enter the lobby slot as displayed in the game (1–16), or leave it empty if
unknown. On a published supplemental score with no slot, an Admin can use
**Add lobby slot** in the result overview. It appears immediately and is
recorded separately from the original MP and approved proposal. This does
not republish the result or change scores, progression or notifications.
Duplicate players and occupied slots
are rejected. The published result stays visible while the supplement awaits
Admin approval. Published score tables identify the supplemental row. Staff
evidence and the original MP import are retained separately. MP-reviewed
results are rescored using their review decisions. Referee-recorded results
retain the referee's official outcomes and display the supplemented player totals.

Automated validation uses synthetic official-shaped API responses, real PostgreSQL transactions and isolated desktop/mobile browser sessions. Browser tests seed stored synthetic snapshots directly into the test database; there is no production mock provider or authentication bypass. The organizer's real match and a hosted deployment still require live credentials and supervised verification.

### Saving and starting a private draft (#101)

Save draft configuration, then choose Start draft. No separate Lock, Ready, Freeze or public release is required. Starting snapshots the currently accepted, available unassigned candidates and internally locks captain/team structure. Unset capacity and candidate shortages are warnings; each actual pick still checks eligibility, current team, capacity if configured, concurrency and uniqueness. With two turns and one player, that player can be picked once; the remaining turn waits for candidates. Pause for review, undo the last pick, or explicitly abort/reopen setup; abort voids draft picks and removes their roster assignments, preserving audit history. No automatic completion or invented picks occur.

Captain access uses an authenticated private snapshot. Public draft release remains an explicit separate action requiring released captain/team identities. Starting or selecting privately never grants anonymous access. Once released, committed picks and transitions refresh the public snapshot atomically as before.

Captain publication controls are visible and load their saved values independently. Publishing the eligible draft pool does not control accepted-player directory visibility. Optional setup locking remains available for organizers who want it, but the Start action handles necessary structural protection internally.

The organizer approved the corrected Chinese abort warning on 2026-10-22: abort voids the current draft's picks and removes corresponding active roster assignments while preserving historical picks/audit records. This documents the existing abort behavior; it does not introduce silent roster deletion or change the separate pause action.

### Editing after Start and rehearsal recovery (#104)

Tournament General, Registration, Rules & eligibility and Milestones remain Admin-editable while drafting or after finalization. Each Save uses the current configuration revision, preserves historical rules/question/eligibility acknowledgments and writes an automatic audit event. An old rules release cannot be silently rewritten.

Draft setup and enrollment now have separate persisted protection. Lock/Start pauses enrollment, but Unlock, Pause and edit, Reset and legacy recovery never clear that pause, enable registration, change its dates or publish private picks. In Tournament Settings → Registration, **Resume registration** deliberately removes the operational pause; explicit enablement, publication, privacy, completion and opening/closing times still apply. A disabled or future registration window does not open merely because its operational pause was removed. Assigned players/captains still cannot withdraw through self-service.

In Live draft, **Pause and edit** stops picks atomically and opens correction controls. With no committed picks, Unlock returns to Setup and retains the saved sequence, so captains, team capacities and order can be edited without abort/recreate. With picks, the session remains Paused: team branding/capacity (never below its current membership), unassigned-player availability and future turns can change. Confirmed turns cannot change team or disappear; captain reassignment and assigned-player availability require an explicit supervised correction/reset. Team identity corrections refresh the existing approved draft projection in the same transaction, while private drafts stay private. Save the future order before Resume; Start/Resume still use the existing versioned, role-checked, unique/idempotent pick command and per-pick capacity checks.

**Force reset draft** is a confirmed Admin operation, available after pausing a live draft and also after finalization. It voids the current session's picks, closes all active draft memberships including assignments that lack a matching pick, clears roster finalization and publication, and returns to Setup with the saved order. Captain and manual memberships stay active. It retains captains, team identities, registration state, and pick and audit history. Fixtures, imports, and results retain their original records and team IDs. Start again and explicitly release the new draft board and rosters when approved. Finalized rosters and existing match evidence still block the separate **Unlock draft setup** action. A team referenced by fixtures cannot be archived through captain replacement.

## Weekly player awards

Admins configure explicit, non-overlapping weeks and edition-specific player Tiers
at **Competition → Weekly awards**. No calendar or Tier is inferred. The entire
fixture belongs to the week containing its scheduled instant, displayed in the
edition time zone. Week ranges include the start and exclude the end.

Organizer-approved policy `relative-game-mean-v1`: each included, approved scored
game contributes one appearance per attributed player. For that game, divide the
player's effective score by the highest eligible player effective score. Apply the
approved result's failed-score policy. Round ratios half up to nine decimal places,
then round their weekly mean half up to nine decimal places. Higher is better;
percentage output has seven decimals. Missing/unverified scores and all-zero games
require review rather than fabricated values. Excluded games do not count.

The default MVP threshold is six appearances. MIP requires five in **both adjacent weeks**
and positive absolute improvement, from Week 2; Best Rookie requires five and an
explicit Tier of T4, T5 or below. Awards are independent. Equal metrics remain tied;
no hidden tiebreak is applied. Unknown Tier is not Rookie eligibility.

Edition Admins can set the three appearance thresholds and first eligible
Rookie Tier in the weekly award configuration. Each must be a positive integer.
The released report retains its own thresholds. Changes mark earlier
calculations stale until reviewed and republished. Migration 0176 leaves existing
settings unset, preserving the historical default rules and fingerprints.

Only approved, published result revisions feed the calculation. A newer unapproved
import or correction does not replace the published revision. Admin reviews and
publishes an immutable calculation snapshot with source IDs/revisions. Source,
fixture-time, Tier or participant-publication changes mark affected releases stale;
the public page withholds winners pending deliberate review and republication.
Previous releases remain in the database. No scheduler or second score store is used.

### Pick’em match predictions

Edition Admins can enable Match predictions and open an individual published team
fixture in the Pick’em workspace. The feature starts disabled for every edition.
Admins can select eligible fixtures in the current round filter and open them in
one transaction. Batch deadlines use each match's scheduled start. A stale or
ineligible selection leaves all selected windows unchanged.
Opening a match freezes its teams, legal series outcomes, optional score mode
and scoring version. A deadline can move earlier but never later. Advancing the
published schedule or changing a fixture to in progress tightens the deadline.
Cancelling the fixture or changing its matchup or legal scoring options voids
the old window. Use cancellation to retain a fixture with prediction history.

Signed-in players can save and revise one prediction per match window. An exact
score means both teams' map-win counts in the displayed team order. A correct
outcome earns one point, plus a point for an exact comparable score when a
player supplies one. The public competition projection supplies the active,
approved result revision. Hidden, withdrawn or replaced results are reflected
when predictions and standings are next read.

The round and season leaderboards show the current osu! name and points of
everyone with a scored prediction. When a released, valid match is marked ended or its approved result is published,
any visitor can see the osu! name, outcome and optional score on its prediction
card. The deadline locks submissions. Each visible, valid match card shows the
total number of people who submitted a prediction. The outcome distribution and
other players’ individual picks stay hidden until the match ends. The page shows submission
terms before saving. Predictions saved before those terms applied contribute to
totals and standings, with their individual selections visible only to their
authors.

The public read for the named list is
`GET /api/tournaments/{edition}/pickem/fixtures/{fixtureId}/predictions?window={windowId}&cursor={cursor}`.
Player writes and operator commands are documented in the
[write API](write-api.openapi.json). The [original Pick’em design](design/pickem/README.md)
records the launch layout.

### Historical drawn results

Historical archive reviews accept played tied scores (for example, 5:5). Admin
approval records the exact score and retains source evidence; publication remains
a separate edition operation. A recorded draw counts as a completed result but
has no winner in schedules or bracket cards. A 0:0 placeholder remains invalid;
unknown scores stay null and forfeits retain their explicit winner without a
fabricated map score. This does not change live competition scoring policies or
infer standings points/tiebreaks for historical seasons.

For S4's five temporarily withheld draws, restore the organizer-confirmed 5:5 to
`review.workingScore` through the existing private archive workflow, then use
Admin approval after deploying this compatibility fix. Do not automatically
promote `possibleScore`: it may represent unconfirmed alternatives in other
seasons. No database migration or automatic production-data change is required.

S4's public archive reads its saved versioned rule sections when the source is
the organizer's S4 workbook (`1QqF8leIqov2l3loi92hFHu82HEuplb9Iau2zPNUcySk`).
The four original sections remain `赛程规则`, `比赛规则`, `赛程安排`, and `STAFF`;
PDF layout whitespace was normalized during transcription, without rewriting
the source wording. The original PDF is available at `/archive/s4/rules.pdf`.
The same workbook identity supplies `/archive/s4/key-visual.avif` at its original
1728×1080 size for public overview/directory fallbacks; explicit branding still
takes priority. Admins can also select this asset in the existing branding fields.
Neither source supplement changes results, publication, or source-appendix privacy.

## Referee workspace (#312–#317)

The private **Referee panel** opens from a fixture card in **Fixtures & results**
(Admin) or **My assigned matches** (Referee), and from the existing match review
page. Its route is `/admin/tournaments/[edition]/matches/[fixtureId]/referee`.
An edition Admin can supervise fixtures in that edition; a Referee needs both an
active edition role and the fixture assignment. Explicit Developer access adds
saved reads only, including through the remote frontend. Other roles do not
implicitly gain access. Every read/write rechecks current grants and assignments.

The workspace prepares commands and maintains a private officiating record.
OCLR-ref-tools (oclr-irc) owns the local IRC socket and credentials; the website
projects its bound room and queues commands for that local client. Preparing or
copying a command never sends it or advances BP. Socket delivery alone is not
confirmation. A matching post-send BanchoBot map confirmation can finalize the
queued BP intent through the server’s versioned referee service.
The official result pipeline remains MP import → Referee review → Admin approval
and publication.

### Before play

In **Round management → Edit round → Configure round referee policy**, an Admin
explicitly configures the round's finite Ban/Pick/TB steps, permitted
categories/entries, repeated-category restrictions, and TB score conditions.
This works before a fixture exists. The referee panel reads the same saved policy
and links back to the selected round instead of hosting the policy editor.

**Round management → Key rules** lets an edition Admin save the current items
and order as the organizer template for that edition. **Load organizer template**
copies it into the current round's draft. Save the round key rules separately
to show them in its Referee Panel. Editions without a saved template load the
built-in defaults.

The first Ban and first Pick are independent; the same team may hold both.
The preview is unsaved until **Apply order** succeeds.
For an exhibition with Ban steps, select **Skip bans** and apply the first Pick
side to start with Pick. The choice is saved for that fixture. Pick order and
the TB score condition still come from the round policy. Withdraw any recorded
steps before changing the choice (#1023).

Conflicting recorded steps must be withdrawn in reverse order before changing
an already-used order. Missing teams, rules, pool, policy, or stale dependencies
are shown as missing configuration, never replaced with assumed tournament rules.

The edition's `split-v1` template offers editable drafts for BO11/BO13 rounds based on the
[published S11 v2.2 rules](https://oclr.org/tournaments/s11#rules): NF,
60-second Ban, 90-second Pick and 120-second preparation, with the corresponding
HD/HR/DT/FM/TB command Mods. The organizer confirmed the draft order on 2026-10-30:
one Ban per team → one Pick per team → a second Ban per team → alternating Picks
→ TB (5:5 for BO11, 6:6 for BO13). Admins may edit this draft before saving.
Room size 16 and a 10-second countdown are tool defaults. Review them separately. The per-team disconnect replay
allowance is not converted into a per-map replay cap. Disconnect adjudication,
pauses and EX conditions still require referee review
under the published rules; the template does not automate these judgments.
Existing saved policies take precedence. For compatibility, season 11 defaults to this template unless an Admin explicitly selects the standard editor.

Round competition rules expose the sole editable **Best of (BO)** (#603).
Required map wins are read-only and derived as `(BO + 1) / 2`; the referee form
has no second BO input. Saving a changed series updates the round scoring release
and its existing BP policy in one transaction, with round-version and policy-
revision checks. Normal Pick steps become `2 * (wins - 1)`, and the final TB uses
`wins - 1` for both teams. Ban order, retained step restrictions, command settings
and replay limits are preserved. Newly added Picks alternate; excess final Picks
are removed, with the old policy preserved in audit history. First-to TB scores
are read-only in the editor. Missing policies remain unsaved drafts until the
Admin explicitly saves them; unrelated scoring fields retain their existing
semantics. Active recorded selections and completed-policy history block a
linked BP change rather than partially saving the BO.

Repeated Ban presets are mutually exclusive: all categories may repeat, only
NM/FM may repeat, or no category may repeat for the same team. Existing custom
exceptions remain visible and are preserved until explicitly changed. TB remains
unbannable in every mode.

The round form uses NF and standard category Mods automatically (#602): NM
clears category Mods, HD/HR/DT apply their corresponding Mod, and FM/TB use
Freemod. All combine with NF. There are no individual category Mod/Freemod or
NF inputs in the normal editor. New saves include every standard category,
including rounds without an S11 template. A saved nonstandard policy is retained
and shown under saved custom settings; an explicit restore-defaults checkbox
replaces it on save. Timers, replay limits and BP remain independently editable.
Reads do not rewrite saved rules or referee history, and existing server-side
permission/version/history protection continues to apply.

The step editor uses compact rows with one action/order selector, up/down controls
and optional step limits. Category restrictions use buttons; selecting specific
maps is an optional searchable checklist. All non-TB maps are eligible for Ban
by default. TB cannot be banned, even when a policy has no explicit TB step.

**Repeated Mod Bans** controls whether the same team may Ban the same pool
category again across the round's Ban phases. Admins may allow exception
categories. New `split-v1` drafts prohibit repeats except NM/FM. Existing policies
without `banCategoryRules` retain allowed-repeat behavior; no backfill is applied.
Opposing teams may Ban the same category. Only active Ban selections count;
withdrawn selections and Picks do not. The server and the shared desktop model
enforce the same rules. A repeated category never permits reusing a previously
banned/picked map, and no setting permits banning TB.

Saving uses the edition-scoped `manage_fixtures` capability, same-origin POST,
expected policy revision and transactional audit. It checks all sessions in the
round, rejecting changes while any active Ban/Pick remains or approved/pool-locked
history exists. An identical save is a no-op. Other sessions retain their saved
basis and require the existing dependency reconfirmation flow. Deleting an otherwise
empty round removes only its unused policy and retains its policy/deletion audit.

### Saved rosters in the private referee workspace (#623)

BP and command invitations use the fixture's saved active teams and memberships.
They do not require team/captain publication, roster publication or draft
finalization. The workspace checks the existing edition-scoped referee/Admin
capability and fixture appointment before loading these minimal identities.
Former memberships are excluded; archived or unresolved teams remain unavailable.

This removes the reporting-policy message from BP readiness. It does not publish
private identities or memberships. Saved roster IDs remain part of the dependency
fingerprint, so edits require the existing explicit recheck rather than silently
changing recorded BP. Existing fingerprints keep their field layout when the
saved roster is unchanged. MP result review/approval and public fixture/result
publication continue through their existing services and policies.

### Inherited room settings (#620)

The referee workspace uses the **saved round referee policy** for room capacity,
Ban/Pick/preparation timers, start countdown and category Mods/NF/Freemod. Room
names are generated from the configured season and resolved fixture teams. The
room-settings disclosure is read-only, and the panel has no round-policy shortcut.
Edit and save tournament rules in round management. Missing values remain
unavailable; the IRC start shortcut does not invent a five-second fallback, and
its timer shortcuts use the saved policy values rather than fixed durations.

The Streamer username comes from this fixture's current streaming task and saved
osu! identity, with an active global or edition-scoped Streamer role. No task,
cancellation, or revoked/wrong-edition eligibility produces no `addref` command.
Task/username changes update the panel through its normal refresh/IRC polling,
without invalidating BP decisions merely because the Streamer changed. Task
schedule reconfirmation remains in streaming management; inheriting an identity
does not reconfirm a booking or change any role.

Both `defaultSettings` and `session.settings` project these effective inherited
values, including for desktop reads. GET does not rewrite legacy stored session
settings or historical `settings_saved` events. New writes snapshot the inherited
values; the legacy `save_settings` action rejects overrides, while its existing
same-request receipt replay remains supported. Round-policy/dependency changes
still use the existing history protection and explicit reconfirmation flow.
The IRC text console remains an explicit room-command control, separate from
website configuration storage; sending a command does not save a rule override.

### BP score and automatic IRC sync (#621)

The score summary, Ban/Pick controls and IRC score notices use fixture team
IDs to identify sides. The home side is red on the left (slots 1–4 in a
standard 4v4 room), and the away side is blue on the right (slots 5–8).
Open exhibitions use their saved red and blue side IDs.
The score summary stays sticky inside the BP section only; the undo
button is always visible in that summary, outside the collapsed outcome editor.
Empty replay/outcome rows are omitted to keep the floating panel compact on phones.

After a successful BP save, the browser queues a server-derived sync plan for its
receipt event: Ban sends a bounded `[OCLR BP #ordinal]` room notification; Pick/TB
sends the notification, then the selected map, then the saved category Mods/NF.
Withdrawals announce a correction and invalidate unsent actions for that selection.
Saving BP remains independent from IRC and never waits for room execution.

Migration `0066_bp_irc_sync` adds a default-false connection capability and optional
queue-step metadata. Both website and OCLR IRC require the matching update. New
servers advertise support on bind; new clients acknowledge it on sync. Older
clients remain valid for manual commands but cannot accept automatic BP plans.
The dedicated sync action accepts a saved event UUID, never client-authored chat or
map/Mods text. It checks the event author, fixture, current access and saved rules.

Plan rows are inserted transactionally and deduplicated by the saved event. Each
step depends on the preceding successful step. A notification's `notified` state
means it was handed to the local IRC transport, not a Bancho room-effect receipt.
Map/Mods need matching new scoped BanchoBot evidence; Mods require the exact Mod
set and Freemod state in the supported enabled/disabled reply. Failed/unknown,
withdrawn, outdated or unauthorized steps stop dependent execution. No start or
abort action is added by BP sync. Existing raw-room-command controls remain explicit.

Offline/unknown queue responses show BP as saved with sync pending. The explicit
retry uses the same event and cannot enqueue another copy of an accepted plan.
There is no history broadcast on page load or replay of room-changing operations
after a connection generation changes. A queued plan's terminal failures remain
visible in the IRC console for review rather than silently resending commands.

The command assistant supports `!mp make`, `!mp set`, `!mp addref`, `!mp invite`,
`!mp timer`, `!mp map`, `!mp mods`, `!mp start`, and `!mp abort`.
Room capacity and players-per-team are distinct. The map mode comes from the
round's scoring rules; Mods/NF/Freemod and timer defaults require explicit policy.
`make` creates a new room through BanchoBot; `name` renames an existing room.
`addref` requires the osu! room creator and grants room control, not a website role.
Each team has an explicit **Invite captain** command using its saved captain UID
and osu! username, even when the member list is empty (#626). Captains are listed
first and deduplicated by UID against the team's remaining invite list. Missing or
invalid saved identities keep that invitation unavailable; preparing/copying is
still separate from sending the IRC command.
Player invites include every member of both saved playing rosters, including
captains and substitutes, resolving roster membership through saved UID relationships and
using saved usernames (spaces converted to underscores) in invitation text. Each command
can be prepared in the IRC console; pool actions also attempt a clipboard copy. Names cannot contain
control characters or injected extra command lines.

### During play

Choosing a map in a selector only prepares a command. Pressing a team's Ban/Pick
button saves `record_selection` immediately (#612), using the existing revision,
dependency, permission and idempotency checks. On a successful save, the UI advances
BP and prepares the independent map command. No IRC connection or receipt is needed
to save BP. Failed/conflicting saves do not advance the displayed ledger; a lost
response must be retried with the same request key.

New UI queues contain command text without a deferred selection intent. Sending,
confirmation, failure or an unknown IRC outcome neither adds a second BP event nor
rolls back the saved decision. Pending IRC operations do not block further legal BP
records. Command statuses still describe actual transport/room evidence, not BP save
success. Simulation follows the same click-first behavior; simulated sending never
records a second selection. Older API clients/queued commands carrying a selection
intent keep their versioned confirmation workflow for compatibility; `record_failed`
continues to describe those legacy stale/conflicting deferred intents. The ledger
separates picking team from winner. Each pick has its own numbered attempts;
replays preserve prior attempts and consume no new pick. An optional round
`maxReplaysPerMap` caps additional attempts (two replays allow three attempts in
total); the server rejects further replays without advancing the revision or
appending an event. Older policies without this field retain their existing
behavior. Only the latest valid
attempt contributes to provisional scoring. Ties follow the configured round
policy; aborted/unresolved/withdrawn attempts never fabricate a winning point.
Persistent corrections retain append-only history; later steps must be withdrawn before an
earlier pick can be corrected. Refresh or a legitimate referee handoff resumes persisted
state and reloads the current room projection. The normal development and production
page both use the real relay contract; development mode no longer silently enables a mock.

### Automatic provisional MP scores

The scoreboard's **Automatic sync** button uses the fixture's saved IRC room
number to bind its MP link and polls while the panel is open (foreground 30
seconds, background 60). Enabled sync follows room changes; the server verifies
the saved room before fetching and before applying a response. Complete, uniquely matched first
plays with verified saved roster/rule/Mods evidence update the private ledger and
scoreboard automatically. Replays, ties, Free Mod verification, changed sources
and other uncertain results remain for manual review. Only owned automatic
outcomes can be withdrawn when evidence changes; manual decisions are preserved.
This does not submit, approve or publish an official result. See
[MP sync workflow and consistency](referee-mp-sync.md), including migration 0067.

### After play

**Post-match reconciliation** reads already saved MP imports; it does not refresh
provider data on GET. Each attempt is explicitly linked to an exact import/game
identity and fingerprint. Equal beatmap IDs are not an automatic match: warmups
and multiple replays can use the same map. One game cannot be linked to multiple
active attempts. Source refresh or ledger/dependency changes mark old confirmations
stale. Link changes retain their history and the exact referee revision reviewed.
Incomplete sources, unresolved winners and disagreements remain visible.

Open the match review to choose the result source. **MP Link** uses imported
player scores. Select eligible games to include and confirm their rule checks
together, or select games to exclude with a shared reason. Open individual rows
for score evidence, warnings, substitutions and exceptions.

The referee room's MP snapshots are reviewable even when the room sync did not
move the result's latest-import pointer. When no explicit review import exists,
the match review uses the newest saved snapshot for the active referee room;
submitting that MP proposal adopts the same snapshot as the review source. This
keeps the referee record and its available MP evidence side by side without
requiring another provider fetch.

**Referee record** uses the final attempt of each active pick or tiebreak from
the saved referee session, including corrections and replays. Staff can submit
the score shown in match review, including a series that ended before the
configured win target or map count. A fixture or configuration edit before
review does not require a trip back to the referee panel. Submission records
the reviewed revision, current dependency fingerprint and individual map
outcomes. Further changes require a fresh review before submission or approval. Only the approved,
published revision feeds public results, standings and bracket advancement.
Referee outcomes contribute map wins and allowed ties. Player scores, appearances
and Rating require actual reviewed MP data.

### Persistence and recovery

Migrations `0058_referee_workspace` and `0059_referee_reconciliation` add private
round policy, fixture session, append-only event and reconciliation receipt tables.
Each session stores its dependency snapshot, revision, independent first teams and
command settings. Service DTOs reuse fixture/team/pool identities without copying
registration answers or credentials. GET does not create sessions. Commands use
actor-scoped UUID request keys, payload hashes, expected revisions, transactional
locks and audit history. Retrying the same payload returns the original receipt;
a different payload with the same key or a stale revision returns a conflict.

If a save's network outcome is unknown, retry the same request before editing.
If another operator changed state, refresh and review the new state. Changed
fixture/round/pool/roster dependencies require explicit rechecking; prior steps
are never silently interpreted using new data. Workspaces with saved history
cannot be erased through ordinary fixture deletion.

### Admin cleanup of unapproved test fixtures (#571)

**Fixtures & results → Edit fixture → Force delete test fixture** is a separate
Admin-only flow. It first loads a consistent preview of fixture-owned record
counts, then requires the exact fixture label and a test-data acknowledgement.
Approved/published result state, any historical result approval or official game
claim, downstream bracket references and published statistics block this action.
It does not identify test data by a guessed label: Admin explicitly confirms it.

For an eligible fixture, one transaction archives its execution/source evidence
and original audit records to the edition audit stream, then removes unapproved
imports/games/results/revisions, referee sessions/events/reconciliations, website
IRC bindings/commands, assignments and statistics drafts before the fixture row.
Shared teams, pools, round policies and desktop credentials remain unchanged.
An active or published schedule alone does not make an unapproved test result
official; the explicit force flow may remove it. Ordinary deletion keeps its
existing restrictions.

The force command shares the referee advisory → edition → fixture lock order,
rechecks current Admin authority and requires matching fixture/assignment versions
and the preview fingerprint. New records invalidate confirmation; heartbeat-only
connection sequence/time updates do not. An exact same-actor retry can confirm
the deletion tombstone without another audit/write. Stale IRC callbacks cannot
recreate the deleted fixture. Previously sent IRC commands cannot be recalled.

Both preview and deletion use the existing same-origin POST channel; this is not
a new Developer saved-read capability. Remote/Developer business writes remain
denied. The UI cannot undo a force deletion; retained private audit evidence is
separate from an application restore workflow. No migration or automatic cleanup
of existing fixtures is performed.

All demonstration policies, identities and games are synthetic. The S9 reference
sheet does not establish defaults for another edition. First-version Chinese
labels and the complete operator flow remain subject to organizer review.

For the dedicated local referee review database, `scripts/referee-preview.ts`
updates an existing, unplayed preview fixture with short fictional names, two
six-player teams, 3v3 BO9 rules, a 5/2/2/3/2/1 NM/HD/HR/DT/FM/TB pool and a
two-replay cap per map. It accepts the existing fixture UUID, requires the exact
loopback review database on port 55436, and refuses recorded play. It does not
truncate tables or alter production data. The authored names and beatmap metadata
are UI fixtures, not provider snapshots or approved tournament selections.

### 本地 IRC 与网站同步

房间信息旁的「重新加入房间」通过 `oclr-irc://join?room=<MP ID>` 唤起新版 OCLR IRC。已有 IRC 登录时直接加入或切回已有房间；未登录时先登录再加入。此入口只进行普通房间导航，不授权 OCLR 场次或自动启用同步；需要同时更新网站和桌面端，浏览器可能要求允许打开本机程序。

右侧固定 IRC 控制台显示本地 oclr-irc（仓库 OCLR-dev/OCLR-ref-tools）投影的房间消息与指令状态。osu! IRC 专用密码和 socket 始终留在 Electron Main；网站 osu! OAuth 只用于 OCLR 身份授权，不能代替 IRC 登录。真实网络接口已实现，仍需用户本人授权并实测 Bancho 房间，合成测试不代表这一步通过。

1. 启动网站开发预览，再按桌面项目说明启动 oclr-irc。开发时使用 `OCLR_SERVER_ORIGIN=http://localhost:3001 npm run dev`，网站 `APP_URL` 必须使用完全相同的 origin；不读取或复制已有运行凭据。
2. 在桌面端使用自己的 IRC 专用密码登录、创建或加入 MP 房间，读取房间设置和裁判名单。网页不会远程开房，`!mp make` 留在桌面端。
3. 桌面端发起 OCLR 授权，在系统浏览器登录 osu!，核对校验码并明确同意三个读取 scope 和 `referee:relay`。授权使用单次 code、S256 和固定本地回调；access/refresh token 只交给桌面 Main，不进入页面、URL 或持久化浏览器存储。
4. 在桌面端选择本人获派的场次，将当前房间投影到网站。IRC 用户名必须匹配授权身份；Admin 的桌面范围同样限定本人获派场次。
5. 网页显示“IRC 已连接”后，可排队发送切图、Mods、计时、开赛等允许的命令。每次绑定仅有一个在途命令；发送、已发出、已确认和未知结果分别显示。地图 Bancho 回执经服务端再次核对，才幂等地记录 Ban/Pick。页面重试丢失的排队响应使用同一 requestKey，不创建第二条指令。
6. 在桌面端停止投影或网页“断开同步”会停用该连接；在 `/desktop/sessions` 可撤销自己的桌面授权。网站退出登录不会自动撤销独立桌面会话。断线/过期命令不会自动重送，需检查房间实际状态。

服务端 endpoint：浏览器同源 cookie 的 `GET/POST /api/admin/tournaments/{edition}/matches/{fixture}/referee/irc`；桌面 Bearer 的 `POST /api/referee/v1/fixtures/{fixture}/relay`。绑定与同步始终复查授权、本人指派和 edition；投影仅含绑定房间的有界消息。新增 `0060_desktop_irc_relay` 保存短期桌面授权、会话、哈希 token、房间绑定及指令状态；不存 IRC 密码或上游 osu! token。

目前仅匹配的后续 Bancho 地图回执和明确的中止/取消计时回执会自动确认；其他真实回覆仍显示，但不从 socket 写入推断成功。未知结果及执裁记录冲突必须人工检查。正式结果仍走既有 MP 审核发布流程。 地图回执兼容 `Beatmap changed to` 与 `Changed beatmap to` 两种已知措辞，仍须核对目标房间、BanchoBot、精确谱面 ID 和新投影消息。

审核布局进一步收敛：赛前准备仅保留开房、规则、人员邀请与房间设置；切图通过 BP 图池，Mods、中止与计时/开赛使用 IRC 控制台。图池每行四个队伍操作横排，手机缩小按钮。执裁摘要最大固定宽度 48rem（小屏不超过容器），滚动至其位置后吸附在页头下方，只显示比分、BP 过程、重赛记录及胜局状态；长记录在各行内横向滚动。原有赛况录入和纠正功能保留在图池后的“记录与修正赛况”折叠区，不进入吸顶摘要。

### Round scoring and EX declarations

Competition rules live in **Rounds → Edit round → Competition configuration**.
The tournament settings page links to Rounds; legacy fixture configuration links
also lead there. Scoring and group ranking remain side by side on desktop and
stacked on mobile. New saves use first-to-map-wins, count recorded NF scores,
require tied maps to be replayed, and do not award group draw points. Failed-score,
understrength, substitution, series-format and draw controls are removed. Existing
understrength/substitution values are retained internally (new rules use false),
and historical rule snapshots remain readable. Legacy fixed-map rounds require
an explicit new win target before saving; their map count is not guessed as a target.

Each round can save an optional **EX players per team per game** value, 1–16 and
no greater than its normal player count. `exPlayersPerTeam` is an additive field
in saved-read contract 1.10.0; no SQL migration is needed for these JSON snapshots.

The assigned referee declares EX on the current pick in the referee panel before
its first start. Ban/TB entries, unconfigured EX counts and late declarations are
rejected. The versioned `declare_ex` action appends an audited `ex_declared` event
under the existing session/fixture locks and idempotency rules. Replays retain the
pick's EX declaration; withdrawing the pick removes it from active scoring input.
Simulation declarations stay local. When EX Tier review is enabled (the default for S11 and its preview), MP review checks the
recorded players against the official team rosters and the edition's published
draft Tiers. Captains and T1 players are flagged by name. An unverified Tier
requires individual review. A verified lineup can use the normal review
suggestions. Without this option, staff verify Tier eligibility manually.
For S11, check the two-use allowance per side, opening picks, TB exclusion and any exceptional win manually. FM, usage limits, first-pick restrictions and final confirmation
remain part of the existing review.

MP review derives EX status from saved referee events, never from observed short
lineups or a separate review checkbox. EX uses its configured exact count for both
teams even if legacy understrength rules allow fewer players. Conflicting EX and
normal selections for one BID block review rather than guessing their mapping.
Proposals store the active EX declarations and per-game EX flag; approval rebuilds
and compares that snapshot so a changed declaration cannot silently approve the
old proposal. Public results still require the existing reviewed/approved publish
flow; changing a referee declaration does not change a published result.

### Streaming task list and API access

Streaming tasks use compact rows: match/pairing, time/status, current assignment
and booking actions. The date, round and task filters share an inline GET filter
bar. Assignment author/time is available in row details, while revocation,
reconfirmation and same-start conflict notices remain visible. Draft presenter,
overlay and OBS source tools expand together rather than preceding the list with
multiple explanation panels. Booking remains private and conflict notices compare
only start times within this edition; they do not block booking.

**Dashboard → Streaming API access** in the top-right account menu opens
`/streaming`, where users choose an edition with a current Streamer grant before
opening the existing `/streaming/{edition}` credential page. Admin/Developer alone
does not reveal this entry or grant access. The picker returns only authorized
minimal edition identities; global Streamer grants cover all editions, scoped
grants only their edition, and revocation is checked on each request. Credential
issuance/revocation and idle expiry remain unchanged. This is a live browser-session
credential flow, unavailable in the remote read-only frontend; ordinary saved
streaming workspaces remain remotely readable under their existing permissions.

### Captain teams and tournament roster capacity

Appointing or replacing a captain creates their private team and captain membership in the same versioned transaction. Team management contains teams and group cards; appointments and the player pool remain on the Captains page. Edit team changes the name and avatar. General tournament settings owns the optional roster capacity, including the captain, for every active team and future appointments. Saving it updates team capacities atomically and advances setup version; draft locks, finalized teams and existing roster sizes prevent unsafe changes. Existing saved capacities remain intact until an explicit tournament setting change. Publication remains a separate approval.

## Schedule requests (#591)

Players can record private availability and captains can negotiate a new start
through the [Schedule request tool](schedule-requests.md). Both captains must
agree to the same proposal before an independent edition Admin can approve it.
Until approval, public schedule data retains the original official time.

### 2026-10-31 網站直接建立 IRC 房間

新版桌面可在正式授權、本人場次與帳號核對後，按「連接網站 IRC」建立尚無房間的開房接收連線。網站按傳送即可將 make 交給本機 BanchoBot 開房流程；不再要求先有 MP 房間。此狀態只接受一次 make，其他房內操作仍須已加入且核對的房間。完成 JOIN／History／裁判名單核對後轉為房間投影。未知結果不重送，開房 receipt 仍保守標示待人工核對；不得據此重建第二間房。

relay wire 使用保留值 roomId 0 表示開房接收器，目標 BanchoBot；sync 可在已派送 make 後帶正整數 roomId 轉入已觀測房間。0 不代表合法 MP 房號，不需 DB migration。桌面與網站需一起更新；PKCE、scope、本人指派及暱稱人工配對保持有效。desktop panel 的 capturedAt／freshUntil 使用同一時鐘讀取，避免毫秒邊界超出 30 秒。

新版 OCLR IRC 無法查明舊房狀態且尚未送出開房指令時，裁判可在網站選擇「強制開新房」，確認後才會再查舊房並嘗試建立新房。若查到舊房仍開放，須先關閉舊房。已送出的開房指令若未收到 BanchoBot 確認，裁判須先核對該次開房記錄。

### 網頁喚起 OCLR IRC（2026-10-31）

執裁頁未連接 IRC 時，按「開啟 OCLR IRC」呼叫 `oclr-irc://connect?fixture=<UUID>`。瀏覽器可能要求確認開啟外部程式；沒有開啟時請下載最新版封裝程式並先啟動一次，Linux 另執行 portable 成品的 install-protocol.sh。桌面會帶入待連接場次；登入 IRC 後按「繼續連接」，必要時完成原系統瀏覽器 PKCE 授權，再確認帳號並啟用網站 IRC。網站只有收到既有 relay heartbeat 才顯示已連接，不以點擊或等待秒數宣稱成功。

啟動連結只帶 fixture UUID，不含 token、網站 cookie、IRC 憑證或指令，也不自動變更房間。桌面重新驗證本人指派與面板，無效或未授權連結不會取得資料。模擬執裁頁不提供外部程式入口。新增介面文字仍待組織者審閱。

### 執裁面板的 Ban 圖同步

裁判先在執裁面板的圖池點選譜面，再按該隊的 Ban 按鈕。Ban 儲存成功後，已連線的 OCLR IRC 會在該場房間播報 Ban，接著送出 `!mp map <beatmapId> <mode>`。直播端處於 Ban 步驟時，會透過 tosu 讀取房間切換後的譜面，並將它填入當前隊伍的禁圖欄位。Pick 和 TB 在切圖後會繼續套用 Mods。撤回選禁時只播報更正。

### BP 順序播報與計時

在已連線的比賽房間套用先後手後，裁判面板會播報第一步的隊伍與動作。進入每一手 Ban 時送出 `!mp timer 60`。Ban 完成後若輪到 Pick，會先提示選圖隊伍，再送出 `!mp timer 90`。登記 Pick 或 TB 且房間已確認切圖與 Mods 後，送出 `!mp timer 120` 供選手準備。人工或 MP 自動結算後，比分播報會帶出下一手；若為 Ban 就倒數 60 秒，若為 Pick 就倒數 90 秒。系列賽結束、等待重賽或尚未達到 TB 條件時不啟動下一手計時。

展開「預覽 Ban / Pick 順序」可逐步查看隊伍提示、決策倒數與準備倒數。提示中的 BP 編號對應配置步驟，比分使用面板當前的暫記比分。按複製會將單行內容放進剪貼簿及 IRC 輸入框，由裁判確認送出。手動播報使用本場已儲存的順序；編輯期間可先預覽，再套用。

同一個 BP 操作的後續指令可在佇列等待前一步回覆最多兩分鐘。派送前仍會核對目前的 BP 紀錄和上一條指令的回執。新版桌面端在送出前會有限度重查房間，回執同步短暫失敗時會重試相同的同步請求。比賽中的切圖、Mods、倒數與中止若漏收回執，網站會在派送後 45 秒內比對同房間的裁判指令及其後精確的 BanchoBot 回覆。對已派送的 `!mp close`，裁判面板會持續核對該房間的官方 MP 連結。MP 的結束時間或終止事件確認房間已關閉後，才顯示關房完成。IRC 頻道消失、MP 找不到或暫時無法讀取時會保留待核對狀態。

### 2026-10-31 IRC 指令狀態診斷

修正本機未送出卻回報結果未知的情境。新桌面先核對共同操作佇列及必要房間證據，只有進入 socket write 才回報已嘗試送出；拒絕則顯示 failed 與有限原因。若有舊 pending／unknown，請先至 OCLR IRC 操作記錄人工核對，不重新按送出。歷史回執不會追溯改成成功，也不自動重送。

timer 只接受相同秒數的送後 BanchoBot 倒數回覆；addref 只接受同名 Added ... to the match referees。網站仍重新核對房間、來源、baseline ID 及同步投影，送出／觀測確認不同於因果或 exactly-once 保證。addref 的實際建立者權限仍由 Bancho 控制。

bind 新增可選能力 receiptReasons:true；reason 是有限 enum，存入既有 recordError 的 relay: 前綴、以固定三語言文案顯示，無 DB migration。新桌面向舊網站不送 reason，舊客戶端沒有 reason 時維持原有狀態顯示。未取得精確回覆時保留 unknown，不以網站已連接標記宣稱命令已執行。新增中文提示待組織者審閱。

## Exhibition rounds (#788, #890)

Round management and mappool management have a separate **Exhibition** stage.
Create the round in that stage, then configure its scoring/referee rules and
fixtures through the existing tools. The stage is a stored classification;
renaming a round does not change whether its results count. Ordinary round
edits cannot change its stage, and approved fixture history still protects its
round, participants, pool and progression references.

Exhibition fixtures use the same reporting, Admin approval and explicit public
release workflow. Released schedules and match details identify the exhibition
stage and explain its scope. Exhibition results are excluded from official group
standings, knockout progression, player career wins/losses and placements,
MatchRating, round/series ratings, per-player map performance and award inputs.
They do not count as missing official fixtures when checking award completeness.
Participation/roster facts retain their existing publication rules.

New exhibition fixtures need no official team selection. Their editable red/blue
names default to 紅隊 / 藍隊; stable fixture-local side IDs are stored independently
of the official team directory. Renaming either side does not change its picks,
scores or approved result revision. A legacy exhibition with official teams keeps
its existing team attribution and protected history; saving an unchanged
legacy side name retains those teams. Converting participants after submission
or approval is blocked by the existing structural-history rules.

Open participants join the osu! MP room freely. They need no accepted registration,
draft membership or captain assignment. Every reviewed game's saved provider
red/blue colors determine attribution independently, so players can join, leave
or switch sides between maps. Missing player/color evidence, duplicate scores,
missing scores and incomplete games still block inclusion. Substitution
assignments cannot override provider colors. Provisional referee MP scoring
still applies the configured round rules.

Post-match exhibition review sums each side’s recorded MP scores, including
recorded scores on failed plays. Select which completed games count, and the
series records map wins and ties even when the lineup, mods, pool, scoring mode
or series length differs from round settings. Both sides need attributable
scores. The referee confirms the source and game decisions before submission,
and an Admin still approves and publishes the result. Older proposals keep
their original scoring snapshot for approval and publication (#1032).

Only approved included player scores are released. Minimal public MP participant
IDs/names are saved with the source snapshot and link to osu!; they do not create
registrations, directory teams or OCLR career appearances. Unknown saved names
fall back to the numeric ID. Referee assignments, Admin approval, explicit release,
version checks, game ownership and automatic audit writes remain unchanged.
Migrations `0075_open_exhibition_sides.sql` and
`0076_exhibition_referee_order.sql` add nullable exhibition state; existing
fixtures and official referee team foreign keys are retained.

Migration `0074_exhibition_rounds.sql` adds the exhibition enum value and nullable
map-source provenance. Existing stages and records remain unchanged; existing
map entries have no inferred historical source. Apply through the approved
migration workflow before running the new app; this feature does not authorize
production migration or deployment.

Referee countdowns accept integer seconds from 1 through 3600 (or an unset
value). Round settings, generated commands, IRC queue validation and timer
acknowledgements share this range (#801). Existing out-of-range settings must
be corrected before saving or sending a countdown.
