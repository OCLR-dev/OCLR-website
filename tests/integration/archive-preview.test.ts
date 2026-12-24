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

const url = process.env.TEST_DATABASE_URL;
function difficulty(bid: number, mode = 0) {
  return strToU8(
    `osu file format v14\n[General]\nMode:${mode}\nAudioFilename:test.wav\n[Metadata]\nBeatmapID:${bid}\n[HitObjects]\n64,64,500,1,0\n`,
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
    const first = previews[10001].beatmapMd5;
    expect(previews[10001]).toEqual({
      assetsUrl: `/api/tournaments/s7/mappools/archive-preview/10001/${first}`,
      beatmapMd5: first,
    });
    expect(HEAD().status).toBe(405);
    expect((await asset(first, "10001", "skin.osk")).status).toBe(200);
    expect(await readdir(cache)).toEqual(["index.json"]);
    const responses = await Promise.all([
      asset(first),
      asset(previews[10002].beatmapMd5, "10002"),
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
});
