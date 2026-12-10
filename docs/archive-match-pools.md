# Historical match-to-pool links (#242)

The schedule adapter previously hardcoded every pool to `—`. It now renders the pool name and an edition-scoped link. Imports may provide an optional `poolId`; schema validation rejects references to pools outside that archive. Explicit `null` means no confirmed relationship.

The source-specific supplement recognizes the exact organizer-provided workbook URL and the recorded stage. S8 and S9 group stages share GS, with SF/F/GF aliases matching their independent pools. S10 SF/Finals/GF match the source pool stages. Saved explicit pool links take precedence.

S10's two group-stage pools were verified on 2026-10-25 by retrieving all public MP event pages (Accept: application/json, before/limit pagination) for the 20 recorded group matches. Only completed games with score records were considered. Shared beatmap 5015365 cannot distinguish pools and is excluded from the exclusive-map comparison. Each match has at least five distinct played maps exclusive to one pool and zero exclusive maps from the other. Unmatched maps, including potential warmups, are not evidence for either pool. Match 1–5 and 11–15 use GS1; 6–10 and 16–20 use GS2. `src/content/s10-match-pools.json` retains only match URL, game/beatmap IDs and aggregate verification counts, with no user objects or individual scores. Runtime lookup requires the exact workbook, match ID and MP URL; no live requests run during rendering.

On 2026-11-26, a read-only audit checked all 21 S7 rooms on osu!, including 30 event pages. The 174 released games and 1,384 plays matched the original multiplayer records by room, game and BID. All 218 completed osu!standard games with scores were checked, and none used a BID in the 47 published pool entries. S7 schedule links now require an explicit archive assignment. A released review that allows unlisted games needs a listed pick or an explicit archive assignment before its pool contributes to pick and ban coverage. [S7 public configuration](https://oclr.org/api/v1/tournaments/s7/configuration) · [S7 released results](https://oclr.org/api/v1/tournaments/s7/statistics)

No production import or data mutation is performed by this change.
