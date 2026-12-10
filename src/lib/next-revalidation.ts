import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { scheduleRankingRefresh } from "./ranking-refresh";

/** Invalidate only after the database transaction has committed. */
export function revalidateCommittedPath(path: string, type?: "page" | "layout") {
  try {
    revalidatePath(path, type);
  } catch {
    // The write is already saved. Preserve its receipt and surface a safe diagnostic.
    console.error("A committed change could not invalidate the Next.js cache.");
  }
}

/** Schedule background ranking snapshot refresh after a committed change or pending local page read. */
export function scheduleCommittedRankingRefresh() {
  scheduleRankingRefresh(after, () =>
    revalidateCommittedPath("/ranking", "layout"),
  );
}
