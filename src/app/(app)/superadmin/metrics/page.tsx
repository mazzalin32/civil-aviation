import type { CurrentUser } from "@/lib/session";
import { requireRole } from "@/lib/authz";
import { loadDashboard } from "@/lib/dashboard";
import { formatDate } from "@/lib/time";
import { PageHeader } from "@/components/app/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { theOrganization } from "../the-org";

export const metadata = { title: "Metrics" };

export default async function Page() {
  await requireRole("SUPERADMIN");
  const org = await theOrganization();

  // loadDashboard only reads organizationId (to scope the query) and role (for an "isAdmin"
  // flag this read-only view doesn't use) off the user it's given — a stand-in is enough.
  const viewer: CurrentUser = {
    id: "superadmin-view",
    name: "Superadmin",
    email: "",
    title: null,
    role: "SUPERADMIN",
    isActive: true,
    mustChangePassword: false,
    twoFactorEnabled: false,
    organizationId: org.id,
    organization: null,
  };
  const data = await loadDashboard(viewer, new Date());

  return (
    <>
      <PageHeader title="Metrics" />
      <p className="mt-0 mb-4 text-[13px] text-text-muted">Read-only — live numbers from {org.name}&apos;s own dashboard, with no links into individual cases.</p>

      <div className="mb-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {data.kpis.map((k) => (
          <Card key={k.label} className="p-5">
            <p className="m-0 text-xs text-text-muted">{k.label}</p>
            <p className="m-0 font-serif text-2xl font-semibold tabular-nums">{k.value}</p>
            <p className="m-0 text-xs text-text-muted">{k.hint}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="m-0 mb-3 text-base font-semibold">Matters by stage</h2>
          {data.stages.length === 0 ? (
            <p className="m-0 text-[13px] text-text-muted">No active matters.</p>
          ) : (
            <ul className="m-0 grid list-none gap-2 p-0 text-[13px]">
              {data.stages.map((s) => (
                <li key={s.name} className="flex items-center justify-between gap-3">
                  <span className="text-text-muted">{s.name}</span>
                  <span className="font-medium tabular-nums">{s.count}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="m-0 mb-3 text-base font-semibold">Matters by risk</h2>
          <ul className="m-0 grid list-none gap-2 p-0 text-[13px]">
            {data.risk.map((r) => (
              <li key={r.key} className="flex items-center justify-between gap-3">
                <span className="text-text-muted">{r.key}</span>
                <span className="font-medium tabular-nums">{r.count}</span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="p-5">
          <h2 className="m-0 mb-3 text-base font-semibold">Needs attention</h2>
          {data.attention.length === 0 ? (
            <p className="m-0 text-[13px] text-text-muted">Nothing flagged.</p>
          ) : (
            <ul className="m-0 grid list-none gap-2.5 p-0 text-[13px]">
              {data.attention.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 border-b border-border pb-2.5 last:border-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="m-0 truncate font-medium">{a.title}</p>
                    <p className="m-0 truncate text-xs text-text-muted">{a.reference}</p>
                  </div>
                  <Badge tone={a.priority === "HIGH" || a.priority === "URGENT" ? "danger" : "neutral"}>{a.priority[0] + a.priority.slice(1).toLowerCase()}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <h2 className="m-0 mb-3 text-base font-semibold">Upcoming deadlines</h2>
          {data.deadlines.length === 0 ? (
            <p className="m-0 text-[13px] text-text-muted">No open deadlines.</p>
          ) : (
            <ul className="m-0 grid list-none gap-2.5 p-0 text-[13px]">
              {data.deadlines.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-3 border-b border-border pb-2.5 last:border-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="m-0 truncate font-medium">{d.title}</p>
                    <p className="m-0 truncate text-xs text-text-muted">{d.matterTitle}</p>
                  </div>
                  <Badge tone={d.overdue ? "danger" : "neutral"}>{formatDate(new Date(d.dueAt))}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
