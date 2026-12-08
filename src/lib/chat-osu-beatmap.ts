import { HttpError } from "./http-error";
import { parseBeatmapId } from "./mappool-model";
import { fetchBeatmap } from "./osu-beatmaps";
import type { ChatSource } from "./chat-retrieval";
import type { WebTarget } from "./chat-web-search";

function mapTarget(question: string): WebTarget | null {
  const query = question.trim().replace(/[?？!！。]+$/, "");
  const links = query.match(/https?:\/\/[^\s，。？！、）」<>]+/gi) ?? [];
  if (links.length) {
    if (links.length !== 1) return null;
    const id = parseBeatmapId(links[0]);
    if (id) return { kind: "beatmap", id };
    const set = /^https:\/\/osu\.ppy\.sh\/beatmapsets\/([1-9]\d*)\/?$/.exec(
      links[0],
    );
    return set && Number.isSafeInteger(Number(set[1]))
      ? { kind: "set", id: Number(set[1]) }
      : null;
  }
  const matches = [
    ...query.matchAll(
      /(?<![a-z0-9])(?:BID|beatmap(?:\s+ID)?|[譜谱]面(?:\s*ID)?)\s*[:：=#]?\s*([1-9]\d*)(?![a-z0-9])/gi,
    ),
  ];
  if (matches.length === 1) {
    const id = parseBeatmapId(matches[0][1]);
    if (id) return { kind: "beatmap", id };
  }
  const title = query.match(
    /^(?:[請请]?[幫帮]我|[請请])?(?:查[詢询]|查一下|介紹|介绍|查找|搜尋|搜索|look up|find)\s*(?:[譜谱]面|beatmap)\s*[:：]?\s*([^「」\n]{2,100})$/i,
  )?.[1];
  return !matches.length && title && !/^(?:ID|BID|\d)/i.test(title)
    ? { kind: "title", title: title.trim() }
    : null;
}

export async function officialBeatmap(question: string, previous: string) {
  const target =
    mapTarget(question) ??
    (/^(?:那|[這这那]張[圖图]|它的?)?\s*(?:BPM|AR|OD|CS|HP|[幾几]星|星[數数]|作者|作[圖图]者|[時时][長长]|mapper|難度|难度)(?:是多少|是[誰谁]|呢)?[?？!！。]*$/i.test(
      question.trim(),
    )
      ? mapTarget(previous)
      : null);
  if (!target) return null;
  if (target.kind !== "beatmap") return { target };
  try {
    const { metadata, fetchedAt, beatmapId } = await fetchBeatmap(target.id);
    const source: ChatSource = {
      title:
        metadata.artist +
        " – " +
        metadata.title +
        " [" +
        metadata.difficulty +
        "]",
      url: "https://osu.ppy.sh/beatmaps/" + beatmapId,
      text: JSON.stringify({
        source: "osu! API v2",
        beatmapId,
        fetchedAt,
        ...metadata,
      }),
    };
    return { target: { ...target, setId: metadata.setId }, source };
  } catch (error) {
    if (error instanceof HttpError) return { target };
    throw error;
  }
}
