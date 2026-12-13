# Published match details (#283)

Both ordinary fixture pages and historical match pages render saved records only.
The shared projection is `src/lib/match-details-model.ts`; it never fetches osu!
or writes business data. No migration or automatic production backfill is needed.
The public match view reads omitted judgement counts as zero for osu!standard
`legacy_match_score` rows with recorded hit data, matching osu!'s sparse format.
Unavailable fields retain their missing-value label.
Saved missing-mod validation flags project to `modsKnown: false`, rather than
mislabeling unavailable game/player mods as NM.

## Source → review → public display

| Saved source                                                            | Approved selection / transformation                                                                 | Public display                                                                                     |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Ordinary `match_imports` + `match_games`                                | Exact `publishedRevision`, approved revision/import fingerprint; published fixture and team lineage | Source MP link, partial-source warning when needed; game ID preserves repeated maps                |
| Historical `historical_statistics.published`                            | All fixture MP sources, matching archive key, whole-fixture reconciliation                          | All approved rooms; immutable snapshot fingerprints remain in saved evidence, outside the match UI |
| Game beatmap ID, artist/title/difficulty                                | Literal saved metadata                                                                              | Beatmap link and identity; no slot-derived mods                                                    |
| Game start/end, mode, team type, scoring type, mods                     | No inferred times or rules                                                                          | Recorded timestamps in edition timezone; absent values labelled                                    |
| Score osu ID, total, accuracy, combo, hits, mods, pass, lobby team/slot | Public identities only; reviewed roster/substitution mapping                                        | Player/team links, 300/100/50/miss, actual score and reviewed contribution                         |
| `providerFields.score`, `legacy_total_score`, `total_score`             | Explicit numeric allowlist                                                                          | Expandable additional score values; no generic provider payload                                    |
| Included game decisions / historical included IDs                       | Excluded games retained as source evidence                                                          | Included/excluded labels; no internal reason or substitution note                                  |
| Failed score policy                                                     | Ordinary approved policy; historical retained raw scores                                            | Separate original and effective values, never overwrite the actual score                           |
| Historical score exclusions / roster-team override                      | Published review snapshot                                                                           | Excluded public player scores do not contribute; private/non-roster identities withheld            |
| Official series score / technical adjudication                          | Existing official result remains authoritative                                                      | Official scoreboard separate from retained-game wins; administrative points create no scores       |
| Effective approved games                                                | Single-fixture `calculateMraV4` via `matchRatingSnapshotV4`; no SR                                  | MRA v4/ERA/DRA/RWS/appearances; invalid data has no substituted zero rating                         |

Raw events, provider warnings, reviewer reasons, private evidence and unapproved
revisions are not public DTO fields. A null score is not zero. Excluded effective
scores are not applicable. Incomplete/private raw totals remain unknown.

Historical review now rejects duplicate game IDs, rather than every repeated
beatmap ID. Reviewers still explicitly select valid games, and existing eligibility,
MP coverage, uniqueness, technical adjudication and series reconciliation checks
remain required. Merely importing a replay does not include it.

An MP-reviewed result uses its approved import. A referee-recorded result publishes
the referee's series and map outcomes alongside the MP selected at submission.
If there was no selected import, the public page uses the room bound to the
fixture at submission and its latest saved snapshot at that time. A bound room
with no saved games still has a public link. Subsequent imports and room changes
do not change the published revision. The MP section shows the recorded games
and player scores. Only reviewed contributions count toward results and ratings.
Historical fixtures can publish several reviewed rooms together.
The referee outcome list shows the full slot and song title from the fixture's
released mappool. Saved MP metadata can supply a title for an unlisted map.

## Match-page presentation (#377)

The shared ordinary/historical match view leads with played maps and Match Rating.
It removes the fixed series-result explanation, failed-score policy paragraphs,
missing-value glossary, source revision/fingerprint text, rating formula, policy
code, comparison-group disclaimer and calculation-source disclosure. The nested
YumuRating heading and its extra section spacing are also removed on match pages.
The [rating reference](yumu-rating.md) retains the methodology. The match page
uses the single-fixture v4 page policy over only its own approved games; round
reports and the Admin rating workspace retain the full `PlayerRatings`
presentation.

Actual and reviewed scores/totals keep their separate labels. Only relevant
conditions add short local notices: technical adjudication, partial MP sources,
reviewed team mapping, incomplete public player data and failed scores actually
changed to zero. Excluded maps and scores keep their status and recorded values;
missing values remain unknown and a recorded zero remains zero. No new generic
explanation panel replaces the removed text. Additional provider score values
and user-opened player evaluations remain available as actual data/detail views.

