import { editionBrand } from "./edition-brand";
import type { SeasonSettings } from "./season-settings";
import { randomInt } from "node:crypto";
import path from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import { english, type AppTranslator } from "@/i18n/translate";
import type { PublicFixture } from "./competition-read-contracts";
import { slotModInfo } from "./mod-colors";
import { liruGallery } from "./wiki-articles";
import type { RundownRow } from "./discord-result-rundown";

const gallery = liruGallery(english).gallery;
const red = "#e35568",
  blue = "#497fd7",
  white = "#f6f5fa";
const escape = (s: string) =>
  s
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

// Pango measures the actual glyphs before fitting a label, including mixed CJK/Latin team names.
async function label(
  text: string,
  size: number,
  width: number,
  height: number,
  x: number,
  y: number,
  color = white,
  bold = false,
): Promise<OverlayOptions & { left: number }> {
  const input = await sharp({
    text: {
      text: `<span foreground="${color}">${escape(text.trim() || "—")}</span>`,
      rgba: true,
      font: `sans-serif ${bold ? "bold " : ""}${size}`,
      dpi: 72,
    },
  })
    .png()
    .toBuffer();
  const fit = await sharp(input)
    .resize(width, height, { fit: "inside", withoutEnlargement: true })
    .png()
    .toBuffer({ resolveWithObject: true });
  return {
    input: fit.data,
    left: Math.round(x - fit.info.width / 2),
    top: Math.round(y - fit.info.height / 2),
  };
}

export async function renderDiscordResultImage(
  slug: string,
  editionName: string,
  fixture: PublicFixture,
  rows: RundownRow[],
  tr: AppTranslator,
  seasonSettings?: SeasonSettings,
) {
  const { home, away, result } = fixture;
  if (!result || !home.team || !away.team)
    throw new Error("A public score is required.");
  const games = rows.filter((row) => row.score !== null);
  const columnWidth = Math.max(
    68,
    Math.min(82, Math.floor(920 / Math.max(1, games.length))),
  );
  const gridWidth = games.length * columnWidth;
  const extraWidth = Math.max(0, gridWidth - 920);
  const headingOffset = Math.round(extraWidth / 2);
  const root = path.join(process.cwd(), "public");
  const art = gallery[randomInt(gallery.length)];
  const portrait = await sharp(path.join(root, art.src))
    .trim({ background: "#00000000", threshold: 5 })
    .resize(300, 452, { fit: "inside" })
    .png()
    .toBuffer({ resolveWithObject: true });
  const layers: (OverlayOptions & { left: number })[] = [];
  const brand = editionBrand({ slug, seasonSettings }, "result");
  const logo = brand.result
    ? await sharp(path.join(root, brand.result))
        .resize(870, brand.numbered ? 88 : 60, { fit: "inside" })
        .png()
        .toBuffer({ resolveWithObject: true })
        .catch(() => null)
    : null;
  if (logo) {
    layers.push({
      input: logo.data,
      left: Math.round(504 - logo.info.width / 2),
      top: 18,
    });
    if (!brand.numbered)
      layers.push(await label(editionName, 22, 870, 24, 504, 94, white, true));
  } else {
    layers.push(await label(editionName, 48, 870, 60, 504, 68, white, true));
  }
  const heading = await Promise.all([
    label(
      `${fixture.roundName} · ${fixture.label}`,
      26,
      900,
      32,
      504,
      131,
      "#e1dfe5",
    ),
    label(tr("Red Team"), 21, 128, 26, 200, 190, white, true),
    label(tr("Blue Team"), 21, 128, 26, 808, 190, white, true),
    label(home.team.name, 36, 310, 54, 200, 242, white, true),
    label(away.team.name, 36, 310, 54, 808, 242, white, true),
    label(
      `${result.homeWins}–${result.awayWins}`,
      100,
      245,
      105,
      504,
      238,
      white,
      true,
    ),
    label(tr("Map winners"), 22, 800, 30, 504, 351, "#dddbe2"),
  ]);
  layers.push(...heading);
  if (result.winnerTeamId) {
    const winnerX = result.winnerTeamId === home.team.id ? 200 : 808;
    layers.push({
      input: Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24"><g fill="none" stroke="#f4ce74" stroke-width="1.8"><path d="M5.5 5H2.5c0 4 1.5 6 5 6m11-6h3c0 4-1.5 6-5 6"/></g><path fill="#f4ce74" d="M5 2h14l-1.3 7.4c-.5 3-2.6 5.2-4.7 5.8v3.5l4 1.4V22H7v-1.9l4-1.4v-3.5C8.9 14.6 6.8 12.4 6.3 9.4Z"/></svg>`,
      ),
      left: winnerX - 54,
      top: 283,
    });
    layers.push(
      await label(tr("Winner"), 18, 70, 25, winnerX + 7, 295, "#f4ce74", true),
    );
  }
  layers.unshift({
    input: Buffer.from(
      `<svg width="1008" height="280" xmlns="http://www.w3.org/2000/svg"><path d="M136 173h141l-9 34H127z" fill="${red}"/><path d="M744 173h141l-9 34H735z" fill="${blue}"/><path d="M46 273h308" stroke="${red}" stroke-width="3"/><path d="M654 273h308" stroke="${blue}" stroke-width="3"/></svg>`,
    ),
    left: 0,
    top: 0,
  });
  // Keep the header centered over the whole series, with the portrait on the right.
  const overlays = layers.map((layer) => ({
    ...layer,
    left: layer.left + headingOffset,
  }));
  overlays.push({
    input: portrait.data,
    left: Math.round(1155 + extraWidth - portrait.info.width / 2),
    top: Math.round(254 - portrait.info.height / 2),
  });

  const gridLeft = Math.round(504 + headingOffset - gridWidth / 2);
  for (const [i, game] of games.entries()) {
    const winnerColor =
      game.winner === "red" ? red : game.winner === "blue" ? blue : "#676775";
    const badge = slotModInfo(game.slot);
    const center = columnWidth / 2;
    const badgeWidth = columnWidth - 10;
    // The fallback beatmap ID may be longer than a normal slot such as HD2 or TB.
    const fontSize = Math.min(
      17,
      (badgeWidth - 6) / (Math.max(game.slot.length, 1) * 0.78),
    );
    overlays.push({
      input:
        Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${columnWidth}" height="72" font-family="sans-serif" font-weight="bold" text-anchor="middle">
        <path d="M9 0h${columnWidth - 11}l-7 39H2z" fill="${winnerColor}"/>
        <text x="${center}" y="27" fill="white" font-size="21">${String(i + 1).padStart(2, "0")}</text>
        <rect x="5" y="45" width="${badgeWidth}" height="26" rx="7" fill="${badge.bg}"/>
        <text x="${center}" y="${58 + fontSize * 0.35}" fill="${badge.color}" font-size="${fontSize}">${escape(game.slot)}</text>
      </svg>`),
      left: gridLeft + i * columnWidth,
      top: 379,
    });
  }
  const background = Buffer.from(
    '<svg width="1360" height="500" xmlns="http://www.w3.org/2000/svg"><rect width="1360" height="500" rx="14" fill="#292731"/></svg>',
  );
  return sharp(background)
    .resize(1360 + extraWidth, 500, { fit: "fill" })
    .composite(overlays)
    .png()
    .toBuffer();
}
