import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { inArray } from "drizzle-orm";
import { db, closeDb } from "../../src/db";
import { users } from "../../src/db/schema";
import { assertTestDatabase } from "../database";
import {
  finishDiscordLink,
  publicPlayerContacts,
  savePlayerQq,
  startDiscordLink,
  unlinkPlayerDiscord,
} from "../../src/lib/player-contacts";
import { playerContactWrite } from "../../src/lib/player-contact-contract";

const url = process.env.TEST_DATABASE_URL;
const owner = {
  osuId: 18890001,
  username: "Contact fixture",
  tokenHash: "session-one",
  expiresAt: new Date(),
};
const other = { ...owner, osuId: 18890002, tokenHash: "session-two" };
const discordId = "123456789012345678";
async function callback(session: typeof owner) {
  const start = new URL(await startDiscordLink(session));
  expect(start.searchParams.get("scope")).toBe("identify");
  return new URLSearchParams({
    state: start.searchParams.get("state")!,
    code: "test-code",
  });
}
function mockDiscord() {
  const fetch = vi.fn(async (url: string) =>
    url.endsWith("/token")
      ? Response.json({ access_token: "test-only" })
      : Response.json({ id: discordId, username: "fixture" }),
  );
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
describe.skipIf(!url)("player-owned public contacts", () => {
  beforeAll(async () => {
    assertTestDatabase(url);
    vi.stubEnv("DATABASE_URL", url!);
    vi.stubEnv("APP_URL", "https://oclr.example.test");
    vi.stubEnv("DISCORD_CLIENT_ID", "1234");
    vi.stubEnv("DISCORD_CLIENT_SECRET", "test-only");
    await db()
      .insert(users)
      .values(
        [owner, other].map(({ osuId, username }) => ({ osuId, username })),
      );
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => {
    await db()
      .delete(users)
      .where(inArray(users.osuId, [owner.osuId, other.osuId]));
    await closeDb();
    vi.unstubAllEnvs();
  });
  it("publishes only explicit details and requires the initiating session to finish the latest link", async () => {
    expect(await publicPlayerContacts(owner.osuId)).toBeNull();
    expect(
      playerContactWrite.request.safeParse({
        action: "qq",
        qq: "12345",
        osuId: other.osuId,
      }).success,
    ).toBe(false);
    await expect(savePlayerQq(owner.osuId, "qq123")).rejects.toThrow();
    await savePlayerQq(owner.osuId, "12345");
    const fetch = mockDiscord();
    const stale = await callback(owner);
    const params = await callback(owner);
    expect(await finishDiscordLink(owner, stale)).toBe("failed");
    expect(
      await finishDiscordLink({ ...owner, tokenHash: other.tokenHash }, params),
    ).toBe("failed");
    expect(fetch).not.toHaveBeenCalled();
    expect(await finishDiscordLink(owner, params)).toBe("linked");
    expect(await finishDiscordLink(owner, params)).toBe("failed");
    expect(await publicPlayerContacts(owner.osuId)).toEqual({
      qq: "12345",
      discordId,
      discordUsername: "fixture",
    });
    expect(await finishDiscordLink(other, await callback(other))).toBe("taken");
    expect(await publicPlayerContacts(other.osuId)).toBeNull();
    const pending = await callback(owner);
    await unlinkPlayerDiscord(owner.osuId);
    expect(await finishDiscordLink(owner, pending)).toBe("failed");
    expect(await publicPlayerContacts(owner.osuId)).toEqual({
      qq: "12345",
      discordId: null,
      discordUsername: null,
    });
    await savePlayerQq(owner.osuId, "");
    expect(await publicPlayerContacts(owner.osuId)).toBeNull();
  });
});
