# Background player analytics (#916)

The same background job computes the cross-season performance (MRA v4), team,
career and beatmap leaderboards, then the dominance graph. Player pages read one player's
saved MRA. Ranking pages and their public API resources read saved results and show
a pending state when a current snapshot is unavailable. The dominance page reads
only a saved graph for all seasons or the selected season.

## MRA v4 guidance by scoring mode

For scored games, the career leaderboard converts each counted ScoreV1 score
to `700000 * min(combo, maxCombo) / maxCombo + 300000 * accuracy^8`. The
guidance is the mean of those per-score values, and each score is compared with
that mean. Stored ScoreV1 totals are not used, because their scale differs from
the projection. EZ scores use the edition EZ multiplier, defaulting to 1.5 when
the edition has no setting. No other mod bonus is applied.

Score v2 games (S5 and S11 results are recorded this way) use the stored
Score v2 totals instead. The guidance is the map's average counted total,
and each stored total is compared with that mean. A stored total normally
already includes the edition multiplier; when the effective multiplier differs
from the stored one, it is rescaled once so the multiplier is not applied
twice. Scores whose raw MP total is below the counted-score floor are excluded,
so lobby occupants and quits cannot lower the guidance. A Score v2 map can be
rated without the static maximum-combo asset.

## Team leaderboard

Migration `0172_team_ranking_snapshot.sql` lets the worker save a team snapshot
for `/ranking/team`. Each published team with a recorded result has a separate
row for its edition. The worker reads released archive statistics and approved
live results. It uses the recorded winner for each fixture and map, including
when a map lacks rating inputs. Draws count as appearances. Both win rates
divide wins by decided outcomes. Accuracy and combo each average the available
counted scores in a fixture first, then weight each fixture with data equally.

For each map, divide each side's mean counted score value by the shared v4
guidance. ScoreV1 values are the per-score combo/accuracy projections; ScoreV2
values are the stored totals. The resulting single sample per side feeds the
usual [MRA v4](yumu-rating.md) calculation across teams. Missing guidance
contributes no rating sample.
The worker stores the public roster with the captain first, then the
historically marked vice captain, then ascending draft tiers T1..Tn. An
unmarked member without a tier follows the drafted players. The page reads
current cached member avatars and the captain's cover when serving the snapshot.
Roster avatars preview the player's card on hover or tap and link to the
edition-free `/players/{osuId}` profile route.
Teams are also classified as single players using the v1 ERA/DRA category
(midranked among teams, without RWS); the page uses that category's colour for
the MRA box in both views. A separate Rank column shows the final season
placement (champion/runner-up/third as 1/2/3, otherwise an exact or banded
placement). Teams whose season is unfinished or whose placement cannot be
derived show 0 and sort below teams with a placement. A team without a
computable MRA displays `0` on the unrated (UN) class background, matching the
player leaderboard's zero-value presentation.

## Consistency and retained data

Migration `0081_background_player_leaderboards.sql` adds immutable typed result
versions and player rows, indexed by source identity and generation/player UID.
Archive/statistics JSONB, revisions, approvals and publication flags are retained.
Migration `0096_background_career_beatmap_rankings.sql` adds immutable snapshots
for career totals and beatmap statistics, including fitted difficulty. The career
snapshot uses the performance leaderboard's player population and reads saved
player names, pp and artwork at request time. Published mappools contribute
beatmaps even when their season has no published match statistics.

Each read checks public configuration hashes, revisions/order, MP digest sidecars,
score/class/MRA policies, minimum score, maximum-combo asset and projector version.
No MP JSONB is transferred for this check. Unversioned edits, withdrawals, hidden
editions and policy changes invalidate results immediately. Prior result versions
remain stored but cannot be requested by generation through the public API.
Career freshness also tracks live published rosters, fixtures and approved
results. Beatmap freshness tracks live published pool metadata and the fitted
difficulty policy. The worker shares published match statistics across the four
projections and checks whether each ranking needs a new snapshot.

The worker skips unchanged inputs. A PostgreSQL advisory transaction lock prevents
overlapping jobs. Projection runs on a separate read-only repeatable snapshot; a
final manifest comparison rejects work superseded by concurrent changes. The
rankings written by a run commit together. Performance rows retain their exact
roundtrip verification, and the team, career and beatmap payloads are schema validated.
Failures preserve existing evidence. A still-current result remains usable; an
invalidated result stays pending. Web reads never fill the cache. Bump
`PLAYER_LEADERBOARD_PROJECTOR` or the corresponding policy in
`ranking-snapshot-cache.ts` when projection semantics change.

