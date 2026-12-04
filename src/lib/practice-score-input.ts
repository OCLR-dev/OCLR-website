import type { FmPracticeMod, PracticeAttempt } from "./player-workspace-model";

const fmModAliases: Readonly<Record<string, FmPracticeMod | undefined>> = {
  NM: "NM",
  HD: "HD",
  HR: "HR",
  EZ: "EZ",
  HDHR: "HD+HR",
  HRHD: "HD+HR",
  HDEZ: "HD+EZ",
  EZHD: "HD+EZ",
};

export function parsePracticeScore(text: string) {
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(text)) return null;
  const score = Number(text.replaceAll(",", ""));
  return Number.isSafeInteger(score) ? score : null;
}

/** A suffix can be attached to the score or be the next whitespace-separated token. */
export function parsePracticeScoreEntries(
  text: string,
  category: string,
  currentMods: FmPracticeMod | null,
): PracticeAttempt[] | null {
  const tokens = text.trim().split(/\s+/);
  const attempts: PracticeAttempt[] = [];
  const fm = category === "FM";
  for (let index = 0; index < tokens.length; index += 1) {
    const match = /^([\d,]+)(\+[a-z+]+)?$/i.exec(tokens[index]);
    if (!match) return null;
    const score = parsePracticeScore(match[1]);
    if (score === null) return null;
    const suffix =
      match[2] ??
      (tokens[index + 1]?.startsWith("+") ? tokens[++index] : undefined);
    let mods = fm ? currentMods : null;
    if (suffix) {
      if (!/^\+[a-z]+(?:\+[a-z]+)*$/i.test(suffix)) return null;
      const key = suffix.slice(1).toUpperCase();
      if (fm) {
        const parsed = fmModAliases[key.replaceAll("+", "")];
        if (!parsed) return null;
        mods = parsed;
      } else if (key !== category) {
        return null;
      }
    }
    attempts.push({ score, mods });
  }
  return attempts;
}
