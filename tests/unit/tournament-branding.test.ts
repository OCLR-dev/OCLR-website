import { describe, expect, it } from "vitest";
import { prepareArtwork } from "../../src/lib/edition-artwork";
import {
  artworkPath,
  artworkUploadLimit,
} from "../../src/lib/edition-artwork-model";
import { portableEdition } from "../../src/lib/historical-season-json";
import sharp from "sharp";
import {
  editionSchema,
  normalizeEditionBranding,
} from "../../src/lib/editions";
import { archiveKeyVisual } from "../../src/lib/archive-key-visual";
import { historicalTournamentOverview } from "../../src/lib/public-read-models";
import { edition } from "../fixtures/edition";
import { historicalArchive } from "../fixtures/historical-archive";

const assets = [
  { src: "/archive/s8/thumbnail.webp", width: 1920, height: 1080 },
  { src: "/archive/s9/thumbnail.webp", width: 1920, height: 1080 },
  { src: "/archive/s10/thumbnail.webp", width: 1024, height: 1024 },
];

describe("built-in tournament branding (#356)", () => {
  it.each(assets)(
    "accepts and projects $src using the unchanged asset's own dimensions",
    async (asset) => {
      const configured = editionSchema.parse({
        ...edition,
        branding: { logo: asset.src, keyVisual: asset.src, background: null },
      });
      const metadata = await sharp(`public${asset.src}`).metadata();
      expect({ width: metadata.width, height: metadata.height }).toEqual({
        width: asset.width,
        height: asset.height,
      });
      expect(archiveKeyVisual(historicalArchive, asset.src)).toEqual(asset);
      expect(
        historicalTournamentOverview(configured, historicalArchive).keyVisual,
      ).toEqual(asset);
      expect(
        archiveKeyVisual(
          {
            sourceUrl:
              "https://docs.google.com/spreadsheets/d/16ASDCD95p3TgfjgSHCjXmRN3KJuuAD4KS0fImpcTiiM/edit",
          },
          asset.src,
        ),
      ).toEqual(asset);
    },
  );
  it("maps stored pre-WebP branding onto the current artwork", () => {
    const configured = editionSchema.parse(
      normalizeEditionBranding({
        ...edition,
        branding: {
          logo: "/archive/s9/thumbnail.png",
          keyVisual: "/archive/s10/thumbnail.png",
          background: null,
        },
      }),
    );
    expect(configured.branding).toEqual({
      logo: "/archive/s9/thumbnail.webp",
      keyVisual: "/archive/s10/thumbnail.webp",
      background: null,
    });
    expect(
      archiveKeyVisual(historicalArchive, "/archive/s9/thumbnail.png"),
    ).toEqual({
      src: "/archive/s9/thumbnail.webp",
      width: 1920,
      height: 1080,
    });
  });
  it("keeps existing choices and clearing while refusing arbitrary paths and URLs", () => {
    for (const src of [
      null,
      "/oclr-s11-key-visual.webp",
      "/archive/s1/key-visual.webp",
      "/archive/s3/key-visual.avif",
      "/archive/s4/key-visual.avif",
      "/archive/s5/key-visual.webp",
    ])
      expect(
        editionSchema.shape.branding.safeParse({
          logo: null,
          background: null,
          keyVisual: src,
        }).success,
      ).toBe(true);
    for (const src of [
      "https://example.com/art.png",
      "/archive/s8/unknown.png",
      "/archive/s8/../s10/thumbnail.png",
    ])
      expect(
        editionSchema.shape.branding.safeParse({
          logo: null,
          background: null,
          keyVisual: src,
        }).success,
      ).toBe(false);
    expect(archiveKeyVisual(historicalArchive, null)).toBeUndefined();
    expect(
      archiveKeyVisual(
        {
          sourceUrl:
            "https://docs.google.com/spreadsheets/d/12BGS8WRnl10OdeUKyvmOypFzpTYCpHgx9QY1mw-0hlw/edit",
        },
        null,
      ),
    ).toEqual(assets[2]);
  });
});

describe("season uploads", () => {
  it("keeps landscape artwork proportions and rejects oversized or unsupported input", async () => {
    const picture = (width: number) =>
      sharp({ create: { width, height: 100, channels: 3, background: "blue" } })
        .jpeg()
        .toBuffer()
        .then((b) => b.toString("base64"));
    const valid = await picture(200);
    const { keyVisual } = await prepareArtwork({ keyVisual: valid });
    expect(await sharp(keyVisual).metadata()).toMatchObject({
      width: 200,
      height: 100,
      format: "webp",
    });
    await expect(
      prepareArtwork({ background: await picture(4097) }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      prepareArtwork({
        logo: Buffer.from('<svg width="1" height="1"></svg>').toString(
          "base64",
        ),
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      prepareArtwork({
        logo: valid,
        background: Buffer.alloc(artworkUploadLimit).toString("base64"),
      }),
    ).rejects.toMatchObject({ status: 413 });
  });
  it("limits historical transfers to portable settings and static artwork", () => {
    const saved = portableEdition({
      ...edition,
      branding: {
        ...edition.branding,
        logo: artworkPath(edition.slug, crypto.randomUUID()),
        keyVisual: assets[0].src,
      },
      community: { discord: null },
      questionTemplate: [],
    });
    expect(saved.branding).toEqual({
      logo: null,
      background: null,
      keyVisual: assets[0].src,
    });
    expect(saved).not.toHaveProperty("community");
    expect(saved).not.toHaveProperty("questionTemplate");
  });
});
