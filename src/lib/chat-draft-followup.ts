import { draftRecommendationRequest } from "./chat-draft-candidates";
import { chatSeasonScope, seasonOnlyFollowup } from "./chat-season-scope";
import { editionModHistory } from "./chat-player-mod-history";
import { publicPlayerDirectoryModel } from "./public-read-models";
import { seasonNumber } from "./player-timeline";
import type { Edition } from "./editions";

type Turn = { question: string; answer: string | null };
const ordinal =
  /第\s*([1-9一二三四五六七八九])\s*位|\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)(?: player| one)?\b/i;
const english = [
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
];
const pair = /(?:[兩两二]人|他[們们]倆|\bboth(?: players)?\b)/i;
const mod = /\b(NM|HD|HR|DT|FM|TB)\b/i;
const relative =
  /上(?:一?[個个]|一)?(?:[賽赛]季|季|[屆届])|\b(?:last|previous) season\b/i;
const current = /本(?:[賽赛]季|季|[屆届])|\bthis season\b/i;
const explicit =
  /\b(?:s|season\s+)\d{1,3}\b|第\s*(?:\d{1,3}|[一二三四五六七八九十]+)\s*(?:季|[屆届])/i;

function performanceTurn(text: string) {
  // Match the whole follow-up so a change of subject or an eligibility question
  // goes through its normal evidence route.
  const rest = text
    .replace(ordinal, "")
    .replace(pair, "")
    .replace(relative, "")
    .replace(current, "")
    .replace(explicit, "")
    .replace(mod, "")
    .replace(
      /(?:表[現现]|[實实][戰战]|[戰战][績绩]|[賽赛]果|[紀记記][錄录]|打得|怎[樣样]|如何|只看|只比|改看|改成|換成|换成|比[較较]|那|的|在|呢|[他她]|\b(?:and|what about|the|how|did|do|perform|compare|only|in|for|on|their|results|performance)\b|[\s?!.。,，])/gi,
      "",
    );
  return !rest;
}

function selectedPosition(match: RegExpMatchArray) {
  if (match[2]) return english.indexOf(match[2].toLowerCase()) + 1;
  return Number(match[1]) || "〇一二三四五六七八九".indexOf(match[1]);
}

export function draftFollowupPlan(turns: readonly Turn[], question: string) {
  const anchor = turns.findLastIndex((turn, index) =>
    draftRecommendationRequest(turn.question, turns[index - 1]?.question ?? ""),
  );
  if (anchor < 0) return null;
  const answer = turns[anchor].answer ?? "";
  const steps = [
    ...turns.slice(anchor + 1).map((t) => t.question),
    question,
  ].map((q) => q.normalize("NFKC").trim());
  let positions: number[] = [];
  const recent: number[] = [];
  let season = "";
  let category = turns[anchor].question.match(mod)?.[1].toUpperCase();
  for (const step of steps) {
    if (!performanceTurn(step)) return null;
    const index = step.match(ordinal);
    if (index) {
      const position = selectedPosition(index);
      positions = [position];
      const prior = recent.indexOf(position);
      if (prior >= 0) recent.splice(prior, 1);
      recent.push(position);
    } else if (pair.test(step)) {
      positions = recent.length >= 2 ? recent.slice(-2) : [];
    } else if (
      !positions.length ||
      !(mod.test(step) || seasonOnlyFollowup(step) || relative.test(step))
    )
      return null;
    season =
      step.match(relative)?.[0] ??
      step.match(explicit)?.[0] ??
      step.match(current)?.[0] ??
      season;
    category = step.match(mod)?.[1].toUpperCase() ?? category;
  }
  const list = new Map<number, { name: string; id?: number } | null>();
  for (const line of answer.split("\n")) {
    const entry = line.match(
      /^\s*(\d+)[.)、]\s+\*\*(.+?)\*\*(?:\s*[（(]osu! ID (\d+)[)）])?/i,
    );
    if (entry) {
      const index = Number(entry[1]);
      list.set(
        index,
        list.has(index)
          ? null
          : { name: entry[2], id: entry[3] ? Number(entry[3]) : undefined },
      );
    }
  }
  if (!positions.length && list.size === 2) positions = [1, 2];
  return {
    origin: turns[anchor].question,
    previous: turns[anchor - 1]?.question ?? "",
    players: positions.map((p) => list.get(p)),
    season,
    category,
  };
}

export async function draftFollowupEvidence(
  selected: Edition,
  turns: readonly Turn[],
  question: string,
  signal?: AbortSignal,
) {
  const plan = draftFollowupPlan(turns, question);
  if (!plan) return null;
  const empty = {
    edition: selected.name,
    draftFollowup: true as const,
    sources: [],
  };
  if (!plan.players.length) return empty;
  const scope = await chatSeasonScope(
    selected,
    plan.origin,
    plan.previous,
    !!draftRecommendationRequest(plan.origin, plan.previous)?.previous,
  );
  const origin =
    !scope || scope.summary.allPublished
      ? selected
      : scope.editions.length === 1
        ? scope.editions[0]
        : null;
  if (!origin) return empty;
  let target = origin;
  if (plan.season && !current.test(plan.season)) {
    let ref = plan.season;
    if (relative.test(ref)) {
      const number = seasonNumber(origin.season) ?? seasonNumber(origin.slug);
      if (!number || number <= 1) return empty;
      ref = "S" + (number - 1);
    }
    const scoped = await chatSeasonScope(origin, ref, "", false);
    if (scoped?.editions.length !== 1) return empty;
    target = scoped.editions[0];
  }
  const directory = await publicPlayerDirectoryModel(origin.slug);
  const players = [];
  const ids = new Set<number>();
  for (const entry of plan.players) {
    if (!entry) return empty;
    const matches = directory.rows.filter(
      (row) =>
        row.username.toLowerCase() === entry.name.toLowerCase() &&
        (entry.id === undefined || row.osuId === entry.id),
    );
    if (matches.length !== 1 || ids.has(matches[0].osuId)) return empty;
    ids.add(matches[0].osuId);
    players.push(matches[0]);
  }
  signal?.throwIfAborted();
  const histories = await editionModHistory(target, ids);
  return {
    ...empty,
    edition: target.name,
    sources: players.map((player) => {
      const history = histories.find((h) => h.osuId === player.osuId);
      return {
        title: player.username + " · " + target.name,
        url: "/players/" + player.osuId + "?edition=" + target.slug,
        text: JSON.stringify({
          osuId: player.osuId,
          username: player.username,
          edition: target.name,
          poolCategory: plan.category,
          poolPerformance:
            history?.poolPerformance.filter(
              (p) => !plan.category || p.category === plan.category,
            ) ?? [],
        }),
      };
    }),
  };
}
