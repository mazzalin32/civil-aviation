"use client";

import { useState, useTransition } from "react";
import { KeyRound, Mail } from "lucide-react";
import { Avatar } from "@/components/app/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SlideOver } from "@/components/ui/slide-over";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/time";
import { withToast } from "@/components/ui/toast";
import { updateAdminEmail, resetUserPassword } from "../actions";

export type PersonRow = {
  id: string;
  name: string;
  email: string;
  role: "ADMIN" | "LAWYER";
  isActive: boolean;
  lastLoginAt: string | null;
};

export function PeopleTable({ people }: { people: PersonRow[] }) {
  const [editingEmailFor, setEditingEmailFor] = useState<PersonRow | null>(null);
  const [resettingPasswordFor, setResettingPasswordFor] = useState<PersonRow | null>(null);

  return (
    <Card>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-[13.5px]">
          <thead>
            <tr>
              {["Name", "Role", "Status", "Last signed in", ""].map((label) => (
                <th key={label} className="border-b border-border px-4 py-2.5 text-left text-xs font-medium text-text-muted">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.id}>
                <td className="border-b border-border px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <Avatar name={p.name} seed={p.id} />
                    <div>
                      <p className="m-0 font-medium">{p.name}</p>
                      <p className="m-0 text-xs text-text-muted">{p.email}</p>
                    </div>
                  </div>
                </td>
                <td className="border-b border-border px-4 py-3 text-text-muted">{p.role === "ADMIN" ? "Admin" : "Lawyer"}</td>
                <td className="border-b border-border px-4 py-3">
                  <Badge tone={p.isActive ? "success" : "neutral"}>{p.isActive ? "Active" : "Deactivated"}</Badge>
                </td>
                <td className="border-b border-border px-4 py-3 text-text-muted">{p.lastLoginAt ? formatDate(new Date(p.lastLoginAt)) : "Never"}</td>
                <td className="border-b border-border px-4 py-3">
                  <div className="flex justify-end gap-3">
                    {p.role === "ADMIN" && (
                      <button type="button" onClick={() => setEditingEmailFor(p)} className="text-text-muted hover:text-primary" aria-label={`Change ${p.name}'s email`}>
                        <Mail className="size-3.5" />
                      </button>
                    )}
                    <button type="button" onClick={() => setResettingPasswordFor(p)} className="text-text-muted hover:text-primary" aria-label={`Reset ${p.name}'s password`}>
                      <KeyRound className="size-3.5" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {people.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-text-muted">
                  No one yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <ChangeEmailDialog person={editingEmailFor} onClose={() => setEditingEmailFor(null)} />
      <ResetPasswordDialog person={resettingPasswordFor} onClose={() => setResettingPasswordFor(null)} />
    </Card>
  );
}

function ChangeEmailDialog({ person, onClose }: { person: PersonRow | null; onClose: () => void }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function submit(formData: FormData) {
    if (!person) return;
    setError(undefined);
    startTransition(async () => {
      const result = await withToast(
        updateAdminEmail({ id: person.id, email: formData.get("email") }),
        "Email changed — they've been signed out everywhere and sent a link to set their password.",
      );
      if (result?.error) return setError(result.error);
      onClose();
    });
  }

  return (
    <SlideOver open={person !== null} onClose={onClose} title={person ? `Change ${person.name}'s email` : "Change email"}>
      <form action={submit} className="grid gap-4">
        {error && <p className="m-0 text-xs text-danger">{error}</p>}
        <Field label="Email" htmlFor="pe-email" hint="They'll be signed out everywhere and sent a link to set their password at the new address.">
          <Input id="pe-email" name="email" type="email" defaultValue={person?.email} autoFocus />
        </Field>
        <div className="flex gap-2 border-t border-border pt-4">
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
          <Button type="button" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
        </div>
      </form>
    </SlideOver>
  );
}

/** Available for any role, but deliberately framed as exceptional — resetting someone's
 *  password is the Admin's everyday job within their own organisation (users/actions.ts);
 *  this is the platform-level fallback for when that path isn't working. */
function ResetPasswordDialog({ person, onClose }: { person: PersonRow | null; onClose: () => void }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function submit(formData: FormData) {
    if (!person) return;
    setError(undefined);
    startTransition(async () => {
      const result = await withToast(
        resetUserPassword({ id: person.id, password: formData.get("password") }),
        "Password set — they've been signed out everywhere and must change it on next sign-in.",
      );
      if (result?.error) return setError(result.error);
      onClose();
    });
  }

  return (
    <SlideOver open={person !== null} onClose={onClose} title={person ? `Reset ${person.name}'s password` : "Reset password"}>
      <form action={submit} className="grid gap-4">
        <p className="m-0 rounded-control border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-text">
          Special case only — the Admin should normally handle this within the organisation. Use this when there&apos;s no other way to reach them.
        </p>
        {error && <p className="m-0 text-xs text-danger">{error}</p>}
        <Field label="New password" htmlFor="rp-password" hint="They'll be signed out everywhere and must change this on their next sign-in.">
          <Input id="rp-password" name="password" type="text" autoFocus />
        </Field>
        <div className="flex gap-2 border-t border-border pt-4">
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? "Saving…" : "Save"}
          </Button>
          <Button type="button" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
        </div>
      </form>
    </SlideOver>
  );
}
