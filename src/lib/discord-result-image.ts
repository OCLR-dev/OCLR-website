import { randomInt } from "node:crypto";
import path from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import { english, type AppTranslator } from "@/i18n/translate";
import type { PublicFixture } from "./competition-read-contracts";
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
): Promise<OverlayOptions> {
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
) {
  const { home, away, result } = fixture;
  if (!result || !home.team || !away.team)
    throw new Error("A public score is required.");
  const root = path.join(process.cwd(), "public");
  const art = gallery[randomInt(gallery.length)];
  const portrait = await sharp(path.join(root, art.src))
    .trim({ background: "#00000000", threshold: 5 })
    .resize(300, 452, { fit: "inside" })
    .png()
    .toBuffer({ resolveWithObject: true });
  const layers: OverlayOptions[] = [
    {
      input: portrait.data,
      left: Math.round(1155 - portrait.info.width / 2),
      top: Math.round(254 - portrait.info.height / 2),
    },
  ];
  if (slug === "s11") {
    const logo = await sharp(
      path.join(root, "oclr-s11-classic-wordmark-soft.png"),
    )
      .resize({ height: 88 })
      .png()
      .toBuffer({ resolveWithObject: true });
    layers.push({
      input: logo.data,
      left: Math.round(504 - logo.info.width / 2),
      top: 18,
    });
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
  const games = rows.filter((row) => row.score !== null);
  const chips = games.slice(0, 23).map((g, i) => ({
    name: String(i + 1).padStart(2, "0"),
    color: g.winner === "red" ? red : g.winner === "blue" ? blue : "#676775",
  }));
  if (games.length > chips.length)
    chips.push({ name: `+${games.length - chips.length}`, color: "#676775" });
  const perRow = Math.min(12, chips.length);
  const w = Math.min(82, Math.floor(920 / Math.max(1, perRow)));
  const tileSvg = chips
    .map((c, i) => {
      const x = 504 - (perRow * w) / 2 + (i % perRow) * w,
        y = 379 + Math.floor(i / perRow) * 46;
      return `<path d="M${x + 9} ${y}h${w - 11}l-7 39h-${w - 11}z" fill="${c.color}"/><text x="${x + w / 2}" y="${y + 27}" text-anchor="middle" fill="white" font-family="sans-serif" font-weight="bold" font-size="21">${c.name}</text>`;
    })
    .join("");
  const background = Buffer.from(
    `<svg width="1360" height="500" xmlns="http://www.w3.org/2000/svg"><rect width="1360" height="500" rx="14" fill="#292731"/><path d="M136 173h141l-9 34H127z" fill="${red}"/><path d="M744 173h141l-9 34H735z" fill="${blue}"/><path d="M46 273h308" stroke="${red}" stroke-width="3"/><path d="M654 273h308" stroke="${blue}" stroke-width="3"/>${tileSvg}</svg>`,
  );
  return sharp(background).composite(layers).png().toBuffer();
}
