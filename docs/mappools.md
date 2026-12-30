# Mappool implementation and workflows

## Download mirrors (#852)

Each map may save an optional `downloadMirror` HTTPS URL independently of its
official BID and metadata. Authorized pool editors set or clear it in the
existing entry form. Saves use the existing edition permission, pool version,
publication, completed-fixture lock and transactional audit checks. Changing
the BID clears the old mirror in the editor; API saves that omit the field keep
it only for the same BID. Metadata refresh and reorder preserve it. Explicit
`null` clears a native entry's mirror. Historical imports accept an optional
non-null URL on each map.

Every beatmap in cards, compact lists and Details has a **Download mirror** menu
alongside its osu! actions. BeatConnect, Sayobot and Catboy link directly to the
known beatmapset. When its ID is missing, the menu labels the links as searches.
BeatConnect and Sayobot receive the song title when available. A valid saved
mirror appears first. BeatConnect, Catboy and GitHub use local SVGs. Sayobot uses
a centred S in an SVG badge, and other hosts without a distinct site icon use
initials. The browser follows each HTTPS link directly. URLs with credentials or
unsafe schemes are rejected and are not rendered from older read responses.
Draft pool links remain private with the pool. Developer/remote channels stay
read-only. Older backends may omit the additive field.

The menu button uses the [Font Awesome download icon](../LICENSES/Font-Awesome-Free.md).
The osu!direct button uses the original outlines from the [official single-colour
osu! SVG](https://github.com/ppy/osu-web/blob/cfcc19be102bb2e4712fef4067542affd506087d/public/images/layout/osu-logo-white.svg).
It follows the button's text colour under the [osu! brand identity guidelines](https://osu.ppy.sh/wiki/en/Brand_identity_guidelines).

Migration `0086_mappool_download_mirrors` adds the native entry column and typed
historical-map column, and saves the organizer's two pinned GitHub OSZ mirrors.
See [official package evidence and normalization](archive-map-metadata.md#official-osz-download-mirrors-852).
New labels are `下载镜像（可选）` / `下載鏡像（選填）` and
`下载镜像` / `下載鏡像`; organizer wording review remains separate.

## Candidate creation times (#965)

Candidate cards show the original creation time on their final row below the
intended rounds, labelled **Added at**,
using the workbench's existing locale-aware UTC timestamp format and semantic
`time` element. The value comes from the candidate's saved `createdAt`, distinct
from metadata refresh or workspace snapshot times. The timestamp can wrap in
narrow columns; the author's profile link stays on the artist row. Editable and
read-only workspaces share the same display.

## Candidate skillset tags (#735)

The private selection workbench displays each candidate in three columns at list
widths of 52rem or more: beatmap card, Skillset Tags, comments. Narrower lists stack
the same three sections in that order. Staff with edition-scoped `select_mappools` write access may open
the editor and select any combination of 29 literal skill names grouped under Aim,
Tapping, Control, Technical, Reading and Special. Apply saves the whole set; clear
selection is saved only on Apply. Cancel, Escape and backdrop dismissal discard the
draft. Header/footer remain visible while choices scroll on narrow screens.
Clear selection uses the eraser icon in the lower-right footer action group, with
an accessible name and hover hint; it is disabled while saving or when nothing is selected.
Archived and Developer/remote views remain read-only.

Migration `0073_candidate_skillsets` adds an empty tag set and independent version
1 to existing candidates. Apply checks the version under the existing edition lock,
rechecks capability and archive state, and records a transactional
`candidate_skillsets` event for changes. Conflicting drafts cannot overwrite a newer
set; reopen the editor after the list refreshes before retrying. Tags belong to
candidates and are not copied into official/public pools when promoting a map.
Deployments must apply the reviewed migration before running the updated backend;
no live migration is performed by this implementation task. Saved read contract
1.18.0 includes the new fields; older read backends omit the summary data.

Public presentation, official metadata, mod-specific attributes, staff operations, batch editing, audit and publication guarantees. See [competition workflows](competition-operations.md) for fixture/result integration.

## Competition mappools

On a published pool, open the review dialog from the comment button at the
bottom of a beatmap card or from its details in the compact table. Visitors
can read the latest reviews. Signed-in osu! accounts can leave one review per
beatmap in that pool entry with a 1–5 star rating and a signed comment of
1–1,000 characters. Authors can edit or delete their own reviews.
Changing the beatmap in a slot keeps reviews attached to the original
beatmap. Unpublishing the edition or pool hides its reviews.

Open **Mappack download settings** in the staff pool header to save an HTTPS
download URL. The link stays private while the pool is a draft. After
publication, staff can update or clear it and configure
**Showcase recording settings**. The public pool header shows the configured
links alongside the release date. Unpublishing the pool hides both links on the site.
When [Discord announcements](discord-result-notifications.md#mappool-announcements)
are enabled, changing either link updates the latest announcement. Publishing
the pool again posts a new announcement.

Published maps appear directly at `/tournaments/[edition]/mappools`. Following the approved historical-card design (#794), keyboard-accessible pool tabs show one published pool at a time, ordered by Group Stage, Knockout Stage and Exhibition, with its stage, distinct authored round name and release date. Duplicate pool names include their stage/round context. Selecting a pool adds its stable `#pool-<id>` fragment to the overview URL. Opening an overview link selects that published pool, or defaults to the first pool if the fragment is absent or unavailable. Each pool also has its own detail URL. The card and table controls use `#pool-<id>/cards` and `#pool-<id>/compact` so a shared link restores the view. Search, sorting and view controls share one toolbar, followed by underline Mod tabs. Switching pools resets that pool's browser; it performs no writes or provider requests. Cards use the same MapCardBand styling as S10 (#847), including its full-width star rail, cover proportions, title size and actions. They remain horizontal above 640px; on smaller phones the 16:9 cover sits above the map information. Full titles and further values remain available in Details. Base SR remains separate from saved provider-calculated Mod SR; NM uses Base SR, and unknown FM/TB mods remain variable. Current and historical pools share the compact table, with SR, BPM, length, CS, AR and OD. Long titles scroll on hover or keyboard focus. Historical tables retain the recorded values and source notes.

Admin and Mappooler assignments grant access to `/admin/tournaments/[edition]/mappools`. Create independently named/ordered rounds under Group Stage or Knockout Stage, then draft pools. NM/HD/HR/DT/FM/TB slots have database-unique category/index positions. Changing category/index, replacing/removing a map, reordering, refreshing metadata and publishing are automatically audited and require the current pool version. Routine saves apply directly; publication and removal retain explicit confirmation. Conflicting edits return 409 and refresh the editor.

**Pool settings** accepts an optional reference star rating (SR) for each pool. Enter a nonnegative number, or clear the field and save to remove the rating. The saved value is visible in the staff workspace and follows the pool's settings lock and audit rules. Apply migration `0158_mappool_reference_sr` before serving the updated editor.

In the slot's **Backups** list, **Use as official map** opens the usual map
preview and save form for that slot. Saving makes the selected backup official
and places the previous official map in that slot's backups. Filling an empty
slot removes the backup used to fill it. Both changes commit together.

For an unpublished, unlocked draft pool, **Pool settings** includes a **Danger zone** to permanently delete the draft pool (whether empty or containing saved maps) after explicit confirmation. The server rechecks edition-scoped `manage_mappools` permission, current pool version, publication/lock state, fixture and result references, and replay attachments, rejecting ineligible pools with `409`. Deleting an eligible draft removes its pool-specific entries, slot comments, slot backups, and managed beatmap cache while preserving the round, selection workbench candidates, and audit history.

Set **Free Mod** or **Force Mod** and any approved restrictions in **Tournament
settings → General → Mappool FM policy**. The policy applies to every saved pool
in the edition and to practice and result review. A tournament administrator
changes it through the revisioned settings save, and the audit records the old
and new values. Reviewed result snapshots retain the policy recorded at review.

Migration `0152_edition_fm_policy` copies the legacy policy from a published pool
with FM slots when one exists. Otherwise it prefers a configured pool with FM
slots, then a published configured pool, then a configured draft. The earliest
publication takes precedence among equivalent published pools, and the most
recently updated draft takes precedence among equivalent drafts. Editions
without a saved pool policy start with Free Mod and empty restrictions. Historical
archive entries and former per-pool values remain available for their original
records.


Paste a numeric beatmap ID or canonical osu! difficulty URL to preview the cover, artist/title, difficulty, mapper, base stars, BPM and duration before saving. Song metadata is read-only. The protected same-origin `/api/admin/tournaments/[edition]/mappools/preview` endpoint requires edition-scoped Admin/Mappooler access. Input changes cancel old requests; collapsed map editors perform no lookup. Mod categories remain tournament slot labels, and the displayed base rating is not a mod-adjusted calculation. Public reads never calculate, backfill or modify published maps.

Existing-map edit forms omit the repeated map preview and its refresh action.
Metadata lookup still runs automatically before Save becomes available, retaining
the verified fingerprint and visible lookup errors/retry. New-map forms retain
their metadata preview.

Map cards show the BID beside the mapper and display saved official ruleset
attributes inline. Pool editors can assign one Suggester per map. Choose
an active Mappooler for the edition, inherit the author of a selection workbench
candidate with the same edition and BID, or enter a name manually. The saved
name remains available if the candidate is removed and appears on published
public mappool cards, compact tables and spreadsheet exports, while draft pools
and workbench candidate links remain private. Reordering or refreshing the map
retains its attribution. Replacing the BID or removing the map clears it. The
existing pool version, locks and audit apply to attribution changes. Deployments
apply migration `0111_mappool_entry_suggesters` before serving the updated
editor.

Bulk import accepts 1–50 BIDs or canonical difficulty URLs. With a category selected, plain rows append after its highest saved slot. Explicit rows such as `NM1 4184799` can be mixed in and reserve their positions before automatic assignment. Choose **No category specified** when every beatmap row has its own slot. Blank lines and slot-only rows are skipped. **Import beatmaps** validates the input, loads official metadata through the shared snapshot cache, and saves the batch, pool version and audit together. HD, HR and DT slots store official attributes for the matching mod, and FM slots store separate HD, HR and EZ presets. NM uses base metadata and TB uses variable mods. Failed imports keep the pasted text. The API also accepts verified preview rows from existing clients and checks their fingerprints before saving. In Maps, drag handles work with mouse/touch; keyboard arrows/Home/End, up/down buttons and a position picker provide alternatives. Moves stay local until **Save order**; that single mutation normalizes only the selected category. Batch edit can explicitly insert selected maps into an occupied destination, shifting/renumbering that category; choose an insertion position within the resulting list. Removal remains confirmed and metadata refresh is all-or-nothing. Completed-fixture locks and stale revisions remain protected; valid edits to unlocked public pools remain public.

Select calculation mods explicitly when adding/editing a slot. The official [Beatmap Attributes endpoint](https://osu.ppy.sh/docs/#get-beatmap-attributes) supplies calculated SR, available max combo and supported ruleset attributes. Combinations use standard mod settings, with no custom speed assumptions. Base AR/OD/CS/HP, stars, BPM and duration remain separate; FM/TB default to variable/unconfigured. Saved calculation configuration survives metadata refresh; any failed base/attribute lookup leaves all selected entries unchanged. Attribute snapshots are bounded to 200 cached combinations with a 15-minute expiration, keyed by map/ruleset/mods and base fingerprint. No database migration is needed for optional fields in the existing metadata JSONB; older entries remain base-only until refreshed. A configured round mode is enforced; absent round rules do not invent a mode restriction.

Preview and Save share the existing server-side [official osu! API](https://osu.ppy.sh/docs/#get-beatmap) client-credentials `public` token and verified cache. Tokens never reach browser clients. Every Save validates the map server-side; a changed preview fingerprint returns 409 and requires a refreshed preview. The actual provider fetch time is persisted. Public reads use saved metadata without calling osu!. Provider failures/deletions preserve entries, versions and audits. The process bounds its cache to 200 records, successful snapshots to one minute, concurrent distinct lookups to six, and failure cooldowns to 10 seconds (60 seconds for missing/rate-limited maps). Shared provider pacing, queues, timeouts and retries still apply. When scaling Node processes, keep aggregate traffic within official application limits.

Browser tests launch a guarded, test-only transport fixture through `tests/fixtures/osu-provider.ts`; it requires an isolated test database and the loopback browser server, and supplies synthetic public beatmap responses only. Application code has no provider-mocking switch or authentication bypass. A live server-side client-credentials request on 2026-10-20 also successfully retrieved official beatmap 75. A read-only live check on 2026-10-20 additionally retrieved BID 4184799 using the official batch endpoint and its DT attributes. No tournament records were created. These checks verify metadata/attribute transport, not full user OAuth consent or deployment.

Mapper credit uses the difficulty's official [`owners`](https://osu.ppy.sh/docs/#beatmapowner) usernames. Multiple owners are shown in provider order. When the response provides no usable owners, the credit uses the beatmapset creator. Existing slots pick up the credit on an authorized metadata refresh.

For a pre-release [Showcase](streaming-api.md#showcase-pools-1115), an edition
Admin can lock the selected saved slots and grant access to individual
non-participating Streamers. The selection lock freezes slot edits and leaves
publication separate. Unlocking clears the grant and permits editing again for
an unpublished pool outside approved fixtures. Showcase access includes
[preferred replays](streaming-api.md#showcase-replays-1189) for the granted
pool version. Replay changes require a new Showcase grant for the changed
version.

Only released pools are returned by public pages/APIs, including direct UUID requests. Unlocked public pools can be edited directly; full revisions remain in private audit history. A completed-fixture lock permanently prevents map/settings/round-label changes, even after unpublishing. Create a new pool rather than rewriting historical competition maps; the results service sets this lock atomically when a fixture is approved. Locked pools reject ordinary publication/content changes; create a replacement pool for new competition content.

## Internal replay workflow (#185, updated by #692)

1. Add maps in the existing edition → round → pool editor. Replay management requires no selection-lock step or Showcase deadline; the former upload-window settings and their write command have been retired.
2. Edition-authorized **Tester/Replayer** and Admin can upload/delete through each map's **Replays** dialog at any time in an operational edition, including on unpublished pools and after legacy Showcase dates. **Saved replays (N)** displays the count on the staff map card. **Upload replays** opens the same dialog for an empty slot. Closing the dialog returns focus to its button. Mappooler has read/download access and needs an additional Tester/Replayer grant to upload. Developer and remote read channels cannot write. Staff names on the About page never imply a role grant.
3. Attach multiple files with optional descriptions (500 characters). The list shows the filename, size, uploader, UTC upload time and checksum status. **Replay details** contains the uploader ID, literal replay player, mode, mod bitmask, version and MD5. Replay names do not establish account identity and cannot affect registration, Tier, draft or results. Duplicate SHA-256 content for the same entry returns the existing attachment with a clear message. Interrupted/retried uploads cannot create duplicate associations; no existing file is overwritten. Each actual upload/deletion increments the pool version and records an automatic transactional mappool audit event.

Supported files are **stable `.osr` containers from version 20140721 up to (excluding) lazer's 30000000 marker**, in the four legacy rulesets, with bounded UTF-8 headers, a validated LZMA replay-frame stream and the documented stable score-ID/Target Practice trailer. Lazer-native replays/extra score-info blocks, older containers, malformed/extra data, oversized dictionaries, non-finite frames and excessive expansion are rejected. Up to **8 MiB per file and 10 files per map**, one upload at a time. The server checks content, not MIME or extension alone. [Official `.osr` format](<https://osu.ppy.sh/wiki/en/Client/File_formats/osr_(file_format)>) and [lazer's version boundary](https://github.com/ppy/osu/blob/master/osu.Game/Scoring/Legacy/LegacyScoreEncoder.cs) inform this scope; this is file validation, not anti-cheat or gameplay validation.

Each replay card shows the score, highest combo achieved and FC flag from the `.osr` header, along with the accuracy and letter grade derived from its judgements for each stable ruleset. Target Practice files require the original map's target count for accuracy and grade, so the list shows those two values as unavailable. New uploads store the analysis with the attachment summary. The authorized list fills in missing analysis from existing files after checking their stored size and digest. This read uses the header and leaves the saved summary intact. The score analysis describes the selected replay file. See the [official accuracy rules](https://osu.ppy.sh/wiki/en/Gameplay/Accuracy), [stable grading rules](https://osu.ppy.sh/wiki/en/Help_centre/Upgrading_to_lazer#differences-in-grading-systems), [replayviewer-js](https://github.com/daladal/replayviewer-js) and [osrparse](https://github.com/kszlim/osu-replay-parser).

The combo field shows **replay combo / map maximum**. Saved official attributes supply the maximum when they match the replay's map version, ruleset and mods. For compatible osu! mods, the verified base maximum is also accepted. An em dash indicates an unavailable map maximum.

The replay list refresh also requests current osu! beatmap metadata when staff can edit the slot. The dialog stays open and reports replay list and metadata errors separately. Locked pools and staff with read-only access to the slot use a replay list refresh.

Official beatmap responses retain the optional MD5 checksum. A known checksum/ruleset mismatch blocks attachment. Missing official checksums (including older saved metadata) are explicitly **unverified**, never labelled matched; refresh metadata when verification is required. No arbitrary URL is fetched. Attachments reference stable entry IDs, so an attachment follows the same entry during an allowed slot move. An attached entry cannot be removed or replaced without explicit attachment cleanup; a metadata refresh cannot introduce a known checksum conflict. Existing legacy selection locks and completed-fixture locks still protect map identities and structure. Saved `selectionLockedAt` / `showcaseAt` fields and audit history remain available for compatibility; they do not control replay writes. Archived editions remain read-only.

The public player can retrieve only the preferred replay of a published pool with a matching cached beatmap. Staff manage replay attachments through `/api/admin/tournaments/[edition]/mappools/entries/[entryId]/replays` (GET list / POST bounded multipart upload) and its `/[replayId]` resource (GET attachment / DELETE confirmed versioned removal). Reads validate current read grants; writes also enforce same-origin, current write grants, versions and archive protection. A retry of already committed content is idempotent; a different concurrent write with a stale version returns 409. See [deployment and recovery](deployment.md#private-mappool-replay-storage-185) for persistent storage, quotas, Python LZMA, backup and offline cleanup.

## Staff replay player (#1224)

In mappool management, choose **Open replay player** from a map's actions.
The player opens in a dialog and selects the preferred replay when one is set.
Otherwise it selects the first saved osu!standard replay when available.
Use the file selector to choose another attachment. If the list is empty,
**Auto preview** plays the cached osu!standard difficulty. HD, HR and DT
slots apply Hidden, Hard Rock and Double Time (1.5×) respectively. NM, FM
and TB use NoMod. This applies to public and staff previews regardless of
the difficulty display controls. Saved replays use their recorded mods.
The browser generates the cursor and key presses in memory. It does not create
an attachment or record a score.
The playback controls include the timeline, play and pause, and volume.
Close the dialog with the close button or Escape. Open **Saved replays** to
download a file from another game mode, upload a replay, or delete an attachment.

Staff with replay management permission can use **Set as preferred replay**
or **Clear preferred replay** there. Each map has at most one preferred
osu!standard replay. Showcase replay access provides only the preferred file.

Publishing a pool makes the **entire cached OSZ** and installed skin
available for playback on the public map card. Use packages cleared for
distribution. A matching preferred replay takes priority. Otherwise the
card offers **Auto preview** for a cached osu!standard difficulty. Only
the preferred replay can be downloaded publicly. Clearing the preference
revokes access to that replay and restores the preview. Unpublishing the
pool revokes public access to both.

Upload the package through **Server beatmap cache**. A missing package
or a known checksum mismatch disables public auto preview. A failed replay
download reports the error so staff can investigate.

The player uses [OCLR's replayviewer-js fork](https://github.com/OCLR-dev/replayviewer-js)
at [`b764db223`](https://github.com/OCLR-dev/replayviewer-js/commit/b764db22352511150a1854dd374ddee88bd1f6a8). The auto preview follows the playback model of
[osu-preview](https://github.com/TechnoZamb/osu-preview).
Stable osu!standard replays with SV2 use the ScoreV2 timeline in the player.
The website installs the fork's 2.0.0 build from the npm archive in `vendor/`
with the integrity recorded in `package-lock.json`. To refresh the archive,
check out the intended fork commit and run `npm ci`, `npm run build`,
`npm test` and `npm pack --ignore-scripts` in the fork, then update the
archive and lockfile in this repository.

Under **Server beatmap cache**, edition Admins and Mappoolers can sync a map's
approved saved mirror or choose a direct mirror for the saved beatmapset ID.
Use **Upload beatmap package** when the mirror is unavailable, or to provide
another copy. Both operations validate the archive before replacing the cache.
**Remove cached package** clears the managed copy after confirmation.

The managed package is stored under `OCLR_MEDIA_DIR/beatmaps/`
(`/var/lib/oclr/media/beatmaps/` in the standard installation) and shared by
matching replays on that entry. The server checks the known official
difficulty MD5, or the embedded BID when the saved checksum is absent.
Playback checks the replay MD5 against the cached bytes and uses the matching
difficulty's audio. Reordering keeps the cache association. Replacing the BID
or removing the entry clears it. Version conflicts and failed replacements
preserve the last saved package.

A maintainer provisions the shared osu!standard skin at
`OCLR_MEDIA_DIR/replay-skins/default.osk`. Use a skin with redistribution
rights and record the source, version, license and attribution. A draft-era
operator-provisioned `beatmaps/<entryId>-<beatmapMd5>.osz` remains
available for staff replay playback when an entry has no managed cache.
Live pool Auto preview requires a managed cache. Staff playback checks current
edition permissions and public playback checks publication on each request. See
[deployment, mirror settings and backups](deployment.md#private-beatmap-cache-1224).

## Historical Auto preview (#2428)

### Managing a historical package (#2435, updated by #2437, #2439)

On a published archive, the edition's Admin or Mappooler can open **Server
beatmap cache** next to a map. When the published archive metadata records a
beatmapset ID for that BID—or the server resolves it from the official osu!
API for that exact published BID when static metadata omits it—select Catboy
(the default), BeatConnect or Sayobot and choose **Sync from mirror** without
maintaining `archive-mirror-approvals.json`, a local OSZ library or a
precomputed SHA-256. The server builds the mirror URLs from the published BID
and verified set ID, ignores visitor URLs and archival download links, and
reuses the live pool mirror download, failover, validation and storage flow.

**Upload beatmap package** accepts a publicly shareable OSZ without a
library, approval file or precomputed digest. Visitors receive the whole
package. For both sync and upload, the server validates the set, BID and known
difficulty checksum, calculates SHA-256, rechecks edition access and map
identity before saving, and stores the file under the existing `beatmaps/`
quota. Apply migration 0179 and the [upload body limit](deployment.md#private-beatmap-cache-1224).
The version and audit event belong to the edition and BID. All stages with
that BID use the saved package directly for Auto preview and keep their own
slot mods. **Remove cached package** revokes this source and restores the
usual lookup. A separately eligible legacy first-play mirror can still
populate its own cache, while visitors cannot select mirrors or trigger new
downloads without an approval file.

### Reusing a published pool cache (#2433)

Without a managed archive package, the player checks the optional local library, then looks for
the same BID in the existing server cache of published pools. This second path
needs no archive approvals file, separate OSZ library or indexing command.
It reads the original managed file in place and checks its stored size and
SHA-256. The original pool and both editions must remain public. The player
never receives a private cache key or replay through this route.

Only osu!standard entries with compatible set IDs and difficulty checksums
qualify. When the archive has no checksum and multiple live versions disagree,
the server skips the shared source. Unpublishing a pool or replacing its cache
invalidates the shared link. Reload the historical page to resolve it again.

### First-play mirror cache (#2431)

For an approved set, the first playback request can populate the cache directly
from a built-in mirror. This path needs the existing private `OCLR_MEDIA_DIR`,
Python 3 and `replay-skins/default.osk`. There is no local OSZ library or
indexing step for this path.

An operator maintains `OCLR_MEDIA_DIR/archive-mirror-approvals.json`. Only
include sets whose entire audio content has been confirmed to be in the public
domain and whose **complete OSZ** is approved for public distribution.
The operator attests to these conditions before the server contacts a mirror.
A set ID, a public tournament or a listed mirror alone cannot establish eligibility.

Use a JSON array with one entry per approved package. The example below uses
a synthetic ID. Keep the file private and replace it atomically. Use `[]` to
withdraw all approvals.

```json
[
  {
    "setId": 999001,
    "publicDomainAudio": true,
    "publicDistribution": true
  }
]
```

The optional `sha256` field pins a specific package to a known lowercase
64-character digest. Omit it only when the confirmation applies to the entire
set. On the first successful download the server calculates SHA-256, checks the
difficulty and records the digest in the filename
`archive-mirrors/set-<setId>-<sha256>.osz`. Later requests verify the stored
digest. A repair must match the recorded version. Removing that file also
removes the recorded digest. A configured pin still applies after cache loss.

The file is limited to 1 MiB. Set IDs and any supplied digests must be
unique. Missing, malformed or ambiguous approvals disable mirror playback.
The server resolves the set from the archived BID and recorded metadata.
Browsing and requesting a skin never contact a mirror. An eligible local
index entry or public pool cache takes precedence. Otherwise, playback
checks the private `archive-mirrors/` cache before contacting the built-in set mirrors. The
server ignores visitor URLs and archival download links.

The server verifies package SHA-256, ZIP limits, osu!standard BID, embedded
set ID when present, audio entry and any saved difficulty checksum. It
returns the selected difficulty MD5 with the package so playback can start
even if the archive lacks that checksum. Concurrent requests for one set
share a download within each server process. Failures can be retried.
A changed release needs fresh approval.

Removing an approval blocks subsequent mirror requests, including cached
copies. For a full withdrawal also remove any managed archive cache and local index entry and withdraw
the source from published live pools. With writes stopped,
`npm run media:cleanup` uses the current valid approvals file to remove unreferenced mirror packages and temporary files
older than 24 hours. The mirror cache has a separate 4 GiB / 1,024 file limit.

### Optional local library

Place authorized `.osz` files directly in a private directory outside the app,
public roots and media storage. The server delivers **the whole package** to
visitors, so approve every file in each package for public distribution.
Give the site account read access to the source and write access to
`OCLR_MEDIA_DIR`. Install the shared `replay-skins/default.osk` described above.

Set both paths in the site runtime and export the same values in the indexing
shell. Run as the site account from the installed checkout with Python 3.

```sh
export OCLR_MEDIA_DIR=/var/lib/oclr/media
export OCLR_ARCHIVE_OSZ_DIR=/var/lib/oclr/archive-osz
npm run archive:osz:index -- --dry-run
npm run archive:osz:index
```

The dry run scans and validates packages without writing. Check `skipped` for
unusable files and `ambiguous` for BIDs with conflicting difficulty checksums.
Keep one approved version per BID. The second command atomically replaces
`OCLR_MEDIA_DIR/archive-beatmaps/index.json`. Repeat after adding, replacing or
removing files. An empty source produces an empty index. Leave
`OCLR_ARCHIVE_OSZ_DIR` unset to disable the local library.

Browsing reads the index without opening packages. Auto preview requires an exact
osu!standard BID and a matching saved checksum when present. HD, HR and DT
follow the slot, while FM and TB play as NM. The first OSZ request verifies the
package SHA-256 and saves one copy per package under `archive-beatmaps/`.
Multiple difficulties share that copy. Allow enough free space for the library
and backups. A valid cached copy remains usable after removing a source file
until the index is refreshed. Rebuild immediately to withdraw a package.
Unpublishing the edition revokes access on subsequent requests.

With writes and indexing stopped, the existing `npm run media:cleanup` command
also removes unreferenced archive packages and temporary files older than one
day. It requires a valid matching index for archive cleanup. Keep separate
backups of the original OSZ directory.

## Historical S4–S6 metadata

See [historical metadata supplements](archive-map-metadata.md) for the #335 root
cause, official snapshot provenance, field precedence and current/base-value
disclosure. The #852 section covers the separate database migration for five
confirmed original IDs and the existing normalization command to run afterward.

## Public difficulty preview (#851)

Published native pools and historical pools share an Enable modded difficulty
toggle (off shows base values), alongside the Mod filters below the search/view
toolbar. The settings wrap onto their own line when space is limited. FM uses
single-selection HD / HR / EZ buttons with individual borders; clicking the
selected button clears it. Selecting a Mod enables the toggle, and toggling
off preserves the FM selection for comparison. Cards, compact tables, sorting and
map details use the same selection. HD, HR and DT slots default to their named Mod
when no explicit calculation combination is saved; a saved complete combination takes precedence.
NM stays at base values. Unknown TB/ACE configurations remain variable. FM offers
**HD, HR or EZ, one at a time**, with no DT option. This display choice is
independent of the tournament’s Free Mod / Force Mod policy and never changes allowed
competition Mods, slots or saved pool settings. Missing official SR shows Not
calculated; known base parameters still convert independently. Changing selection
cannot reuse another selection's SR. Unselected FM and unknown TB retain visibly
labelled base/recorded values with Variable status instead of blanking the map.

SR is the literal result of the official
[Beatmap Attributes API](https://osu.ppy.sh/docs/index.html#get-beatmap-attributes)
for that BID, ruleset and complete standard Mod combination. There are no SR
multipliers. BPM and length use the standard clock rate (DT 1.5× / HT 0.75×).
For osu!standard, HR applies AR/OD/HP ×1.4 and CS ×1.3, capped at 10; EZ halves
the settings. Speed changes convert AR through preempt timing and OD through the
great hit window, retaining the official integer rounding. AR/OD are effective
timing values; CS/HP are difficulty settings. Non-osu! rulesets show no derived
AR/OD/CS/HP. Sources: [Hard Rock](https://github.com/ppy/osu/blob/master/osu.Game.Rulesets.Osu/Mods/OsuModHardRock.cs),
[HP](https://github.com/ppy/osu/blob/master/osu.Game/Rulesets/Mods/ModHardRock.cs),
[Easy](https://github.com/ppy/osu/blob/master/osu.Game/Rulesets/Mods/ModEasy.cs),
[Easy OD](https://github.com/ppy/osu/blob/master/osu.Game.Rulesets.Osu/Mods/OsuModEasy.cs),
[AR timing](https://github.com/ppy/osu/blob/master/osu.Game.Rulesets.Osu/Objects/OsuHitObject.cs),
[OD timing](https://github.com/ppy/osu/blob/master/osu.Game.Rulesets.Osu/Scoring/OsuHitWindows.cs)
(reviewed 2026-11-05). Custom Mod settings are not represented by the existing
calculation configuration model and are not inferred.

An explicit authorized staff metadata refresh prepares the slot's preview
variants through the existing shared cache/rate limiter. FM prepares HD/HR/EZ
regardless of its competition restrictions. All requested results must succeed
before the existing versioned, audited pool transaction commits. A failure
preserves prior metadata, revision and audit. Existing metadata JSONB accepts the
optional `difficultySnapshot`. Completed-fixture locks
and read-only Developer/remote restrictions still apply.

The [background difficulty job](#background-difficulty-job) discovers maps in
published native and historical pools and stores official base and Mod snapshots
in PostgreSQL. The web server joins the saved results by BID. Native pool entries
with a known ruleset or checksum use only compatible results. The background
snapshot takes precedence, including when only some Mod results are available.
When there is no compatible background snapshot, saved compatibility snapshots
are ranked by coverage of the requested Mods, then recency. Each displayed
result uses one coherent base and set of Mod attributes.

Previously prepared files remain a compatibility source. The offline command
can still prepare a public numeric catalog on an approved preparation host with
the existing osu! application configuration:

```sh
node --import tsx scripts/prepare-difficulty-previews.ts --archives --output /absolute/path/difficulty-previews.json
node --import tsx scripts/prepare-difficulty-previews.ts --ids 75,123 --mods HD,HR,DT,EZ,HDHRDT --output /absolute/path/difficulty-previews.json
```

The first command gathers BIDs from the reviewed `docs/imports/s*-archive.json`
files (including `s*-confirmed-archive.json`). The second prepares selected BIDs
and complete combinations. Each successful BID is written atomically; a failed
BID retains its previous complete snapshot and timestamp, with a nonzero exit
status. Retry failed IDs explicitly. Only numeric public metadata is written;
errors do not print provider responses or credentials. Commands perform no DB or
tournament writes. The output directory must already exist. Use one preparation
process per file and respect the official application's aggregate rate limit.

Set `OCLR_DIFFICULTY_CATALOG_FILE` to the absolute output path on the serving
backend (or omit it to use the reviewed checked-in catalog). Atomic file updates
are recognized on subsequent reads. Missing, invalid or oversized files/entries
leave Mod SR unavailable, with no provider fallback. Snapshots bind BID,
ruleset, checksum when known, fetch time and exact Mod configuration. Native maps
with a known different checksum cannot use the catalog entry.

Historical source values may already include Mods. They stay visible and labelled
Recorded historical values when no verified base snapshot exists, including while
the toggle is enabled, and are never used as inputs to another Mod conversion.
The missing/variable Mod result is labelled separately. With a snapshot, the
base/adjusted control uses the current official base; original source values remain
in the details. The source, ruleset and UTC fetch time identify the current calculation, which is not
a reconstruction of the tournament year's difficulty algorithm.

Saved-read contract **1.22.0** introduced optional native metadata snapshots and
historical map snapshots through the existing public resources. The backend
composes saved snapshots into `publicEnrollment` / `publicMappools`; the remote
frontend needs no provider credentials or DB. Older backends and missing variants
remain readable and show unavailable/recorded values. Public pages, preview
switches and saved-read API requests only read saved results. Reload a page after
its first successful background sync to see the newly saved values.

### Background difficulty job

After applying migration `0090_beatmap_difficulty_snapshots` through the normal
deployment workflow, use the existing application-user environment with
`DATABASE_URL`, `OSU_CLIENT_ID` and `OSU_CLIENT_SECRET` exported. The sync role
needs SELECT on the published-pool source tables and SELECT/INSERT/UPDATE on
`beatmap_difficulty_snapshots`. Use the existing approved runtime grants.

```sh
npm run db:refresh-beatmap-difficulties -- --dry-run
npm run db:refresh-beatmap-difficulties -- --apply
```

Dry-run reports counts without provider calls. Each apply handles up to 12 BIDs,
deduplicating their required Mod combinations across published pools. FM prepares
HD, HR and EZ. Unknown TB/ACE combinations stay variable. Fresh complete results
are reused for seven days. A PostgreSQL advisory lock keeps jobs from overlapping.
Each map commits independently. If a Mod lookup fails, the job still saves the
official base and the Mod results it obtained, and keeps previously fetched
variants for the same verified map revision. These partial writes are counted in
`partial` and are included in `failed` while waiting for retry. A failed base
lookup preserves the previous snapshot. Missing maps retry after a day and other
provider failures after 15 minutes. A rate-limit response ends the current batch.
During the first sync, reload the page after a map's batch completes to see its
official values. The job reuses the existing osu! API transport and its
process-local limiter. Account for other processes using the same application
credentials when scheduling the timer.

On Rocky Linux, review the release path, Node executable and protected environment
file in the [service](systemd/oclr-beatmap-difficulty.service) and
[timer](systemd/oclr-beatmap-difficulty.timer). From a trusted checkout of the
reviewed release, an authorized operator can install the root-owned definitions:

```sh
sudo install -o root -g root -m 0644 docs/systemd/oclr-beatmap-difficulty.service /etc/systemd/system/oclr-beatmap-difficulty.service
sudo install -o root -g root -m 0644 docs/systemd/oclr-beatmap-difficulty.timer /etc/systemd/system/oclr-beatmap-difficulty.timer
sudo systemd-analyze verify /etc/systemd/system/oclr-beatmap-difficulty.service /etc/systemd/system/oclr-beatmap-difficulty.timer
sudo systemctl daemon-reload
sudo systemctl enable --now oclr-beatmap-difficulty.timer
sudo journalctl -u oclr-beatmap-difficulty.service -n 20 --no-pager
```

The timer runs a bounded batch every minute. Check `saved`, `pending`, `deferred`
and `failed` in the journal and reload a published pool to verify the switch
after its BID has synchronized. Stopping the timer leaves saved values available.

## Private map selection workbench (#572)

Open **Competition → Map selection workbench** at
`/admin/tournaments/[edition]/mappool-workbench`. Admin, Mappooler (Pooler),
Tester and Replayer grants have the edition-scoped `select_mappools` capability.
Tester/Replayer can add candidates and comment without gaining `manage_mappools`.
Staff credits alone do not grant access; revoked or other-edition grants fail on
the next request. Developer can read saved data and cannot write through this
capability; existing additional write roles retain only their authorized scope.

Candidates are grouped by Mod tabs (unassigned, NM, HD, DT, HR, FM and TB),
independent of official round/slot assignments. Existing candidates migrate to
unassigned. New batches use the current tab; the same BID may have independent
candidates/discussions in different categories. Reclassification preserves the
candidate ID and comments, checks the previous category under the edition lock,
and rejects a duplicate destination without merging or discarding discussions.
Classification alone never infers difficulty calculation mods. Paste 1–50 BIDs or supported official difficulty URLs,
one per line. Preview marks invalid, duplicate and lookup-failed rows; select
valid rows and confirm addition. Unselected/failed input remains available for
correction. Duplicate BIDs within the same edition/category are skipped without overwriting
metadata or discussion. The edition supports up to 500 candidates. Saved metadata
is revalidated against the preview fingerprint; changed/failed lookups reject
the whole selected batch. Successful retries skip already saved candidates even
when the provider is unavailable. Candidate additions and their audit events
commit together under the edition lock.

Candidates reuse the historical mappool `MapCardBand` with its workbench variant:
the cover image and placeholder are omitted while the original faded background
art remains. Mod, copyable BID and the ellipsized map title share one header row.
Artist and adder share the credit row, followed by difficulty/mapper and saved
base parameters (including HP). The compact actions sit to the right of the
saved intended rounds below the parameters. On narrow cards the actions wrap
within the card. Saved intended rounds appear as wrapping name chips, and empty
selections show the localized Unassigned state. The summary is also visible to read-only staff
and updates after saving the existing multi-select editor. Unsaved drafts do not
change the summary. At a list width of 52rem or more, each candidate places the map on the
left, skillsets in the middle and always-visible comments on the right, separated
by vertical rules. Narrower lists stack all three sections. Public/historical cards retain their
existing cover layout. Pool promotion opens
in a scrollable popover containing round/pool selection, the guarded entry form
and success feedback; opening it or completing an addition does not grow the card. History, round selection, pool promotion and osu!direct use 32px toolbar controls
with 16px icons (44px touch targets on coarse pointers). The redundant osu! web
action is omitted from candidate toolbars; the map title retains its web link. These controls have
accessible names and hover hints; the round hint retains the saved selection.
The round selector opens a checkbox dropdown in
the browser's top layer, with Save/Cancel and Escape/outside dismissal; opening
it does not add a card row. A clear-selection icon stays at the bottom-left of
the dropdown footer, with Save/Cancel on the right; clearing changes only the
unsaved selection. Cancel/dismiss drops the unsaved selection, while
conflicts keep the draft open for review. Read-only viewers see the saved rounds.
Candidate creation time and the separate footer stay hidden.
Mode/status and snapshot details stay hidden; saved metadata is not a live lookup,
and unknown fields stay unknown. Comment headings and refresh actions share one
line. A single-line composer remains visible, grows with its text up to a bounded
height, and shares its row with Send; limits remain below and are associated with
the input for assistive technology. Author/timestamp and edit/delete icon actions
share a compact comment header. History uses a bounded scrolling area inspired by
player messages and loads near the viewport.
Comments preserve author identity/name and their original UTC posting time.
Authors with a current edition-scoped write grant can edit or delete only their
own comments; Admin/Pooler roles do not override authorship. Editing is inline
and deletion requires confirmation. Both operations compare an opaque row version
under the edition/row locks, reject stale edits/deletes and audit metadata in the
same transaction. Conflicts retain the draft; cancel and refresh before starting
a new edit against the reviewed text. Deleted comments disappear from the thread
and count. Replaying a deleted comment's creation request is rejected rather than
recreating it. No deleted comment text is copied into audit metadata.
Use **Delete candidate** on a candidate card to remove the candidate, its round
assignments and its comments. The candidate author can delete it with an active
workbench write grant. Admins and Poolers can also delete other candidates in
their edition. Deletion requires confirmation, checks the saved category and
comment count, and records an audit event without comment text. Official pools
and their entries are separate records.

Use **Check history** beside **Add candidate maps** to search published
historical pools with the same input. Enter one BID or official difficulty URL
per line, up to 50 lines. Results are grouped by BID, and duplicate BIDs are
looked up once. Each match identifies the edition, pool and slot, including
archived original BIDs.
The search reads saved records without fetching osu! metadata.
Choose the import Mod directly in the form. Candidate intent can include
multiple existing rounds from the same edition, or
remain unassigned. Set it for a new batch or edit an individual candidate. These
are planning labels, independent of formal pool/slot assignment; adding an existing
BID again never changes its saved round intent. Updates compare the expected round
IDs under the edition lock and audit before/after IDs in the same transaction.
Edition-scoped foreign keys reject cross-season links. Deleting an otherwise
unused round removes its planning links, preserving candidates and discussion;
existing formal pool/fixture/history deletion protections remain unchanged.

**Check history** opens an on-demand lookup for the candidate's exact BID across
other published historical archives or completed editions' published official
pools. Archive original IDs also match; a different difficulty in the same set
does not. Results identify the edition, round/pool and slot with a public pool
link. This is pool inclusion, not evidence that the map was played in a match.
Unpublished editions/pools, live editions and candidate lists are excluded.
An empty result says no historical records; failures provide retry instead.
The GET validates the current selection read grant and candidate's edition,
uses saved data only, and is available through the versioned read API as
`candidateHistory` (contract 1.16.0). No candidate or official pool is changed.

Each candidate accepts up to 200 comments of 2,000 characters. A per-submission
request UUID makes retries idempotent for the same author/candidate; reusing it
with different text fails. Concurrent comments append rather than overwriting.
There is no candidate removal. Admin/Pooler users
with `manage_mappools` can explicitly add a candidate to a selected official pool
by explicitly selecting one target round, then an editable pool in that round,
using the existing official entry form, provider preview, chosen category/slot and
versioned command. Changing the target round clears the old pool and entry form.
Planning labels do not automatically select a destination or constrain an
otherwise authorized choice of target round. Locked pools cannot be selected or written; existing FM,
completed-fixture, uniqueness, archive and transactional audit protections apply.
Tester/Replayer and remote read-only users get no formal write control. Public
pools show a warning that additions become visible immediately; draft pools stay
draft. Candidates and discussions remain private and are not removed or copied
to the published entry. Refresh the pool after a conflict or uncertain response.

Authorized staff can open both private **Slot comments** and **Map comments**
from saved slots in draft and published pools in the management workspace.
**Map comments** follow the edition and beatmap ID, including when the same
beatmap is reused in multiple pools or slots. **Slot comments** are saved by
edition, pool, category and position (`0162_mappool_slot_comments`), so
replacing the beatmap in a slot leaves the original Slot comments on that slot
while Map comments switch to the new beatmap. Both discussions follow
edition-scoped `select_mappools` access, enforce author-only versioned edits
and deletes, record transactional audit events in `mappool_events`, and stay
private from public pool pages and APIs.

Slot comments use `/api/admin/tournaments/{edition}/mappools/pools/{poolId}/slots/{category}/{position}/comments`
(GET list / POST `comment`, `comment_edit`, `comment_delete`). Apply migration
`0162_mappool_slot_comments` through the normal deployment workflow before
serving the updated backend.

Staff with edition-scoped `manage_mappools` access can configure per-mod planned
slot counts for each editable pool via `pool_slot_counts` (`0163_mappool_slot_planning`).
Unfilled positions within the planned count render as gray **Pending beatmap**
placeholder cards in both **All mods** and single-mod tabs, allow direct map
addition into that slot, and accept **Slot comments** before a beatmap is chosen.
Planned empty slots are stored only for staff planning, are not counted as
official selected maps, and never appear in public mappools.

Private per-slot backup beatmaps (`0164_mappool_slot_backups`) are stored
separately from official `mappool_entries` by edition, pool, category and
position at `/api/admin/tournaments/{edition}/mappools/pools/{poolId}/slots/{category}/{position}/backups`
(GET list / POST `add`, `add_batch`, `remove`). Staff with `select_mappools`
read access can inspect backups in the slot drawer; modifying backups requires
edition-scoped `manage_mappools` write access and an unlocked saved or planned
slot. Both clicking `#BID` inside Slot comments and entering a BID/URL directly
in the Backups tab add to the slot's backup list without replacing or publishing
the official map, and duplicate BIDs in the same slot return `409`. Apply
migrations `0163_mappool_slot_planning` and `0164_mappool_slot_backups` through
the normal deployment workflow before serving the updated backend.

Candidate metadata, comments and authors remain private even after an edition
or official pool is published. The browser-session API is
`/api/admin/tournaments/{edition}/mappool-workbench`: GET saved candidates or
pass `?beatmap=` with a BID or official difficulty URL to check history. POST
`preview` (text/category), `add` (category and selected BID/fingerprint pairs),
`classify` (candidate UUID, expected/new category), `assign_rounds` (candidate UUID,
new/expected round UUID arrays), or `comment`
(candidate UUID, request UUID and body), `comment_edit` (candidate/comment UUIDs,
version and body), `comment_delete` (candidate/comment UUIDs and version), or
`delete` (candidate UUID, expected category, expected comment count and
confirmation). GET `/{candidateId}/comments` loads a
thread. POST requires same-origin and fresh write authorization; no Bearer
business writes are accepted. Reads never query osu! or mutate official pools.
Historical archives are readable but cannot receive new candidates/comments.
Formal pool selection/completed-fixture locks and Replay deadlines are unchanged.

Saved-read contract **1.8.0** added `selectionWorkspace` and `candidateComments`
under `/api/v1/staff/tournaments/{edition}/mappool-workbench[/{id}/comments]`.
Both require the private tournament read scope plus existing server read
permission (or explicit Developer read access). The remote frontend supports
these saved views through the same adapter, with all workbench/comment commands and official pool writes disabled;
it grants no remote business-write transport. Older backends need the additive
contract and migration `0062_mappool_workbench` to serve this workspace.

Contract **1.9.0** additionally returns each candidate’s `category`; migration
`0063_mappool_candidate_categories` preserves existing rows and changes uniqueness
to edition/category/BID. Updated remote backends need this additive field.

The original migration adds only private candidate/comment tables and their constraints;
it does not change official pools or grant real staff roles. Apply through the
normal reviewed migration/deployment process. New Chinese interface wording and
actual organizer workflow acceptance remain review items distinct from local
synthetic verification.

Contract **1.11.0** adds an opaque string `version` to saved candidate comments
for author edit/delete conflict checks. Updated remote backends must return this
field; all remote views remain read-only. This uses the existing PostgreSQL row
version and audit table, with no database migration.

Contract **1.12.0** adds `selectionWorkspace.rounds` (minimal same-edition round
identities) and `candidates[].roundIds`. Migration `0064_mappool_candidate_rounds`
adds an initially empty relation table with composite edition-scoped foreign keys
and cascade cleanup for deleted planning rounds. Apply via the normal reviewed
migration workflow before this app version; no production migration was performed
by this change. Older app versions can ignore the additive table; do not remove
saved planning data or down-migrate. Remote backends need the new fields and
migration, while frontend remote views remain read-only.

## Exhibition pools from historical maps (#788)

In an Exhibition round, create a pool and open **Choose from historical
mappools**. Choose a past tournament and pool, search by title/slot/BID, and
select individual maps or all visible maps (up to 50 per save). Sources include
published archive pools and released saved pools from completed public editions;
the current edition, private editions, draft pools and archive entries without
a usable recorded map identity are excluded. Historical categories outside the
supported NM/HD/HR/DT/FM/TB slots are not selectable. Imported FM slots use the
destination tournament’s FM policy.

Saving verifies current official map metadata and appends maps after the last
saved position in each original category. It preserves existing gaps and rejects
duplicate maps in the same category. Deleted/unavailable provider maps, failed
lookups, ruleset mismatches, stale source/target revisions, source withdrawal or
locked target pools fail without a partial save. Refresh the source selector if
its content changed. Public reads use saved data and never fetch the provider.

The new entries retain source edition/pool names and IDs, original slot and BID.
This provenance is visible in map management and public map details. Map
replacement clears provenance when its BID changes; refresh/reorder retain it.
Historical source rows and replay attachments are never copied or modified.
Destination entries, pool version and audit commit together under the existing
edition permission and locking rules. The protected historical selector composes
existing public saved-read resources; the remote frontend remains read-only.
