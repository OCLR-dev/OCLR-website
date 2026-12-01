import { officialImageUrl } from "../lib/osu-image-urls";

export type Field = { name: string; value: string; inline?: boolean };
type Image = { url: string };
type Embed = {
  title?: string;
  description?: string;
  fields?: Field[];
  image?: Image;
  thumbnail?: Image;
  footer?: { text: string };
};
type Destination = { label: string; url: string };
const noMentions = { parse: [] as string[] };

export function richMessage(embed: Embed, destinations: Destination[] = []) {
  return {
    embeds: [{ color: 0x7954b4, ...embed }],
    ...(destinations.length > 0 && {
      components: [
        {
          type: 1,
          components: destinations.map(({ label, url }) => ({
            type: 2,
            style: 5,
            label,
            url,
          })),
        },
      ],
    }),
    allowed_mentions: noMentions,
  };
}

export function richReply(embed: Embed, destinations: Destination[]) {
  return { outcome: "ok" as const, message: richMessage(embed, destinations) };
}

export function safeText(value: string, max = 95) {
  const characters = Array.from(value.replace(/[\s\p{Cc}]+/gu, " ").trim());
  const text =
    characters.slice(0, max).join("") + (characters.length > max ? "…" : "");
  return text.replace(/[\\`*_~|[\]<>()]/g, "\\$&");
}

export function timestamp(value: string | null) {
  const time = value ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? `<t:${Math.floor(time / 1000)}:f>` : null;
}

export const link = (label: string, url: string) => `[${label}](${url})`;
export const sitePath = (origin: string, path: string) =>
  new URL(path, origin).href;
export const editionPath = (season: string) => `/tournaments/${season}`;
export const playerAvatar = (osuId: number) => ({
  url: officialImageUrl("avatar", osuId),
});

export function siteImage(origin: string, path: string | null | undefined) {
  if (
    !path ||
    !/^\/(?!\/)[a-z0-9][a-z0-9/_.-]*\.(?:webp|png|jpe?g)$/i.test(path)
  )
    return undefined;
  return { url: sitePath(origin, path) };
}

export const brandImage = (origin: string) => ({
  url: sitePath(origin, "/branding/oclr-180.png"),
});

export function metric(
  name: string,
  value: string | null,
  inline = true,
): Field[] {
  return value === null ? [] : [{ name, value, inline }];
}
