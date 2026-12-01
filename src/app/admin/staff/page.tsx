import { StaffAssignmentsWorkspace } from "@/components/staff-assignments-workspace";
import { PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { authorizedPage } from "@/lib/auth/page";
import { permits, staffAccess } from "@/lib/auth/staff";
import { requireUser } from "@/lib/auth/user";
import { getEditionChoices } from "@/lib/content";
import { remotePage } from "@/lib/remote-page";
import { listStaffRoles } from "@/lib/staff-roles";
import { groupStaffRoleAssignments } from "@/lib/staff-role-groups";
import { notFound } from "next/navigation";

async function Issue271Page({
  searchParams,
}: {
  searchParams: Promise<{ edition?: string }>;
}) {
  const tr = await getAppTranslations();

  return authorizedPage(async () => {
    const actor = await requireUser();
    const access = await staffAccess(actor);
    const { grants, scopes, writeScopes } = await listStaffRoles(actor);
    const requested = (await searchParams).edition ?? "";
    const editions = (await getEditionChoices()).filter(
      (edition) => !scopes || scopes.includes(edition.slug),
    );
    const selected = editions.find(
      (e) => e.slug === requested && (!scopes || scopes.includes(e.slug)),
    );
    if (requested && !selected) notFound();
    const visible = grants.filter(
      ({ grant }) =>
        !selected ||
        grant.editionSlug === null ||
        grant.editionSlug === selected.slug,
    );
    const grouped = groupStaffRoleAssignments(visible);
    const groups = grouped.map(([key, rows]) => {
      const { grant: first, username } = rows[0];
      return {
        key,
        userId: first.userId,
        username,
        editionSlug: first.editionSlug,
        canManage: permits(
          access,
          "manage_staff",
          first.editionSlug ?? undefined,
        ),
        rows: rows.map(({ grant: g, username: name }) => ({
          id: g.id,
          userId: g.userId,
          username: name,
          role: g.role,
          editionSlug: g.editionSlug,
          aboutPublished: g.aboutPublished,
          grantedBy: g.grantedBy,
          grantedAt: g.grantedAt.toISOString(),
          revokedAt: g.revokedAt ? g.revokedAt.toISOString() : null,
        })),
      };
    });
    const revokedRows = visible
      .filter(({ grant }) => Boolean(grant.revokedAt))
      .map(({ grant: g, username }) => ({
        id: g.id,
        userId: g.userId,
        username,
        role: g.role,
        editionSlug: g.editionSlug,
        aboutPublished: g.aboutPublished,
        grantedBy: g.grantedBy,
        grantedAt: g.grantedAt.toISOString(),
        revokedAt: g.revokedAt ? g.revokedAt.toISOString() : null,
      }));

    return (
      <>
        <PageHeading
          eyebrow={tr("ACCESS CONTROL")}
          title={tr("Staff assignments")}
        />
        <StaffAssignmentsWorkspace
          selectedEdition={selected?.slug ?? ""}
          editions={editions.map((e) => ({
            slug: e.slug,
            name: e.name,
            published: e.published,
          }))}
          writeScopes={writeScopes}
          totalGrantCount={grants.length}
          groups={groups}
          revokedRows={revokedRows}
        />
      </>
    );
  });
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
