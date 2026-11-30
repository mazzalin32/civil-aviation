import { typingLabel } from "@/lib/chat/receipts";
import { cn } from "@/lib/utils";

/** "Agnes is typing…" just above the composer, with three softly bouncing dots (still under reduced motion). */
export function TypingIndicator({ names, className }: { names: string[]; className?: string }) {
  const label = typingLabel(names);
  return (
    <div aria-live="polite" className={cn("min-h-[18px] px-1 text-[12px] text-text-muted", className)} data-testid="typing">
      {label && (
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-flex gap-0.5" aria-hidden>
            {[0, 1, 2].map((i) => (
              <span key={i} className="size-1 animate-bounce rounded-full bg-text-muted motion-reduce:animate-none" style={{ animationDelay: `${i * 120}ms` }} />
            ))}
          </span>
          {label}
        </span>
      )}
    </div>
  );
}
