import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { english } from "../../src/i18n/translate";
import { ConfirmMutation } from "../../src/components/confirm-mutation";
import { ForceFixtureDelete } from "../../src/components/force-fixture-delete";
import { MappoolSuggester } from "../../src/components/mappool-suggester";
import { PlayerRatingImport } from "../../src/components/player-rating-import";
import { ManualRegistration } from "../../src/components/manual-registration";
import { BulkManualRegistration } from "../../src/components/bulk-manual-registration";
import { TeamEditor } from "../../src/components/team-editor";
import { RefereeAssignment } from "../../src/components/referee-assignment";
import { SignedMessageBoard } from "../../src/components/player-message-board";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("../../src/i18n/shared", () => ({
  useAppTranslations: () => english,
}));

describe("unified OCLR dialog UI", () => {
  it("renders neutral and destructive tones in ConfirmMutation", () => {
    const neutral = renderToStaticMarkup(
      <ConfirmMutation
        label="Publish pool"
        title="Publish mappool?"
        description="Make this mappool public."
        url="/api/admin/tournaments/s11/mappools"
        payload={{ action: "publish", confirmed: true }}
      />,
    );
    expect(neutral).toContain('data-tone="neutral"');
    expect(neutral).toContain('aria-label="Close"');
    expect(neutral).toContain(">Cancel<");
    expect(neutral).toContain(">Confirm<");

    const destructiveByClass = renderToStaticMarkup(
      <ConfirmMutation
        label="Delete fixture"
        className="secondary destructive-action"
        title="Delete fixture?"
        url="/api/admin/tournaments/s11/matches"
        payload={{ action: "update", confirmed: true }}
      />,
    );
    expect(destructiveByClass).toContain('data-tone="danger"');

    const destructiveByAction = renderToStaticMarkup(
      <ConfirmMutation
        label="Remove map"
        title="Remove map from pool?"
        url="/api/admin/tournaments/s11/mappools"
        payload={{ action: "entry_remove", confirmed: true }}
      />,
    );
    expect(destructiveByAction).toContain('data-tone="danger"');

    const overrideNeutral = renderToStaticMarkup(
      <ConfirmMutation
        label="Remove map"
        title="Remove map from pool?"
        destructive={false}
        url="/api/admin/tournaments/s11/mappools"
        payload={{ action: "entry_remove", confirmed: true }}
      />,
    );
    expect(overrideNeutral).toContain('data-tone="neutral"');
  });

  it("renders ForceFixtureDelete with danger 3-zone dialog shell", () => {
    const html = renderToStaticMarkup(
      <ForceFixtureDelete slug="s11" fixtureId="fx-1" onDeleted={() => {}} />,
    );
    expect(html).toContain("oclr-dialog oclr-dialog--md oclr-dialog--danger");
    expect(html).toContain("oclr-dialog-header");
    expect(html).toContain("oclr-dialog-body");
    expect(html).toContain("oclr-dialog-footer");
    expect(html).toContain("oclr-dialog-btn--danger");
    expect(html).toContain('aria-label="Close"');
    expect(html).toContain(">Cancel<");
    expect(html).toContain(">Reload deletion preview<");
  });

  it("renders Archetype C admin form dialogs with 3-zone structure and single Close button", () => {
    const dialogs = [
      renderToStaticMarkup(
        <MappoolSuggester
          url="/api/admin/tournaments/s11/mappools"
          poolId="pool-1"
          version={1}
          entryId="entry-1"
          disabled={false}
          mappoolers={[{ osuId: 101, username: "MapperA" }]}
          candidates={[]}
        />,
      ),
      renderToStaticMarkup(
        <MappoolSuggester
          url="/api/admin/tournaments/s11/mappools"
          poolId="pool-1"
          version={1}
          entryId="entry-1"
          disabled={false}
          mappoolers={[{ osuId: 101, username: "MapperA" }]}
          candidates={[]}
          saved={{
            entryId: "entry-1",
            osuId: null,
            username: "Guest Mapper",
            candidateId: null,
          }}
        />,
      ),
      renderToStaticMarkup(<PlayerRatingImport edition="s11" />),
      renderToStaticMarkup(
        <ManualRegistration
          edition={{ slug: "s11", name: "OCLR Season 11" }}
        />,
      ),
      renderToStaticMarkup(
        <BulkManualRegistration
          edition={{ slug: "s11", name: "OCLR Season 11" }}
        />,
      ),
      renderToStaticMarkup(
        <TeamEditor
          slug="s11"
          version={1}
          team={
            {
              id: "team-1",
              name: "Alpha",
              captainId: 101,
              avatarKey: null,
              avatarVersion: 0,
              members: [],
              coaches: [],
              groups: [],
              unpublished: false,
              seedRank: null,
              captain: { osuId: 101, username: "CapA" },
            } as unknown as React.ComponentProps<typeof TeamEditor>["team"]
          }
        />,
      ),
      renderToStaticMarkup(
        <RefereeAssignment
          slug="s11"
          fixture={
            {
              id: "fx-1",
              label: "QF1",
              scheduledAt: null,
              timeZone: "Asia/Shanghai",
              assignmentRevision: 1,
              refereeIds: [],
              referees: [],
            } as unknown as React.ComponentProps<
              typeof RefereeAssignment
            >["fixture"]
          }
          data={
            {
              canManage: true,
              eligibleReferees: [{ osuId: 201, username: "RefOne" }],
              fixtures: [],
            } as unknown as React.ComponentProps<
              typeof RefereeAssignment
            >["data"]
          }
        />,
      ),
    ];

    for (const html of dialogs) {
      expect(html).toContain("oclr-dialog");
      expect(html).toContain("oclr-dialog-header");
      expect(html).toContain("oclr-dialog-body");
      expect(html).toContain("oclr-dialog-footer");
      expect(html).toContain('aria-label="Close"');
      expect(html).toContain(">Cancel<");
      // Header X is the sole Close button so role queries stay unambiguous.
      expect(html).not.toContain(">Close<");
    }

    const manualSuggesterHtml = dialogs[1];
    expect(manualSuggesterHtml).toContain(">Choose from list<");
    expect(manualSuggesterHtml).toContain(">Enter manually<");
    expect(manualSuggesterHtml).toContain('value="Guest Mapper"');
    expect(manualSuggesterHtml).toContain(">Clear suggester<");
  });

  it("renders SignedMessageBoard in pinned review drawer mode", () => {
    const sampleReviews = [
      {
        id: "rev-1",
        authorId: 501,
        author: "PlayerOne",
        text: "Crisp jump rhythm.",
        rating: 4,
        version: "1",
        createdAt: "2026-11-20T10:00:00.000Z",
        updatedAt: "2026-11-20T10:00:00.000Z",
      },
    ];

    const canReview = renderToStaticMarkup(
      <SignedMessageBoard
        endpoint="/api/tournaments/s11/mappools/entries/e1/beatmaps/123/reviews"
        name="Kingslayer"
        signedIn
        viewerId={999}
        showAll
        pinnedComposer
        review
        shareHref="/tournaments/s11/mappools?bid=123&comment=true"
        headerSlot={<div className="map-review-summary">Summary</div>}
        initialMessages={sampleReviews}
      />,
    );
    expect(canReview).toContain("event-drawer-board");
    expect(canReview).toContain("event-drawer-scroll");
    expect(canReview).toContain("event-thread-actions");
    expect(canReview).toContain("event-thread-share");
    expect(canReview).toContain('aria-label="Copy URL"');
    expect(canReview).toContain("event-message-entry is-threaded");
    expect(canReview).toContain('aria-label="Rating: 4 out of 5"');
    expect(canReview).toContain("map-review-score-value");
    expect(canReview.match(/opacity:1/g)).toHaveLength(4);
    expect(canReview.match(/opacity:0\.2/g)).toHaveLength(1);
    expect(canReview).toContain("event-drawer-composer");
    expect(canReview).toContain("map-review-stars-inline");
    expect(canReview).toContain("Post review");

    const loadingReview = renderToStaticMarkup(
      <SignedMessageBoard
        endpoint="/api/tournaments/s11/mappools/entries/e1/beatmaps/123/reviews"
        name="Kingslayer"
        signedIn={false}
        showAll
        pinnedComposer
        review
        headerSlot={<div className="map-review-summary">Summary</div>}
      />,
    );
    expect(loadingReview).toContain("event-review-skeleton");
    expect(loadingReview).toContain('aria-label="Loading…"');
    expect(loadingReview.match(/event-review-skeleton-card/g)).toHaveLength(3);

    const splitReview = renderToStaticMarkup(
      <SignedMessageBoard
        endpoint="/api/tournaments/s11/mappools/entries/e1/beatmaps/123/reviews"
        name="Kingslayer"
        signedIn
        viewerId={999}
        showAll
        pinnedComposer
        splitLayout
        review
        headerSlot={<div className="map-review-summary">Summary</div>}
        initialMessages={sampleReviews}
      />,
    );
    expect(splitReview).toContain("map-review-split-body");
    expect(splitReview).toContain("map-review-split-summary");
    expect(splitReview).toContain("map-review-split-reviews");
    expect(splitReview).toContain("event-drawer-composer");

    const alreadyReviewed = renderToStaticMarkup(
      <SignedMessageBoard
        endpoint="/api/tournaments/s11/mappools/entries/e1/beatmaps/123/reviews"
        name="Kingslayer"
        signedIn
        viewerId={501}
        showAll
        pinnedComposer
        review
        initialMessages={sampleReviews}
      />,
    );
    expect(alreadyReviewed).toContain('data-own="true"');
    expect(alreadyReviewed).not.toContain("event-drawer-composer");

    const signedOut = renderToStaticMarkup(
      <SignedMessageBoard
        endpoint="/api/tournaments/s11/mappools/entries/e1/beatmaps/123/reviews"
        name="Kingslayer"
        signedIn={false}
        showAll
        pinnedComposer
        review
        initialMessages={sampleReviews}
      />,
    );
    expect(signedOut).toContain("event-signed-out-bar");
    expect(signedOut).toContain("Sign in with osu! to review this map");
  });
});
