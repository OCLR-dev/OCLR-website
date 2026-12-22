# Internal streaming tasks (#187)

Organizer-confirmed on 2026-10-24: self-selection immediately confirms one exclusive Streamer per fixture; a Streamer may cancel either self-selected or staff-assigned tasks. Matching start times warn without blocking. Authorized Streamers may see unpublished fixture schedules, round names, pairings and status. Registration answers/contact details, review notes, unreleased mappools and unrelated staff modules remain outside this role.

Admins grant/revoke `streamer` through existing scoped staff management. For the Streamer slot, only a current `streamer` grant for the edition (or a global Streamer grant) qualifies a candidate. Admin has `manage_streaming` to assign, replace, cancel or reconfirm bookings, but requires a Streamer grant to self-select. Existing Referee and Mappooler grants gain no streaming authority. Global Developer reads from #186 include this workspace without booking or assigning; existing Developer fixture/result reads are preserved.

Open **Streaming tasks** in the edition's competition navigation. Filter by match-local date, round, unassigned upcoming matches or **My streaming tasks**. Match cards return to the existing match detail URL. The detail shows immutable streaming changes with actor IDs and timestamps. Tasks are the first reminder surface; no external messages are sent.

The header dashboard menu also links to **Streaming tasks** for users with
broadcast access, including Commentators, and to **Fixtures & results** for
users with fixture or results access. Each shortcut prefers the current
tournament when the user has that permission there and shows the destination's
edition name.

One row in `fixture_streams` holds the current booking, separate from referee assignments. `fixtures.stream_revision` and fixture version prevent stale changes. Clients retain a UUID per reviewed command for network retries; the corresponding immutable `edition_events` entry makes repeated requests idempotent. The transaction shares the role-management advisory lock, then edition and fixture locks, validates the actor/target again, writes the assignment and its audit event atomically. Reassignment always requires staff authority and a current revision. An occupied fixture cannot be replaced by self-selection.

Rescheduling preserves attribution and requires explicit reconfirmation of the new start/time zone. Cancelled and completed fixtures retain task history and can cancel existing bookings. Managers can add eligible commentators to an ended fixture or one with an approved result while its edition is operational. This records commentary credits using the existing assignment and audit workflow. Streamer assignment, self-selection, and reconfirmation still require an unfinished fixture. A booked fixture must have its task cancelled before deletion. Streaming history survives fixture deletion in the edition audit stream.

Same-start warnings compare active unfinished bookings in this edition only. No end time or fixed match duration is invented; these warnings are not a complete overlap check and do not establish availability across editions. Every displayed start includes its stored time zone. Assignments on unpublished fixtures stay internal.

New Chinese interface wording for internal streaming tasks is supplied in both catalogs and remains subject to organizer review. Local automated verification does not attest a live deployment or real-person scheduling rehearsal.

## Public stream rooms (#2188)

The Match information table links a publicly credited streamer when a room is
recorded in [streamer-channels.json](../src/data/streamer-channels.json). Under
`live`, key rooms by edition slug and the assigned streamer's numeric osu! ID.
Add a room only after confirming it is the streamer's public room for that
edition. On a published fixture, the schedule credits assigned streamers and
commentators with an active grant for the relevant role in that edition or
globally. Revocation hides the affected credit and any linked room. About
directory visibility is a separate setting. Room lookup uses the assigned
streamer's osu! ID across display name changes.

Under `archive`, key a confirmed room by edition slug and archived match ID.
Each entry stores `streamer` (the exact archived credit) and `url` (the public
HTTPS room). This supports historical credits without an osu! ID and keeps one
match's room from being applied to another match or to a changed credit. The
recording link remains separate. When no verified room is recorded, the table
shows the credited streamer name as text. Historical fixtures display their
archived commentary credits.

The S11 entries were verified from the published assignments, the listed match
recordings, and the matching livestream titles on Bilibili. The room for Lapis
is the tournament room used for D · 4.

| S11 fixture | Streamer | Published recording | Stream room |
| --- | --- | --- | --- |
| A · 1 | DragonZei | [Bilibili recording](https://www.bilibili.com/video/BV1wVCgz4ELA/) | [5820857](https://live.bilibili.com/5820857) |
| B · 2 | silly me | [Bilibili recording](https://www.bilibili.com/video/BV1tSC5z7EoU/) | [1224385](https://live.bilibili.com/1224385) |
| D · 4 | Lapis | [Bilibili recording](https://www.bilibili.com/video/BV1DzCGzjE5R/) | [11398](https://live.bilibili.com/11398) |
| A · 9 | Bochi the osu | [Bilibili recording](https://www.bilibili.com/video/BV1GQkxzQEtt/) | [4974549](https://live.bilibili.com/4974549) |


## Commentary tasks (#667)

The organizer confirmed on 2026-11-01 that each fixture keeps one Streamer and
may have multiple Commentators. The same Streaming tasks page shows separate
Streamer and Commentator sections. A current edition/global `commentator` grant
allows viewing the private task workspace and claiming/cancelling/reconfirming
one's own commentary booking. Admins can assign additional eligible commentators
and cancel/reconfirm an individual booking. Being a Commentator grants no fixture,
result, mappool, staff-management or streaming API credential permissions.

`fixture_commentators` uses `(fixture_id, user_id)` as its primary key. Adding a
commentator keeps every other commentator and the Streamer; duplicate claims are
rejected. Existing streamer requests and retry receipts retain their original
shape. Commentary requests use `task: "commentary"`; individual Admin cancellation
or reconfirmation includes `userId`. Both task kinds share the fixture's
`stream_revision` lock/version and automatic `streaming_task` audit stream.
Conflicts include other broadcast roles at the same start time in this edition.

My broadcast tasks includes either role. Unassigned matches uses the actor's
eligible role; Admins see matches missing a Streamer or any Commentator. Additional
commentators may still join matches with an existing commentator. Schedule
changes require every affected individual to reconfirm. Revocation keeps
attribution visible to authorized staff while removing the person's role-specific
operations. Public fixtures, presenter output and the Streamer-only API/addref
identity keep their existing boundaries.

Apply migration `0069_commentator_tasks` before enabling these actions. Saved-read
contract 1.17.0 adds commentary candidate/assignment fields and schedule conflict
coverage. New Chinese action/error wording awaits organizer review. The supplied
"解說" role name is retained.

### Managing public stream rooms

In the edition’s general settings, add the streamer's numeric osu! ID and
confirmed public HTTPS room, then save. Only credited, authorized streamers
on published fixtures receive links. The first edit replaces the legacy
edition list, including when all rows are removed. New editions start empty.
Archived fixtures continue to resolve rooms from their exact match credits.
