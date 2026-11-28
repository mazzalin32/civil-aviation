import Link from "next/link";
import { Clock } from "lucide-react";
import { db } from "@/lib/db";
import { requireRole, visibleMattersWhere } from "@/lib/authz";
import { orgId } from "@/lib/org";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PageHeader } from "@/components/app/page-header";
import { EmptyState } from "@/components/app/empty-state";
import { formatDate, isOverdue } from "@/lib/time";
import { NewTask } from "./new-task";
import { cn } from "@/lib/utils";

export const metadata = { title: "Tasks" };

const PRIORITY_TONE = { LOW: "neutral", MEDIUM: "info", HIGH: "warning", URGENT: "danger" } as const;

export default async function Page() {
  const me = await requireRole();
  const now = new Date();

  // Who may create a task: the Admin (any case) or a lawyer on the cases they lead.
  const [matters, people] = await Promise.all([
    db.matter.findMany({
      where: {
        deletedAt: null,
        organizationId: orgId(me.organizationId),
        status: { in: ["OPEN", "ON_HOLD", "CLOSURE_REQUESTED"] },
        ...(me.role === "ADMIN" ? {} : { assignments: { some: { userId: me.id, role: "LEAD", removedAt: null } } }),
      },
      select: { id: true, reference: true, title: true },
      orderBy: { reference: "asc" },
    }),
    db.user.findMany({ where: { isActive: true, deletedAt: null, role: { not: "SUPERADMIN" }, organizationId: orgId(me.organizationId) }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  const tasks = await db.task.findMany({
    where: {
      status: "OPEN",
      matter: visibleMattersWhere(me), // department-wide (minus Highly Confidential cases you're not on); changing a task is gated per action
    },
    orderBy: { dueAt: "asc" },
    select: {
      id: true,
      title: true,
      dueAt: true,
      assignee: { select: { name: true } },
      matter: { select: { id: true, title: true, reference: true, priority: true } },
    },
  });

  return (
    <>
      <PageHeader
        title="Tasks"
        actions={matters.length > 0 ? <NewTask matters={matters} people={people} currentUserId={me.id} /> : undefined}
      />
      {tasks.length === 0 ? (
        <EmptyState
          icon={Clock}
          title="No open tasks"
          description={matters.length > 0 ? "Create a task and assign it to anyone in the department." : "When lawyers have work due on a case, it will list here."}
        />
      ) : (
        <Card>
          <ul className="m-0 grid list-none divide-y divide-border p-0">
            {tasks.map((t) => {
              const overdue = isOverdue(t.dueAt, now);
              return (
                <li key={t.id}>
                  <Link href={`/cases/${t.matter.id}?tab=tasks`} className="flex items-center gap-3 px-5 py-3.5 hover:bg-surface-muted">
                    <span className={cn("grid size-8 shrink-0 place-items-center rounded-full", overdue ? "bg-danger-soft text-danger" : "bg-surface-muted text-text-muted")}>
                      <Clock className="size-4" strokeWidth={1.8} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium">{t.title}</span>
                      <span className="block truncate text-[12px] text-text-muted">
                        {t.matter.reference} · {t.matter.title}
                        {` · ${t.assignee.name}`}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className={cn("block text-[12px] font-medium", overdue ? "text-danger" : "text-text")}>
                        {overdue ? "Overdue" : formatDate(t.dueAt)}
                      </span>
                      <Badge tone={PRIORITY_TONE[t.matter.priority]} className="mt-1">
                        {t.matter.priority[0] + t.matter.priority.slice(1).toLowerCase()}
                      </Badge>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
