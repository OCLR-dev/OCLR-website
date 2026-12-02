import { getPublicEdition } from "@/lib/content";
import { remotePage } from "@/lib/remote-page";
import { notFound, redirect } from "next/navigation";

export default function Page({
  params,
}: {
  params: Promise<{ edition: string }>;
}) {
  return remotePage(async () => {
    const { edition: slug } = await params;
    const edition = await getPublicEdition(slug);
    if (!edition) notFound();
    const schedule = `/tournaments/${slug}/schedule?status=recorded`;
    redirect(edition.archive ? schedule : `${schedule}#match-information`);
  });
}
