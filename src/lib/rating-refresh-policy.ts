const dayMs = 24 * 60 * 60_000;
const historicalRefreshDays = 7;
const missingRefreshDays = 30;
export const ratingRefreshFailureLimit = 3;

const taipeiDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Taipei",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function ratingRefreshDay(now = new Date()) {
  return taipeiDate.format(now);
}

export function nextTaipeiDay(now: Date) {
  const taipeiOffset = 8 * 60 * 60_000;
  const today = Math.floor((now.getTime() + taipeiOffset) / dayMs);
  return new Date((today + 1) * dayMs - taipeiOffset);
}

type Observation = {
  osuId: number;
  attemptedOn: string | null;
  checkedAt: Date | null;
  missing: boolean;
  retryAt?: Date;
};

export function planRatingRefresh({
  currentIds,
  historicalIds,
  observations,
  now = new Date(),
}: {
  currentIds: Iterable<number>;
  historicalIds: Iterable<number>;
  observations: Iterable<Observation>;
  now?: Date;
}) {
  const current = new Set(currentIds);
  const historical = [...new Set(historicalIds)].filter(
    (id) => !current.has(id),
  );
  const today = ratingRefreshDay(now);
  const daysAgo = (days: number) =>
    ratingRefreshDay(new Date(now.getTime() - days * dayMs));
  const currentCutoff = daysAgo(1);
  const historicalCutoff = daysAgo(historicalRefreshDays);
  const missingCutoff = daysAgo(missingRefreshDays);
  const seen = new Map(
    [...observations].map(({ osuId, checkedAt, ...observation }) => [
      osuId,
      {
        ...observation,
        checkedOn: checkedAt ? ratingRefreshDay(checkedAt) : "",
      },
    ]),
  );

  function due(id: number, cutoff: string) {
    const observation = seen.get(id);
    if (!observation) return true;
    if ((observation.attemptedOn ?? "") >= today) return false;
    if (observation.retryAt && observation.retryAt > now) return false;
    return (
      observation.checkedOn <= (observation.missing ? missingCutoff : cutoff)
    );
  }

  function lastActivity(id: number) {
    const { checkedOn = "", attemptedOn } = seen.get(id) ?? {};
    return attemptedOn && attemptedOn > checkedOn ? attemptedOn : checkedOn;
  }

  // Spread a full archive pass over a week, including a cold cache or a
  // backlog. Manual runs only get the unused portion of today's budget.
  const historicalBudget = Math.ceil(historical.length / historicalRefreshDays);
  const historicalAttempts = historical.filter(
    (id) => seen.get(id)?.attemptedOn === today,
  ).length;
  const historicalDue = historical
    .filter((id) => due(id, historicalCutoff))
    .sort((a, b) => lastActivity(a).localeCompare(lastActivity(b)) || a - b)
    .slice(0, Math.max(0, historicalBudget - historicalAttempts));
  const ids = [
    ...[...current].filter((id) => due(id, currentCutoff)),
    ...historicalDue,
  ];
  const tracked = current.size + historical.length;
  return { ids, tracked, skipped: tracked - ids.length };
}
