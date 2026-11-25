"use client";

import { useState, useTransition } from "react";
import { KeyRound, Mail, Pencil, UserPlus } from "lucide-react";
import type { AccountStatus } from "@/lib/invite-status";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SlideOver } from "@/components/ui/slide-over";
import { Avatar } from "@/components/app/avatar";
import { updateOrganization, inviteAdmin, resendAdminInvite, updateAdminEmail, resetUserPassword } from "../actions";
import { withToast } from "@/components/ui/toast";

export type AdminRow = { id: string; name: string; email: string; status: AccountStatus };

export function OrgPanel({
  organizationId,
  name,
  logoUrl,
  primaryColor,
  admins,
}: {
  organizationId: string;
  name: string;
  logoUrl: string | null;
  primaryColor: string | null;
  admins: AdminRow[];
}) {
  const [editing, setEditing] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [editingEmailFor, setEditingEmailFor] = useState<AdminRow | null>(null);
  const [settingPasswordFor, setSettingPasswordFor] = useState<AdminRow | null>(null);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div className="rounded-card border border-border bg-surface p-5 shadow-card">
        <div className="mb-3 flex items-center gap-2">
          <h2 className="m-0 text-base font-semibold">Branding</h2>
          <Button type="button" size="sm" className="ml-auto" onClick={() => setEditing(true)}>
            <Pencil className="size-3.5" /> Edit
          </Button>
        </div>
        <dl className="m-0 grid gap-2.5 text-[13px]">
          <div className="flex justify-between gap-3">
            <dt className="text-text-muted">Name</dt>
            <dd className="m-0 font-medium">{name}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-text-muted">Logo</dt>
            <dd className="m-0 max-w-[60%] truncate font-medium">{logoUrl ?? "Default"}</dd>
          </div>
          <div className="flex items-center justify-between gap-3">
            <dt className="text-text-muted">Primary colour</dt>
            <dd className="m-0 flex items-center gap-2 font-medium">
              {primaryColor && <span aria-hidden className="size-3.5 rounded-full border border-border" style={{ backgroundColor: primaryColor }} />}
              {primaryColor ?? "Default"}
            </dd>
          </div>
        </dl>
      </div>

      <div className="rounded-card border border-border bg-surface p-5 shadow-card">
        <div className="mb-3 flex items-center gap-2">
          <h2 className="m-0 text-base font-semibold">Admins</h2>
          <Button type="button" size="sm" className="ml-auto" onClick={() => setInviting(true)}>
            <UserPlus className="size-3.5" /> Invite
          </Button>
        </div>
        {admins.length === 0 ? (
          <p className="m-0 text-[13px] text-text-muted">No Admin invited yet.</p>
        ) : (
          <ul className="m-0 grid list-none gap-2.5 p-0">
            {admins.map((a) => (
              <AdminItem key={a.id} admin={a} onChangeEmail={() => setEditingEmailFor(a)} onSetPassword={() => setSettingPasswordFor(a)} />
            ))}
          </ul>
        )}
      </div>

      <BrandingEditor organizationId={organizationId} name={name} logoUrl={logoUrl} primaryColor={primaryColor} open={editing} onClose={() => setEditing(false)} />
      <InviteAdminDialog organizationId={organizationId} open={inviting} onClose={() => setInviting(false)} />
      <ChangeAdminEmailDialog admin={editingEmailFor} onClose={() => setEditingEmailFor(null)} />
      <SetAdminPasswordDialog admin={settingPasswordFor} onClose={() => setSettingPasswordFor(null)} />
    </div>
  );
}

function AdminItem({ admin, onChangeEmail, onSetPassword }: { admin: AdminRow; onChangeEmail: () => void; onSetPassword: () => void }) {
  const [pending, startTransition] = useTransition();
  const { status } = admin;
  return (
    <li className="flex items-start gap-2.5 text-[13px]">
      <Avatar name={admin.name} seed={admin.id} />
      <div className="min-w-0 flex-1">
        <p className="m-0 truncate font-medium">{admin.name}</p>
        <p className="m-0 truncate text-[12px] text-text-muted">{admin.email}</p>
        {status.detail && <p className="m-0 mt-0.5 text-[12px] text-text-muted">{status.detail}</p>}
        {status.canResend && (
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                await withToast(resendAdminInvite(admin.id), "Invite sent again");
              })
            }
            className="mt-1 inline-flex items-center gap-1 text-[12px] font-medium text-primary hover:underline disabled:opacity-50"
          >
            <Mail className="size-3.5" /> {pending ? "Sending…" : "Resend invite"}
          </button>
        )}
      </div>
      <Badge tone={status.tone}>{status.label}</Badge>
      <button type="button" onClick={onChangeEmail} className="shrink-0 text-text-muted hover:text-primary" aria-label={`Change ${admin.name}'s email`}>
        <Mail className="size-3.5" />
      </button>
      <button type="button" onClick={onSetPassword} className="shrink-0 text-text-muted hover:text-primary" aria-label={`Set ${admin.name}'s password`}>
        <KeyRound className="size-3.5" />
      </button>
    </li>
  );
}

