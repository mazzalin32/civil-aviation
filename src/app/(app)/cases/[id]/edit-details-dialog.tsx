"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { SlideOver } from "@/components/ui/slide-over";
import { withToast } from "@/components/ui/toast";
import { JURISDICTIONS, PROCESS_NATURES, REPORT_METHODS, REPORTED_BY, REPRESENTATION_STATUSES, UCAA_POSITIONS } from "@/lib/validation/matter";
import { updateMatterDetails } from "./actions";

/** Current values, as the form shows them (dates as YYYY-MM-DD, money as a digit string). */
export type MatterDetails = {
  title: string;
  categoryId: string;
  ucaaRole: string;
  priority: string;
  confidentiality: string;
  description: string;
  reportedBy: string;
  reportMethod: string;
  causeOfActionDate: string;
  amountClaimed: string;
  amountAgainst: string;
  serviceDirection: string;
  processNature: string;
  processIssuedAt: string;
  processReceivedAt: string;
  receivedBy: string;
  forumId: string;
  courtStation: string;
  courtCaseNo: string;
  filedAt: string;
  jurisdiction: string;
  judge: string;
  eccmisNo: string;
  eccmisUrl: string;
  representationStatus: string;
  externalCounselName: string;
  externalCounselContact: string;
};

/** "250000000" → "250,000,000" (plain string work — exact for any size, same on server and client). */
const groupDigits = (v: string) => v.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** An option list that keeps the case's current value visible even if it's no longer in the list. */
function choices(values: readonly string[], current: string) {
  return current && !values.includes(current) ? [current, ...values] : values;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="m-0 grid gap-x-4 gap-y-1 border-0 border-t border-border p-0 pt-4 sm:grid-cols-2">
      <legend className="mb-3 px-0 text-[12px] font-semibold tracking-[0.06em] text-text-muted uppercase">{title}</legend>
      {children}
    </fieldset>
  );
}

/**
 * Correct or complete what intake captured. The reference and matter type never change here —
 * the type owns the lifecycle the stage history is recorded against. Team, parties, stage and
 * deadlines each have their own action.
 */
