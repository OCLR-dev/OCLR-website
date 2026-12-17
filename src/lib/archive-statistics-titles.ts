import { archiveStatisticsTitle } from "./archive-map-metadata";
import type { EventPoolFixture } from "./archive-mappool-statistics";
import type { StatisticsPlay } from "./archive-statistics-model";

export function displayArchivePlays(slug: string, plays: StatisticsPlay[]) {
  return plays.map((play) => {
    const title = archiveStatisticsTitle(slug, play.beatmapId, play.title);
    return title === play.title ? play : { ...play, title };
  });
}

// Pool rows also include unplayed maps and take precedence over play labels.
export function displayArchivePoolFixtures(
  slug: string,
  fixtures: EventPoolFixture[],
) {
  return fixtures.map((fixture) =>
    fixture.maps
      ? {
          ...fixture,
          maps: fixture.maps.map((map) => ({
            ...map,
            title: archiveStatisticsTitle(slug, map.mapId, map.title),
          })),
        }
      : fixture,
  );
}
