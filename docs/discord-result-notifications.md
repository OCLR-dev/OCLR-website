# Discord result notifications (#1479)

In **Tournament settings → Discord notifications**, an administrator with
configuration permission for that edition can paste an Incoming Webhook URL from
a Discord text channel, choose the message language, and enable notifications.
Each edition can configure two destinations, one for published results and one
for captain notifications about schedules and mappools. Leave a URL field blank to keep its saved webhook.
Select **Remove the saved webhook** in a channel’s settings to clear it and
turn off that channel’s notifications. Replacing a destination cancels its
pending deliveries.

Once a reviewed match result is published, the website queues a Discord message
with a PNG scoreboard, a random full-body Liru gallery portrait, and a link to the public match. S11 uses the official season logo. Each scored map has a winner tile with its map badge directly below. Long series widen the image so all maps stay in one horizontal sequence. The summary credits the assigned referees and streamer by osu! display name and shows the official scheduled start in each reader’s Discord time zone. Unassigned roles and an unannounced start are labelled explicitly. The text lists the recorded bans and picks in order, each counted map’s winner (or draw), and the running red–blue score. MP-only results show the reviewed maps and disclose when the selection order is unavailable. A long rundown is attached in full. The site
process polls for committed work every ten seconds. It edits the same message
when a correction is published. A result withdrawal removes the score from
the message, including its attachments. In **Manage fixtures**, a publishing admin can use the Discord **Update result** button to render and post the current published result again. The button shows **Sent successfully** in green once Discord confirms delivery. The previous message becomes a link to the latest result. An enabled results webhook is required. A newly enabled destination starts receiving future publications.

The image renderer uses local sans-serif fonts. On a minimal Rocky Linux 10 host, install `google-noto-sans-cjk-fonts` for Chinese team names. If artwork rendering fails, the worker still sends the text rundown.

## Reschedule proposals

Create a webhook in the edition’s **captains’ Discord channel**. In **Tournament
settings → Discord notifications**, paste it into **Captain notification webhook**,
enable **Notify captains about schedules, reschedule requests and mappools**, and save.
Use **Test captains’ channel** to verify the destination. Both destinations use
the edition’s selected language. A captains’ channel can be configured on its
own and requires no slash command registration.

In **Team management → Edit team**, enter the captain’s numeric Discord user
ID and save. Clear it to unlink the account. Each binding belongs to that
captain’s appointment in this edition. A proposal mentions the opposing captain
who needs to respond, using their binding at delivery time. Unlinked captains
still receive the usual channel message. Test messages do not ping anyone.

Migration `0139_discord_captain_channel` disables previous shared-channel
proposal settings and cancels pending proposal messages. An administrator must
explicitly save the captains’ webhook before enabling notifications again.

Test messages and proposals use the name and avatar configured on the captains’
webhook in Discord. A new proposal or counterproposal queues a card with the public
matchup, proposing team, official start and candidate times in the reader’s
Discord time zone. Its title opens the signed-in schedule request page. Private
availability and decision notes stay on the website. A withdrawn, superseded,
answered or expired proposal is skipped if it is no longer actionable when the
worker sends. Duplicate submissions share the original delivery. Check **Recent
Discord deliveries** for its outcome.

Staff with schedule management permission can open **Review schedule requests**,
select **Awaiting other captain**, and choose **Push to Discord** on a request.
This works for existing proposals, including when automatic notifications are
off. Reload the review list to see the delivery status. A queued or in-progress
delivery is shared with automatic notifications. After a successful delivery,
wait one minute before sending a reminder. If delivery is uncertain, check the
captains’ channel before confirming a resend.

When the other captain accepts a time, the same automatic notification setting
sends an agreement card to the captains’ channel. It mentions the proposing
captain if linked, shows the original and agreed starts, and links to the
schedule request page. Acceptance submits the time for staff review. The
official schedule changes only when staff approve it. Approval sends a separate
card with the original and new official starts. It mentions both captains with
linked Discord accounts. The card still posts when either or both are unlinked.

When staff directly change the start of a published match, cancel it, or
reinstate it, the captains’ webhook posts the new arrangement and links to
the match. Both teams’ linked captains are mentioned. Approving a reschedule
uses the existing approval notification once.

