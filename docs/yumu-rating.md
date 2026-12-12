# YumuRating

OCLR adapts the mathematical rating model from [yumu-bot](https://github.com/yumu-bot/yumu-bot/tree/8b52582efaa621eec26e6ce9151924435c96a3d4), pinned commit `8b52582efaa621eec26e6ce9151924435c96a3d4`, `MatchRating.kt` blob `585b6886c52f508a4cb07c1026796159b389aea9`. The upstream is Apache-2.0; its license is preserved in `LICENSES/yumu-bot-Apache-2.0.txt`. OCLR's TypeScript adaptation and deviations are described here and in the source header. No upstream NOTICE file exists at this pinned revision.

## Current policy `yumu-mra-v4`

Every current rating scope calculates MRA v4: the public fixture page
(`/tournaments/[edition]/matches/[fixtureId]`) uses only that fixture's approved
published games; rounds, the YumuRating Series, weekly awards and archive match
details aggregate their own approved game set and run the same v4 formula once
over that scope. No scope averages per-fixture ratings or mixes populations,
and no career or season aggregate leaks into a single fixture.

For each game, ScoreV2 scores use the stored total as their compared value,
while other modes use `700000 * min(combo, maxCombo) / maxCombo + 300000 *
accuracy^8`. The map guidance is the mean of those counted values; stored
ScoreV1 totals are never compared directly. Scores below the counted-score
floor or without usable accuracy/combo are omitted.
`RRA = score_value_i / map_guidance`; `TRA_i` is the sum of the player's RRA,
`ARA_i` its mean, and `SRA_i = ARA_i * N / sum(ARA)`. The final score is
`ERA = (SRA - min(SRA) * s) / (1 - min(SRA) * s)`, with upstream's `s`, and
`DRA = sqrt(TRA_i) * N / sum(sqrt(TRA))`, then
**`MRA_i = ((sqrt(5)-1)/2) * ERA_i + (1 - (sqrt(5)-1)/2) * DRA_i`**
(`0.6180339887 : 0.3819660113`). The square-root DRA stops high-volume
totals from dominating. EZ uses the edition multiplier, defaulting to 1.5 when
unset. Non-ScoreV2 maps without a verified maximum combo are skipped.

## Legacy policy `yumu-mra-v1`

`yumu-mra-v1` remains readable for stored award releases and older read
clients, but no current calculation path calls it. The formula below documents
those historical values only.

Only approved and published result revision pointers are read, never the latest import or pending correction. The adapter verifies game claims, scoring mode, source fingerprint, round and ordered fixture-team attribution. Effective score follows the approved failed-score policy. Games excluded by the reviewed proposal never enter the rating. A fixture's approved source may contain games from completed MP source histories; game ID, not room count or beatmap ID, defines a sample. A later legitimate play of the same beatmap is retained.

Edition settings can apply the explicit `ez-score-v1` statistics policy (#844):
recorded EZ scores use raw MP score × the saved multiplier, rounded to a whole
number. It applies once before fixture/round/weekly aggregation and preserves
reviewed zero contributions and approved winning teams. Saving the setting
recalculates derived reports; their evidence includes the multiplier and policy.
Published award snapshots retain their existing review/republication boundary.
See [EZ statistics configuration](tournament-management.md#ez-statistics-score-multiplier-844).

For game g, n_g is the number of observed, attributed scores (including valid zero scores), S_g their effective-score sum. For player i:

- `RRA_ig = score_ig * n_g / S_g`.
- `TMG_i = sum(RRA_ig)`; `AMG_i = TMG_i / appearances_i`.
- `A = mean(AMG_i)` over the union of actually scoring players; `MQ_i = AMG_i / A`.
- `s = 0` for N <= 2, otherwise `2 / (1 + exp(0.5 - 0.25*N)) - 1`.
- `ERA_i = (MQ_i - min(MQ)*s) / (1 - min(MQ)*s)`.
- `DRA_i = TMG_i * N / total_score_record_count`.
- **`MRA_i = 0.7*ERA_i + 0.3*DRA_i`**, higher first.
- Per-game RWS is the player's score divided by their winning team's total, only for an approved winning team; losing teams and tied games contribute zero. Player RWS is the mean over actual appearances.

These 70/30 weights and score-only RRA apply only to historical `yumu-mra-v1` release values.

Computations use JavaScript binary64 in ascending game ID / player ID order; published metrics round to nearest 9 decimals (nonnegative half up). Rank comparisons use these metrics. Equal MRA retains competition rank ties; UID only orders display rows. Percentile inputs use average tied positions divided by N-1 (0 is best, 1 worst); RWS is ordered by RWS then DRA as upstream does. A single player's percentile inputs are null, and small comparison populations are placed in the unrated class. These are relative population measures, not globally comparable skill scores.

To avoid cancellation for large N, the ERA implementation uses the complementary scaling factor. Its continuous equal-population limit is ERA=1 when the complement underflows. Invalid/unsafe scores, zero-sum games, conflicting duplicate game identities, unresolved teams or missing sources mark the report unavailable; no fabricated metric or partial official table is emitted. Valid zero scores still count as appearances and contribute RRA=0, unlike upstream's zero-score skip. No upstream low-score deletion, same-BID deduplication, skip/ignore or implicit EZ multiplier is reapplied to approved scores; only the explicit edition statistics policy above adjusts EZ scores.

**Ratings never use SR.** No weight option or provider SR lookup exists. Beatmap metadata updates cannot alter scores. Ratings are derived from immutable approved result inputs and the named policy; source revision/fingerprint evidence accompanies them. Reapproving a correction changes the derived report only after the existing result review/publication transaction. No second score store or rating-specific mutation is introduced. Public projection runs within one repeatable-read snapshot, reuses fixture/progression/team publication checks and withholds a report if any scoring identity is not public. Admin reads remain edition-scoped.

## Rounds and weekly awards (#193)

`SeriesRating.kt` blob `091791e0d5c315f176a45a58c659b8932e3fc0a8` at the same pinned upstream commit is the reference. Each edition/stage/round is reaggregated from its approved raw games and player union through the MRA v4 formula; group-scoped tables use only fixtures between published group members. This is not an average of fixture MRA or class labels. Coverage counts describe published fixtures; an unpublished fixture or private scoring identity prevents a complete-round claim. Missing or invalid games withhold numeric standings. Admin previews reuse the same engine, with private authorization and full coverage awareness.

Yumu weekly publication is blocked while scheduled, non-cancelled fixtures in that week lack approved published game data; an incomplete round cannot silently produce final weekly winners.

Weekly awards keep the configured calendar (start inclusive, end exclusive) and whole-fixture scheduled-time assignment. A week may contain multiple rounds; all its raw games are aggregated and rated with MRA v4 together. Round membership, guidance inputs and approval fingerprints are captured in new-policy reports, so corrections and moves invalidate affected reports and following-week MIP. Weekly and round MRA need not be numerically equal because populations differ. MIP uses absolute adjacent-week MRA gain with the same policy, with a warning that population normalization can itself influence changes. It remains a relative tournament metric, not proof of absolute skill improvement.

Migration `0034_yumu_award_policy.sql` adds one policy column with a **legacy default** for already-existing configuration rows. It does not change old reports or publish winners. New workspaces now use `yumu-mra-v4`; Admin deliberately saves the selected policy and reviews before publishing. Stored `yumu-mra-v1` settings are read as v4 and persisted as v4 on the next deliberate save. Existing `relative-game-mean-v1` configurations remain available, and old releases retain their old policy/values. Changing policy marks affected current releases stale until deliberate republishing; every immutable historical row remains retained. Legacy report structure/source fingerprints are preserved. The source adapter is shared, not a second score store. MVP >=6, MIP >=5 in both adjacent weeks with positive gain, Rookie >=5 and draft Tier >=4 remain unchanged; Captain 0 and unknown Tier never qualify for Rookie. MRA and deltas display as rating numbers, never misleading percentages.

### Difficulty weighting decision

This release adopts **no SR weighting** in either fixture or series metrics. Single-fixture weighting is forbidden by organizer instruction. Series weighting remains optional and is not enabled without a reviewed, versioned formula. Multiplying every score on one game by the same SR cancels exactly in RRA. Weighting its later contribution would change the map mixture instead: a 4-star game with RRA=2 and an 8-star game with RRA=0.5 has unweighted AMG=1.25 but an SR-weighted mean `(4*2+8*0.5)/12=1`. Reversing which map is difficult yields 1.5 despite identical relative-score samples. This rewards/punishes map assignment as well as performance, and actual FM/variable-rate SR is not always available. The neutral baseline therefore remains adopted; there is no hidden SR fallback, extra provider dependency or optional switch in this release. A future approved SeriesRating policy must specify actual Mods, weighting step/caps, missing-SR behavior and comparative samples before publication.

## Season statistics (#400)

The **YumuRating Series** tab on `/tournaments/[edition]/statistics` runs the same MRA v4 calculation over all eligible public games by default. Round and map select whole games for a new calculation. Team, player search and column sorting only change the display: the rank column is always the competition rank by MRA in the selected population.

For live competition the saved-read resource `publicSeasonSeries` (`/tournaments/{edition}/statistics/series`) intersects the public fixture's game list and published revision with `approvedRatingGames` in one read-only repeatable-read transaction. A private scorer withholds that fixture. The public response carries the counted score, raw score, accuracy, combo, mods, judgement-derived play grade, scoring mode and edition EZ multiplier needed for guidance; it still omits review evidence, hit counts and private labels. For archives the tab consumes the same edition-wide `publicArchiveStatistics` release as the other tables, without fixture detail requests. Its score is already adjusted; its recorded winner (absent for a tie) is not recomputed from adjusted or surviving player scores. Older summaries without fixture sides require exactly two identifiable public teams across that fixture's released plays. Neither reader needs an import, provider lookup or persisted season ranking. The remote development snapshot cache does not retain either statistics input.

Series and match details calculate grades from the same reviewed MP judgements
and mods. For osu!standard `legacy_match_score` rows with recorded hits, osu!
omits zero counts, including zero misses. Both views restore those zeroes on
read. Approved supplemental scores use their reviewed hit counts. Missing
judgements on other sources stay unknown.

The general live statistics tables request `statistics=1` on this resource.
They use the same public game and identity checks before applying any
Series-specific rating requirements. They display the statistics score computed from reviewed results,
including zero scores, and use stable round and team IDs for filtering. General live scores are
read on request so result withdrawal is reflected on the next read.

Copies are compared before filtering: one actual game ID, one effective score per osu! UID. Conflicting attribution, score sets, winners or scope exclude that game everywhere. A replay with a new game ID counts. Missing, incomparable and all-zero games contribute no appearances; an observed zero in a rateable game still counts. Preview rows and administrative series points are not games. Coverage compares fully rated fixtures with the **public fixtures in the round scope**, before any map filter. Game and appearance counts describe the actual selected sample. Player attendance divides counted appearances by the distinct eligible games played by any team the player represented in that scope. A partial Series is descriptive of that sample, not an official full-season result or a change to match ratings or awards.

## Player evaluation (#194)

`PlayerClass.kt` blob `bcb59f0eae39c29d0909a0b0d286e50526a38e25` at upstream
`31b3320f9` defines 11 ERA/DRA base categories and 33 RWS-refined V2 classes.
OCLR adds one unrated category, `UN`/`UNK` (默默无闻), for any player whose
class cannot be calculated: no recorded appearance, fewer than three comparable
players, or a missing rank index such as RWS for a player who never appeared on
a winning team. The rating formulas above remain pinned to
`8b52582efaa621eec26e6ce9151924435c96a3d4`; this file was re-synchronized to the
later upstream revision that renamed five categories and added colours. OCLR
preserves codes, strict `<` fraction boundaries and the base-category
relationship. Classification version is `yumu-player-class-v2-oclr-v1`. Full
code-to-name translations are in the interface catalogs under
`player_class_CODE`, avoiding collisions with generic interface labels such as
“Support” or “Ordinary”. The Chinese labels follow upstream terminology; the
labels and explanations are submitted for organizer review, not asserted to be
approved.

Upstream also attaches one solid identity colour and one two-stop gradient to
each category; every refinement inherits its base category. The unrated
category uses white (`#FFFFFF`) with a `#FFFFFF` to `#CCCCCC` gradient. The
gradient keeps the lighter stop first in all 12 groups (verified by
`tests/unit/player-class.test.ts`), so rank-card bands run light at the top to
dark at the bottom. Earlier codes (`WF`, `GE`, `GU`, `SG`, `FU`, `SGE`, `NAS`,
`FIG`, `SIN`, `ANI`, `MNI`, `LCS`, `QAP`, `BGN`, `LSS`, `LSP`, `BDT`) remain
readable: cached leaderboard generations and immutable published award releases
are translated at read time with `storedPlayerClass`, without rewriting stored
evidence or changing a classification.

ERA, DRA and RWS **rank indices**, not raw ratings, are classified. The midrank convention documented above makes equal performances receive equal inputs independently of UID or iteration order. Values must be finite in [0,1]. Players with no appearance, a comparison group smaller than three or an incomplete index set carry the unrated class, so the interface no longer shows an unclassified row; malformed numeric inputs still produce no class. Zero is the best relative rank; a class is contextual and has no total ordinal ordering. The public table includes the label, base code and an expandable explanation with the exact three indices and classification policy. Players without a calculable class carry `UN`/`UNK`; their explanation states that no comparison exists and omits the indices. Badges mark the category with its solid upstream colour, while rank-card bands use the two-stop gradient and keep text on MainSheet foreground and contrast tokens. Labels remain understandable without colour in every appearance and brightness mode.

Classification is derived afresh for each fixture/round or week using its own population. It never changes MRA, the source score, draft Tier, Captain status or awards eligibility. New-policy award snapshots record the classification version and percentile inputs/population; legacy award reports remain untouched. Public round rating reports appear on the tournament statistics page and inside the staff awards reference drawer. Public/private projections and correction handling are inherited from #192/#193; classification adds no independent write endpoint or audit-reason form.
