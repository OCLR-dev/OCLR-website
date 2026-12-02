# S2 historical follow-up (#365)

This follow-up preserves #285's accepted archive and separates source review,
identity confirmation, statistics review and publication. The original
follow-up required no new migration; the later offline-source path adds
migration `0150_offline_match_provenance.sql`. Deploying or publishing is a
separate organizer action.

## Confirmed role labels (#926)

On 2026-11-06 the organizer supplied the
[S2 TEAM source](https://docs.google.com/spreadsheets/d/1lQrHwsbPb5nC-MDPbHSNkL2RFD1eEcS-LbGonEr10QY/edit?gid=1044331149#gid=1044331149).
Live bounded reads confirmed `TEAM!F4` is literally `ASSITANT`, with ten names in
`F6`, `F10`, `F14`, `F18`, `F22`, `F26`, `F30`, `F34`, `F38` and `F42`.
Historical player and team cards use that label for the matching workbook and
saved roster cells, even if the edition slug changes. Later substitutes without
these source cells retain their unknown labels. Captain, coach, VICE and recorded
Tier labels retain their existing meaning. This display supplement preserves
unknown draft Tiers and does not change saved roster records or account
permissions.

## Read-only reconciliation

`scripts/review-s2-archive.py` compares a saved S2 archive with bounded MainSheet
range reads. It produces a private JSON report, HTML review and SVG candidate
bracket without network requests or application writes:

```sh
python3 scripts/review-s2-archive.py \
  --archive /PRIVATE_WORK/saved-archive.json \
  --ranges /PRIVATE_WORK/source-ranges.json \
  --mp-dir /PRIVATE_WORK/mp-snapshots \
  --output /PRIVATE_WORK/review
```

The range input maps exact sheet titles to Sheets value responses containing
`range` and `values`: `GS Schedule!B8:N30` and `ES Schedule!B8:N19`.
Use metadata-grounded connector reads, preserving null/blank cells. Retrieve the
current saved archive through the authorized management UI. Keep management
appendices, raw MP histories and review outputs outside source control and public
issues. The report records input hashes; MP snapshots have their own hashes and
must not be described as fresh provider requests.

The 2026-10-26 comparison found all 30 source rows consistent, including six
draws and one forfeit. There were 23 recorded MP links, 18 complete saved
snapshots and seven played knockout fixtures without MP links. These counts
establish source reconciliation, not independent approval of map decisions.

The rules specify group BO8, win/draw/loss points of 2/1/0, group ranks 1–2
entering the upper bracket and 3–4 entering the lower bracket, BO11 knockouts
and no grand-final reset. The script's explicit knockout template is a
**candidate for organizer review**. Matching its 12 outcomes to recorded teams
does not independently prove official progression. Warmups, repeated maps,
team-fail decisions and lobby occupants remain review items. The script never
selects statistics games, excludes a score or changes an official result.

S2's undated final was displayed before later dated rounds because the generic
renderer assigned it depth zero. For the exact S2 workbook, the presentation now
uses the recorded `ES Schedule` row order when all knockout source rows are
available. Its unknown date and unknown predecessor edges stay unknown; original
stage names remain literal.

## Resolve an unknown identity

Completed historical editions without registration now offer **Resolve archive
identity** for source-only roster positions, including published editions. An
edition Admin supplies the explicitly confirmed numeric UID and its confirmation
source, reviews the confirmation dialog and saves one identity.

The command locks the edition, rechecks `configure_tournament` authority and
the expected configuration revision, rejects UIDs already in the roster or
replacement history, and validates the resulting archive. It preserves the
original name, team, role, Tier and roster source, adds private confirmation
evidence, and records a configuration revision and transactional audit event.
It does not replace match/standing/pool data, create an account, change grants or
change edition visibility. A stale/repeated command fails safely. Changed roster
identity invalidates dependent statistics through the existing archive key.

After deployment, apply only the organizer-confirmed S2 identity in #365 through
this form, reload it and check its edition-specific public profile link. Do not
unpublish/reimport the entire accepted season to resolve one UID.

## Statistics integration

### Confirm additional historical substitutes

Format 2 archives using final Tier evidence now offer **Confirm historical
substitute** on the archive management page, including published editions.
Supply the literal source username, UID, recorded team, roster cell/range and
organizer confirmation source. The command appends one `player` with unknown
Tier. It does not infer a replaced player, draft pick or replacement date.
Confirmation evidence stays in the private management appendix; the roster
identity and original roster source follow the existing public archive model.

The command requires both `configure_tournament` and `approve_results`, locks
the edition, checks its revision and rejects existing UIDs/identities. Roster
and statistics updates share one transaction and automatic audit trail.
Existing current published snapshots are fully revalidated against both roster
versions, including exclusions, source completeness, every MP and series score.
Only identical projected plays retain publication with a new archive key;
their source, selections, review exceptions and publication time stay intact.
Any affected release that fails revalidation aborts the entire confirmation.
Valid unchanged drafts are carried forward; stale or invalid drafts stay stale.
Statistics versions increment so an open reviewer cannot overwrite the change.
Newly attributable games are never automatically selected or published.

Apply the organizer-confirmed additional S2 identities only after this follow-up
PR is reviewed, merged and deployed. Reload the saved roster and existing
statistics coverage, then review the four remaining imported fixtures through
the normal review and explicit publication flow. No migration is required.

### Organizer-authorized live follow-up (2026-10-26)

After PR #368 was merged and the organizer deployed it, the live UI saved the
confirmed UID and imported 18 of 23 recorded MP links. The organizer later
approved all publishable fixtures and explicitly confirmed the substitutes,
replay selection, technical scoring and documented slot interpretation.
Fourteen fixtures are now published: 105 actual games, 626 retained scores and
58 players. All 58 public performance rows were independently recalculated
from the selected saved official MP sources. One technical point in GS B7 has
no invented player score. Four imported fixtures still need the substitute
confirmation UI above; eleven played fixtures have missing/unavailable sources.
The forfeit remains excluded from the 29 played-fixture denominator. Detailed
source/review evidence stays in the private review artifact, not this repository.
These observations do not establish CI success or official bracket progression.

S2 uses the existing importer/reviewer and six statistics tabs, with shared
season support in public/Admin navigation and saved-data services. Whole-series
ties reconcile normally; forfeits without plays remain excluded. Accepted played
fixtures without MP links stay in the coverage denominator and cannot publish
empty statistics. Pending match reviews are not counted as accepted fixtures.

The existing explicit Admin bench exception requires three other retained,
positive teammates for S2's exact source and 3v3 rules. Other editions retain the
four-player safeguard. All exclusions are checked together; no score, role, NF
mod or threshold automatically excludes anyone. Raw source data remains intact.

The six-tab public workspace shows reviewed match coverage, scoring games,
players with data, known accuracy/combo counts and per-match release state,
including technical-adjudication notices and links back to edition match pages.
Coverage includes missing-MP fixtures. Profile links are added only when a
displayed historical name identifies one known UID. Aggregate participation/pick
rates describe released observations, not unrecorded season-wide appearances.

After deployment, import only recorded S2 links into private drafts. Retain failed
or unavailable sources as uncovered; review roster attribution, legitimate failed
plays, bench/referee occupancy, warmups, replays, teamfail adjudication and map
selection before explicit Admin approval. Never turn awarded points into player
scores. No live import or statistical publication is performed by the code change.

The new identity form/error and known-value labels have three locale entries.
New Chinese wording awaits organizer review. CI and deployment evidence must be
recorded separately from local synthetic verification.

## Local verification (2026-10-26)

- Node.js 24.22.1, locked `npm ci`; ESLint/route types/TypeScript and production
  build passed. Production dependency audit found zero vulnerabilities.
- Full unit/integration run against dedicated loopback `oclr_365_test`: 1,214
  passed, one existing skipped and one newly added test had an incorrect
  expectation about the pre-existing generic ordering. After fixing that test
  and hardening the S2 source-order guard, all 44 affected model, transaction,
  bracket and i18n checks passed. This is the recorded full-run result plus
  affected rerun, not a claim of a second full-suite pass.
- Desktop/mobile Chrome workflows passed for import/review/explicit publication,
  score exceptions, bench safeguards, unknown identity resolution and public
  readback. Additional S2 checks cover all six tabs, round/team/map/search
  filtering, profile links and missing-MP coverage. Existing appearance/theme
  loops and Axe checks passed. The identity test uses fresh synthetic edition
  slugs so reruns do not collide with an earlier saved revision.
- The read-only report reconciled all 30 rows and 12 candidate outcomes.
  Mismatch reporting, unrelated-source rejection, missing-row rejection, input
  preservation, HTML parsing and SVG XML validation passed. Browser policy
  blocked opening the local HTML file, so no browser-rendered report QA is
  claimed. Application screenshots were inspected separately.
- No production data/roles were changed, no provider statistics were imported or
  released on the live site, and no deployment was performed. New Chinese labels,
  candidate advancement relations and the eventual deployed UI still require
  organizer review. Commit-specific CI is recorded on #365 after pushing.

## Substitute follow-up verification (2026-10-27)

- Based on main `cc366f2e80563b3effff6bf25ef8074c6a95258f`, Node.js
  24.22.1 and locked `npm ci`. Check/types, production build, i18n and production
  dependency audit passed (zero vulnerabilities).
- Full unit/integration suite: 1,328 passed, one existing skipped. Final affected
  archive/statistics/identity/i18n rerun: 41 passed. Tests cover edition scope,
  duplicate and stale commands, concurrent confirmations, unknown Tier,
  unchanged releases/publication timestamps, stale drafts and complete rollback
  when an existing published exclusion would become invalid.
- Desktop/mobile historical archive and statistics files: the initial run had
  18 passes and eight failures from ambiguous new-form selectors and existing
  hardcoded test origins. After fixing those, six affected flows passed; the
  remaining two exposed the new team selector's accessible label. Its explicit
  label was fixed and both substitute workflows passed, including light/dark,
  Axe, mobile width, confirmation, saved readback and anonymous profile links.
  This records the initial result and affected reruns, not another full E2E run.
- The existing port 3100 service was left intact. Browser verification used a
  temporary loopback 31469 configuration and a copy of the test-only provider
  with the same test-database/synthetic-secret guards and exact alternate origin.
  Neither temporary file is part of the patch. CI uses the normal configuration.
- No real substitute has been appended by this code change, and it has not been
  deployed. Organizer review of the new Chinese labels, PR/CI and deployment
  remain required before the four held live fixtures can be completed.

## Missing MP links — 2026-12-02

Seven of the eleven S2 fixtures without a working MP link now have an identified
room recorded in [the S2 MP link supplement](imports/s2-mp-link-supplement.json):
gs-a1, gs-a10, es-a2, es-a3, es-a7, es-a9 and es-a10. Each entry keeps the
fixture, teams, score, lobby name and creation time.

gs-a10 carries two linked rooms. 52841992 is valid but private: only GMT and
participating players can read it, so an anonymous read returns 401. A captured
match page archives its two warm-up maps and scoring maps 1-2 (Indoor, Manima)
with full scoreboards. 52842604 is the new match created after that room
disbanded and currently returns 404; it holds maps 3-5, where Pressure (DT3) is
winner-only and HR1 (Rinne) and NM5 (Peer Gynt) keep scores, combos, accuracies
and ranks from result-screen montages. Red banned NM3 and blue banned NM4, then
picks alternated starting with red; the play order is the pick order, and the
HR1 pick by team D ([-Agony-]'s team) fits the fourth slot. The referee's chat
records blue (D) 5-0 red at 17:35 and match end at 17:36.

es-a2, es-a3, es-a7, es-a9 and es-a10 now carry full scoreboards pulled through
the server-side osu! API. gs-a1's candidate room, 52633893, is an empty lobby and
its original room 52633792 is deleted, so its seven maps are recorded from a
stream montage in [the gs-a1 record](imports/s2-match-gs-a1-record.json).

Four fixtures still have no room: gs-b3, gs-b5, es-a1 and es-a6. The supplement
lists their recorded but unavailable MP IDs and the expected search window.
gs-b3's eight maps are recorded from stream montages in
[the gs-b3 record](imports/s2-match-gs-b3-record.json), and gs-b5's maps are in
[the gs-b5 record](imports/s2-match-gs-b5-record.json) (five with scores, the
sixth winner-only); es-a1 and es-a6 have no game record yet.

Apply the new links through the normal edition Admin match edit and re-check
each recorded score; gs-a10 already points at the correct private room. gs-a1
replaces the deleted 52633792; es-a9 was created on 7/19 although the inferred
schedule places it on 7/20.

## Offline source import — 2026-12-03

The four recorded fixtures with no usable room now have a reviewed offline path:
gs-a1, gs-a10, gs-b3 and gs-b5. Their `oclr-match-record` files are in
`docs/imports`, and the statistics manager's **Import offline source** form
validates one against the selected fixture before saving a private draft.

For each fixture, choose its recorded MP link, paste/upload the record, add an
evidence URL or note, import, review the scoring games, and publish normally.
gs-a1, gs-b3 and gs-b5 each cover one recorded link. gs-a10 spans rooms
52841992 and 52842604: select the link that currently appears in the archive
and mark every one of those two rooms that the archive records as covered.
gs-b5 and gs-a10 include one winner-only scoring map, so the reviewer must also
confirm technical adjudication to preserve the recorded 5:1 and 5:0 series
scores. gs-a1 and gs-b3 reconcile without adjudication.

The imported source is marked `apiVersion: "offline"` with organizer-evidence
provenance and a record hash. It is not a provider response, is never linked as
an osu! MP page, and cannot replace an already imported provider source. Only
reviewed and published snapshots enter public statistics, YumuRating or o!TR
inputs. This adds migration `0150_offline_match_provenance.sql` for the typed
archive-stats provenance columns; no historical archive is edited and no
statistics are published by the development change.
