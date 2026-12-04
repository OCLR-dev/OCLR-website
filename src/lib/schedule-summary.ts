import type { EventMatch } from "./event-preview";

export type MatchTimeOrder = "default" | "earliest" | "latest";

export function orderScheduleMatches(
  matches: EventMatch[],
  order: MatchTimeOrder,
) {
  if (order === "default") return matches;
  const direction = order === "earliest" ? 1 : -1;
  return matches
    .map((match) => {
      const time = Date.parse(match.scheduledAt ?? "");
      return {
        match,
        time: Number.isFinite(time) ? direction * time : Infinity,
      };
    })
    .sort((a, b) => a.time - b.time || 0)
    .map(({ match }) => match);
}
