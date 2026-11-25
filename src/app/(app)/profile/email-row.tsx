"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast, withToast } from "@/components/ui/toast";
import { updateMyEmail } from "./actions";

export function EmailRow({ email }: { email: string }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function save(formData: FormData) {
    setError(undefined);
    startTransition(async () => {
      const result = await withToast(updateMyEmail({ email: formData.get("email") }), null);
      if (result?.error) return setError(result.error);
      toast.success("Email changed — sign in again at your new address.");
      router.push("/login");
    });
  }

  if (editing) {
    return (
      <form action={save} className="flex items-start gap-2">
        <Mail className="mt-2 size-4 shrink-0 text-text-muted" />
        <div className="min-w-0 flex-1">
          <Input name="email" type="email" defaultValue={email} required autoFocus />
          {error && <p className="m-0 mt-1.5 text-xs text-danger">{error}</p>}
          <p className="m-0 mt-1.5 text-xs text-text-muted">You&apos;ll be signed out everywhere and need to sign in again at the new address.</p>
        </div>
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
        <Button type="button" size="sm" onClick={() => setEditing(false)} disabled={pending}>
          Cancel
        </Button>
      </form>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <Mail className="size-4 shrink-0 text-text-muted" />
      <div className="min-w-0 flex-1">
        <p className="m-0 text-sm font-medium">Sign-in email</p>
        <p className="m-0 truncate text-xs text-text-muted">{email}</p>
      </div>
      <Button size="sm" onClick={() => setEditing(true)}>
        Change
      </Button>
    </div>
  );
}
