/** Personal tools have their own destinations, separate from public sections. */
export function captainWorkspaceSection(path: string, base: string) {
  return (
    (
      ["team/strategy", "team", "draft/captain", "schedule/requests"] as const
    ).find(
      (section) =>
        path === `${base}/${section}` || path.startsWith(`${base}/${section}/`),
    ) ?? null
  );
}

export function playerWorkspaceSection(path: string, base: string) {
  return (
    (["player/practice", "player/availability"] as const).find(
      (section) =>
        path === `${base}/${section}` || path.startsWith(`${base}/${section}/`),
    ) ?? null
  );
}

/** One selected public destination, including its detail routes. */
export function publicTournamentSection(path: string, base: string) {
  if (captainWorkspaceSection(path, base) || playerWorkspaceSection(path, base))
    return null;
  const suffix =
    path === base
      ? ""
      : path.startsWith(`${base}/`)
        ? path.slice(base.length + 1).split("/")[0]
        : null;
  if (suffix === null) return null;
  if (suffix === "participants") return "players";
  if (suffix === "matches" || suffix === "results") return "schedule";
  if (["register", "rules"].includes(suffix)) return "";
  return suffix;
}

/** Public route context is independent of the shared visual theme. */
export function isPublicPage(path: string, presenter = false) {
  if (/^\/(admin|dashboard|developer|login|auth|api)(?:\/|$)/.test(path))
    return false;
  if (
    /^\/tournaments\/[^/]+\/(team(?:\/|$)|draft\/(captain|overlay)(?:\/|$)|schedule\/requests(?:\/|$)|player\/(practice|availability)(?:\/|$))/.test(
      path,
    )
  )
    return false;
  return !(presenter && /^\/tournaments\/[^/]+\/draft$/.test(path));
}

/** Broadcast output deliberately keeps its own transparent/dark presentation. */
export function isBroadcastPage(path: string, presenter = false) {
  return (
    /^\/tournaments\/[^/]+\/draft\/overlay(?:\/|$)/.test(path) ||
    (presenter && /^\/tournaments\/[^/]+\/draft$/.test(path))
  );
}
