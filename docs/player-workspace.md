# Player workspace (#671)

The Chinese interface name is **選手專區** (`zh-Hant`) / **选手专区** (`zh-Hans`),
shared by dashboard entries, navigation, page eyebrows and access notices.

Accepted players and appointed captains can use the **Player workspace**.
Private tournament pages have a separate sidebar
section for **Practice sheet** and **Season timetable**. Captains also retain
their Captain workspace section. Navigation visibility is optional; each page,
API read and command rechecks the current edition, identity and saved eligibility.
Staff roles alone do not grant access to personal workspace data.
The dashboard links each eligible registration card directly to that
edition's practice sheet. This entry is hidden for archived/unpublished editions,
ineligible applicants and delegated remote sessions.
The header dashboard menu also offers the practice sheet to eligible players
and the team page to appointed captains. Each shortcut prefers the edition
shown on the current tournament page. Otherwise it uses an eligible live,
upcoming, or completed edition in that order and displays the destination's name.

## Captain Ban/Pick workbench

Appointed captains can open **Ban/Pick workbench** from **My team** or the
captain sidebar. Select a published matchup to load its linked, published
mappool, or choose another published pool in the same edition. Captains can
mark each slot **Ban** or **Pick**, write notes beside individual maps, and
save an overall plan. Open a map’s **Starting lineup** to select team members
and set EX. Turning on EX clears the captain and Tier 1 from that map’s lineup
and keeps the other selected players. Close the editor to see the chosen names
beside the map. Marking a map **Ban** closes and disables its lineup.
Switching back to **Pick** or **Unmarked** restores access to the same players
and EX setting. The **Save strategy** button saves lineups, EX and notes together.
Each team has its own private plan for each fixture,
opponent and pool. Changing the Mod filter keeps edits for the other maps.

## Practice sheet

`/tournaments/[edition]/player/practice` automatically selects the most recently
published mappool, with tabs for other published pools and each available Mod.
Changing Mod keeps each map's inputs and save progress. Changing pools asks
before discarding pending changes. Hidden pools and historical archives are unavailable.
Each map has optional practice scores, an optional **Feel** score from 1 to 10,
and a compact, vertically resizable comment field (up to
2,000 characters). Select your record card to edit these fields in a dialog.
Select a teammate's card to view the saved record. Each FM map has three tabs with independently saved
mod combinations, scores, Feel and comments. Defaults are HD, HR and NM, with
HD+HR, EZ and HD+EZ also available. Earlier FM records remain in the first tab with
their combination unset. Edits continue saving when switching tabs, and the
comparison updates the recommended lineup after a save. Changing a tab's Mod keeps
its Solo scores under their original Mods and asks before clearing entered Team scores.
If the legacy score and all 100 extra attempt slots are filled, remove an attempt to
make room for the legacy score before changing the Mod. Clearing an editable field saves
its empty value. The actor's column appears first beside the fixed map column,
including when saved roster order differs. Pool and Mod selectors use compact
underlined tabs, with a labelled reload control.
Changes save after 750 ms of inactivity. Each map sends one save at a time, and
players can keep typing while it is in progress. A failed save shows an error
beside the record in the table or dialog. If the outcome is unknown, the same
controls offer a retry.
Retrying first confirms the previous attempt with the same request key
so newer edits can save under the confirmed version. Inputs are retained on
failure. Reload the sheet to resolve a conflict with a changed map or record.

Players can paste an official osu! multiplayer link or match ID into **Import
from osu! match**. The sheet matches their osu! user ID, difficulty ID and
effective game/player mods against the selected published pool, including maps
hidden by the current Mod filter. Matching plays are saved once per game through
the same versioned editor. An import
preserves current Feel and comments and skips cells with pending edits or
a changed version. The result reports how many records were saved. The
lookup uses the site’s existing osu! API connection.

Team and Solo open the same scrollable editor. At the bottom, **Solo scores**
lists every attempt in the current variant. The **+** button accepts one or
more scores such as `88220 +HD`, and selecting an entry lets you edit it.
FM attempts can specify NM, HD, HR, HDHR, EZ or EZHD. A bare score uses the
selected Mod, and a fixed-Mod slot accepts its matching suffix. Summaries
use only attempts matching the selected Mod. Open a Solo attempt to remove it.
The original single score counts as one attempt, and each variant can retain up
to 100 additional attempts. Solo displays each attempt in a separate column
beside its summary.
Both views use the same layout and share the FM, feel and note controls.
Edit the Team average and highest score in its column. Solo shows the calculated
scores, which open the attempt editor when selected. Select the feel value
to open a slider from 1 to 10.
Select the note preview to edit it in a popover, or **Add record** to open the
Solo attempts and score entry form. Team scores
are saved independently of the Solo attempts.
Select **Use Solo scores** to fill both from the current map and Mod.
Team displays the Solo calculation until Team scores are first saved. Once
entered, Team scores stay editable and can be refreshed using the same button.
Team members can cast,
switch, or clear one Ban or Pick vote per map. Votes stay within the active
team and the map version used when voting.

