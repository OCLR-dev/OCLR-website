import { HttpError } from "./http-error";
import { parseOsuProfile, type ProfileMode } from "./osu-profile-model";
import { getOsuProfileByUsername, getOsuUserProfile } from "./osu-profiles";
import type { ChatSource } from "./chat-retrieval";

type Target =
  { id: number; mode: ProfileMode } | { username: string; mode: ProfileMode };
const officialStat =
  /(?:osu!?\s*(?:官[網网]|玩家|[個个]人|[主首]頁|主页|profile|player|rank)|官[網网]|\bpp\b|全球排名|世界排名|[國国][內内]排名|準確率|准确率|[遊游]玩(?:次[數数]|[時时][數数])|[註注][冊册](?:日期|[時时][間间])|[帳账][號号]等[級级]|\b(?:accuracy|play count|play time|global rank|country rank)\b)/i;

const profileDetails =
  /[簡简]介|自我介[紹绍]|[個个]人[主首][頁页]|[個个]人[資资]料|擅[長长]|\b(?:userpage|profile|bio|playstyle)\b/i;

function idTarget(id: number, mode: ProfileMode = "osu"): Target | null {
  return Number.isSafeInteger(id) && id > 0 && id <= 2147483647
    ? { id, mode }
    : null;
}

function requestedMode(text: string): ProfileMode | undefined {
  const mode = text
    .match(/\b(taiko|mania|fruits|catch|standard)\b/i)?.[1]
    .toLowerCase();
  return mode === "taiko" || mode === "mania"
    ? mode
    : mode === "fruits" || mode === "catch"
      ? "fruits"
      : mode
        ? "osu"
        : undefined;
}

function targetOf(question: string, requesterId?: number): Target | null {
  const query = question
    .trim()
    .replace(/[?？!！。]+$/, "")
    .trim();
  if (/https?:\/\//i.test(query)) {
    const links = query.match(/https?:\/\/[^\s，。？！、）」<>]+/gi) ?? [];
    if (links.length !== 1) return null;
    try {
      const { osuId, mode } = parseOsuProfile(links[0]);
      return idTarget(
        osuId,
        requestedMode(query.replace(links[0], "")) ?? mode,
      );
    } catch {
      return null;
    }
  }

  const ids = [
    ...query.matchAll(
      /\b(?:osu!?\s*(?:id|uid)|uid|(?:player|user|[選选]手|玩家)\s*ID)\s*[:：#]?\s*([1-9]\d*)(?!\w)/gi,
    ),
  ];
  if (ids.length > 1) return null;
  if (ids.length) return idTarget(Number(ids[0][1]), requestedMode(query));
  const simplified = query.replace(
    /^(?:[請请][問问]|(?:[請请])?(?:[幫帮]我)?(?:查[詢询]|查一下|查找|查|介[紹绍](?:一下)?|看一下)|look up\b|show me\b)\s*/i,
    "",
  );
  const subject = simplified.replace(
    /^(?:osu!?\s*)?(?:玩家|[選选]手|user\b|player\b|osu!? profile (?:for|of)\b)\s*[:：]?\s*/i,
    "",
  );
  const identity =
    subject.match(
      /^(.+?)\s*(?:是[誰谁]|的\s*(?:[個个]人)?(?:[資资]料|資訊|信息|[主首][頁页]|排名|[簡简]介|自我介[紹绍]|真[實实]水平|[實实]力)(?:如何|怎[麼么][樣样])?|是什[麼么]水平(?:的(?:玩家|[選选]手))?)$/,
    )?.[1] ?? subject.match(/^(?:who is|who's|tell me about)\s+(.+)$/i)?.[1];
  const name =
    identity ??
    (officialStat.test(query) || profileDetails.test(query)
      ? (subject.match(/^(.+?)\s*的\s*.+$/)?.[1] ??
        subject.match(/^(?:what (?:is|are)\s+)?(.+?)[’']s\s+.+$/i)?.[1])
      : undefined) ??
    (subject !== simplified ? subject : undefined);
  const mode =
    requestedMode(
      name
        ? simplified.slice(simplified.indexOf(name) + name.length)
        : simplified,
    ) ?? "osu";
  if (name === "我" && !officialStat.test(query)) return null;
  if (
    name === "我" ||
    (officialStat.test(query) &&
      /^(?:(?:what (?:is|are)|show me)\s+)?my\s/i.test(query))
  )
    return requesterId ? idTarget(requesterId, mode) : null;
  if (
    name &&
    /^[a-z0-9_[\] -]{1,32}$/i.test(name) &&
    !/^(?:it|he|she|they|oclr|osu|liru|(?:the )?(?:captain|winner|organizer))$/i.test(
      name,
    )
  )
    return { username: name.trim(), mode };
  return null;
}

export function officialProfileTarget(
  question: string,
  previous: string,
  requesterId?: number,
) {
  const direct = targetOf(question, requesterId);
  if (direct) return direct;
  if (
    !(officialStat.test(question) || profileDetails.test(question)) ||
    !/^(?:那?[他她]的?|(?:and |what about )?(?:his|her|their)\s)/i.test(
      question.trim(),
    )
  )
    return null;
  const prior = targetOf(previous, requesterId);
  return prior && { ...prior, mode: requestedMode(question) ?? prior.mode };
}

export async function officialProfileSource(
  target: Target,
): Promise<{ osuId: number; source: ChatSource } | null> {
  try {
    let snapshot =
      "id" in target
        ? await getOsuUserProfile(target.id, target.mode)
        : await getOsuProfileByUsername(target.username);
    if ("username" in target && target.mode !== snapshot.profile.ruleset)
      snapshot = await getOsuUserProfile(snapshot.profile.osuId, target.mode);
    const {
      osuId,
      username,
      ruleset,
      countryCode,
      joinedAt,
      statistics,
      fetchedAt,
    } = snapshot.profile;
    return {
      osuId,
      source: {
        title: `osu! · ${username} (${ruleset})`,
        url: `https://osu.ppy.sh/users/${osuId}/${ruleset}`,
        text: JSON.stringify({
          source: "osu! API v2",
          osuId,
          username,
          ruleset,
          countryCode,
          joinedAt,
          statistics,
          fetchedAt,
          stale: snapshot.stale || !!snapshot.notice,
        }),
      },
    };
  } catch (error) {
    if (error instanceof HttpError) return null;
    throw error;
  }
}
