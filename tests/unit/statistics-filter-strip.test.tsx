import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import en from "../../messages/en";
import {
  StatisticsFilterStrip,
  type StatisticsFilterOption,
} from "../../src/components/statistics-filter-strip";

describe("StatisticsFilterStrip compact single-row UI", () => {
  const teams: StatisticsFilterOption[] = Array.from({ length: 7 }, (_, i) => ({
    value: `team-${i + 1}`,
    label: `Team ${i + 1}`,
    primaryArtwork: i === 0 ? "/api/teams/team-1/avatar?v=1" : undefined,
    artwork: [],
  }));

  it("renders compact avatar chips with an expand toggle when expandable and > 5 options", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <StatisticsFilterStrip
          label="Team"
          allLabel="All teams"
          options={teams}
          value="team-2"
          showAvatars
          expandable
          onChange={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain('aria-label="Team"');
    expect(html).toContain("All teams");
    expect(html).toContain("Team 1");
    expect(html).toContain("/api/teams/team-1/avatar?v=1");
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("Expand all (7)");
  });

  it("omits expand toggle and avatars for compact round strips", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <StatisticsFilterStrip
          label="Rounds"
          allLabel="All rounds"
          options={[
            { value: "group", label: "Group Stage" },
            { value: "final", label: "Final" },
          ]}
          value=""
          onChange={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("All rounds");
    expect(html).toContain("Group Stage");
    expect(html).not.toContain("Expand all");
    expect(html).not.toContain("<img");
  });
});
