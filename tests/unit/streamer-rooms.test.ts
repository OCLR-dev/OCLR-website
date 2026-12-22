import { edition } from "../fixtures/edition";
import { participantConfiguration } from "../../src/lib/participant-configuration";
import { expect, it } from "vitest";
import {
  legacyStreamerRooms,
  publicStreamerChannel,
} from "../../src/lib/streamer-channels";
import { streamerRoomsSchema } from "../../src/lib/streamer-room-model";

it("isolates published stream rooms and allows revoking legacy links", () => {
  const legacy = legacyStreamerRooms("s11");
  expect(legacy).toHaveLength(4);
  const { osuId, url } = legacy[0];
  const rooms = [{ osuId, url: "https://example.org/season" }];
  expect(publicStreamerChannel("s11", osuId)).toBe(url);
  expect(publicStreamerChannel("s11", osuId, [])).toBeUndefined();
  expect(publicStreamerChannel("other", osuId)).toBeUndefined();
  expect(publicStreamerChannel("other", osuId, rooms)).toBe(rooms[0].url);
  expect(publicStreamerChannel("other", 1, rooms)).toBeUndefined();
  expect(streamerRoomsSchema.safeParse([...rooms, ...rooms]).success).toBe(
    false,
  );
  for (const invalid of [
    "http://example.org",
    "https://user@example.org",
    "javascript:alert(1)",
  ]) {
    const bad = [{ osuId, url: invalid }];
    expect(streamerRoomsSchema.safeParse(bad).success).toBe(false);
    expect(publicStreamerChannel("s11", osuId, bad)).toBeUndefined();
  }
});

it("keeps the room directory and season setup out of public and applicant reads", () => {
  const source = {
    ...edition,
    streamerRooms: legacyStreamerRooms("s11"),
    draftPreset: { mode: "snake" as const, rounds: 2 },
    questionTemplate: [],
    seasonSettings: {
      ratingImport: true,
      ratingRefresh: true,
      referee: "split-v1" as const,
      ratings: false,
      branding: "standard" as const,
      playoffs: "standard" as const,
    },
  };
  const result = participantConfiguration(source);
  expect(result).toStrictEqual({
    ...edition,
    seasonSettings: {
      ratings: false,
      branding: "standard",
      playoffs: "standard",
    },
  });
  expect(source.streamerRooms).toHaveLength(4);
});