## Dominance snapshots

Migration `0149_dominance_snapshots.sql` adds `dominance_snapshots`. Each source
version stores one graph for all public seasons (`scope = ''`) and one per public
season slug. The saved reader returns the newest schema-valid, nonempty graph for
the selected scope, regardless of source freshness. Empty or malformed newer
snapshots do not hide an older usable graph. Invalid season selection remains a
404. If no usable snapshot exists, the ordinary local page immediately attempts
one scoped rebuild and rereads the committed snapshot. It does not retry in a
loop; failure, incomplete sources or a busy worker leave the pending empty graph.
Developer/API reads, inherited read-only transactions and remote frontends never
start this calculation or write snapshots.

The source includes the existing performance/career manifests, accepted directory
identities, coach/captain metadata, published current names, saved profiles and BP
estimates. Approved live import IDs/fingerprints, normalized game data and result
game claims are included too. Large saved payloads are hashed row by row inside
PostgreSQL; only digests reach the web process. These changes mark generations as
outdated for the background worker, but no longer remove usable saved graphs from
the page. As explicitly requested, stale snapshots may retain historical identities
or relationships after withdrawal or publication changes, including in all-season
graphs. They remain visible until a newer populated graph is saved; an empty new
version does not suppress older populated versions. Bump `DOMINANCE_PROJECTOR`
when graph, relationship or pp selection rules change.

The existing refresh script/timer also refreshes dominance and reports a separate
`dominance` status. Both workers use the same advisory transaction lock, preventing
overlapping expensive projections across processes. The dominance worker calculates
scopes serially, validates each graph, rechecks the source and commits its scopes
atomically. A read/projection failure rolls back this worker; a source change
returns `superseded`. The earlier leaderboard transaction can already have committed.
Unchanged scopes are skipped. `--apply --rebuild` replaces invalid graphs with new
versions; prior snapshots remain retained, as with the other saved rankings.
Request-time population uses the same advisory lock and source recheck, rebuilds
only the selected scope (including already-saved empty generations), and checks
again under the lock whether another request has already populated it. It reads
fresh local source models rather than reusing the page's React-cached directory
or season list.

After an approved migration, run the existing `db:refresh-player-leaderboard`
command below once with `--apply` to warm the cache. A cold local dominance page
can also attempt to populate its selected scope on demand. Runtime permissions
must include SELECT/INSERT on
`dominance_snapshots`. The existing service's five-minute budget includes both
workers; operators should check count-only status and job duration after activation.
No production timing or memory measurement is implied by this implementation.

Read contract **1.56.0** adds `/api/v1/statistics/dominance?edition=<slug>`.
Remote frontends read this saved resource without a local database. Earlier
backends show unavailable data until upgraded; they never trigger remote archive
fan-out to reconstruct the graph.

## Preview and first calculation

Use a reviewed release after the normal backed-up migration/deployment. Runtime
database access needs SELECT/INSERT on the derived tables through the existing
approved role setup, including `ranking_snapshots`. The calculation works with
saved metadata. If the existing osu! client credentials are configured, the job
can also resolve missing beatmap cover IDs. A cover may remain unavailable until
a subsequent source change or an explicit rebuild.

```sh
sudo -u oclr -H bash <<'SH'
set -eu
cd /opt/oclr/current
set -a
. /etc/oclr/runtime.env
set +a
export NODE_ENV=production
npm run db:refresh-player-leaderboard -- --dry-run
npm run db:refresh-player-leaderboard -- --apply
SH
```

No arguments also previews without writing. Count-only statuses are `pending`,
`current`, `updated`, `busy` and `superseded`. The output includes separate
team, career, beatmap and dominance statuses. `--apply --rebuild` recomputes all rankings
and dominance scopes while retaining prior versions. Missing source digests fail closed;
use the reviewed archive-normalization workflow to repair metadata. Diagnostics
never print driver SQL, connection strings or raw sources.

## Best-score (BP) pp cache

Migration `0130_player_best_scores.sql` adds `player_best_score_cache`. Pages use
the saved estimate only when osu! reports no usable pp for an unranked account;
the public read API does not expose it, and it never replaces a published pp.
Each row keeps the normalized top 100 osu!standard scores, the saved play count,
the weighted base pp, the playcount bonus and an estimated `derived_pp`.

```sh
npm run db:refresh-player-best-scores -- --dry-run
npm run db:refresh-player-best-scores -- --apply
```

