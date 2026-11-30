import { Check, CheckCheck } from "lucide-react";
import type { ReceiptStatus } from "@/lib/chat/receipts";
import { cn } from "@/lib/utils";

const LABEL: Record<ReceiptStatus, string> = { sent: "Sent", delivered: "Delivered", read: "Read" };

/** ✓ sent · ✓✓ delivered to everyone · blue ✓✓ read by everyone — on your own messages. */
export function MessageTicks({ status, className }: { status: ReceiptStatus; className?: string }) {
  const Icon = status === "sent" ? Check : CheckCheck;
  return (
    <span className={cn("inline-flex items-center", status === "read" ? "text-primary" : "text-text-muted", className)} title={LABEL[status]} aria-label={LABEL[status]} data-testid="ticks" data-status={status}>
      <Icon className="size-3.5" strokeWidth={2} />
    </span>
  );
}
