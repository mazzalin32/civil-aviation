import { CalendarClock, Info } from "lucide-react";
import { UCAA_POSITIONS, type WizardData } from "@/lib/validation/matter";
import { formatDate, formatUGX } from "@/lib/time";
import { StepHeader } from "./shared";

const SERVICE_LABEL = { CAA_SERVING: "CAA is serving", CAA_SERVED: "CAA has been served", NOT_YET_SERVED: "Not yet served" } as const;
const PRIORITY_LABEL = { LOW: "Low", MEDIUM: "Medium", HIGH: "High", URGENT: "Urgent" } as const;
const CONFIDENTIALITY_LABEL = { NORMAL: "Normal", CONFIDENTIAL: "Confidential", HIGHLY_CONFIDENTIAL: "Highly confidential" } as const;
const dateLabel = (v?: string) => (v ? formatDate(new Date(`${v}T00:00:00Z`), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : null);
const money = (v?: string) => {
  const digits = v?.replace(/[,\s]/g, "");
  return digits && /^\d{1,15}$/.test(digits) ? formatUGX(BigInt(digits)) : null;
};

function Item({ label, value, mono, wide }: { label: string; value?: string | null; mono?: boolean; wide?: boolean }) {
  return (
    <div className={`min-w-0 ${wide ? "sm:col-span-2 xl:col-span-3" : ""}`}>
      <dt className="text-xs text-text-muted">{label}</dt>
      <dd className={`m-0 mt-0.5 text-[13.5px] font-medium break-words whitespace-pre-wrap ${mono ? "font-mono tabular-nums" : ""} ${value ? "" : "font-normal text-text-muted"}`}>
        {value || "Not provided"}
      </dd>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-[12px] border border-border p-4">
      <h3 className="m-0 mb-3 text-[12px] font-semibold tracking-[0.06em] text-text-muted uppercase">{title}</h3>
      <dl className="m-0 grid gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">{children}</dl>
    </section>
  );
}

/** Spec §5.5 step 9: a full read-back of everything entered, before anything is created. */
export function ReviewStep({
  data,
  categoryName,
  matterTypeName,
  referencePrefix,
  stageName,
  forumName,
  leadName,
  supportNames,
  recipientName,
  fileNames,
  folderName,
}: {
  data: WizardData;
  categoryName?: string;
  matterTypeName?: string;
  referencePrefix?: string | null;
  stageName?: string;
  forumName?: string;
  leadName?: string;
  supportNames: string[];
  recipientName?: string;
  fileNames: string[];
  folderName?: string;
}) {
  const id = data.identification ?? {};
  const pos = data.position ?? {};
  const position = UCAA_POSITIONS.find((p) => p.value === pos.ucaaRole)?.label;
  const service = data.service ?? {};
  const court = data.court ?? {};
  const rep = data.representation ?? {};
  const stage = data.stage ?? {};
  const others = (data.parties?.rows ?? []).filter((r) => r.name);
  const deadlines = [service.responseDeadline && `Response deadline ${dateLabel(service.responseDeadline)}`, stage.nextActionDue && `Next action ${dateLabel(stage.nextActionDue)}`].filter(Boolean) as string[];

  return (
    <>
      <StepHeader title="Review and submit" />
      <div className="grid gap-3">
        <Section title="Matter identification">
          <Item label="Case reference" value={referencePrefix ? `UCAA/${referencePrefix}/${new Date().getFullYear()}/#### (generated)` : null} mono />
          <Item label="Matter title" value={id.title} />
          <Item label="Category" value={categoryName} />
          <Item label="Matter type" value={matterTypeName} />
          <Item label="Reported" value={[dateLabel(id.reportedDate), id.reportedTime].filter(Boolean).join(" at ") || null} />
          <Item label="Reported by" value={id.reportedBy} />
          <Item label="Method of report" value={id.reportMethod} />
          <Item label="Cause of action date" value={dateLabel(id.causeOfActionDate)} />
          <Item label="Amount at stake" value={money(id.amountClaimed)} />
          <Item label="Counter-claim" value={money(id.amountAgainst)} />
          <Item label="Brief description" value={id.description} wide />
        </Section>

        <Section title={`Parties${position ? ` · CAA is ${position}` : ""}`}>
          <Item label="CAA position" value={position} />
          <Item label="Main other party" value={[pos.partyName, pos.partyType].filter(Boolean).join(" · ") || null} />
          <Item label="Contact" value={pos.partyContact} />
          <Item label="Address" value={pos.partyAddress} />
          <Item label="Other parties" value={others.length ? others.map((r) => [r.name, r.role, r.organisation].filter(Boolean).join(" · ")).join("\n") : null} wide />
        </Section>

        <Section title="Service & legal process">
          <Item label="Direction" value={SERVICE_LABEL[service.direction ?? "NOT_YET_SERVED"]} />
          <Item label="Nature of process" value={service.processNature} />
          <Item label="Issued" value={dateLabel(service.issuedAt)} />
          <Item label={service.direction === "CAA_SERVING" ? "Served" : "Received"} value={dateLabel(service.receivedAt)} />
          <Item label="Response deadline" value={dateLabel(service.responseDeadline)} />
          <Item label={service.direction === "CAA_SERVING" ? "Served by" : "Received by"} value={service.receivedBy} />
          <Item label="Legal department recipient" value={recipientName} />
        </Section>

        <Section title="Court & judicial information">
          {court.skip ? (
            <Item label="Court / tribunal" value="Not before a court or tribunal yet" wide />
          ) : (
            <>
              <Item label="Court / tribunal" value={forumName} />
              <Item label="Court station" value={court.courtStation} />
              <Item label="Case number" value={court.courtCaseNo} />
              <Item label="Date filed" value={dateLabel(court.filedAt)} />
              <Item label="Jurisdiction" value={court.jurisdiction} />
              <Item label="Judicial officer" value={court.judge} />
              <Item label="ECCMIS number" value={court.eccmisNo} />
              <Item label="ECCMIS link" value={court.eccmisUrl} />
            </>
          )}
        </Section>

        <Section title="Legal representation">
          <Item label="Representation status" value={rep.representationStatus} />
          <Item label="Responsible legal officer" value={leadName} />
          <Item label="Supporting lawyers" value={supportNames.length ? supportNames.join(", ") : null} />
          <Item label="External counsel" value={rep.externalCounselName} />
          <Item label="Counsel contact" value={rep.externalCounselContact} />
        </Section>

        <Section title="Stage & documents">
          <Item label="Current stage" value={stageName} />
          <Item label="Priority" value={PRIORITY_LABEL[stage.priority ?? "MEDIUM"]} />
          <Item label="Confidentiality" value={CONFIDENTIALITY_LABEL[stage.confidentiality ?? "NORMAL"]} />
          <Item label="Next action due" value={dateLabel(stage.nextActionDue)} />
          <Item label="Documents" value={fileNames.length ? `${fileNames.join(", ")}${folderName ? ` → ${folderName}` : ""}` : null} />
          <Item label="Internal notes" value={stage.internalNotes} wide />
        </Section>
      </div>

      {deadlines.length > 0 && (
        <p className="m-0 mt-4 flex items-start gap-2 rounded-[12px] border border-border bg-surface-muted px-4 py-3 text-[13px]">
          <CalendarClock className="mt-0.5 size-4 shrink-0 text-text-muted" />
          <span>
            Calendar deadlines that will be created: <strong>{deadlines.join(" · ")}</strong>
          </span>
        </p>
      )}
      <p className="m-0 mt-3 flex items-start gap-2 rounded-[12px] border border-warning/40 bg-warning-soft px-4 py-3 text-[13px]">
        <Info className="mt-0.5 size-4 shrink-0 text-warning" />
        <span>
          By submitting, this matter will be created as <strong>Open</strong>, a reference will be generated, and the responsible legal officer will be notified.
        </span>
      </p>
    </>
  );
}
