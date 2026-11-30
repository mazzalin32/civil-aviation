import { Forward } from "lucide-react";

/** "Forwarded from UCAA/LIT/2026/0004" — above a message that was forwarded in. */
export function ForwardedLabel({ from }: { from: string }) {
  return (
    <p className="m-0 mb-0.5 inline-flex items-center gap-1 text-[11px] italic text-text-muted">
      <Forward className="size-3" strokeWidth={1.8} /> Forwarded from {from}
    </p>
  );
}
