import { expect, it } from "vitest";
import sharp from "sharp";
import { english } from "../../src/i18n/translate";
import { renderDiscordResultImage } from "../../src/lib/discord-result-image";
import type { PublicFixture } from "../../src/lib/competition-read-contracts";

it("reuses the correct result header when reposting a previous season", async () => {
  const fixture = {
    home: { team: { id: "a", name: "Red" } },
    away: { team: { id: "b", name: "Blue" } },
    label: "GF",
    roundName: "Final",
    result: { homeWins: 1, awayWins: 0, winnerTeamId: "a" },
  } as PublicFixture;
  const header = async (slug: string, name: string) => {
    const png = await renderDiscordResultImage(
      slug,
      name,
      fixture,
      [{ kind: "game", side: null, winner: "red", slot: "NM1", score: [1, 0] }],
      english,
      { branding: "nebula-v1" },
    );
    // Exclude the random gallery portrait from this comparison.
    return sharp(png)
      .extract({ left: 100, top: 10, width: 800, height: 100 })
      .raw()
      .toBuffer();
  };
  const previous = await header("s11", "OCLR S11");
  const next = await header(
    "s12",
    "OCLR Season 12 · " + "Synthetic ".repeat(8),
  );
  expect(next.equals(previous)).toBe(false);
  expect((await header("s11", "OCLR S11")).equals(previous)).toBe(true);
});
