import { formatDate } from "@/lib/time";

const LABELS: Record<string, string> = {
  "matter.create": "Case created",
  "matter.details.update": "Case details edited",
  "matter.sourceUrl.update": "Source link updated",
  "matter.stage.move": "Stage moved",
  "matter.event.add": "Timeline event added",
  "matter.summary.update": "Summary edited",
  "matter.note.add": "Note added",
  "matter.note.update": "Note edited",
  "matter.note.delete": "Note deleted",
  "matter.party.add": "Party added",
  "matter.party.update": "Party edited",
  "matter.party.remove": "Party removed",
  "matter.reassign": "Team reassigned",
  "matter.hold": "Put on hold",
  "matter.resume": "Resumed",
  "matter.export": "Exported",
  "matter.delete": "Case deleted",
  "document.upload": "Document uploaded",
  "document.version.add": "New document version uploaded",
  "document.delete": "Document deleted",
  "document.restore": "Document restored",
  "document.purge": "Document permanently deleted",
  "document.upload.infected": "Upload blocked — virus scan flagged the file",
  "document.view": "Document viewed",
  "document.download": "Document downloaded",
  "document.print": "Document printed",
  "calendar.deadline.add": "Deadline added",
  "calendar.hearing.add": "Hearing scheduled",
  "calendar.outcome.record": "Hearing outcome recorded",
  "task.add": "Task added",
  "task.complete": "Task completed",
  "task.reopen": "Task reopened",
  "task.na": "Task marked not applicable",
  "task.delete": "Task deleted",
};

/** Field names as people know them, for the "what changed" list. */
const FIELD_LABELS: Record<string, string> = {
  title: "Title",
  categoryId: "Category",
  ucaaRole: "CAA position",
  priority: "Priority",
  confidentiality: "Confidentiality",
  description: "Description",
  reportedBy: "Reported by",
  reportMethod: "Method of report",
  causeOfActionDate: "Cause of action date",
  amountClaimed: "Amount at stake (UGX)",
  amountAgainst: "Counter-claim (UGX)",
  serviceDirection: "Service direction",
  processNature: "Nature of process",
  processIssuedAt: "Process issued",
  processReceivedAt: "Process received",
  receivedBy: "Received by",
  forumId: "Court / forum",
  courtStation: "Court station",
  courtCaseNo: "Court case number",
  filedAt: "Date filed",
  jurisdiction: "Jurisdiction",
  judge: "Judicial officer",
  eccmisNo: "ECCMIS number",
  eccmisUrl: "ECCMIS link",
  representationStatus: "Representation status",
  externalCounselName: "External counsel",
  externalCounselContact: "Counsel contact",
};

export type ActivityRow = { id: string; action: string; by: string; at: string; before?: unknown; after?: unknown };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));

/** Admin-only detail: a "was → now" list when the entry records field changes, raw values otherwise. */
function Detail({ before, after }: { before: unknown; after: unknown }) {
  if (isRecord(after) && (before === null || before === undefined || isRecord(before))) {
    const keys = [...new Set([...Object.keys(before ?? {}), ...Object.keys(after)])];
    return (
      <dl className="m-0 mt-2 grid gap-1 rounded-control bg-surface-muted p-2 text-[12px]">
        {keys.map((k) => (
          <div key={k} className="grid grid-cols-[150px_minmax(0,1fr)] gap-2">
            <dt className="text-text-muted">{FIELD_LABELS[k] ?? k}</dt>
            <dd className="m-0 min-w-0 break-words">
              {isRecord(before) && k in before ? (
                <>
                  <span className="text-text-muted line-through">{text(before[k])}</span> → {text(after[k])}
                </>
              ) : (
                text(after[k])
              )}
            </dd>
          </div>
        ))}
      </dl>
    );
  }
  return (
    <pre className="m-0 mt-2 overflow-x-auto rounded-control bg-surface-muted p-2 text-[11px] text-text-muted">{JSON.stringify({ before, after }, null, 2)}</pre>
  );
}

export function ActivityTab({ entries, isAdmin }: { entries: ActivityRow[]; isAdmin: boolean }) {
  if (entries.length === 0) {
    return <div className="rounded-card border border-border bg-surface p-10 text-center text-[13px] text-text-muted shadow-card">Nothing recorded yet.</div>;
  }
  return (
    <ul className="m-0 grid list-none gap-3 p-0">
      {entries.map((e) => (
        <li key={e.id} className="rounded-card border border-border bg-surface p-3 text-[13px]">
          <p className="m-0 font-medium">{LABELS[e.action] ?? e.action}</p>
          <p className="m-0 text-xs text-text-muted">
            {e.by} · {formatDate(new Date(e.at), { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" })}
          </p>
          {isAdmin && (e.before != null || e.after != null) && <Detail before={e.before} after={e.after} />}
        </li>
      ))}
    </ul>
  );
}
