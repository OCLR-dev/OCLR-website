import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import en from "../../messages/en";
import { CaptainManager } from "../../src/components/captain-manager";
import type { captainSetup } from "../../src/lib/captain-reads";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

type Setup = Awaited<ReturnType<typeof captainSetup>>;

function makeSetup(poolCount = 24, locked = false): Setup {
  const pool = Array.from({ length: poolCount }, (_, index) => ({
    userId: 5000001 + index,
    username: `PoolPlayer${index + 1}`,
    unavailableReason: null,
  }));
  return {
    version: 3,
    locked,
    availabilityLocked: locked,
    poolPublished: false,
    captains: [
      {
        userId: 1001,
        username: "AlphaCaptain",
        position: 1,
        published: true,
        teamId: "team-1",
        teamName: "Starlight Vanguard",
      },
      {
        userId: 1002,
        username: "BetaCaptain",
        position: 2,
        published: true,
        teamId: null,
        teamName: null,
      },
    ],
    candidates: [
      { userId: 1001, username: "AlphaCaptain", unavailableReason: null },
      { userId: 1002, username: "BetaCaptain", unavailableReason: null },
      ...pool,
      {
        userId: 9001,
        username: "UnavailablePlayer",
        unavailableReason: "Exam conflict",
      },
    ],
    pool,
  };
}

describe("CaptainManager UI", () => {
  it("renders readiness summary, compact captain rows with team badges, quick replace action, and 18-per-page pool pagination", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <CaptainManager
          slug="s11"
          setup={makeSetup(24, false)}
          identities={{
            1001: {
              avatarUrl: null,
              countryCode: "TW",
              countryName: "Taiwan",
            },
          }}
        />
      </NextIntlClientProvider>,
    );

    // Readiness summary strip & status pills
    expect(html).toContain('aria-label="Captain setup summary"');
    expect(html).toContain("Setup unlocked");
    expect(html).toContain("Captains: public");
    expect(html).toContain("Draft pool: internal");
    expect(html).toContain("/admin/tournaments/s11/teams");

    // Compact captain rows with team badge & quick Replace trigger (before Unappoint)
    expect(html).toContain('data-compact="true"');
    expect(html).toContain("Starlight Vanguard");
    expect(html).toContain("No team assigned");
    expect(html).toContain('aria-label="Replace AlphaCaptain"');
    expect(html).toContain("Unappoint");

    // 18 players per page (24 players -> Page 1 of 2, PoolPlayer18 visible, PoolPlayer19 on page 2)
    expect(html).toContain("Page 1 of 2");
    expect(html).toContain("PoolPlayer18");
    expect(html).not.toContain('data-player-id="5000019"');

    // Does not render an unavailable players tab in the pool panel
    expect(html).not.toContain("Exam conflict");
  });

  it("shows locked state and hides quick replace controls when setup is locked", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <CaptainManager slug="s11" setup={makeSetup(5, true)} />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("Setup locked");
    expect(html).not.toContain('aria-label="Replace AlphaCaptain"');
    expect(html).not.toContain("Save captain order");
  });
});
