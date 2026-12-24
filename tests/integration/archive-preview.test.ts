import { createHash } from "node:crypto";
import { archiveArtworkSetIds } from "../../src/lib/archive-artwork";
import { downloadBeatmapMirror } from "../../src/lib/beatmap-cache-mirror";
import { cleanupArchiveMirrors } from "../../src/lib/archive-mirror";
import { HttpError } from "../../src/lib/http-error";
import {
  mkdir,
  mkdtemp,
  readdir,
  realpath,
  rm,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import { strToU8, zipSync } from "fflate";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  GET,
  HEAD,
} from "../../src/app/api/tournaments/[edition]/mappools/archive-preview/[beatmapId]/[hash]/[asset]/route";
import { POST } from "../../src/app/api/admin/tournaments/[edition]/mappools/archive/[beatmapId]/beatmap-cache/route";
import {
  archiveBeatmapCacheStatus,
  changeArchiveBeatmapCache,
} from "../../src/lib/archive-cache-management";
import {
  archiveBeatmapCache,
  editionEvents,
  users,
  staffRoles,
} from "../../src/db/schema";
import { db, closeDb } from "../../src/db";
import {
  archiveBeatmapIndex,
  cleanupArchiveBeatmaps,
  indexArchiveBeatmaps,
} from "../../src/lib/archive-beatmap-cache";
import { archivePreviews } from "../../src/lib/archive-preview";
import { assertTestDatabase } from "../database";
import { statisticsArchive } from "../fixtures/archive-statistics";
import { edition } from "../fixtures/edition";
import { seedEditions } from "../fixtures/editions";

vi.mock("../../src/lib/archive-artwork", () => ({
  archiveArtworkSetIds: vi.fn(),
}));
vi.mock("../../src/lib/beatmap-cache-mirror", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../src/lib/beatmap-cache-mirror")
  >()),
  downloadBeatmapMirror: vi.fn(),
}));
const admin = { osuId: 185001, username: "Synthetic Admin" };
const mapper = { osuId: 185002, username: "Synthetic Mapper" };
const tester = { osuId: 185003, username: "Synthetic Tester" };
vi.mock("../../src/lib/auth/user", () => ({
  requireUser: vi.fn(async () => mapper),
}));
const lookupSetIds = vi.mocked(archiveArtworkSetIds);
const download = vi.mocked(downloadBeatmapMirror);
const url = process.env.TEST_DATABASE_URL;
function difficulty(bid: number, mode = 0) {
  return strToU8(
    `osu file format v14\n[General]\nMode:${mode}\nAudioFilename:test.wav\n[Metadata]\nBeatmapID:${bid}\nBeatmapSetID:999001\n[HitObjects]\n64,64,500,1,0\n`,
  );
}
const files = {
  "first.osu": difficulty(10001),
  "second.osu": difficulty(10002),
  "outside.osu": difficulty(10003),
  "mania.osu": difficulty(10004, 3),
  "test.wav": strToU8("synthetic fixture"),
};
const bytes = zipSync(files);
const season = {
  ...edition,
  slug: "s7",
  status: "completed",
  registration: null,
  published: true,
  archive: statisticsArchive,
};
function asset(
  hash: string,
  beatmapId = "10001",
  asset = "beatmap.osz",
  edition = "s7",
) {
  return GET(new Request("https://oclr.example.test/"), {
    params: Promise.resolve({ edition, beatmapId, hash, asset }),
  });
}

