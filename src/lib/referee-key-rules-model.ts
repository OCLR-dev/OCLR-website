import { z } from "zod";

export const REFEREE_KEY_RULE_TITLE_MAX = 40;
export const REFEREE_KEY_RULE_CONTENT_MAX = 300;
export const REFEREE_KEY_RULE_MAX_ITEMS = 30;

export const refereeKeyRuleItemSchema = z
  .object({
    id: z.string().trim().min(1).max(64),
    title: z.string().trim().min(1).max(REFEREE_KEY_RULE_TITLE_MAX),
    content: z.string().trim().min(1).max(REFEREE_KEY_RULE_CONTENT_MAX),
  })
  .strict();

export type RefereeKeyRuleItem = z.infer<typeof refereeKeyRuleItemSchema>;

export const refereeKeyRuleItemsSchema = z
  .array(refereeKeyRuleItemSchema)
  .max(REFEREE_KEY_RULE_MAX_ITEMS)
  .refine(
    (items) => new Set(items.map((item) => item.id)).size === items.length,
    "Key rule item IDs must be unique.",
  );

export type RefereeKeyRulesTemplate = {
  revision: number;
  items: RefereeKeyRuleItem[];
};

export type RoundKeyRules = RefereeKeyRulesTemplate & { roundId: string };

const ORGANIZER_DEFAULT_KEY_RULES: readonly RefereeKeyRuleItem[] = [
  {
    id: "default-timer",
    title: "Timer",
    content: "Ban 60 秒／Pick 90 秒／Ready 120 秒。",
  },
  {
    id: "default-rematch",
    title: "重賽",
    content:
      "30 秒內可 Abort，且不計入重賽次數。超過 30 秒不可 Abort。每隊有一次申請重賽的機會。",
  },
  {
    id: "default-roll",
    title: "Roll",
    content: "贏方決定 Pick 順序，輸方決定 Ban 順序。",
  },
  {
    id: "default-ban",
    title: "Ban",
    content: "不可 Ban 相同 Mod。",
  },
  {
    id: "default-fm",
    title: "FM",
    content: "至少 1 HD 和 1 HR。",
  },
  {
    id: "default-timeout",
    title: "暫停",
    content: "每隊一次，每次 3 分鐘。",
  },
  {
    id: "default-ex",
    title: "EX",
    content: "隊長與 T1 不可上場，採 3v3。",
  },
];

/** Organizer-supplied editable draft template for round key rules (#2084). Never active until saved. */
export function createDefaultRefereeKeyRulesTemplate(): RefereeKeyRuleItem[] {
  return ORGANIZER_DEFAULT_KEY_RULES.map((item) => ({ ...item }));
}

export function reorderRefereeKeyRuleItems<T>(
  items: readonly T[],
  fromIndex: number,
  toIndex: number,
): T[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length
  ) {
    return [...items];
  }
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  if (moved !== undefined) next.splice(toIndex, 0, moved);
  return next;
}

export function formatRefereeKeyRuleCopyText(
  item: Pick<RefereeKeyRuleItem, "title" | "content">,
): string {
  return `${item.title.trim()}：${item.content.trim()}`;
}