Team view shows the maximum total from four distinct teammates' best scores.
The team average is the sum of the same lineup's individual averages when all
selected players have an average.
The `avg.` row appears above `best`, with equal-sized, right-aligned scores.
Score text uses a saturated red, green and blue scale anchored at 0, 500,000
and 1,000,000, with separate readable light and dark colors. Team totals use the same scale
relative to the lineup's full score. Teammate ranks include all recorded
scores for the active tab. Only the selected lineup has tinted cells, with
the strongest theme-color gradient on the first lineup position. FM
scores show their Mod alongside the number with the site's Mod colors.
FM requires one player on HD alone and a different player with HR in their
combination. EX previews three players and excludes the captain and Tier 1
using published draft tiers. The toggle is unavailable on TB. The sheet has
no fixture context, so EX is a lineup preview. Use the Team score header to
switch all eligible maps in the selected pool, including those hidden by a Mod filter.
Export Excel downloads the selected pool. Team includes the roster's practice
scores and a lineup worksheet, and Solo includes your personal scores.

Team records use a map-by-player comparison table with fixed map and player
headers. Each player header shows their avatar beside their name. The map identity
column reuses the official beatmapset cover as a subdued decorative background
behind the title and metadata.
Table headers, the map column, lineup highlights and borders follow the active
site appearance. The cover has no pointer targets or extra screen-reader text
and falls back to the themed surface when unavailable.
Scores, saved Feel and comments are visible together. Notes open a full-text
dialog and show a tooltip on hover. The toolbar can expand every note inline.
Feel, missing scores, and outdated map contexts are excluded from lineup totals.
Only the owner's record is editable. Read-only
workspaces retain the saved-value display. Rows with outdated teammate records
show the previous-context label and keep their old values in the record dialog.
Outdated own records remain available in a Previous map context disclosure beside
the fresh form. The table scrolls
horizontally with fixed map identity and player headers.

Map titles link directly to their official difficulty page. The slot badge and
Copy BID control share the identity toolbar. After copying the difficulty ID,
the icon becomes a check while the number remains visible. Copy reports success
or clipboard failure and retains a 44px touch target.
Long titles use a two-line preview and metadata one line with their literal full
text retained in the DOM/title. Normal desktop controls use 32px rows.

Star ratings were retired by organizer request in #731. Current practice
commands accept score/feel/comment and reject the retired rating field; read
projections omit it. The legacy nullable database column and existing private
audit history remain intact. Reading old records does not rewrite them; a later
owner save/delete clears the retired value, with the previous value retained in
the normal private before/after audit. Feel has separate nullable storage.
Migration `0156_practice_feel_scores.sql` converts `bad`, `normal` and `good`
to 1, 5 and 10, respectively, and keeps unset values empty. Old star ratings
are never converted into Feel. Older score/comment commands can still send the
former labels and retain their original retry payload hash. Omitted Feel preserves
the stored value. Current forms explicitly send NULL to clear it.
Deletion clears Feel together with score/comment in the same private audit.

Each player edits only their own record. Current active teammates can read each
other's records; an unassigned player can save and view their own records.
Sharing follows the current active roster and accepted registration/captain
appointment, including after roster or eligibility changes. Practice records
never appear in public mappool responses or competition results.

The practice API still accepts deletion from the owner. A deleted record
disappears from every teammate's next read. Migration `0071_practice_record_deletion.sql`
retains a deletion marker and monotonically increasing owner/entry version;
recreating a record cannot reset its version and allow stale pages to overwrite
it. Deletion and its private before/after audit commit together. The old ACC
column remains legacy storage, omitted from current commands and read models;
new saves and deletions clear it.

A record belongs to an edition, owner, pool entry and variant. The saved chart ID,
checksum, category and mod configuration identify its map context. A replacement
or relevant mod change marks the old record and requires a fresh context/version
before replacing it. Deleted entries retain private audit history and do not
silently transfer a score to a new slot.

