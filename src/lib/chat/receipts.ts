/**
 * Message ticks, WhatsApp-style, from two facts per recipient: when their screen last *received* the thread
 * (`deliveredAt`) and how far they have read it (`readAt`, the thread's last-read marker). Pure, so the server
 * and the browser agree and it is easy to test.
 */

export type Receipt = {
  userId: string;
  name: string;
  /** When this person's screen last received the thread's messages, if ever. */
  deliveredAt: string | null;
  /** How far this person has read the thread (everything up to here), if they have opened it. */
  readAt: string | null;
};

export type ReceiptStatus = "sent" | "delivered" | "read";

/** "Is typing…" lasts this long after the last keystroke the person's browser reported. */
export const TYPING_WINDOW_MS = 6_000;

const ms = (iso: string | null) => (iso ? Date.parse(iso) : NaN);

/** One recipient's state for one message: read implies delivered (they had to receive it to open it). */
export function recipientState(createdAt: string, r: Pick<Receipt, "deliveredAt" | "readAt">): "read" | "delivered" | "pending" {
  const created = Date.parse(createdAt);
  if (ms(r.readAt) >= created) return "read";
  if (ms(r.deliveredAt) >= created) return "delivered";
  return "pending";
}

/**
 * The ticks on your own message: ✓ sent, ✓✓ delivered to everyone else in the chat, blue ✓✓ read by everyone.
 * With nobody else in the chat there is no one to deliver to, so it stays "sent".
 */
export function receiptStatus(createdAt: string, receipts: Receipt[]): ReceiptStatus {
  if (receipts.length === 0) return "sent";
  const states = receipts.map((r) => recipientState(createdAt, r));
  if (states.every((s) => s === "read")) return "read";
  if (states.every((s) => s !== "pending")) return "delivered";
  return "sent";
}

/** "Agnes is typing…", "Agnes and Brian are typing…", "3 people are typing…". Null when nobody is. */
export function typingLabel(names: string[]): string | null {
  if (names.length === 0) return null;
  if (names.length === 1) return `${names[0]} is typing…`;
  if (names.length === 2) return `${names[0]} and ${names[1]} are typing…`;
  return `${names.length} people are typing…`;
}
