import { requireRole } from "@/lib/authz";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/app/page-header";
import { theOrganization } from "../the-org";
import { PeopleTable, type PersonRow } from "./people-table";

export const metadata = { title: "People" };

export default async function Page() {
  await requireRole("SUPERADMIN");
  const org = await theOrganization();

  const users = await db.user.findMany({
    // Superadmin itself never has an organizationId, so this filter already excludes it —
    // the `as` below just tells TypeScript what the runtime data already guarantees.
    where: { organizationId: org.id, deletedAt: null, role: { in: ["ADMIN", "LAWYER"] } },
    orderBy: [{ role: "asc" }, { name: "asc" }],
    select: { id: true, name: true, email: true, role: true, isActive: true, lastLoginAt: true },
  });

  const people: PersonRow[] = users.map((u) => ({ ...u, role: u.role as "ADMIN" | "LAWYER", lastLoginAt: u.lastLoginAt?.toISOString() ?? null }));

  return (
    <>
      <PageHeader title="People" />
      <p className="mt-0 mb-4 text-[13px] text-text-muted">
        Read-only — {org.name}&apos;s Admins and Lawyers. Changing an email or resetting a password is the only action available here; everything else
        (adding, deactivating, editing profiles) stays the Admin&apos;s job within the organisation.
      </p>
      <PeopleTable people={people} />
    </>
  );
}
