import { requireRole } from "@/lib/authz";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/app/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/time";
import { theOrganization } from "../the-org";

export const metadata = { title: "Cases" };

const PRIORITY_TONE = { LOW: "neutral", MEDIUM: "info", HIGH: "warning", URGENT: "danger" } as const;
const STATUS_LABEL = { OPEN: "Open", ON_HOLD: "On hold", CLOSURE_REQUESTED: "Closure requested", CLOSED: "Closed" } as const;
const STATUS_TONE = { OPEN: "success", ON_HOLD: "warning", CLOSURE_REQUESTED: "info", CLOSED: "neutral" } as const;

export default async function Page() {
  await requireRole("SUPERADMIN");
  const org = await theOrganization();

  const matters = await db.matter.findMany({
    where: { organizationId: org.id, deletedAt: null },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      reference: true,
      title: true,
      priority: true,
      status: true,
      lastActivityAt: true,
      category: { select: { name: true } },
      currentStage: { select: { name: true } },
      assignments: { where: { removedAt: null, role: "LEAD" }, select: { user: { select: { name: true } } }, take: 1 },
    },
  });

  return (
    <>
      <PageHeader title="Cases" />
      <p className="mt-0 mb-4 text-[13px] text-text-muted">
        Read-only — every matter at {org.name}. Opening or editing a case stays inside the organisation; this is visibility only.
      </p>
      <Card>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-[13.5px]">
            <thead>
              <tr>
                {["Case", "Category", "Stage", "Priority", "Lead", "Status", "Last activity"].map((label) => (
                  <th key={label} className="border-b border-border px-4 py-2.5 text-left text-xs font-medium text-text-muted">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matters.map((m) => (
                <tr key={m.id}>
                  <td className="border-b border-border px-4 py-3">
                    <p className="m-0 font-medium">{m.title}</p>
                    <p className="m-0 text-xs text-text-muted">{m.reference}</p>
                  </td>
                  <td className="border-b border-border px-4 py-3 text-text-muted">{m.category.name}</td>
                  <td className="border-b border-border px-4 py-3 text-text-muted">{m.currentStage?.name ?? "—"}</td>
                  <td className="border-b border-border px-4 py-3">
                    <Badge tone={PRIORITY_TONE[m.priority]}>{m.priority[0] + m.priority.slice(1).toLowerCase()}</Badge>
                  </td>
                  <td className="border-b border-border px-4 py-3 text-text-muted">{m.assignments[0]?.user.name ?? "Unassigned"}</td>
                  <td className="border-b border-border px-4 py-3">
                    <Badge tone={STATUS_TONE[m.status]}>{STATUS_LABEL[m.status]}</Badge>
                  </td>
                  <td className="border-b border-border px-4 py-3 text-text-muted">{formatDate(new Date(m.lastActivityAt))}</td>
                </tr>
              ))}
              {matters.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-text-muted">
                    No cases yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