FM policy changes affect only FM practice contexts (#798). Existing non-FM
hashes are verified using the current chart/mod identity and saved pool-setting
history, so deploying the corrected context calculation preserves valid older
scores. This read compatibility does not rewrite records or private audit history.

## Season timetable

`/tournaments/[edition]/player/availability` stores up to 200 dated time ranges
for the whole season, independently of teams and fixtures. The horizontal sheet
groups four real dates, Friday through the following Monday, with a shared half-hour axis and one
row per authorized player. Names stay visible during horizontal scrolling.
The initial view focuses the selected date and aligns the hour cells to complete
column boundaries. Only Friday, Saturday, Sunday and Monday are offered as date
shortcuts and grid days. Overview shows all four dates in that order, including
the following Monday across a calendar-week/month/year boundary. Dates chosen
on Tuesday through Thursday (including Today) locate the upcoming Friday.
Previous/next-week controls retain the selected weekday. Both modes keep all unsaved intervals in memory;
view changes do not alter the saved data. Date and previous/next-week controls
retain the full calendar date in context. Headers and player identities stay
visible during scrolling, and consecutive states form continuous bands.
Every half-hour column, time header and player row uses a fixed 44px size, for
both editable and read-only rows. Headers show complete `HH:mm` times with
tabular numerals; half-hours have lighter type and each hour ends at a stronger
grid line. The name column has its own fixed width and truncates long identities
without changing row height. Date bands, compact offset labels and alternating
empty-row surfaces separate the four sheets. Clock changes alter the number of
columns, never their size.
Midweek intervals saved by older pages remain in the saved-range list and in
subsequent save payloads. This is a display/editing scope change; stored UTC
instants, service validation and fixture Schedule retain their existing rules.

Date headings show the zone offset once; only ambiguous repeated hours repeat
the offset in the hour header. Local/UTC controls, compact undo/save and the state
legend stay near the grid. Supplemental access/keyboard help is available from
the Notes disclosure, which supports Escape. Unsaved status and failures remain
visible; a stale Saved message is hidden when a new edit is made.

Clicking a cell cycles available → unsure → unavailable → unfilled. Dragging
copies the starting cell's existing state across the continuous range, including
when moving backwards or over mixed states. Starting from an empty or partial
cell paints available. Cancelled pointer gestures restore their original data.
Each stroke is one undo step (up to 50), and all edits save together with the
existing optimistic version and idempotent retry key. A saved-range disclosure
also permits removing an exact old interval without rounding its boundaries.
Partial or mixed old cells are striped and described separately.

The default zone is the device's IANA timezone, with a UTC+0 toggle shared by
editing, rows and date headings. Only the presentation changes: UTC instants stay
authoritative. Every date shows its actual offset; missing clock-change hours
have no cells, and repeated hours have distinct UTC offsets and instants. Existing
legacy ranges without `status` remain available. Optional `unsure`/`unavailable`
values use the same private interval JSON; absence means unfilled. Validation
rejects overlaps with different states. No database DDL is required.

Only the player writes their own timetable. The player and their currently
appointed team captain may read it. Teammates, other captains, coaches and staff
have no extra timetable access. Captains see all current eligible team members'
slots together in the horizontal sheet, labelled with their names, without a player
selector. The roster also lists members who have not submitted any slots. The
captain can still add, edit and save only their own slots; teammate cells are
read-only. Transfers, withdrawals and appointment revocation are reflected in
the next authorized read. Authorized legacy `?player=` page links redirect to
the combined view; the API keeps its existing owner-specific read compatibility.
Per-fixture Schedule reports and rescheduling requests retain their own workflow.

## Persistence and access

- Browser-session APIs: `/api/tournaments/[edition]/player/practice` and
  `/api/tournaments/[edition]/player/availability` (GET/POST).
- `POST /api/tournaments/[edition]/player/practice/import` takes a pool ID and
  match ID or official link. The response supplies matching scores and current
  chart and record versions for the normal practice save command.
- POST requires same-origin JSON, a direct browser session and current
  eligibility. The owner is derived from the authenticated session; commands
  reject extra owner fields. Completed editions are read-only. Season timetable
  and published-pool practice edits remain available throughout the draft.
- Commands use optimistic versions, a chart-context check where applicable,
  edition row locks and idempotency keys. An uncertain response can be retried
  with the same key. Record and automatic audit changes commit together.
- Migration `0070_player_workspace.sql` creates `player_practice_records`,
  `player_season_availability` and `player_workspace_events`. Private events are
  kept outside generic staff audit projections.
- Responses use private/no-store caching. Personal routes are excluded from
  Developer saved-read resources and delegated remote coverage. A Developer using
  a normal website session can edit their own practice and availability under
  the same eligibility and ownership rules as other players (#904).

The new Chinese interface wording is prepared for organizer review. Local
verification and implementation do not establish deployment or organizer
acceptance; issue #671 records the actual checks and review checkpoint.