describe.skipIf(!url)("published historical Auto preview", () => {
  let root: string, source: string, cache: string, osz: string;
  beforeAll(() => {
    assertTestDatabase(url);
    vi.stubEnv("DATABASE_URL", url!);
  });
  beforeEach(async () => {
    lookupSetIds.mockReset().mockResolvedValue({});
    download.mockReset().mockResolvedValue(Buffer.from(bytes));
    await db().execute(sql`TRUNCATE edition_state, users CASCADE`);
    await seedEditions([season]);
    root = await realpath(
      await mkdtemp(join(tmpdir(), "oclr-archive-preview-")),
    );
    source = join(root, "source");
    const media = join(root, "media");
    cache = join(media, "archive-beatmaps");
    osz = join(source, "set.osz");
    await mkdir(source);
    await mkdir(join(media, "replay-skins"), { recursive: true });
    await writeFile(
      join(media, "replay-skins", "default.osk"),
      "synthetic skin",
    );
    await writeFile(osz, bytes);
    vi.stubEnv("OCLR_MEDIA_DIR", media);
    vi.stubEnv("OCLR_ARCHIVE_OSZ_DIR", source);
  });
  afterEach(async () => {
    if (root) await rm(root, { recursive: true, force: true });
  });
  afterAll(async () => {
    await closeDb();
    vi.unstubAllEnvs();
  });

  it("only caches on OSZ playback and shares one verified package across difficulties", async () => {
    expect(await indexArchiveBeatmaps(true)).toMatchObject({ indexed: 3 });
    expect(await archivePreviews(statisticsArchive)).toEqual({});
    await indexArchiveBeatmaps();
    const previews = await archivePreviews(statisticsArchive);
    expect(Object.keys(previews)).toEqual(["10001", "10002"]);
    const first = previews[10001].beatmapMd5!;
    expect(previews[10001]).toEqual({
      assetsUrl: `/api/tournaments/s7/mappools/archive-preview/10001/${first}`,
      beatmapMd5: first,
    });
    expect(HEAD().status).toBe(405);
    expect((await asset(first, "10001", "skin.osk")).status).toBe(200);
    expect(await readdir(cache)).toEqual(["index.json"]);
    const responses = await Promise.all([
      asset(first),
      asset(previews[10002].beatmapMd5!, "10002"),
    ]);
    for (const response of responses) {
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
    }
    const cached = (await readdir(cache)).filter((name) =>
      name.endsWith(".osz"),
    );
    expect(cached).toHaveLength(1);
    await writeFile(join(cache, cached[0]), "corrupt");
    expect(new Uint8Array(await (await asset(first)).arrayBuffer())).toEqual(
      bytes,
    );
    await unlink(osz);
    expect((await asset(first)).status).toBe(200);
    const later = Date.now() + 2 * 86400000;
    expect(await cleanupArchiveBeatmaps(later)).toBe(0);
    await seedEditions([{ ...season, published: false }]);
    expect((await asset(first)).status).toBe(404);
    expect((await asset(first, "10001", "skin.osk")).status).toBe(404);
    await indexArchiveBeatmaps();
    expect(await cleanupArchiveBeatmaps()).toBe(0);
    expect(await cleanupArchiveBeatmaps(later)).toBe(1);
    expect(await readdir(cache)).toEqual(["index.json"]);
  });

  it("rejects unlisted and changed targets before serving bytes", async () => {
    await indexArchiveBeatmaps();
    const index = await archiveBeatmapIndex();
    const hash = index[10001].md5;
    expect((await asset(index[10003].md5, "10003")).status).toBe(404);
    expect((await asset(index[10002].md5)).status).toBe(404);
    expect((await asset(hash, "10001", "replay.osr")).status).toBe(404);
    expect((await asset(hash, "10001", "beatmap.osz", "s8")).status).toBe(404);
    const archive = structuredClone(statisticsArchive);
    archive.pools[0].maps[0].difficultySnapshot = {
      beatmapId: 10001,
      ruleset: "osu",
      checksum: index[10002].md5,
      fetchedAt: "2026-11-05T00:00:00Z",
      base: {
        stars: null,
        bpm: 180,
        duration: 0,
        ar: 9,
        od: 8,
        cs: 4,
        hp: null,
      },
      variants: {},
    };
    await seedEditions([{ ...season, archive }]);
    expect((await archivePreviews(archive))[10001]).toBeUndefined();
    expect((await asset(hash)).status).toBe(404);
    await seedEditions([season]);
    await writeFile(osz, "different bytes");
    expect((await asset(hash)).status).toBe(409);
    expect(await readdir(cache)).toEqual(["index.json"]);
    await indexArchiveBeatmaps();
    expect((await asset(hash)).status).toBe(404);
  });

  it("excludes ambiguous BIDs, non-standard maps, unsafe archives and symlinks", async () => {
    await writeFile(
      join(source, "duplicate.osz"),
      zipSync({
        ...files,
        "first.osu": strToU8(
          new TextDecoder().decode(files["first.osu"]) + "\n",
        ),
      }),
    );
    await symlink(osz, join(source, "alias.osz"));
    await writeFile(
      join(source, "unsafe.osz"),
      zipSync({ ...files, "../bad": strToU8("x") }),
    );
    expect(await indexArchiveBeatmaps()).toMatchObject({
      files: 3,
      indexed: 2,
      ambiguous: [10001],
      skipped: ["unsafe.osz"],
    });
    expect(Object.keys(await archivePreviews(statisticsArchive))).toEqual([
      "10002",
    ]);
    vi.stubEnv("OCLR_DATA_SOURCE", "remote");
    try {
      expect(await archivePreviews(statisticsArchive)).toEqual({});
      expect(
        (await asset((await archiveBeatmapIndex())[10002].md5, "10002")).status,
      ).toBe(404);
    } finally {
      vi.stubEnv("OCLR_DATA_SOURCE", "database");
    }
  });

  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const approval = {
    setId: 999001,
    sha256,
    publicDomainAudio: true,
    publicDistribution: true,
  };
  async function approve(rows: unknown[] = [approval]) {
    await writeFile(
      join(root, "media", "archive-mirror-approvals.json"),
      JSON.stringify(rows),
    );
  }
  async function mirrorSeason() {
    vi.stubEnv("OCLR_ARCHIVE_OSZ_DIR", undefined);
    const archive = structuredClone(statisticsArchive);
    for (const map of archive.pools[0].maps) {
      map.beatmapSetId = approval.setId;
      map.downloadMirror = "https://github.com/example/ignored.osz";
    }
    await seedEditions([{ ...season, archive }]);
    return archive;
  }

  async function management() {
    const archive = await mirrorSeason();
    vi.stubEnv("APP_URL", "https://oclr.example.test");
    vi.stubEnv("ADMIN_OSU_IDS", String(admin.osuId));
    await db().insert(users).values([admin, mapper, tester]);
    await db()
      .insert(staffRoles)
      .values([
        {
          userId: mapper.osuId,
          role: "mappooler",
          editionSlug: "s7",
          grantedBy: admin.osuId,
        },
        {
          userId: tester.osuId,
          role: "tester",
          editionSlug: "s7",
          grantedBy: admin.osuId,
        },
      ]);
    return archive;
  }

  async function manage(
    action: "sync" | "upload" | "remove",
    version: number,
    content: Uint8Array = bytes,
    mirror: "catboy" | "beatconnect" | "sayobot" | "saved" = "catboy",
  ) {
    const form = new FormData();
    form.set("confirmed", "true");
    form.set("action", action);
    form.set("expectedVersion", String(version));
    if (action === "sync") form.set("mirror", mirror);
    if (action === "upload")
      form.set("file", new File([new Uint8Array(content)], "synthetic.osz"));
    return POST(
      new Request(
        "https://oclr.example.test/api/admin/tournaments/s7/mappools/archive/10001/beatmap-cache",
        {
          method: "POST",
          headers: { Origin: "https://oclr.example.test" },
          body: form,
        },
      ),
      { params: Promise.resolve({ edition: "s7", beatmapId: "10001" }) },
    );
  }

  it("lets a scoped manager upload without a library or set ID, preserves good bytes on error and audits versioned removal", async () => {
    const archive = await management();
    for (const map of archive.pools[0].maps) delete map.beatmapSetId;
    await seedEditions([{ ...season, archive }]);
    const key = "cache-" + sha256;
    expect((await manage("sync", 0)).status).toBe(409);
    expect(download).not.toHaveBeenCalled();
    const response = await manage("upload", 0);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      version: 1,
      mirrors: [],
      package: { source: "upload", size: bytes.length },
    });
    expect((await archivePreviews(archive))[10001].assetsUrl).toContain(key);
    expect((await asset(key, "10002")).status).toBe(404);
    expect(
      (
        await manage(
          "upload",
          1,
          zipSync({
            "wrong.osu": difficulty(10002),
            "test.wav": files["test.wav"],
          }),
        )
      ).status,
    ).toBe(409);
    expect((await manage("remove", 0)).status).toBe(409);
    expect(Buffer.from(await (await asset(key)).arrayBuffer())).toEqual(
      Buffer.from(bytes),
    );
    await seedEditions([{ ...season, archive, published: false }]);
    expect((await asset(key)).status).toBe(404);
    expect((await manage("upload", 1)).status).toBe(404);
    await seedEditions([{ ...season, archive }]);
    expect((await manage("remove", 1)).status).toBe(200);
    expect((await asset(key)).status).toBe(404);
    expect((await manage("upload", 0)).status).toBe(409);
    expect(await archiveBeatmapCacheStatus(admin, "s7", "10001")).toEqual({
      version: 2,
      mirrors: [],
      package: null,
    });
    const events = await db()
      .select()
      .from(editionEvents)
      .where(sql`kind='archive_beatmap_cache'`);
    expect(events).toHaveLength(2);
    expect(events).toContainEqual(
      expect.objectContaining({
        actorId: mapper.osuId,
        detail: expect.objectContaining({
          beatmapId: 10001,
          action: "upload",
          after: sha256,
        }),
      }),
    );
  });

  it("syncs directly from Catboy with built-in failover without an approval file, serves Auto preview and revokes on removal", async () => {
    const archive = await management();
    const key = "cache-" + sha256;
    const expectedMd5 = createHash("md5")
      .update(difficulty(10001))
      .digest("hex");
    // Visitors cannot trigger downloads or pick mirrors without an approval file.
    expect(await archivePreviews(archive)).toEqual({});
    expect((await asset("set-999001")).status).toBe(404);
    expect((await asset(sha256)).status).toBe(404);
    expect(download).not.toHaveBeenCalled();

    const status = await archiveBeatmapCacheStatus(admin, "s7", "10001");
    expect(status.mirrors.map((m) => m.id)).toEqual([
      "catboy",
      "beatconnect",
      "sayobot",
    ]);
    // Archival download links cannot be requested via the saved mirror slot.
    expect((await manage("sync", 0, bytes, "saved")).status).toBe(409);
    expect(download).not.toHaveBeenCalled();

    // Mirror download failure leaves nothing cached.
    download.mockRejectedValueOnce(new HttpError(502, "Mirror unavailable"));
    expect((await manage("sync", 0)).status).toBe(502);
    expect(await archivePreviews(archive)).toEqual({});

    // Mismatched set ID or difficulty checksum is rejected before storing.
    download.mockResolvedValueOnce(
      Buffer.from(
        zipSync({
          "wrong-set.osu": strToU8(
            "osu file format v14\n[General]\nMode:0\nAudioFilename:test.wav\n[Metadata]\nBeatmapID:10001\nBeatmapSetID:999002\n[HitObjects]\n64,64,500,1,0\n",
          ),
          "test.wav": files["test.wav"],
        }),
      ),
    );
    expect((await manage("sync", 0)).status).toBe(409);
    expect(await db().select().from(archiveBeatmapCache)).toEqual([]);

    // Successful Catboy sync without archive-mirror-approvals.json passes fallback mirrors.
    const synced = await manage("sync", 0);
    expect(synced.status).toBe(200);
    expect(await synced.json()).toMatchObject({
      version: 1,
      package: { source: "mirror", size: bytes.length },
    });
    const [primary, , fallbacks] = download.mock.calls.at(-1)!;
    expect(primary.href).toBe("https://catboy.best/d/999001");
    expect(fallbacks?.map((entry) => entry.href)).toEqual([
      "https://beatconnect.io/b/999001",
      "https://dl.sayobot.cn/beatmaps/download/full/999001",
    ]);

    const previews = await archivePreviews(archive);
    expect(previews[10001]).toEqual({
      assetsUrl: `/api/tournaments/s7/mappools/archive-preview/10001/${key}`,
      beatmapMd5: expectedMd5,
    });
    const callsBeforePlay = download.mock.calls.length;
    const playback = await asset(key);
    expect(playback.status).toBe(200);
    expect(playback.headers.get("X-Beatmap-MD5")).toBe(expectedMd5);
    expect(Buffer.from(await playback.arrayBuffer())).toEqual(
      Buffer.from(bytes),
    );
    expect(download).toHaveBeenCalledTimes(callsBeforePlay);

    // An empty or differing legacy approval file does not break a manager-synced cache.
    await approve([]);
    expect((await asset(key)).status).toBe(200);

    // Failed replacement preserves the working cache.
    download.mockRejectedValueOnce(new HttpError(502, "Mirror unavailable"));
    expect((await manage("sync", 1)).status).toBe(502);
    expect((await asset(key)).status).toBe(200);

    // Known difficulty checksum mismatch blocks playback and sync.
    const mismatched = structuredClone(archive);
    mismatched.pools[0].maps[0].difficultySnapshot = {
      beatmapId: 10001,
      ruleset: "osu",
      checksum: "b".repeat(32),
      fetchedAt: "2026-11-05T00:00:00Z",
      base: {
        stars: null,
        bpm: 180,
        duration: 0,
        ar: 9,
        od: 8,
        cs: 4,
        hp: null,
      },
      variants: {},
    };
    await seedEditions([{ ...season, archive: mismatched }]);
    expect((await asset(key)).status).toBe(404);
    expect((await manage("sync", 1)).status).toBe(409);
    await seedEditions([{ ...season, archive }]);
    expect((await asset(key)).status).toBe(200);

    // Removal revokes playback and records both audit events.
    expect((await manage("remove", 1)).status).toBe(200);
    expect((await asset(key)).status).toBe(404);
    expect((await manage("sync", 1)).status).toBe(409);
    const events = await db()
      .select()
      .from(editionEvents)
      .where(sql`kind='archive_beatmap_cache'`);
    expect(events).toHaveLength(2);
    expect(events).toContainEqual(
      expect.objectContaining({
        actorId: mapper.osuId,
        detail: expect.objectContaining({
          beatmapId: 10001,
          action: "sync",
          mirror: "catboy",
          version: 1,
          after: sha256,
        }),
      }),
    );
  });

  it("checks scope before consuming a body and rejects lost access or identity changes during mirror I/O", async () => {
    const archive = await management();
    const read = vi.fn();
    await expect(
      changeArchiveBeatmapCache(
        tester,
        "s7",
        "10001",
        read,
        new AbortController().signal,
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect(read).not.toHaveBeenCalled();
    await expect(
      archiveBeatmapCacheStatus(mapper, "s8", "10001"),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      archiveBeatmapCacheStatus(admin, "s7", "10003"),
    ).rejects.toMatchObject({ status: 404 });

    // Archive set ID changing during download is rejected with 409.
    download.mockImplementationOnce(async () => {
      const changed = structuredClone(archive);
      for (const map of changed.pools[0].maps) map.beatmapSetId = 999002;
      await seedEditions([{ ...season, archive: changed }]);
      return Buffer.from(bytes);
    });
    expect((await manage("sync", 0)).status).toBe(409);
    await seedEditions([{ ...season, archive }]);

    // Unpublishing during download is rejected with 404.
    download.mockImplementationOnce(async () => {
      await seedEditions([{ ...season, archive, published: false }]);
      return Buffer.from(bytes);
    });
    expect((await manage("sync", 0)).status).toBe(404);
    await seedEditions([{ ...season, archive }]);

    // Revoking manage_mappools during download is rejected with 403.
    download.mockImplementationOnce(async () => {
      await db().delete(staffRoles);
      return Buffer.from(bytes);
    });
    expect((await manage("sync", 0)).status).toBe(403);
    expect(await db().select().from(archiveBeatmapCache)).toEqual([]);
  });

  it("resolves missing archive set IDs through official lookup for Catboy sync and Auto preview (#2439)", async () => {
    const archive = await management();
    for (const map of archive.pools[0].maps) delete map.beatmapSetId;
    await seedEditions([{ ...season, archive }]);
    const key = "cache-" + sha256;

    // Without static setId or lookup hit, sync is unavailable.
    lookupSetIds.mockResolvedValueOnce({ 10001: null });
    expect((await archiveBeatmapCacheStatus(admin, "s7", "10001")).mirrors).toEqual([]);
    lookupSetIds.mockResolvedValueOnce({ 10001: null });
    expect((await manage("sync", 0)).status).toBe(409);
    expect(download).not.toHaveBeenCalled();

    // Official lookup supplies the set ID for staff sync without enabling visitor downloads.
    lookupSetIds.mockResolvedValue({ 10001: 999001 });
    expect(await archivePreviews(archive)).toEqual({});
    expect((await asset("set-999001")).status).toBe(404);
    expect(download).not.toHaveBeenCalled();

    const status = await archiveBeatmapCacheStatus(admin, "s7", "10001");
    expect(status.mirrors.map((m) => m.id)).toEqual([
      "catboy",
      "beatconnect",
      "sayobot",
    ]);
    const synced = await manage("sync", 0);
    expect(synced.status).toBe(200);
    expect(await synced.json()).toMatchObject({
      version: 1,
      mirrors: [
        { id: "catboy", name: "Catboy" },
        { id: "beatconnect", name: "BeatConnect" },
        { id: "sayobot", name: "Sayobot" },
      ],
      package: { source: "mirror", size: bytes.length },
    });
    expect(download.mock.calls[0][0].href).toBe("https://catboy.best/d/999001");

    // Public Auto preview reads the cached package without calling official lookup.
    lookupSetIds.mockClear();
    expect((await archivePreviews(archive))[10001].assetsUrl).toContain(key);
    expect((await asset(key)).status).toBe(200);
    expect(lookupSetIds).not.toHaveBeenCalled();

    // A conflicting static beatmapSetId blocks playback of the older cache.
    const conflict = structuredClone(archive);
    for (const map of conflict.pools[0].maps) map.beatmapSetId = 999002;
    await seedEditions([{ ...season, archive: conflict }]);
    expect((await asset(key)).status).toBe(404);

    // Restoring and removing revokes playback cleanly.
    await seedEditions([{ ...season, archive }]);
    const removed = await manage("remove", 1);
    expect(removed.status).toBe(200);
    expect(await removed.json()).toMatchObject({
      version: 2,
      mirrors: [
        { id: "catboy", name: "Catboy" },
        { id: "beatconnect", name: "BeatConnect" },
        { id: "sayobot", name: "Sayobot" },
      ],
      package: null,
    });
    expect((await asset(key)).status).toBe(404);
  });

  it("records the first verified digest without a prefilled SHA-256 and rejects changed repair bytes", async () => {
    const archive = await mirrorSeason();
    await approve(
      [999001, 999002].map((setId) => ({
        setId,
        publicDomainAudio: true,
        publicDistribution: true,
      })),
    );
    const key = "set-999001";
    const preview = (await archivePreviews(archive))[10001];
    expect(preview.assetsUrl).toBe(
      `/api/tournaments/s7/mappools/archive-preview/10001/${key}`,
    );
    expect((await asset(key, "10001", "skin.osk")).status).toBe(200);
    expect(download).not.toHaveBeenCalled();
    const [one, two] = await Promise.all([asset(key), asset(key, "10002")]);
    expect(one.status).toBe(200);
    expect(two.status).toBe(200);
    expect(one.headers.get("X-Beatmap-MD5")).not.toEqual(
      two.headers.get("X-Beatmap-MD5"),
    );
    const dir = join(root, "media", "archive-mirrors");
    const name = `${key}-${sha256}.osz`;
    expect(await readdir(dir)).toEqual([name]);
    expect((await asset(key)).status).toBe(200);
    expect(download).toHaveBeenCalledTimes(1);
    await writeFile(join(dir, name), "damaged");
    download.mockResolvedValueOnce(
      Buffer.from(zipSync({ ...files, "extra.txt": strToU8("new version") })),
    );
    expect((await asset(key)).status).toBe(409);
    expect(await readdir(dir)).toEqual([name]);
    expect(new Uint8Array(await (await asset(key)).arrayBuffer())).toEqual(
      bytes,
    );
    const later = Date.now() + 2 * 86400000;
    await writeFile(join(dir, key + ".osz"), "unmanaged");
    expect(await cleanupArchiveMirrors(later)).toBe(0);
    await approve([]);
    expect((await asset(key)).status).toBe(404);
    expect(await cleanupArchiveMirrors(later)).toBe(1);
    expect(await readdir(dir)).toEqual([key + ".osz"]);
  });

  it("loads a preapproved set only on first play and returns each exact difficulty hash", async () => {
    const archive = await mirrorSeason();
    await approve();
    const previews = await archivePreviews(archive);
    expect(previews[10001]).toEqual({
      assetsUrl: `/api/tournaments/s7/mappools/archive-preview/10001/${sha256}`,
      beatmapMd5: null,
    });
    expect((await asset(sha256, "10001", "skin.osk")).status).toBe(200);
    expect(download).not.toHaveBeenCalled();
    const responses = await Promise.all([
      asset(sha256),
      asset(sha256, "10002"),
      asset(sha256),
    ]);
    for (const [i, response] of responses.entries()) {
      expect(response.status).toBe(200);
      expect(response.headers.get("X-Beatmap-MD5")).toBe(
        createHash("md5")
          .update(difficulty(i === 1 ? 10002 : 10001))
          .digest("hex"),
      );
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
    }
    const [first, , others] = download.mock.calls[0];
    expect(first.href).toBe("https://beatconnect.io/b/999001");
    expect(others?.map((url) => url.host)).toEqual([
      "dl.sayobot.cn",
      "catboy.best",
    ]);
    expect((await asset(sha256)).status).toBe(200);
    expect(download).toHaveBeenCalledTimes(1);
    const dir = join(root, "media", "archive-mirrors");
    expect(await readdir(dir)).toEqual([sha256 + ".osz"]);
    await writeFile(join(dir, sha256 + ".osz"), "damaged");
    expect((await asset(sha256)).status).toBe(200);
    expect(download).toHaveBeenCalledTimes(2);
    const later = Date.now() + 2 * 86400000;
    expect(await cleanupArchiveMirrors(later)).toBe(0);
    await approve([]);
    expect((await asset(sha256)).status).toBe(404);
    expect(await cleanupArchiveMirrors(later)).toBe(1);
  });

  it("prefers an indexed local match and refuses a different embedded set on a mirror miss", async () => {
    const archive = await mirrorSeason();
    await approve();
    vi.stubEnv("OCLR_ARCHIVE_OSZ_DIR", source);
    await indexArchiveBeatmaps();
    const preview = (await archivePreviews(archive))[10001];
    expect(preview.beatmapMd5).toBe(
      createHash("md5").update(difficulty(10001)).digest("hex"),
    );
    expect((await asset(preview.beatmapMd5!)).status).toBe(200);
    expect((await asset(sha256)).status).toBe(404);
    expect(download).not.toHaveBeenCalled();
    vi.stubEnv("OCLR_ARCHIVE_OSZ_DIR", undefined);
    const setId = 999002;
    archive.pools[0].maps[0].beatmapSetId = setId;
    await seedEditions([{ ...season, archive }]);
    await approve([{ ...approval, setId }]);
    expect((await asset(sha256)).status).toBe(409);
    expect(await readdir(join(root, "media"))).not.toContain("archive-mirrors");
  });

  it("does not request unknown, unapproved, forged or unpublished targets", async () => {
    const archive = await mirrorSeason();
    expect(await archivePreviews(archive)).toEqual({});
    expect((await asset("set-999001")).status).toBe(404);
    for (const rows of [
      [{ ...approval, publicDomainAudio: false }],
      [{ ...approval, publicDistribution: false }],
      [approval, approval],
      [{ ...approval, setId: 999002 }],
    ]) {
      await approve(rows);
      expect((await asset(sha256)).status).toBe(404);
    }
    await approve();
    expect((await asset(sha256, "10003")).status).toBe(404);
    expect((await asset("1".repeat(64))).status).toBe(404);
    expect((await asset(sha256, "10001", "replay.osr")).status).toBe(404);
    await seedEditions([{ ...season, archive, published: false }]);
    expect((await asset(sha256)).status).toBe(404);
    expect(download).not.toHaveBeenCalled();
  });

  it("rejects a mismatched package or saved checksum, retries errors and rechecks publication before storing", async () => {
    const archive = await mirrorSeason();
    await approve();
    download
      .mockRejectedValueOnce(new HttpError(502, "Unavailable"))
      .mockResolvedValueOnce(Buffer.from("wrong"));
    expect((await asset(sha256)).status).toBe(502);
    expect((await asset(sha256)).status).toBe(409);
    const map = archive.pools[0].maps[0];
    map.difficultySnapshot = {
      beatmapId: 10001,
      ruleset: "osu",
      checksum: "b".repeat(32),
      fetchedAt: "2026-11-05T00:00:00Z",
      base: {
        stars: null,
        bpm: 180,
        duration: 0,
        ar: 9,
        od: 8,
        cs: 4,
        hp: null,
      },
      variants: {},
    };
    await seedEditions([{ ...season, archive }]);
    expect((await asset(sha256)).status).toBe(409);
    delete map.difficultySnapshot;
    await seedEditions([{ ...season, archive }]);
    download.mockImplementationOnce(async () => {
      await seedEditions([{ ...season, archive, published: false }]);
      return Buffer.from(bytes);
    });
    expect((await asset(sha256)).status).toBe(404);
    expect(await readdir(join(root, "media"))).not.toContain("archive-mirrors");
    await seedEditions([{ ...season, archive }]);
    expect((await asset(sha256)).status).toBe(200);
  });
});