This is a rendering change only. Saved snapshots, source evidence, API fields,
rating/scoring calculations and publication/authorization checks are unchanged.
New Chinese status wording requires organizer review before acceptance.

## Consistency and delivery

The map result card leads with reviewed team totals and the winner or tie.
The raw MP totals, settings, timestamps and game identifiers remain available in
the expandable game details. Both ordinary and historical seasons use this card.
Each game links to its published pool slot when the exact beatmap ID has one
unambiguous match. Historical details use the pool selected in that MP review.
Ordinary details verify the approved pool snapshot against the still-published
entry before linking to it. Unlisted maps and older saved results without a
matching slot retain the osu! beatmap link.

Ordinary details, official result and rating are read in one repeatable-read,
read-only transaction. Historical archive identity, published snapshots, score
projection and rating use one such transaction; the page also checks its archive
key before rendering details. Withdrawal or archive changes withhold stale details.
New drafts do not change the released snapshot. Historical rating evidence uses
published snapshot fingerprints, not the mutable draft row version.

Referee-recorded results keep the approved series and map winners as the official
result. Their map cards also show team totals summed from the saved MP player
scores, labelled as inferred, and the timeline uses the referee map winners with
the same recorded margin. These totals are inferred display data; they do not
mark games as reviewed, contribute to ratings or replace the referee outcome.

Read API 1.2.0 adds the DTOs to `publicFixture` and `publicArchiveStatistics` and
regenerates the shared contracts/OpenAPI. Historical detail reads use the optional
`fixtureId` filter; unfiltered edition statistics omit match detail payloads to
avoid duplicating every game and rating in season-wide responses. The frontend requires 1.2.0+ within v1;
update the separately managed backend before using these fields remotely.

## Acceptance evidence

Automated fixtures are synthetic, including the historical S10-shaped case.
They are not evidence that live S10 match-2 has been reimported, reviewed or
published. Actual organizer verification of that fixture and the new Chinese
wording remains separate. No production data, grants, credentials or deployment
is changed by this implementation.

### Read-only live source check — 2026-10-26 (Asia/Taipei)

The existing anonymous [S10 statistics API](https://oclr.org/api/v1/tournaments/s10/statistics)
returned HTTP 200. Its published `match-2` projection has official score 6:2,
`technicalAdjudication: false`, MP 117474217, eight game IDs, 64 score rows and
16 distinct players. Grouping the retained actual scores by game/team reproduces
six wins for team-d and two for team-h. All 64 rows have score, accuracy, combo,
pass/fail and a hits object. In the projection checked at the time, 60 rows had
a recorded `meh` count and 59 had a recorded `miss` count.

An offline, read-only call to the existing `yumu-mra-v1` core using those public
retained rows reports eight games, 64 appearances and 16 players, no issues and
finite MRA/ERA/DRA/RWS values. This checks the available public source, not a
new production publication or acceptance of the undeployed page. No live records
were imported into synthetic fixtures. The current server rejects the new
`fixtureId` query (HTTP 400), confirming that backend rollout is still needed.

### Local verification

Verification uses Node 24.22.1 and isolated PostgreSQL 17 test databases. Lint,
TypeScript, production build, i18n extraction/checks and production dependency
audit pass (zero reported vulnerabilities). A clean review build excludes local
environment files.

The full unit/integration run initially reported 1,161 passing tests and three
failures (the previous blanket replay rule, literal provider labels, and generated
coverage drift). These were corrected; the affected seven files subsequently
passed 37 tests, with all six projection tests and four i18n tests passing after the timestamp
ordering and missing-Mods checks were added.

The six desktop/mobile detail and player-evaluation browser tests pass. The four
detail cases also pass again after the final missing-Mods correction.
Historical screenshots cover all 36 locale × appearance × brightness × viewport
combinations, plus ordinary fixture screenshots. Axe, keyboard focus, retained
scores, withdrawal, literal names, team-column width, real `clientWidth` overflow
and mobile evaluation clicks are asserted. The Grid containers explicitly allow
wide tables to shrink into their local scrolling regions; the layout viewport
must not grow to the table's minimum width.

The complete browser sweep and commit-specific CI status are reported on
[#283](https://github.com/OCLR-dev/OCLR-website/issues/283). Local Firefox fails
before page loading with “Could not find profile folder”, including with a fresh
isolated download; do not interpret that environment failure as a Firefox pass.
