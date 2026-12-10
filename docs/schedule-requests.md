# Schedule requests (#591)

Captains open **Schedule requests** from the separate **Captain workspace**
section in the left sidebar, alongside **My team** and **Captain draft room**.
The tool keeps its protected URL,
`/tournaments/[edition]/schedule/requests`.
Players maintain their availability in the **Season timetable**. The schedule
request page links to that timetable and displays the saved intervals in the
fixture's time zone. Captains compare their current team's availability in a
read-only table with one row per player and a shared half-hour time axis. When
no one has reported availability on the fixture date, the table opens to the
nearest date with a report. Other players see their own row. Available,
unsure, unavailable, partial slots and missing responses are marked separately. Ordinary staff
review does not grant timetable access.

Older clients can still save and read their per-fixture intervals through the
existing authenticated schedule request endpoint.

Current captains can propose up to five distinct future start times per active
request. The author agrees to any of the listed times. The opposing captain
selects one, and staff review that selected time. A counterproposal replaces
the list, creates another version and requires fresh agreement. The request
stays open while the fixture remains eligible and at least one offered time
is in the future. Either captain can withdraw their
agreement before approval; an unanswered proposal can only be withdrawn by its
author. Staff cannot alter the proposed time while approving it.

If the edition enables [Discord proposal notifications](discord-result-notifications.md#reschedule-proposals), a new proposal or counterproposal also notifies its configured channel.

The Admin matches workspace links to
`/admin/tournaments/[edition]/matches/schedule-requests`. Only current
`manage_fixtures` holders can review. Captains who also hold Admin cannot review
their own fixture's request. Staff rejection requires a decision note visible
to both teams. Approval updates the request, fixture time/version and automatic
audit in one transaction. Until then, the existing official fixture remains the
only public schedule authority. Publication, teams, pool, results, referee and
streamer assignments are not changed. Existing streaming reconfirmation detects
the changed official time; staff see a reminder to check coverage. Same-start
conflicts use known teams/operators, without inventing a match duration.

Open Pick’em windows set to close at kickoff follow the new start in either
direction. A separately chosen deadline can move earlier to stay within the
schedule. Closing a window ends submissions even if the match moves later.

A fixture needs a future, known official start and confirmed published opponents.
TBA first scheduling stays in the existing Admin editor. A draft setup lock leaves
requests available. Completed or historical editions, cancelled/in-progress
fixtures, saved results and recorded
referee actions are ineligible. The service rechecks eligibility and current
captains under the edition lock shared with existing competition operations.
There is no inferred deadline, maximum reschedule count, player-majority vote or
automatic staffing commitment.

Migration `0065_schedule_requests` adds private availability, requests and events.
Database triggers invalidate active requests when the official schedule,
opponents, lineage, captain appointment/publication, team publication,
edition completion or unpublication, results or referee activity change. Saved referee settings alone do not start a match. Dependent fixture requests
are invalidated when parent results change. Reversing such changes does not
restore old agreements. Time-based expiry is projected on read and rechecked on
every command; GET never writes. Request events retain prior proposal versions. Team-facing history contains only
business actions/times, not raw audit snapshots or private staff identities.
Fixture deletion keeps request snapshots and decisions with a null live fixture
reference. Availability is removed with its fixture; private slots are never
copied into shared audit events. Existing fixture-deletion protections still
apply.

All commands use same-origin authenticated browser sessions, bounded JSON,
expected revisions and actor-scoped idempotency keys. Simultaneous proposals,
withdrawal and approval serialize in the same lock order as fixture/referee
operations. Remote/Developer delegated channels reject these new routes and
never obtain business writes or personal time slots. No new saved-read or public
API resource is introduced.

## Interactive availability timeline

The request tool embeds the shared solid-border `AvailabilityDayGrid` directly
below the proposal composer with date shortcuts, official and proposed time
markers, team overlap highlights, and one-click slot selection. Captains can
click a suggested best-overlap chip, click any half-hour slot on the team
availability timeline to populate a proposal, or enter a date and time directly.
Staff approval remains a separate confirmation.

Apply the additive migration `0133_schedule_proposed_times` before running this
release. Existing requests with a single proposed time remain readable.
Application rollback
must retain these tables, events and invalidation triggers; do not remove saved
requests or rewrite history. This document does not authorize a production
migration, role grant or deployment. The organizer approved the new Chinese
interface wording during #591 acceptance on 2026-10-31.

A Developer using a direct website session can report their own availability and,
when actually appointed as a participating captain, negotiate requests (#904).
Developer alone cannot approve requests or inspect unrelated teams' private
availability. Staff review still requires independent `manage_fixtures` authority.
