import { z } from "zod";
import type { DominanceGraph } from "./player-dominance-model";

const id = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const count = z.number().int().nonnegative();
export const dominanceSnapshot: z.ZodType<DominanceGraph> = z.object({
  nodes: z.array(
    z.object({
      id,
      username: z.string(),
      teammateId: id.optional(),
      factionId: id,
      root: z.boolean(),
      cyclic: z.boolean(),
    }),
  ),
  links: z.array(
    z.object({
      source: id,
      target: id,
      wins: count,
      losses: count,
      primary: z.boolean(),
    }),
  ),
  factions: z.array(
    z.object({
      id,
      code: z.string(),
      username: z.string(),
      rootId: id.nullable(),
      cyclic: z.boolean(),
      size: count,
      coreAveragePp: z.number().nonnegative().nullable(),
    }),
  ),
  unavailableEditions: z.array(z.string()),
});
