import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { editionState } from "@/db/schema";
import type { User } from "./auth/sessions";
import { assertCapability } from "./auth/staff";
import { storedEdition } from "./tournament-reads";
import { HttpError } from "./http-error";
import { copyOptions, type CopyPreview } from "./season-copy";

type Tx = Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0];
export async function readCopyPreview(
  tx: Tx,
  actor: User,
  source: string,
): Promise<CopyPreview> {
  await assertCapability(actor, "configure_tournament", source, tx);
  const [state] = await tx
    .select()
    .from(editionState)
    .where(eq(editionState.slug, source))
    .for("share");
  const saved = state && storedEdition(state);
  if (!saved) throw new HttpError(404, "Tournament not found.");
  const options = copyOptions(saved.edition, {
    fmMode: state.fmMode,
    fmRestrictions: state.fmRestrictions,
  });
  const digest = createHash("sha256")
    .update(JSON.stringify(options))
    .digest("hex");
  return { source, revision: saved.revision, digest, options };
}
export async function previewCopy(actor: User, source: string) {
  return db().transaction(
    async (tx) => {
      await assertCapability(actor, "configure_tournament", undefined, tx);
      return readCopyPreview(tx, actor, source);
    },
    { isolationLevel: "repeatable read" },
  );
}
