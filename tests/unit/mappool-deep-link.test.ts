import { describe, expect, it } from "vitest";
import {
  findMappoolDeepLinkTarget,
  mappoolReviewShareHref,
  normalizeMappoolSlot,
} from "../../src/lib/mappool-deep-link";

const pools = [
  {
    id: "group",
    entries: [
      {
        id: "entry-nm1",
        category: "NM",
        position: 1,
        beatmapId: 123467,
      },
      {
        id: "entry-tb",
        category: "TB",
        position: 1,
        beatmapId: null,
      },
    ],
  },
  {
    id: "final",
    entries: [
      {
        id: "entry-hd1",
        category: "HD",
        position: 1,
        beatmapId: 123467,
      },
    ],
  },
];

describe("public mappool deep links", () => {
  it("locates a beatmap by BID and falls back to the first matching pool", () => {
    expect(findMappoolDeepLinkTarget(pools, { bid: "123467" })).toEqual({
      poolId: "group",
      entryId: "entry-nm1",
      comment: false,
    });
  });

  it("uses slots when an archived beatmap has no BID", () => {
    expect(findMappoolDeepLinkTarget(pools, { slot: "tb" })).toEqual({
      poolId: "group",
      entryId: "entry-tb",
      comment: false,
    });
    expect(normalizeMappoolSlot(" nm5 ")).toBe("NM5");
    expect(normalizeMappoolSlot("not a slot")).toBeNull();
  });

  it("opens comments only when a valid target is present", () => {
    expect(
      findMappoolDeepLinkTarget(pools, { bid: "123467", comment: true }),
    ).toMatchObject({ entryId: "entry-nm1", comment: true });
    expect(findMappoolDeepLinkTarget(pools, { comment: true })).toBeNull();
    expect(
      findMappoolDeepLinkTarget(pools, { bid: "missing", comment: true }),
    ).toBeNull();
  });

  it("honours an explicit pool when locating a slot or BID", () => {
    expect(
      findMappoolDeepLinkTarget(pools, { bid: "123467" }, "final"),
    ).toMatchObject({ poolId: "final", entryId: "entry-hd1" });
    expect(
      findMappoolDeepLinkTarget(pools, { slot: "nm1" }, "final"),
    ).toBeNull();
  });

  it("uses archive slots as the scroll target when no BID is saved", () => {
    const archive = [
      {
        id: "archive-pool",
        entries: [
          { slot: "NM5", beatmapId: null },
          { slot: "NM6", beatmapId: 456789 },
        ],
      },
    ];
    expect(findMappoolDeepLinkTarget(archive, { slot: "nm5" })).toEqual({
      poolId: "archive-pool",
      entryId: "NM5",
      comment: false,
    });
    expect(findMappoolDeepLinkTarget(archive, { bid: "456789" })).toEqual({
      poolId: "archive-pool",
      entryId: "NM6",
      comment: false,
    });
  });

  it("builds review share links that reopen the same map comments", () => {
    expect(
      mappoolReviewShareHref("synthetic", {
        beatmapId: 123467,
        slot: "NM1",
      }),
    ).toBe("/tournaments/synthetic/mappools?bid=123467&comment=true");
    expect(
      mappoolReviewShareHref("synthetic", {
        beatmapId: null,
        slot: "TB",
      }),
    ).toBe("/tournaments/synthetic/mappools?slot=TB&comment=true");
  });
});
