import { withFrontendReadRequest } from "@/lib/next-frontend-request";
import { StaffNavigation } from "@/components/staff-navigation";
import { getAppTranslations } from "@/i18n/server";
import { globalNavigation, tournamentNavigation } from "@/lib/admin-navigation";
import { accountPreviewPath } from "@/lib/account-preview-model";
import { canPreviewAccounts } from "@/lib/auth/account-preview";
import { canRead, isDeveloper, permits, staffAccess } from "@/lib/auth/staff";
import { currentUser } from "@/lib/auth/user";
import { tournamentList } from "@/lib/tournament-reads";
import { notFound, redirect } from "next/navigation";
export async function generateMetadata() {
  const tr = await getAppTranslations();
  return {
    title: tr("Administration"),
    robots: { index: false, follow: false },
  };
}

async function StaffLayoutContent({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await currentUser();
  if (!user) redirect("/login");
  const grants = await staffAccess(user);
  if (!grants.length) notFound();
  const data = await tournamentList(user);
  const writablePaths = [
    ...globalNavigation
      .filter(
        (link) =>
          link.capability &&
          (link.globalOnly
            ? permits(grants, link.capability)
            : grants.some((grant) =>
                permits(
                  [grant],
                  link.capability!,
                  grant.editionSlug ?? undefined,
                ),
              )),
      )
      .map((link) => link.href),
    ...(permits(grants, "configure_tournament")
      ? ["/admin/tournaments/new"]
      : []),
    ...(grants.some((grant) =>
      permits([grant], "manage_registrations", grant.editionSlug ?? undefined),
    )
      ? ["/admin/registrations"]
      : []),
    ...data.rows.flatMap((row) =>
      tournamentNavigation.flatMap((group) =>
        group.items
          .filter((item) =>
            item.capabilities?.some((capability) =>
              permits(grants, capability, row.slug),
            ),
          )
          .map((item) => `/admin/tournaments/${row.slug}/${item.path}`),
      ),
    ),
  ];
  const globalLinks = globalNavigation.filter(
    (link) =>
      !link.capability ||
      (link.globalOnly
        ? canRead(grants, link.capability)
        : grants.some((grant) =>
            canRead([grant], link.capability!, grant.editionSlug ?? undefined),
          )),
  );
  if (canPreviewAccounts(user.osuId)) {
    globalLinks.push({
      href: accountPreviewPath,
      label: "Preview a user account",
      group: "Administration",
    });
  }
  return (
    <StaffNavigation
      globalLinks={globalLinks}
      editions={data.rows.map(({ slug, name, status, published, links }) => ({
        slug,
        name,
        status,
        published,
        links,
      }))}
      readOnly={isDeveloper(grants)}
      writablePaths={writablePaths}
      username={user.username}
    >
      {children}
    </StaffNavigation>
  );
}

export default function StaffLayout(
  props: Parameters<typeof StaffLayoutContent>[0],
) {
  return withFrontendReadRequest(() => StaffLayoutContent(props));
}