function BrandingEditor({
  organizationId,
  name,
  logoUrl,
  primaryColor,
  open,
  onClose,
}: {
  organizationId: string;
  name: string;
  logoUrl: string | null;
  primaryColor: string | null;
  open: boolean;
  onClose: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function submit(formData: FormData) {
    setError(undefined);
    startTransition(async () => {
      const result = await withToast(updateOrganization({ id: organizationId, ...Object.fromEntries(formData) }), "Branding saved");
      if (result?.error) return setError(result.error);
      onClose();
    });
  }

  return (
    <SlideOver open={open} onClose={onClose} title="Edit branding">
      <form action={submit} className="grid gap-4">
        {error && <p className="m-0 text-xs text-danger">{error}</p>}
        <Field label="Organisation name" htmlFor="eo-name">
          <Input id="eo-name" name="name" defaultValue={name} />
        </Field>
        <Field label="Logo URL" htmlFor="eo-logo" hint="Leave blank to use the default.">
          <Input id="eo-logo" name="logoUrl" type="url" defaultValue={logoUrl ?? ""} placeholder="https://…" />
        </Field>
        <Field label="Primary colour" htmlFor="eo-color" hint="Hex colour, e.g. #4169E1. Leave blank to use the platform default.">
          <Input id="eo-color" name="primaryColor" defaultValue={primaryColor ?? ""} placeholder="#4169E1" />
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

/** Superadmin's escape hatch when an org's Admin is locked out and no one else there can fix it. */
function ChangeAdminEmailDialog({ admin, onClose }: { admin: AdminRow | null; onClose: () => void }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function submit(formData: FormData) {
    if (!admin) return;
    setError(undefined);
    startTransition(async () => {
      const result = await withToast(
        updateAdminEmail({ id: admin.id, email: formData.get("email") }),
        "Email changed — they've been signed out everywhere and sent a link to set their password.",
      );
      if (result?.error) return setError(result.error);
      onClose();
    });
  }

  return (
    <SlideOver open={admin !== null} onClose={onClose} title={admin ? `Change ${admin.name}'s email` : "Change email"}>
      <form action={submit} className="grid gap-4">
        {error && <p className="m-0 text-xs text-danger">{error}</p>}
        <Field label="Email" htmlFor="ae-email" hint="They'll be signed out everywhere and sent a link to set their password at the new address.">
          <Input id="ae-email" name="email" type="email" defaultValue={admin?.email} autoFocus />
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

/** No one — not even Superadmin — can ever see an existing password (it's a one-way hash),
 *  so this only ever sets a brand-new one; the Admin is forced to change it on next sign-in. */
function SetAdminPasswordDialog({ admin, onClose }: { admin: AdminRow | null; onClose: () => void }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function submit(formData: FormData) {
    if (!admin) return;
    setError(undefined);
    startTransition(async () => {
      const result = await withToast(
        resetUserPassword({ id: admin.id, password: formData.get("password") }),
        "Password set — they've been signed out everywhere and must change it on next sign-in.",
      );
      if (result?.error) return setError(result.error);
      onClose();
    });
  }

  return (
    <SlideOver open={admin !== null} onClose={onClose} title={admin ? `Set ${admin.name}'s password` : "Set password"}>
      <form action={submit} className="grid gap-4">
        {error && <p className="m-0 text-xs text-danger">{error}</p>}
        <Field label="New password" htmlFor="ap-password" hint="They'll be signed out everywhere and must change this on their next sign-in.">
          <Input id="ap-password" name="password" type="text" autoFocus />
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

function InviteAdminDialog({ organizationId, open, onClose }: { organizationId: string; open: boolean; onClose: () => void }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function submit(formData: FormData) {
    setError(undefined);
    startTransition(async () => {
      const result = await withToast(inviteAdmin({ organizationId, ...Object.fromEntries(formData) }), "Invite sent");
      if (result?.error) return setError(result.error);
      onClose();
    });
  }

  return (
    <SlideOver open={open} onClose={onClose} title="Invite an Admin">
      <form action={submit} className="grid gap-4">
        {error && <p className="m-0 text-xs text-danger">{error}</p>}
        <Field label="Name" htmlFor="ia-name">
          <Input id="ia-name" name="name" autoFocus />
        </Field>
        <Field label="Email" htmlFor="ia-email">
          <Input id="ia-email" name="email" type="email" />
        </Field>
        <div className="flex gap-2 border-t border-border pt-4">
          <Button type="submit" variant="primary" disabled={pending}>
            {pending ? "Sending…" : "Send invite"}
          </Button>
          <Button type="button" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
        </div>
      </form>
    </SlideOver>
  );
}
