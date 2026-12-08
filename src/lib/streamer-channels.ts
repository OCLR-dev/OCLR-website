import streamerChannels from "@/data/streamer-channels.json" with { type: "json" };
import { httpsLinkUrl } from "./https-link";

type ArchivedRoom = { streamer: string; url: string };

const live: Partial<Record<string, Partial<Record<number, string>>>> =
  streamerChannels.live;
const archive: Partial<Record<string, Partial<Record<string, ArchivedRoom>>>> =
  streamerChannels.archive;

export function publicStreamerChannel(edition: string, osuId: number) {
  return httpsLinkUrl.safeParse(live[edition]?.[osuId]).data;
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
