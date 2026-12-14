import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en";
import { FixtureManager } from "../../src/components/fixture-manager";
import { RemoteReadOnlyContext } from "../../src/components/staff-read-only";
import { fixtureCommandInput } from "../../src/lib/fixture-write-contracts";
import type { FixtureWorkspace } from "../../src/lib/fixture-reads";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams("view=schedule"),
}));

const homeId = "11111111-1111-4111-8111-111111111111";
const awayId = "22222222-2222-4222-8222-222222222222";
const stageId = "33333333-3333-4333-8333-333333333333";
const roundId = "44444444-4444-4444-8444-444444444444";
const draft1Id = "77777777-7777-4777-8777-777777777777";
const draft2Id = "88888888-8888-4888-8888-888888888888";
const publishedId = "99999999-9999-4999-8999-999999999999";

function workspace(overrides?: Partial<FixtureWorkspace>): FixtureWorkspace {
  return {
    timeZone: "Asia/Taipei",
    canManage: true,
    canViewAll: true,
    stages: [
      {
        id: stageId,
        editionSlug: "s11",
        kind: "knockout",
        version: 1,
        groupConfiguration: null,
        groupsPublishedAt: null,
      },
    ],
    rounds: [
      {
        stage: "knockout",
        round: {
          id: roundId,
          editionSlug: "s11",
          stageId,
          name: "Semi Final",
          position: 1,
          version: 1,
          scoringRules: null,
          standingsRules: null,
        },
      },
    ],
    teams: [
      {
        id: homeId,
        name: "Red Team",
        captainId: 101,
        members: [{ osuId: 101, username: "RedCap" }],
        unpublished: false,
      },
      {
        id: awayId,
        name: "Blue Team",
        captainId: 201,
        members: [{ osuId: 201, username: "BlueCap" }],
        unpublished: false,
      },
    ],
    pools: [],
    eligibleReferees: [],
    fixtures: [
      {
        id: draft1Id,
        editionSlug: "s11",
        roundId,
        label: "L1",
        homeTeamId: homeId,
        awayTeamId: awayId,
        scheduledAt: new Date("2026-12-19T11:00:00Z"),
        timeZone: "Asia/Taipei",
        status: "scheduled",
        mappoolId: null,
        position: 1,
        homeSourceId: null,
        homeSourceOutcome: null,
        awaySourceId: null,
        awaySourceOutcome: null,
        publishedAt: null,
        assignmentRevision: 0,
        streamRevision: 0,
        version: 1,
        updatedAt: new Date("2026-12-14T00:00:00Z"),
        referees: [],
        refereeIds: [],
        result: null,
      },
      {
        id: draft2Id,
        editionSlug: "s11",
        roundId,
        label: "L2",
        homeTeamId: awayId,
        awayTeamId: homeId,
        scheduledAt: new Date("2026-12-19T12:00:00Z"),
        timeZone: "Asia/Taipei",
        status: "scheduled",
        mappoolId: null,
        position: 2,
        homeSourceId: null,
        homeSourceOutcome: null,
        awaySourceId: null,
        awaySourceOutcome: null,
        publishedAt: null,
        assignmentRevision: 0,
        streamRevision: 0,
        version: 2,
        updatedAt: new Date("2026-12-14T00:00:00Z"),
        referees: [],
        refereeIds: [],
        result: null,
      },
      {
        id: publishedId,
        editionSlug: "s11",
        roundId,
        label: "W1",
        homeTeamId: homeId,
        awayTeamId: awayId,
        scheduledAt: new Date("2026-12-20T12:00:00Z"),
        timeZone: "Asia/Taipei",
        status: "scheduled",
        mappoolId: null,
        position: 3,
        homeSourceId: null,
        homeSourceOutcome: null,
        awaySourceId: null,
        awaySourceOutcome: null,
        publishedAt: new Date("2026-12-14T00:00:00Z"),
        assignmentRevision: 0,
        streamRevision: 0,
        version: 3,
        updatedAt: new Date("2026-12-14T00:00:00Z"),
        referees: [],
        refereeIds: [],
        result: null,
      },
    ],
    ...overrides,
  };
}

describe("Fixture bulk publish contract and schedule UI", () => {
  beforeEach(() => vi.stubGlobal("React", React));
  afterEach(() => vi.unstubAllGlobals());

  it("validates bulk_publish payloads and rejects empty or duplicate target lists", () => {
    const valid = fixtureCommandInput.safeParse({
      action: "bulk_publish",
      confirmed: true,
      targets: [
        { fixtureId: draft1Id, expectedVersion: 1 },
        { fixtureId: draft2Id, expectedVersion: 2 },
      ],
    });
    expect(valid.success).toBe(true);

    const duplicate = fixtureCommandInput.safeParse({
      action: "bulk_publish",
      confirmed: true,
      targets: [
        { fixtureId: draft1Id, expectedVersion: 1 },
        { fixtureId: draft1Id, expectedVersion: 1 },
      ],
    });
    expect(duplicate.success).toBe(false);

    const empty = fixtureCommandInput.safeParse({
      action: "bulk_publish",
      confirmed: true,
      targets: [],
    });
    expect(empty.success).toBe(false);
  });

  it("shows Bulk publish button and Unpublished filter chip for managers on schedule view, and hides Bulk publish in read-only or non-manager mode", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <FixtureManager slug="s11" data={workspace()} />
      </NextIntlClientProvider>,
    );
    expect(html).toContain("Bulk publish (2)");
    expect(html).toContain("Unpublished");

    const readOnlyHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <RemoteReadOnlyContext value={true}>
          <FixtureManager slug="s11" data={workspace()} />
        </RemoteReadOnlyContext>
      </NextIntlClientProvider>,
    );
    expect(readOnlyHtml).not.toContain("Bulk publish (2)");

    const nonManagerHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <FixtureManager
          slug="s11"
          data={workspace({ canManage: false, canViewAll: false })}
        />
      </NextIntlClientProvider>,
    );
    expect(nonManagerHtml).not.toContain("Bulk publish (2)");
    expect(nonManagerHtml).not.toMatch(
      /<button[^>]*aria-pressed="false"[^>]*>Unpublished/,
    );
  });
});
