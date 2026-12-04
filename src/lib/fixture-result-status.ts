import { fixtures, resultRevisions } from "@/db/schema";
import { sql } from "drizzle-orm";

// Only the existence of reviewed history is needed for status. Result data
// still follows its separate publication projection.
export const fixtureHasApprovedResult = sql<boolean>`exists (
  select 1 from ${resultRevisions}
  where ${resultRevisions.fixtureId} = ${fixtures.id}
    and ${resultRevisions.approvedAt} is not null
    and ${resultRevisions.approvedBy} is not null
)`;