When a captain declines a proposal, the webhook mentions its proposer. When a
captain withdraws a proposal or agreement, it mentions the other captain. A
staff rejection mentions both captains. Each card links to the schedule request
page and shows the current official arrangement. Decision notes stay on the
schedule request page.

## Mappool announcements

The captains’ webhook posts a new announcement each time staff publish a pool
in a public edition, even when the maps are unchanged. The title opens the
public pool page. The card includes available map artwork, the Mappack download
(or its availability status) and the Showcase recording when configured.

Adding, replacing or clearing either link updates the latest announcement for
that pool and webhook without mentioning captains. Migration
`0180_discord_mappool_message` lets the worker save Discord message IDs. If
there is no saved ID for this destination or Discord reports the message was
deleted, the worker posts a replacement. Earlier announcements stay in the channel.

Adding, replacing, moving or removing beatmaps in a published pool posts the
affected slots together. Metadata and comment edits alone send no notice.
When staff republish a pool after draft edits, the announcement includes the
slots that changed since the previous public version. Very large changes and
links that exceed the card limit appear in a text attachment.

A change mentions the linked captains of confirmed teams whose published match
uses that pool and starts within 24 hours of the edit. Each account is mentioned
once per update, even if multiple matches use the pool. Changes further in
advance still appear in the channel. The worker rechecks eligibility before
sending and skips matches that have already started.

## Next knockout match

When both opponents become confirmed on a published knockout fixture, the
captains’ channel gets a **Next knockout match** card. The title opens the match;
the card names both teams and the round, shows the start in each reader’s time
zone (or **Not yet scheduled**) and links to the mappool once public. The webhook
mentions both linked captains once per fixture and pairing. Publishing a result
can determine the next opponents. A time edit or worker restart does not create
a second opponent announcement.

## Pending reschedule response

A proposal that still needs the other captain’s response gets one reminder in
the hour before the earlier of the official start and the earliest proposed
start that can still be accepted. If the initial notice or a manual resend
goes out during that hour, the worker waits until half the remaining time
has elapsed before reminding the captain. The card mentions the captain who needs to
respond. **Respond to the reschedule request** opens the captain’s page with the
match selected. A counterproposal has its own response window. Answered,
withdrawn and expired proposals stop qualifying.

## Match reminders

The same captains’ channel receives a reminder 15 minutes before a published
match with confirmed teams. The card mentions each linked captain, shows the
red and blue team names, displays “Match in 15, Invites in 10” and the official start in the reader’s time zone, and opens the public match page.
The worker checks every ten seconds. If it restarts during the final 15 minutes,
it can still send the reminder before kickoff. Each fixture and start time gets
one reminder. A new official time gets its own reminder window. Cancelled and
already-started matches are skipped.

## Configure the site

Set `OCLR_DISCORD_RESULT_KEY` to a stable 64-character hexadecimal value in
the site's private runtime environment. Generate the key with
`openssl rand -hex 32` and transfer it directly to the environment or secret
manager. The site uses `APP_URL` for the links in Discord messages. Apply the
release migration before starting the release. The normal Node site process
runs the delivery worker when both the key and site origin are configured.

Webhook credentials are encrypted with this key in PostgreSQL. Keep the key
stable across restarts and releases. If it must be replaced, enter each webhook
again. The tournament settings expose the delivery outcome and number of
deliveries needing review. A server-side Discord outage never reverses a
published result.

## Check delivery

Save the webhook and language, then select **Test result channel**. The test
works while automatic notifications are disabled. It sends a labeled message
to the saved Discord channel without publishing a result or creating a result
delivery. The edition audit records the test attempt without the webhook URL.

Use a dedicated staging edition and Discord test channel. Submit and approve a
result, then publish it. Compare the Discord score and match link with the public
page. Publish a correction, then withdraw the result. Check that Discord updates
the same message. Disable or replace the destination and confirm that waiting
messages for the old channel are cancelled.

The worker retries safe transient failures and respects Discord's retry interval.
When a request might have succeeded without a response, the delivery requires
review. Check the channel before posting a replacement manually. If a prior
message is gone or its webhook can no longer edit it, use Discord moderation
tools to reconcile that message. Replace the webhook in tournament settings if
the active credential is invalid.

See [competition workflows](competition-operations.md) and
[Discord's webhook endpoint](https://docs.discord.com/developers/resources/webhook).