The command targets the publication-checked public player population (accepted
registrations and published archive rosters), paces requests at one per second,
holds a PostgreSQL advisory lock, and skips rows whose `retry_at` is still in
the future. The existing `oclr.service` daily scheduler runs
`npm run db:refresh-player-best-scores -- --apply` at 12:00 Asia/Taipei after
the SIP, o!TR and ETX jobs; the same one-attempt-per-UTC-day state applies. The official osu! API `/users/{id}/scores/best` is used
first; the public profile score endpoint is a fallback for accounts outside the
current ranked population. A successful refresh sets the next Taipei day as its
retry time; failures keep the previous saved list and retry after five minutes.

The estimate follows osu!'s total formula: the provider's weighted top-100 pp
sum plus an approximate bonus of `416.6667 * (1 - 0.9994^playCount)`. On current
ranked profiles the calculated value is typically within about 0.5% of the
published total; osu! recalculates its stored total and per-score pp at
different times, so this is not an exact copy. The interface labels an estimate
with a `?` marker wherever it appears next to osu! pp. A missing play count
leaves `derived_pp` null rather than adding a guessed bonus.

## Rocky systemd timer

Review the [service](systemd/oclr-leaderboard.service) and
[timer](systemd/oclr-leaderboard.timer) for the intended host's Node.js 24 path,
installation directory and runtime environment. Keep installed definitions
root-owned; application updates do not replace them. Installing/enabling this
timer is an explicit operator action, not a side effect of merging or serving pages.

From a trusted reviewed installer checkout, after migration and first calculation:

```sh
sudo install -o root -g root -m 0644 docs/systemd/oclr-leaderboard.service /etc/systemd/system/oclr-leaderboard.service
sudo install -o root -g root -m 0644 docs/systemd/oclr-leaderboard.timer /etc/systemd/system/oclr-leaderboard.timer
sudo systemd-analyze verify /etc/systemd/system/oclr-leaderboard.service /etc/systemd/system/oclr-leaderboard.timer
sudo systemctl daemon-reload
sudo systemctl enable --now oclr-leaderboard.timer
sudo systemctl list-timers oclr-leaderboard.timer
sudo journalctl -u oclr-leaderboard.service -n 20 --no-pager
```

The timer checks every minute with a small randomized delay. Active work is not
restarted by another activation; see the primary [systemd timer documentation](https://www.freedesktop.org/software/systemd/man/latest/systemd.timer.html).
Only changed inputs incur calculation. The job runs as `oclr` with lower CPU
priority, private temporary storage and a five-minute limit. Stopping the timer
stops future checks; readers continue requiring current results. Do not
down-migrate a serving database. macOS tests do not establish Linux/systemd or
production activation acceptance.

## Verify the ranking page after activation (#917)

Check `/api/health` for the intended release, then read the performance, team,
career and beatmap pages and `/api/v1/rankings/{players,teams,career,beatmap}` anonymously.
Verify `state: "ready"`, expected counts and a calculation timestamp after the
first job, then confirm repeat reads use the same generation until sources
change. If results remain pending, inspect the worker's count-only diagnostics
and timer journal.

The #917 checks compared the complete saved leaderboard with the original
request path using an isolated synthetic benchmark. Use the
[worker baseline](worker-performance-baseline.md) to measure background
leaderboard work independently of production HTTP requests.

## Saved-read compatibility and validation

Contract **1.24.0** adds anonymous/read-only `GET /api/v1/rankings/players` and
`GET /api/v1/players/{osuId}/mra`, exposing readiness/calculation time without
starting the job. Current remote frontends use saved resources; older v1 backends
retain the prior public-score compatibility calculation until upgraded. A remote
frontend needs no local DB. Contract **1.35.0** adds `GET /api/v1/rankings/career`
and `GET /api/v1/rankings/beatmap`. The career and beatmap pages show pending
with earlier backends. The worker requires an operator database for calculation and writes.
Contract **1.60.0** adds optional `eraIndex`, `draIndex` and `rwsIndex` to each
saved performance row for the class badge bars; earlier rows remain readable
without them.

All seasons share these readers and the job. Costly player profiles are no longer
automatically prefetched from directory/ranking/roster links; clicking and edition
switching remain available. Existing archive queries and individual map analysis
retain their compatible read paths.

Tests compare persisted metrics with the original projection; cover missing/current
reads without computation/writes, single-player lookup, fresh saved pp, source and
publication invalidation, concurrent workers, superseded work, failure retention,
immutable rows and remote/API access. See the PR for final combined checks and
synthetic measurements. Production deployment and timer activation are separate
operator work; new Chinese pending-state wording requires organizer review.
