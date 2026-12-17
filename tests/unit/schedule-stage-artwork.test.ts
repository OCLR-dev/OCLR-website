import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import earlyPools from "../../docs/imports/early-season-mappools.json";
import { archiveBracket } from "../../src/lib/archive-bracket";
import { archivePoolMetadata } from "../../src/lib/archive-map-metadata";
import {
  archiveCompetitionArtwork,
  archivePoolListArtwork,
  archiveStatisticsStageArtwork,
} from "../../src/lib/archive-pool-artwork";
import { historicalArchiveSchema } from "../../src/lib/historical-archive";
import { parseMappoolName } from "../../src/lib/mappool-label";

describe("historical schedule artwork", () => {
  for (const season of [1, 2, 3]) {
    it(`has saved covers for all S${season} pool buttons`, () => {
      const slug = `s${season}` as keyof typeof earlyPools.seasons;
      for (const source of earlyPools.seasons[slug]) {
        const { pool, setIds } = archivePoolMetadata(source, slug);
        expect(
          archivePoolListArtwork(pool, setIds).length,
          pool.id,
        ).toBeGreaterThan(0);
      }
    });
  }

  for (const season of [4, 5, 6, 7, 8, 9, 10]) {
    it(`uses the relevant S${season} pools for both competition stages`, () => {
      const slug = `s${season}`;
      const archive = historicalArchiveSchema.parse(
        JSON.parse(readFileSync(`docs/imports/${slug}-archive.json`, "utf8")),
      );
      const metadata = archive.pools.map((pool) =>
        archivePoolMetadata(pool, slug),
      );
      const setIds = Object.assign({}, ...metadata.map(({ setIds }) => setIds));
      const artwork = archiveCompetitionArtwork(
        archive,
        archiveBracket(archive, (id) => id),
        metadata.map(({ pool }) => pool),
        setIds,
      );
      const expected = {
        group: new Set<string>(),
        knockout: new Set<string>(),
      };
      for (const { pool } of metadata) {
        const covers = archivePoolListArtwork(pool, setIds);
        expect(covers.length, pool.id).toBeGreaterThan(0);
        const kind = parseMappoolName(pool.name, pool.id)?.kind;
        if (kind === "captain" || kind === "coach") continue;
        const group =
          kind === "group" ||
          (season === 5 && ["pool-1", "pool-2"].includes(pool.id));
        const knockout = !group;
        if (group) for (const url of covers) expected.group.add(url);
        if (knockout) for (const url of covers) expected.knockout.add(url);
      }
      expect(new Set(artwork.group)).toEqual(expected.group);
      expect(new Set(artwork.knockout)).toEqual(expected.knockout);

      const statisticsArtwork = archiveStatisticsStageArtwork(
        archive,
        archiveBracket(archive, (id) => id),
        metadata.map(({ pool }) => pool),
        setIds,
      );
      expect(statisticsArtwork.group).toEqual(artwork.group);
      expect(statisticsArtwork.knockout).toEqual(artwork.knockout);
      const recordedStages = new Set(
        archive.matches
          .filter((match) => match.stage)
          .map((match) => match.stage),
      );
      expect(
        [...recordedStages].some(
          (stage) => (statisticsArtwork[stage]?.length ?? 0) > 0,
        ),
      ).toBe(true);
    });
  }
});
