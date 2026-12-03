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
      renderToStaticMarkup(<PlayerRatingImport />),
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
  });
});
