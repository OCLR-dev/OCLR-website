import type { Community } from "./community-model";
import { tournamentRuleSections } from "./rules-navigation";
import type { PublicTournament } from "./read-api-contract";

const siteDiscord = "https://discord.gg/graS4RJHjM";
const communities = new Map<
  string,
  { qq?: { id: string; href: string }; discord?: string }
>([
  ["s11", { qq: { id: "926872640", href: "https://qm.qq.com/q/sqIoPulwUo" } }],
]);

// Never infer an invitation from the last season's public rules.
export function seasonCommunity(slug?: string, links?: Community) {
  const current = slug ? communities.get(slug) : undefined;
  return {
    discord:
      links?.discord === undefined
        ? (current?.discord ?? siteDiscord)
        : (links.discord ?? undefined),
    qq: links?.qq === undefined ? current?.qq : (links.qq ?? undefined),
  };
}

export function currentExChapter(
  edition: Pick<PublicTournament, "slug" | "rules" | "eligibility" | "name">,
) {
  const chapter = tournamentRuleSections(edition, "").find(({ heading }) =>
    /\bEX\b/i.test(heading.normalize("NFKC")),
  );
  if (!chapter) return undefined;
  return {
    href: `/tournaments/${edition.slug}#${chapter.id}`,
    title: `${edition.name} · ${chapter.heading}`,
  };
}