export function EditDetailsDialog({
  matterId,
  details,
  categories,
  forums,
  isAdmin,
  open,
  onClose,
}: {
  matterId: string;
  details: MatterDetails;
  categories: { id: string; name: string }[];
  forums: { id: string; name: string }[];
  isAdmin: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();
  const d = details;

  function save(formData: FormData) {
    setError(undefined);
    startTransition(async () => {
      const result = await withToast(updateMatterDetails({ matterId, ...Object.fromEntries(formData) }), "Case details saved");
      if (result?.error) return setError(result.error);
      onClose();
    });
  }

  return (
    <SlideOver open={open} onClose={onClose} title="Edit case details">
      {/* Keyed on the values so reopening after a save shows what's stored now, not stale input. */}
      <form key={JSON.stringify(d)} action={save} className="grid gap-5">
        <Section title="Matter">
          <Field label="Matter title" htmlFor="ed-title" className="sm:col-span-2">
            <Input id="ed-title" name="title" defaultValue={d.title} required minLength={3} maxLength={200} />
          </Field>
          <Field label="Category" htmlFor="ed-category">
            <Select id="ed-category" name="categoryId" defaultValue={d.categoryId}>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="CAA position" htmlFor="ed-role">
            <Select id="ed-role" name="ucaaRole" defaultValue={d.ucaaRole}>
              {UCAA_POSITIONS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Priority" htmlFor="ed-priority">
            <Select id="ed-priority" name="priority" defaultValue={d.priority}>
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="URGENT">Urgent</option>
            </Select>
          </Field>
          <Field label="Confidentiality" htmlFor="ed-conf" hint={isAdmin ? "Highly confidential hides the case from lawyers not on it." : "Only an Admin can change this."}>
            <Select id="ed-conf" name="confidentiality" defaultValue={d.confidentiality} disabled={!isAdmin}>
              <option value="NORMAL">Normal</option>
              <option value="CONFIDENTIAL">Confidential</option>
              <option value="HIGHLY_CONFIDENTIAL">Highly confidential</option>
            </Select>
            {/* A disabled select isn't submitted — send the unchanged value so the server sees no change. */}
            {!isAdmin && <input type="hidden" name="confidentiality" value={d.confidentiality} />}
          </Field>
          <Field label="Cause of action date" htmlFor="ed-cause">
            <Input id="ed-cause" name="causeOfActionDate" type="date" defaultValue={d.causeOfActionDate} />
          </Field>
          <Field label="Reported by" htmlFor="ed-by">
            <Select id="ed-by" name="reportedBy" defaultValue={d.reportedBy}>
              <option value="">Not recorded</option>
              {choices(REPORTED_BY, d.reportedBy).map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Method of report" htmlFor="ed-method">
            <Select id="ed-method" name="reportMethod" defaultValue={d.reportMethod}>
              <option value="">Not recorded</option>
              {choices(REPORT_METHODS, d.reportMethod).map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Amount at stake (UGX)" htmlFor="ed-amount" hint="What is claimed — by CAA or against it.">
            <Input id="ed-amount" name="amountClaimed" inputMode="numeric" defaultValue={groupDigits(d.amountClaimed)} placeholder="e.g. 250,000,000" className="tabular-nums" />
          </Field>
          <Field label="Counter-claim (UGX)" htmlFor="ed-against">
            <Input id="ed-against" name="amountAgainst" inputMode="numeric" defaultValue={groupDigits(d.amountAgainst)} placeholder="Optional" className="tabular-nums" />
          </Field>
          <Field label="Brief description" htmlFor="ed-desc" className="sm:col-span-2">
            <Textarea id="ed-desc" name="description" defaultValue={d.description} maxLength={2000} />
          </Field>
        </Section>

        <Section title="Service & legal process">
          <Field label="Service direction" htmlFor="ed-dir">
            <Select id="ed-dir" name="serviceDirection" defaultValue={d.serviceDirection}>
              <option value="CAA_SERVING">CAA is serving</option>
              <option value="CAA_SERVED">CAA has been served</option>
              <option value="NOT_YET_SERVED">Not yet served</option>
            </Select>
          </Field>
          <Field label="Nature of legal process" htmlFor="ed-nature">
            <Select id="ed-nature" name="processNature" defaultValue={d.processNature}>
              <option value="">Not recorded</option>
              {choices(PROCESS_NATURES, d.processNature).map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Date process was issued" htmlFor="ed-issued">
            <Input id="ed-issued" name="processIssuedAt" type="date" defaultValue={d.processIssuedAt} />
          </Field>
          <Field label="Date received / served" htmlFor="ed-received">
            <Input id="ed-received" name="processReceivedAt" type="date" defaultValue={d.processReceivedAt} />
          </Field>
          <Field label="Received / served by" htmlFor="ed-rby" className="sm:col-span-2">
            <Input id="ed-rby" name="receivedBy" defaultValue={d.receivedBy} maxLength={120} />
          </Field>
        </Section>

        <Section title="Court & judicial information">
          <Field label="Court / tribunal" htmlFor="ed-forum">
            <Select id="ed-forum" name="forumId" defaultValue={d.forumId}>
              <option value="">Not before a court</option>
              {forums.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Court station" htmlFor="ed-station">
            <Input id="ed-station" name="courtStation" defaultValue={d.courtStation} maxLength={120} />
          </Field>
          <Field label="Case number" htmlFor="ed-no">
            <Input id="ed-no" name="courtCaseNo" defaultValue={d.courtCaseNo} maxLength={80} />
          </Field>
          <Field label="Date filed" htmlFor="ed-filed">
            <Input id="ed-filed" name="filedAt" type="date" defaultValue={d.filedAt} />
          </Field>
          <Field label="Jurisdiction" htmlFor="ed-jur">
            <Select id="ed-jur" name="jurisdiction" defaultValue={d.jurisdiction}>
              <option value="">Not recorded</option>
              {choices(JURISDICTIONS, d.jurisdiction).map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Presiding judicial officer" htmlFor="ed-judge">
            <Input id="ed-judge" name="judge" defaultValue={d.judge} maxLength={120} />
          </Field>
          <Field label="ECCMIS number" htmlFor="ed-eccmis">
            <Input id="ed-eccmis" name="eccmisNo" defaultValue={d.eccmisNo} maxLength={80} />
          </Field>
          <Field label="ECCMIS link" htmlFor="ed-eccmis-url">
            <Input id="ed-eccmis-url" name="eccmisUrl" type="url" defaultValue={d.eccmisUrl} placeholder="https://" maxLength={300} />
          </Field>
        </Section>

        <Section title="Legal representation">
          <Field label="Representation status" htmlFor="ed-rep">
            <Select id="ed-rep" name="representationStatus" defaultValue={d.representationStatus}>
              <option value="">Not recorded</option>
              {choices(REPRESENTATION_STATUSES, d.representationStatus).map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="External counsel / law firm" htmlFor="ed-firm">
            <Input id="ed-firm" name="externalCounselName" defaultValue={d.externalCounselName} maxLength={160} />
          </Field>
          <Field label="Counsel contact" htmlFor="ed-contact" className="sm:col-span-2">
            <Input id="ed-contact" name="externalCounselContact" defaultValue={d.externalCounselContact} maxLength={160} />
          </Field>
        </Section>

        {error && (
          <p className="m-0 text-[13px] text-danger" role="alert">
            {error}
          </p>
        )}
        <div className="sticky bottom-0 -mx-6 -mb-6 flex gap-2 border-t border-border bg-surface px-6 py-4">
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? "Saving…" : "Save changes"}
          </Button>
          <Button type="button" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
        </div>
      </form>
    </SlideOver>
  );
}
