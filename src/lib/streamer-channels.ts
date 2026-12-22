import streamerChannels from "@/data/streamer-channels.json" with { type: "json" };
import { httpsLinkUrl } from "./https-link";

import type { StreamerRooms } from "./streamer-room-model";

type ArchivedRoom = { streamer: string; url: string };

const live: Partial<Record<string, Partial<Record<number, string>>>> =
  streamerChannels.live;
const archive: Partial<Record<string, Partial<Record<string, ArchivedRoom>>>> =
  streamerChannels.archive;

// An explicit empty list withdraws the legacy mappings for this edition.
export function publicStreamerChannel(
  edition: string,
  osuId: number,
  rooms?: StreamerRooms,
) {
  const url =
    rooms === undefined
      ? live[edition]?.[osuId]
      : rooms.find((room) => room.osuId === osuId)?.url;
  return httpsLinkUrl.safeParse(url).data;
}

export function legacyStreamerRooms(slug: string): StreamerRooms {
  return Object.entries(live[slug] ?? {}).flatMap(([id, url]) =>
    url && httpsLinkUrl.safeParse(url).success
      ? [{ osuId: Number(id), url }]
      : [],
  );
}

export function archiveStreamerChannel(
  edition: string,
  matchId: string,
  streamer: string | null,
) {
  const room = archive[edition]?.[matchId];
  if (!room || room.streamer !== streamer) return undefined;
  return httpsLinkUrl.safeParse(room.url).data;
}
