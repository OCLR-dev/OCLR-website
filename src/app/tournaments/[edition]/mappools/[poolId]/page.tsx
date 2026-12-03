import { getAppTranslations } from "@/i18n/server";
import { redirect } from "next/navigation";

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Mappool") };
}

/** Preserve existing shared links while using one page for every pool. */
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ edition: string; poolId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ edition, poolId }, query] = await Promise.all([
    params,
    searchParams,
  ]);
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    for (const item of Array.isArray(value)
      ? value
      : value === undefined
        ? []
        : [value]) {
      search.append(key, item);
    }
  }
  search.set("pool", poolId);
  redirect(`/tournaments/${encodeURIComponent(edition)}/mappools?${search}`);
}
