import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import {
  MatchBansEditor,
  MatchBansSummary,
} from "../../src/components/match-bans-editor";
import type { MatchReview } from "../../src/lib/result-review";

const teams: MatchReview["context"]["teams"] = [
  { id: "home", name: "Club A", captainId: 101, members: [] },
  { id: "away", name: "Club B", captainId: 202, members: [] },
];
const pool: MatchReview["context"]["pool"] = {
  id: "round",
  version: 1,
  name: "Round",
  fmMode: null,
  fmRestrictions: "",
  entries: [
    { beatmapId: 1, category: "NM", position: 1, title: "Opening song" },
    { beatmapId: 2, category: "HD", position: 1, title: "Hidden song" },
    { beatmapId: 3, category: "TB", position: 1, title: "Deciding song" },
  ],
};
const bans = [{ teamId: "away", beatmapId: 2, category: "HD", slot: "HD1" }];

it("shows only eligible maps on backfill and keeps played maps and TB locked in the proposal list", () => {
  const render = (backfill: boolean) =>
    renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={{ ui: {} }} timeZone="UTC">
        <MatchBansEditor
          pool={pool}
          teams={teams}
          bans={bans}
          playedBeatmapIds={new Set([1])}
          defaultToUnplayed={backfill}
          onChange={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
  const backfill = render(true);
  expect(backfill).not.toContain("Opening song");
  expect(backfill).not.toContain("Deciding song");
  expect(backfill).toMatch(
    /aria-label="HD1 · Club B[^"]*" aria-pressed="true"/,
  );
  const proposal = render(false);
  expect(proposal).toContain("Opening song");
  expect(proposal).toContain("Deciding song");
  expect(proposal).not.toMatch(/aria-label="(?:NM1|TB) · /);
});

it("pairs recorded slots with their team's map titles and preserves bans absent from the pool", () => {
  const html = renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={{ ui: {} }} timeZone="UTC">
      <MatchBansSummary
        pool={pool}
        teams={teams}
        bans={[
          ...bans,
          { teamId: "home", beatmapId: 50, category: "HR", slot: "HR2" },
        ]}
      />
    </NextIntlClientProvider>,
  );
  expect(html).toMatch(
    /Red team.*Club A.*HR2.*Beatmap 50.*Blue team.*Club B.*HD1.*Hidden song/,
  );
});
